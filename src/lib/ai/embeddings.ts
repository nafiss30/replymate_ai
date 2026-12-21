import type { Product } from "@/types";

// Server-only usage: reads GEMINI_API_KEY and GEMINI_EMBEDDING_MODEL. Never import from client components.

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
export const PRODUCT_EMBEDDING_DIMENSIONS = 768;
const TIMEOUT_MS = 15_000;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
export const MAX_EMBEDDING_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 600;
const MAX_RETRY_DELAY_MS = 2_500;

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export class EmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingError";
  }
}

export function embeddingModelName(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.GEMINI_EMBEDDING_MODEL?.trim();
  return configured || DEFAULT_GEMINI_EMBEDDING_MODEL;
}

export function embeddingsConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GEMINI_API_KEY?.trim());
}

/**
 * Builds semantic indexing text strictly from verified catalog fields.
 * Explicitly EXCLUDES price, stock, SKU, and order status so vector retrieval
 * never acts as the source of truth for volatile commercial facts.
 */
export function buildProductEmbeddingText(product: Pick<Product, "name" | "category" | "description" | "colours" | "sizes" | "variants">): string {
  const parts: string[] = [];
  const name = product.name.trim();
  const category = product.category.trim();
  const description = product.description.trim();

  if (name) parts.push(`Product: ${name}`);
  if (category) parts.push(`Category: ${category}`);
  if (description) parts.push(`Description: ${description}`);

  const colours = Array.from(
    new Set([
      ...(product.colours ?? []),
      ...(product.variants ?? []).map(v => v.colour),
    ].map(v => v.trim()).filter(Boolean)),
  );
  const sizes = Array.from(
    new Set([
      ...(product.sizes ?? []),
      ...(product.variants ?? []).map(v => v.size),
    ].map(v => v.trim()).filter(Boolean)),
  );

  if (colours.length) parts.push(`Available colours: ${colours.join(", ")}`);
  if (sizes.length) parts.push(`Available sizes: ${sizes.join(", ")}`);

  return parts.join("\n").trim();
}

/**
 * Returns true only when semantic product fields changed (name, category, description,
 * active/inactive/archived status, or variant colours/sizes). Pure price or stock edits
 * do not need re-indexing because exact facts are always fetched from normal DB queries.
 */
export function hasEmbeddingRelevantProductChange(
  before: Pick<Product, "name" | "category" | "description" | "catalogStatus">,
  after: Pick<Product, "name" | "category" | "description" | "catalogStatus">,
): boolean {
  return (
    before.name.trim() !== after.name.trim()
    || before.category.trim() !== after.category.trim()
    || before.description.trim() !== after.description.trim()
    || (before.catalogStatus ?? "active") !== (after.catalogStatus ?? "active")
  );
}

/**
 * L2-normalizes truncated MRL embeddings (required by Google for gemini-embedding-001
 * when outputDimensionality < 3072) and validates length + finite values.
 */
export function normalizeEmbeddingVector(
  values: readonly number[],
  expectedDimensions = PRODUCT_EMBEDDING_DIMENSIONS,
): number[] {
  if (!Array.isArray(values) || values.length !== expectedDimensions) {
    throw new EmbeddingError(`Expected ${expectedDimensions}-dimensional embedding vector, received ${Array.isArray(values) ? values.length : "non-array"}`);
  }

  let sumSquares = 0;
  for (const value of values) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new EmbeddingError("Embedding vector contains non-finite numbers");
    }
    sumSquares += value * value;
  }

  const norm = Math.sqrt(sumSquares);
  if (norm === 0) {
    throw new EmbeddingError("Embedding vector has zero magnitude");
  }

  return values.map(value => value / norm);
}

export function formatPgVector(values: readonly number[], expectedDimensions = PRODUCT_EMBEDDING_DIMENSIONS): string {
  const normalized = normalizeEmbeddingVector(values, expectedDimensions);
  return `[${normalized.map(v => Number(v.toFixed(8))).join(",")}]`;
}

export interface GenerateEmbeddingOptions {
  taskType: EmbeddingTaskType;
  title?: string;
  model?: string;
  apiKey?: string;
  dimensions?: number;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

interface EmbedContentResponse {
  embedding?: { values?: number[] };
  error?: { message?: string; status?: string };
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Generates an L2-normalized embedding vector via the official Gemini embedContent REST API.
 * Uses GEMINI_EMBEDDING_MODEL (default: gemini-embedding-001) and bounded retries.
 */
export async function generateEmbedding(
  text: string,
  options: GenerateEmbeddingOptions,
): Promise<{ vector: number[]; model: string }> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new EmbeddingError("Cannot generate embedding for empty text");
  }

  const apiKey = options.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new EmbeddingError("GEMINI_API_KEY is not configured");
  }

  const model = (options.model?.trim() || embeddingModelName()).replace(/^models\//, "");
  const dimensions = options.dimensions ?? PRODUCT_EMBEDDING_DIMENSIONS;
  const boundedRetries = Math.max(0, Math.min(3, Math.floor(options.maxRetries ?? MAX_EMBEDDING_RETRIES)));
  const baseRetryDelayMs = options.baseRetryDelayMs ?? BASE_RETRY_DELAY_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;

  const payload: Record<string, unknown> = {
    model: `models/${model}`,
    taskType: options.taskType,
    outputDimensionality: dimensions,
    content: { parts: [{ text: trimmed }] },
  };
  if (options.taskType === "RETRIEVAL_DOCUMENT" && options.title?.trim()) {
    payload.title = options.title.trim();
  }

  const sendOnce = () =>
    fetchImpl(`${GEMINI_BASE_URL}/${encodeURIComponent(model)}:embedContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });

  let response: Response | null = null;
  let lastError: EmbeddingError | null = null;

  for (let attempt = 0; attempt <= boundedRetries; attempt++) {
    try {
      response = await sendOnce();
      if (!RETRYABLE_STATUS.has(response.status)) {
        lastError = null;
        break;
      }
      lastError = new EmbeddingError(
        response.status === 429
          ? "Gemini embedding rate limit reached"
          : response.status === 503
            ? "Gemini embedding service is temporarily overloaded"
            : `Gemini embedding request failed (${response.status})`,
      );
    } catch (error) {
      response = null;
      const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      lastError = new EmbeddingError(isTimeout ? "Gemini embedding request timed out" : "Gemini embedding service unreachable");
    }

    if (attempt < boundedRetries) {
      const delay = Math.min(MAX_RETRY_DELAY_MS, baseRetryDelayMs * (2 ** attempt));
      await sleep(delay);
    }
  }

  if (!response) {
    throw lastError ?? new EmbeddingError("Gemini embedding service unreachable");
  }

  const body = (await response.json().catch(() => null)) as EmbedContentResponse | null;
  if (!response.ok) {
    if (response.status === 404) {
      throw new EmbeddingError(`Configured GEMINI_EMBEDDING_MODEL "${model}" is not supported by the Gemini API`);
    }
    throw new EmbeddingError(body?.error?.message ? `Gemini embedding failed (${response.status})` : `Gemini embedding failed (${response.status})`);
  }

  const values = body?.embedding?.values;
  if (!values) {
    throw new EmbeddingError("Gemini embedding response did not contain vector values");
  }

  return {
    vector: normalizeEmbeddingVector(values, dimensions),
    model,
  };
}
