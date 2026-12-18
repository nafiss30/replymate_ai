import type { z } from "zod";

// Server-only: reads GEMINI_API_KEY. Never import this from a client component.

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 20_000;
/** Busy (503), rate-limited (429), and transient gateway/server errors get bounded exponential backoff. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
export const MAX_GEMINI_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 800;
const MAX_RETRY_DELAY_MS = 3_000;

export class LlmError extends Error {
  constructor(message: string) { super(message); this.name = "LlmError"; }
}

export const llmConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// Classification and short grounded replies don't need thinking; low thinking keeps latency and quota use down.
// Gemini 2.x takes a token budget (0 = off); Gemini 3+ takes a level.
const thinkingConfig = (model: string) => /^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "LOW" };

type JsonSchema = Record<string, unknown>;

interface GenerateContentResponse {
  error?: { message?: string; status?: string };
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}

export interface GenerateJsonOptions<T> {
  name: string;
  instructions: string;
  input: string;
  schema: JsonSchema;
  parser: z.ZodType<T>;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Calls Gemini generateContent with a JSON-schema response and validates the result with zod.
 * Uses bounded retries with exponential backoff on retryable overload/timeouts and never loops infinitely.
 */
export async function generateJson<T>({
  instructions,
  input,
  schema,
  parser,
  maxRetries = MAX_GEMINI_RETRIES,
  baseRetryDelayMs = BASE_RETRY_DELAY_MS,
  sleep = defaultSleep,
}: GenerateJsonOptions<T>): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new LlmError("GEMINI_API_KEY is not configured");
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const boundedRetries = Math.max(0, Math.min(3, Math.floor(maxRetries)));

  const sendOnce = () => fetch(`${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    // Key in a header, not the URL, so it never shows up in request logs.
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: "user", parts: [{ text: input }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature: 0.2,
        thinkingConfig: thinkingConfig(model),
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });

  let response: Response | null = null;
  let lastError: LlmError | null = null;

  for (let attempt = 0; attempt <= boundedRetries; attempt++) {
    try {
      response = await sendOnce();
      if (!RETRYABLE_STATUS.has(response.status)) {
        lastError = null;
        break;
      }
      lastError = new LlmError(
        response.status === 429
          ? "Gemini rate limit reached (free tier)"
          : response.status === 503
            ? "Gemini is overloaded right now"
            : `AI request failed (${response.status})`,
      );
    } catch (error) {
      response = null;
      const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      lastError = new LlmError(isTimeout ? "AI request timed out" : "AI service unreachable");
    }

    if (attempt < boundedRetries) {
      const delay = Math.min(MAX_RETRY_DELAY_MS, baseRetryDelayMs * (2 ** attempt));
      await sleep(delay);
    }
  }

  if (!response) throw lastError ?? new LlmError("AI service unreachable");

  const body = (await response.json().catch(() => null)) as GenerateContentResponse | null;
  if (response.status === 429) throw new LlmError("Gemini rate limit reached (free tier)");
  if (response.status === 503) throw new LlmError("Gemini is overloaded right now");
  if (!response.ok) throw new LlmError(`AI request failed (${response.status})`);
  if (body?.promptFeedback?.blockReason) throw new LlmError(`AI blocked the message (${body.promptFeedback.blockReason})`);

  const candidate = body?.candidates?.[0];
  if (!candidate) throw new LlmError("AI returned no output");
  if (candidate.finishReason && candidate.finishReason !== "STOP") throw new LlmError(`AI response incomplete (${candidate.finishReason})`);
  const text = (candidate.content?.parts ?? []).filter(part => !part.thought).map(part => part.text ?? "").join("");
  if (!text) throw new LlmError("AI returned no output");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new LlmError("AI returned invalid JSON");
  }
  const result = parser.safeParse(parsed);
  if (!result.success) throw new LlmError("AI output did not match the expected shape");
  return result.data;
}
