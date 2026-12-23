import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildProductEmbeddingText,
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  embeddingModelName,
  generateEmbedding,
  hasEmbeddingRelevantProductChange,
  normalizeEmbeddingVector,
  PRODUCT_EMBEDDING_DIMENSIONS,
} from "../src/lib/ai/embeddings";
import { HttpError } from "../src/lib/api/route-helpers";
import type { SupabaseRpcTableClient } from "../src/lib/data/orders-service";
import { createProductRepository } from "../src/lib/data/products-service";
import { createProductSearchRepository } from "../src/lib/data/product-search-service";
import { runSupportPipeline } from "../src/lib/support/pipeline";
import { detectSeasonalQuery, expandBanglishSearchQuery, inferClothingAttributes } from "../src/lib/support/banglish";
import { classifyWithRules } from "../src/lib/support/rules";
import type { Product } from "../src/types";

const SHOP_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SHOP_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/**
 * Deterministic multilingual concept-space embedder for standalone offline testing.
 * Maps English, synonyms, Bangla script, and Roman Bangla queries into shared
 * 768-dim unit concept axes so real cosine similarity behavior is tested end-to-end.
 */
function deterministicSemanticEmbedder(text: string): { vector: number[]; model: string } {
  const lower = text.toLowerCase();
  const vec = new Array<number>(PRODUCT_EMBEDDING_DIMENSIONS).fill(0);

  const concepts: Array<{ axis: number; pattern: RegExp; weight?: number }> = [
    // Axis 0: hoodie / pullover / sweatshirt / winter fleece
    { axis: 0, pattern: /hoodie|pullover|sweatshirt|fleece|winter|শীত|হুডি|জ্যাকেট|shiter|shit|warm|cozy/i, weight: 3 },
    // Axis 1: black / dark / kalo
    { axis: 1, pattern: /black|dark|charcoal|কালো|kalo/i, weight: 2 },
    // Axis 2: t-shirt / tee / summer / breathable cotton
    { axis: 2, pattern: /t-shirt|tshirt|tee|cotton|summer|গরম|টি-শার্ট|টিশার্ট|gorom|light|breathable/i, weight: 3 },
    // Axis 3: white / ivory / shada
    { axis: 3, pattern: /white|ivory|সাদা|shada/i, weight: 2 },
    // Axis 4: denim / jeans / pants / trousers
    { axis: 4, pattern: /denim|jeans|pant|trouser|জিন্স|প্যান্ট/i, weight: 3 },
    // Axis 5: completely irrelevant electronics / laptops
    { axis: 5, pattern: /laptop|graphics|gpu|computer|smartphone|ল্যাপটপ|ফোন/i, weight: 4 },
  ];

  let matchedAny = false;
  for (const { axis, pattern, weight = 1 } of concepts) {
    if (pattern.test(lower)) {
      vec[axis] = weight;
      matchedAny = true;
    }
  }
  if (!matchedAny) {
    vec[10] = 1;
  }

  return {
    vector: normalizeEmbeddingVector(vec, PRODUCT_EMBEDDING_DIMENSIONS),
    model: "gemini-embedding-001",
  };
}

function parseVectorLiteral(literal: string): number[] {
  return literal
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .split(",")
    .map(Number);
}

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

type Row = Record<string, unknown>;

function createPgVectorRlsSimulator(tables: Record<string, Row[]>, actingShopId: string): SupabaseRpcTableClient {
  const getTable = (name: string): Row[] => {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  };

  const visible = (name: string) => getTable(name).filter(row => row.shop_id === actingShopId);

  return {
    from(table: string) {
      let mode: "select" | "insert" | "update" | "delete" = "select";
      let payload: Row | Row[] | null = null;
      const filters: Array<(row: Row) => boolean> = [];
      let orderBy: { col: string; ascending: boolean } | null = null;
      let limitCount: number | null = null;

      const execute = async () => {
        const now = new Date().toISOString();
        const rows = getTable(table);

        if (mode === "insert") {
          const items = Array.isArray(payload) ? payload : payload ? [payload] : [];
          const inserted: Row[] = [];
          for (const item of items) {
            if (item.shop_id !== actingShopId) {
              return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
            }
            const row: Row = {
              id: randomUUID(),
              created_at: now,
              updated_at: now,
              embedding: null,
              embedding_model: null,
              embedding_updated_at: null,
              ...item,
            };
            rows.push(row);
            inserted.push({ ...row });
          }
          return { data: inserted, error: null };
        }

        const matched = visible(table).filter(row => filters.every(fn => fn(row)));

        if (mode === "update") {
          const patch = (payload ?? {}) as Row;
          const updated: Row[] = [];
          for (const row of matched) {
            Object.assign(row, patch, { updated_at: now });
            updated.push({ ...row });
          }
          return { data: updated, error: null };
        }

        if (mode === "delete") {
          const ids = new Set(matched.map(r => r.id));
          tables[table] = rows.filter(r => !ids.has(r.id));
          return { data: matched, error: null };
        }

        let result = matched.map(r => ({ ...r }));
        if (orderBy) {
          const { col, ascending } = orderBy;
          result.sort((a, b) => {
            const av = String(a[col] ?? "");
            const bv = String(b[col] ?? "");
            return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        if (limitCount !== null) result = result.slice(0, limitCount);
        return { data: result, error: null };
      };

      const builder = {
        select() { return builder; },
        insert(values: Record<string, unknown> | Array<Record<string, unknown>>) { mode = "insert"; payload = values; return builder; },
        update(values: Record<string, unknown>) { mode = "update"; payload = values; return builder; },
        delete() { mode = "delete"; return builder; },
        eq(column: string, value: unknown) { filters.push(row => row[column] === value); return builder; },
        neq(column: string, value: unknown) { filters.push(row => row[column] !== value); return builder; },
        in(column: string, values: unknown[]) { const set = new Set(values); filters.push(row => set.has(row[column])); return builder; },
        order(column: string, options?: { ascending?: boolean }) { orderBy = { col: column, ascending: options?.ascending ?? true }; return builder; },
        limit(count: number) { limitCount = count; return builder; },
        async single<T = unknown>() {
          const res = await execute();
          if (res.error) return { data: null, error: res.error };
          const arr = Array.isArray(res.data) ? res.data : [];
          if (!arr.length) return { data: null, error: { code: "PGRST116", message: "No rows" } };
          return { data: arr[0] as T, error: null };
        },
        async maybeSingle<T = unknown>() {
          const res = await execute();
          if (res.error) return { data: null, error: res.error };
          const arr = Array.isArray(res.data) ? res.data : [];
          return { data: (arr[0] ?? null) as T | null, error: null };
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: { data: unknown; error: { code?: string; message?: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    async rpc<T = unknown>(fn: string, params?: Record<string, unknown>) {
      if (fn !== "search_products_semantic") {
        return { data: null, error: { code: "42883", message: `Unknown RPC ${fn}` } };
      }

      const pShopId = String(params?.p_shop_id ?? "");
      if (pShopId !== actingShopId) {
        return { data: null, error: { code: "42501", message: "FORBIDDEN_SHOP_ACCESS" } };
      }

      const rawVec = params?.p_query_embedding;
      if (typeof rawVec !== "string" || !rawVec) {
        return { data: [] as T, error: null };
      }
      const queryVec = parseVectorLiteral(rawVec);
      const limit = Math.max(1, Math.min(20, Number(params?.p_match_count ?? 5)));
      const threshold = Number(params?.p_match_threshold ?? 0.55);

      const hits = visible("products")
        .filter(row => row.status === "active" && typeof row.embedding === "string" && row.embedding.length > 0)
        .map(row => ({
          product_id: String(row.id),
          similarity: cosineSimilarity(parseVectorLiteral(String(row.embedding)), queryVec),
        }))
        .filter(hit => hit.similarity >= threshold)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit);

      return { data: hits as T, error: null };
    },
  };
}

test("embedding config, verified-field text builder (no price/stock/SKU), L2 normalization, and Gemini API retries", async () => {
  assert.equal(embeddingModelName({ NODE_ENV: "test" }), DEFAULT_GEMINI_EMBEDDING_MODEL);
  assert.equal(embeddingModelName({ NODE_ENV: "test", GEMINI_EMBEDDING_MODEL: "gemini-embedding-001" }), "gemini-embedding-001");

  const text = buildProductEmbeddingText({
    name: "Heavyweight Fleece Hoodie",
    category: "Hoodies",
    description: "Warm brushed winter pullover",
    colours: ["Black"],
    sizes: ["L", "XL"],
    variants: [
      { id: "v1", sku: "SECRET-SKU-999", colour: "Black", size: "L", stock: 42, price: 1890 },
    ],
  });

  assert.match(text, /Heavyweight Fleece Hoodie/);
  assert.match(text, /Warm brushed winter pullover/);
  assert.match(text, /Black/);
  assert.match(text, /XL/);
  // Must NEVER embed volatile price, stock, or SKU values.
  assert.equal(text.includes("1890"), false);
  assert.equal(text.includes("42"), false);
  assert.equal(text.includes("SECRET-SKU-999"), false);

  assert.equal(
    hasEmbeddingRelevantProductChange(
      { name: "Hoodie", category: "Hoodies", description: "Warm", catalogStatus: "active" },
      { name: "Hoodie", category: "Hoodies", description: "Warm", catalogStatus: "active" },
    ),
    false,
  );
  assert.equal(
    hasEmbeddingRelevantProductChange(
      { name: "Hoodie", category: "Hoodies", description: "Warm", catalogStatus: "active" },
      { name: "Oversized Hoodie", category: "Hoodies", description: "Warm", catalogStatus: "active" },
    ),
    true,
  );

  // L2 normalization produces unit vector and rejects bad dimensions
  const raw = new Array<number>(PRODUCT_EMBEDDING_DIMENSIONS).fill(0);
  raw[0] = 3;
  raw[1] = 4;
  const normalized = normalizeEmbeddingVector(raw);
  assert.ok(Math.abs(normalized[0]! - 0.6) < 1e-9);
  assert.ok(Math.abs(normalized[1]! - 0.8) < 1e-9);
  assert.throws(() => normalizeEmbeddingVector([1, 2, 3]));

  // Verify Gemini embedContent request shape (key in header, not URL) and bounded 503 retry
  let calls = 0;
  let capturedUrl = "";
  let capturedHeaderKey = "";
  const mockFetch: typeof fetch = async (input, init) => {
    calls += 1;
    capturedUrl = String(input);
    capturedHeaderKey = (init?.headers as Record<string, string>)["x-goog-api-key"] ?? "";
    if (calls === 1) {
      return new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 503 });
    }
    const vals = new Array<number>(PRODUCT_EMBEDDING_DIMENSIONS).fill(0);
    vals[0] = 2;
    return new Response(JSON.stringify({ embedding: { values: vals } }), { status: 200 });
  };

  const result = await generateEmbedding("black hoodie", {
    taskType: "RETRIEVAL_QUERY",
    apiKey: "test-key-never-in-url",
    model: "gemini-embedding-001",
    fetchImpl: mockFetch,
    sleep: async () => {},
  });

  assert.equal(calls, 2);
  assert.equal(capturedUrl.includes("test-key-never-in-url"), false);
  assert.equal(capturedHeaderKey, "test-key-never-in-url");
  assert.equal(result.model, "gemini-embedding-001");
  assert.equal(result.vector.length, PRODUCT_EMBEDDING_DIMENSIONS);
  assert.ok(Math.abs(result.vector[0]! - 1) < 1e-9);
});

test("standalone pgvector semantic search covers exact, synonym, Bangla, Roman Bangla, irrelevant, empty, archived, cross-shop, and exact live price/stock", async () => {
  const sharedTables: Record<string, Row[]> = { products: [], product_variants: [] };
  const clientA = createPgVectorRlsSimulator(sharedTables, SHOP_A);
  const clientB = createPgVectorRlsSimulator(sharedTables, SHOP_B);

  const productsA = createProductRepository(clientA, SHOP_A);
  const productsB = createProductRepository(clientB, SHOP_B);

  const embedFn = async (text: string) => deterministicSemanticEmbedder(text);
  const searchA = createProductSearchRepository(clientA, SHOP_A, { embedText: embedFn });
  const searchB = createProductSearchRepository(clientB, SHOP_B, { embedText: embedFn });

  // 1. Empty catalog returns [] safely
  const emptyRes = await searchA.searchProducts("black hoodie");
  assert.deepEqual(emptyRes.matches, []);

  // Create products for Shop A and Shop B
  const hoodieA = await productsA.createProduct({
    name: "Heavyweight Black Hoodie",
    category: "Hoodies",
    price: 1850,
    description: "Warm brushed winter fleece hoodie in jet black",
    image: "",
    variants: [{ sku: "A-HOD-BLK-L", colour: "Black", size: "L", stock: 10, price: 1850 }],
  });
  const teeA = await productsA.createProduct({
    name: "Breathable Cotton Summer Tee",
    category: "T-Shirts",
    price: 790,
    description: "Light white cotton t-shirt for hot humid weather",
    image: "",
    variants: [{ sku: "A-TEE-WHT-M", colour: "White", size: "M", stock: 25 }],
  });
  const unindexedA = await productsA.createProduct({
    name: "Classic Indigo Denim Jeans",
    category: "Pants",
    price: 2150,
    description: "Slim fit indigo denim trousers",
    image: "",
    variants: [{ sku: "A-JNS-32", colour: "Indigo", size: "32", stock: 8 }],
  });
  const hoodieB = await productsB.createProduct({
    name: "Owner B Exclusive Black Hoodie",
    category: "Hoodies",
    price: 2999,
    description: "Private shop B black winter fleece hoodie",
    image: "",
    variants: [{ sku: "B-HOD-BLK-XL", colour: "Black", size: "XL", stock: 5 }],
  });

  // 2. Missing embeddings handled safely before indexing
  const beforeIndex = await searchA.searchProducts("black hoodie");
  assert.deepEqual(beforeIndex.matches, []);

  // Index only hoodieA, teeA, and hoodieB (leave unindexedA with null embedding to verify safe skip)
  assert.equal(await searchA.indexProduct(hoodieA.id), "indexed");
  assert.equal(await searchA.indexProduct(teeA.id), "indexed");
  assert.equal(await searchB.indexProduct(hoodieB.id), "indexed");
  assert.equal(sharedTables.products.find(p => p.id === unindexedA.id)?.embedding, null);

  // 3. Exact product query
  const exactRes = await searchA.searchProducts("Heavyweight Black Hoodie");
  assert.equal(exactRes.matches[0]?.product.id, hoodieA.id);

  // 4. Synonym query
  const synonymRes = await searchA.searchProducts("warm dark winter pullover");
  assert.equal(synonymRes.matches[0]?.product.id, hoodieA.id);

  // 5. Bangla query
  const banglaRes = await searchA.searchProducts("শীতের কালো হুডি আছে?");
  assert.equal(banglaRes.matches[0]?.product.id, hoodieA.id);

  // 6. Roman Bangla query
  const romanBanglaRes = await searchA.searchProducts("gorom er jonno shada cotton tee ache?");
  assert.equal(romanBanglaRes.matches[0]?.product.id, teeA.id);

  // 7. Irrelevant query returns no matches
  const irrelevantRes = await searchA.searchProducts("gaming laptop graphics card");
  assert.deepEqual(irrelevantRes.matches, []);

  // 8. Cross-shop isolation: Shop A never sees Shop B's hoodie, and Shop B never sees Shop A's products
  assert.equal(exactRes.matches.some(m => m.product.id === hoodieB.id), false);
  const resB = await searchB.searchProducts("Heavyweight Black Hoodie");
  assert.equal(resB.matches.length, 1);
  assert.equal(resB.matches[0]?.product.id, hoodieB.id);
  const teeResB = await searchB.searchProducts("white cotton summer tee");
  assert.deepEqual(teeResB.matches, []);

  // Cross-shop RPC forgery via clientB targeting SHOP_A fails with HTTP 403
  const forgedSearch = createProductSearchRepository(clientB, SHOP_A, { embedText: embedFn });
  await assert.rejects(
    () => forgedSearch.searchProducts("black hoodie"),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );

  // 9. Exact current price & stock remain authoritative after DB changes (WITHOUT re-indexing vector!)
  await productsA.updateProduct(hoodieA.id, { price: 2290 });
  await productsA.updateVariant(hoodieA.id, hoodieA.variants[0]!.id!, { price: 2350, stock: 3 });

  const afterFactUpdate = await searchA.searchProducts("শীতের কালো হুডি");
  assert.equal(afterFactUpdate.matches[0]?.product.id, hoodieA.id);
  assert.equal(afterFactUpdate.matches[0]?.product.price, 2290);
  assert.equal(afterFactUpdate.matches[0]?.product.stock, 3);
  assert.equal(afterFactUpdate.matches[0]?.product.variants[0]?.price, 2350);
  assert.equal(afterFactUpdate.matches[0]?.product.variants[0]?.stock, 3);

  // 10. Archived product is excluded immediately and clearing embedding removes vector
  await productsA.archiveProduct(hoodieA.id);
  const afterArchive = await searchA.searchProducts("Heavyweight Black Hoodie");
  assert.equal(afterArchive.matches.some(m => m.product.id === hoodieA.id), false);

  const reindexSummary = await searchA.reindexAllProducts();
  assert.equal(reindexSummary.indexed, 2); // teeA + unindexedA
  assert.equal(reindexSummary.cleared, 1); // archived hoodieA cleared
  assert.equal(reindexSummary.failed, 0);
  assert.equal(sharedTables.products.find(p => p.id === hoodieA.id)?.embedding, null);
});

test("Phase 6 migration 0006 and server-only wrapper enforce pgvector schema, HNSW index, RLS, and zero secret leaks", () => {
  const root = path.resolve(process.cwd());
  const sql = readFileSync(path.join(root, "supabase", "migrations", "0006_pgvector_product_search.sql"), "utf8");

  assert.match(sql, /create extension if not exists vector/i);
  assert.match(sql, /add column if not exists embedding vector\(768\)/i);
  assert.match(sql, /using hnsw \(embedding vector_cosine_ops\)/i);
  assert.match(sql, /create or replace function public\.search_products_semantic/i);
  assert.match(sql, /returns table\s*\(\s*product_id uuid,\s*similarity double precision\s*\)/i);
  assert.match(sql, /FORBIDDEN_SHOP_ACCESS/);
  assert.match(sql, /p\.status = 'active'/i);
  assert.match(sql, /revoke all on function public\.search_products_semantic/i);
  assert.match(sql, /grant execute on function public\.search_products_semantic[\s\S]*to authenticated, service_role/i);

  const serverWrapper = readFileSync(path.join(root, "src", "lib", "data", "supabase-product-search.ts"), "utf8");
  assert.match(serverWrapper, /^import "server-only";/);
});

test("Gemini support pipeline uses semantic retrieval as optional context while grounding facts strictly in exact DB rows", async () => {
  const exactLiveProduct: Product = {
    id: "prod-live-1",
    name: "Heavyweight Fleece Hoodie",
    category: "Hoodies",
    price: 2290,
    stock: 3,
    sizes: ["L"],
    colours: ["Black"],
    status: "Low stock",
    catalogStatus: "active",
    description: "Warm brushed winter pullover",
    image: "",
    emoji: "🧥",
    weatherTags: ["cold", "warm"],
    season: "Winter",
    warmth: "Warm",
    fabric: "Fleece",
    variants: [{ id: "var-1", sku: "HFH-BLK-L", colour: "Black", size: "L", stock: 3, price: 2290 }],
  };

  // Even if semantic candidate carried stale cached price/stock, lookupFacts MUST re-resolve from exactLiveProduct.
  const staleCandidate: Product = {
    ...exactLiveProduct,
    price: 999,
    stock: 99,
    variants: [{ id: "var-1", sku: "HFH-BLK-L", colour: "Black", size: "L", stock: 99, price: 999 }],
  };

  let capturedClassifierInput = "";
  let capturedDraftInput = "";

  const result = await runSupportPipeline(
    { message: "শীতের কালো pullover এর দাম কত?" },
    {
      llmEnabled: () => true,
      isDemoMode: () => false,
      loadShopData: async () => ({ products: [exactLiveProduct], policies: [], orders: [] }),
      searchSemanticProducts: async () => [staleCandidate],
      generateJson: async ({ name, input, parser }) => {
        if (name === "message_analysis") {
          capturedClassifierInput = input;
          return parser.parse({
            intent: "price",
            product: "pullover",
            size: null,
            colour: "Black",
            language: "bn",
            confidence: 0.92,
            alsoAsks: [],
          });
        }
        capturedDraftInput = input;
        return parser.parse({
          reply: "Heavyweight Fleece Hoodie (Black, size L)-এর দাম ৳2,290 এবং এখন 3টি স্টকে আছে।",
          answeredFromFacts: true,
        });
      },
    },
  );

  assert.match(capturedClassifierInput, /Top semantic product candidates/);
  assert.match(capturedClassifierInput, /Heavyweight Fleece Hoodie/);
  assert.match(capturedDraftInput, /2290 BDT/);
  assert.match(capturedDraftInput, /3 in stock/);
  assert.equal(capturedDraftInput.includes("999 BDT"), false);
  assert.equal(result.decision, "auto_reply");
  assert.equal(result.engine, "llm");

  // Semantic retrieval failure degrades safely without crashing the support pipeline
  const fallbackRes = await runSupportPipeline(
    { message: "Do you sell laptops?" },
    {
      llmEnabled: () => true,
      isDemoMode: () => false,
      loadShopData: async () => ({ products: [exactLiveProduct], policies: [], orders: [] }),
      searchSemanticProducts: async () => {
        throw new Error("Embedding quota temporarily exceeded");
      },
      generateJson: async ({ name, parser }) => {
        if (name === "message_analysis") {
          return parser.parse({
            intent: "availability",
            product: "laptops",
            size: null,
            colour: null,
            language: "en",
            confidence: 0.9,
            alsoAsks: [],
          });
        }
        return parser.parse({
          reply: "We do not have laptops listed in our catalog right now; our team will confirm.",
          answeredFromFacts: false,
        });
      },
    },
  );
  assert.equal(fallbackRes.decision, "needs_approval");
});

test("Banglish seasonal queries (shit kal, gorom kal, borsha) expand cleanly and ground winter/summer product recommendations", async () => {
  assert.equal(detectSeasonalQuery("shit kal er jonno ki kapor ache?"), "winter");
  assert.equal(detectSeasonalQuery("gorom kal er jonno kon jama bhalo hobe?"), "summer");
  assert.equal(detectSeasonalQuery("borsha te porar moto kichu ache?"), "monsoon");

  const expandedWinter = expandBanglishSearchQuery("shit kal er jonno kalo jama");
  assert.match(expandedWinter, /winter/i);
  assert.match(expandedWinter, /black/i);

  const expandedSummer = expandBanglishSearchQuery("gorom kal er kapor");
  assert.match(expandedSummer, /summer/i);
  assert.match(expandedSummer, /cotton/i);

  const winterAttr = inferClothingAttributes({ name: "Oversized Fleece Hoodie", category: "Hoodies", description: "Brushed heavyweight fleece" });
  assert.equal(winterAttr.season, "Winter");
  assert.equal(winterAttr.warmth, "Warm");

  const summerAttr = inferClothingAttributes({ name: "Breathable Cotton Tee", category: "T-Shirts", description: "Light combed cotton" });
  assert.equal(summerAttr.season, "Summer");
  assert.equal(summerAttr.warmth, "Light");

  const hoodie: Product = {
    id: "p-winter",
    name: "Midnight Oversized Hoodie",
    category: "Hoodies",
    price: 1850,
    stock: 10,
    sizes: ["L"],
    colours: ["Black"],
    status: "Active",
    catalogStatus: "active",
    description: "Warm winter fleece hoodie",
    image: "",
    emoji: "🧥",
    ...winterAttr,
    variants: [{ id: "v-w", sku: "MOH-BLK-L", colour: "Black", size: "L", stock: 10, price: 1850 }],
  };
  const tee: Product = {
    id: "p-summer",
    name: "Airy Cotton Summer Tee",
    category: "T-Shirts",
    price: 790,
    stock: 15,
    sizes: ["M"],
    colours: ["White"],
    status: "Active",
    catalogStatus: "active",
    description: "Light breathable summer cotton t-shirt",
    image: "",
    emoji: "👕",
    ...summerAttr,
    variants: [{ id: "v-s", sku: "ACST-WHT-M", colour: "White", size: "M", stock: 15, price: 790 }],
  };

  // Rules fallback must classify both "shit kal" and "gorom kal" as product_advice in Bangla
  const winterRule = classifyWithRules("shit kal er jonno ki ache?", [], [hoodie, tee]);
  assert.equal(winterRule.intent, "product_advice");
  assert.equal(winterRule.language, "bn");

  const summerRule = classifyWithRules("gorom kal er jonno ki bhalo hobe?", [], [hoodie, tee]);
  assert.equal(summerRule.intent, "product_advice");
  assert.equal(summerRule.language, "bn");

  // Full support pipeline recommends ONLY the winter hoodie for "shit kal" and ONLY the summer tee for "gorom kal"
  const winterResult = await runSupportPipeline(
    { message: "shit kal er jonno ki kapor ache?" },
    {
      llmEnabled: () => false,
      isDemoMode: () => true,
      loadShopData: async () => ({ products: [hoodie, tee], policies: [], orders: [] }),
      searchSemanticProducts: async () => [],
    },
  );
  assert.match(winterResult.reply, /Midnight Oversized Hoodie/);
  assert.equal(winterResult.reply.includes("Airy Cotton Summer Tee"), false);

  const summerResult = await runSupportPipeline(
    { message: "gorom kal er jonno kon jama bhalo hobe?" },
    {
      llmEnabled: () => false,
      isDemoMode: () => true,
      loadShopData: async () => ({ products: [hoodie, tee], policies: [], orders: [] }),
      searchSemanticProducts: async () => [],
    },
  );
  assert.match(summerResult.reply, /Airy Cotton Summer Tee/);
  assert.equal(summerResult.reply.includes("Midnight Oversized Hoodie"), false);
});
