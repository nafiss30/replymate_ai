import {
  buildProductEmbeddingText,
  embeddingModelName,
  formatPgVector,
  generateEmbedding,
  PRODUCT_EMBEDDING_DIMENSIONS,
  type EmbeddingTaskType,
} from "@/lib/ai/embeddings";
import { HttpError } from "@/lib/api/route-helpers";
import { isValidUuid } from "@/lib/catalog";
import type { SupabaseRpcTableClient } from "@/lib/data/orders-service";
import {
  createProductRepository,
  type SupabaseErrorLike,
} from "@/lib/data/products-service";
import { expandBanglishSearchQuery } from "@/lib/support/banglish";
import type { Product } from "@/types";

export const DEFAULT_SEMANTIC_MATCH_COUNT = 5;
export const DEFAULT_SEMANTIC_MATCH_THRESHOLD = 0.58;

export interface SemanticSearchMatch {
  product: Product;
  similarity: number;
}

export interface SemanticSearchResult {
  query: string;
  matches: SemanticSearchMatch[];
  model: string;
}

export interface ReindexSummary {
  shopId: string;
  model: string;
  indexed: number;
  cleared: number;
  skipped: number;
  failed: number;
}

export type EmbedTextFn = (
  text: string,
  options: { taskType: EmbeddingTaskType; title?: string },
) => Promise<{ vector: number[]; model: string }>;

interface SemanticRpcRow {
  product_id: string;
  similarity: number | string;
}

function assertShopUuid(shopId: string): string {
  const trimmed = shopId.trim();
  if (!isValidUuid(trimmed)) {
    throw new HttpError(400, "Invalid shop ID format");
  }
  return trimmed;
}

function assertProductUuid(productId: string): string {
  const trimmed = productId.trim();
  if (!isValidUuid(trimmed)) {
    throw new HttpError(400, "Invalid product ID format");
  }
  return trimmed;
}

function mapSupabaseSearchError(error: SupabaseErrorLike, context: string): never {
  const msg = error.message || "";
  if (error.code === "42501" || msg.includes("FORBIDDEN_SHOP_ACCESS")) {
    throw new HttpError(403, "You do not have permission to search this shop's catalog.");
  }
  if (error.code === "42883" || error.code === "42703" || error.code === "PGRST202" || error.code === "PGRST204") {
    console.error("[supabase:product-search] missing Phase 6 pgvector schema or RPC", { context, code: error.code });
    throw new HttpError(503, "Database migration 0006_pgvector_product_search.sql must be applied in Supabase SQL Editor.");
  }
  if (error.code === "22P02") {
    throw new HttpError(400, "Invalid search query or identifier format.");
  }
  console.error("[supabase:product-search] query failed", { context, code: error.code || "unknown" });
  throw new HttpError(503, "Semantic product search is temporarily unavailable.");
}

const defaultEmbedText: EmbedTextFn = (text, options) => generateEmbedding(text, options);

export function createProductSearchRepository(
  client: SupabaseRpcTableClient,
  rawShopId: string,
  deps: { embedText?: EmbedTextFn; dimensions?: number } = {},
) {
  const shopId = assertShopUuid(rawShopId);
  const productRepo = createProductRepository(client, shopId);
  const embedText = deps.embedText ?? defaultEmbedText;
  const dimensions = deps.dimensions ?? PRODUCT_EMBEDDING_DIMENSIONS;

  async function clearProductEmbedding(productId: string): Promise<void> {
    const id = assertProductUuid(productId);
    const { error } = await client
      .from("products")
      .update({
        embedding: null,
        embedding_model: null,
        embedding_updated_at: null,
      })
      .eq("id", id)
      .eq("shop_id", shopId);

    if (error) mapSupabaseSearchError(error, "clearProductEmbedding");
  }

  async function indexProductObject(product: Product): Promise<"indexed" | "cleared" | "skipped"> {
    if (product.catalogStatus !== "active") {
      await clearProductEmbedding(product.id);
      return "cleared";
    }

    const text = buildProductEmbeddingText(product);
    if (!text) {
      await clearProductEmbedding(product.id);
      return "skipped";
    }

    const { vector, model } = await embedText(text, {
      taskType: "RETRIEVAL_DOCUMENT",
      title: product.name,
    });

    const formatted = formatPgVector(vector, dimensions);
    const { error } = await client
      .from("products")
      .update({
        embedding: formatted,
        embedding_model: model,
        embedding_updated_at: new Date().toISOString(),
      })
      .eq("id", product.id)
      .eq("shop_id", shopId);

    if (error) mapSupabaseSearchError(error, "indexProduct");
    return "indexed";
  }

  async function indexProduct(productId: string): Promise<"indexed" | "cleared" | "skipped"> {
    const id = assertProductUuid(productId);
    const product = await productRepo.getProduct(id);
    return indexProductObject(product);
  }

  async function reindexAllProducts(): Promise<ReindexSummary> {
    const products = await productRepo.listProducts({ includeArchived: true });
    const summary: ReindexSummary = {
      shopId,
      model: embeddingModelName(),
      indexed: 0,
      cleared: 0,
      skipped: 0,
      failed: 0,
    };

    for (const product of products) {
      try {
        const outcome = await indexProductObject(product);
        if (outcome === "indexed") summary.indexed += 1;
        else if (outcome === "cleared") summary.cleared += 1;
        else summary.skipped += 1;
      } catch (error) {
        summary.failed += 1;
        console.error("[supabase:product-search] product reindex failed", {
          productId: product.id,
          reason: error instanceof Error ? error.message : "unknown",
        });
      }
    }

    return summary;
  }

  /**
   * Performs shop-scoped semantic product retrieval via pgvector RPC, then re-loads
   * exact current product + variant facts using normal relational queries.
   * Vector search is NEVER used as the source of truth for price, stock, SKU, or order status.
   */
  async function searchProducts(
    rawQuery: string,
    options: { limit?: number; threshold?: number } = {},
  ): Promise<SemanticSearchResult> {
    const query = rawQuery.trim();
    const configuredModel = embeddingModelName();
    if (!query) {
      return { query: "", matches: [], model: configuredModel };
    }

    const limit = Math.max(1, Math.min(20, Math.floor(options.limit ?? DEFAULT_SEMANTIC_MATCH_COUNT)));
    const threshold = Math.max(-1, Math.min(1, options.threshold ?? DEFAULT_SEMANTIC_MATCH_THRESHOLD));

    const enrichedQuery = expandBanglishSearchQuery(query);
    const { vector, model } = await embedText(enrichedQuery, { taskType: "RETRIEVAL_QUERY" });
    const formatted = formatPgVector(vector, dimensions);

    const { data, error } = await client.rpc<SemanticRpcRow[]>("search_products_semantic", {
      p_shop_id: shopId,
      p_query_embedding: formatted,
      p_match_count: limit,
      p_match_threshold: threshold,
    });

    if (error) mapSupabaseSearchError(error, "searchProducts");

    const candidates = Array.isArray(data) ? data : [];
    if (!candidates.length) {
      return { query, matches: [], model };
    }

    // Re-hydrate exact current facts from normal relational DB queries scoped to this shop.
    const activeProducts = await productRepo.listProducts({ status: "active" });
    const byId = new Map<string, Product>(activeProducts.map(product => [product.id, product]));

    const matches: SemanticSearchMatch[] = [];
    const seen = new Set<string>();
    for (const row of candidates) {
      if (!row.product_id || seen.has(row.product_id)) continue;
      const product = byId.get(row.product_id);
      if (!product || product.catalogStatus !== "active") continue;
      seen.add(row.product_id);
      const similarity = typeof row.similarity === "number" ? row.similarity : Number(row.similarity);
      matches.push({
        product,
        similarity: Number.isFinite(similarity) ? Number(similarity.toFixed(4)) : 0,
      });
    }

    return { query, matches, model };
  }

  return {
    indexProduct,
    clearProductEmbedding,
    reindexAllProducts,
    searchProducts,
  };
}
