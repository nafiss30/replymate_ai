import { embeddingModelName, embeddingsConfigured } from "../src/lib/ai/embeddings";
import { isValidUuid } from "../src/lib/catalog";
import { getAdminProductSearchRepository } from "../src/lib/data/supabase-product-search";
import { createDemoAdminSupabaseClient } from "../src/lib/supabase/admin";
import { isProductionEnvironment, validateDemoShopId } from "../src/lib/supabase/validation";

/**
 * Controlled CLI script to re-index product embeddings in Supabase pgvector.
 * Never logs API keys, secret keys, or raw database credentials.
 *
 * Usage:
 *   npm run products:reindex -- --shop-id <shop-uuid>
 *   npm run products:reindex -- --all-shops
 *   npm run products:reindex                 (non-production default: DEMO_SHOP_ID)
 */

interface ShopRow {
  id: string;
  name: string;
  slug: string;
}

function parseArgs(argv: string[]): { shopId?: string; allShops: boolean } {
  let shopId: string | undefined;
  let allShops = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--all-shops") {
      allShops = true;
    } else if (arg === "--shop-id") {
      shopId = argv[i + 1]?.trim();
      i += 1;
    } else if (arg.startsWith("--shop-id=")) {
      shopId = arg.slice("--shop-id=".length).trim();
    }
  }

  return { shopId, allShops };
}

async function resolveTargetShops(args: { shopId?: string; allShops: boolean }): Promise<ShopRow[]> {
  const admin = createDemoAdminSupabaseClient();

  if (args.allShops) {
    const { data, error } = await admin.from("shops").select("id, name, slug").order("created_at", { ascending: true });
    if (error) {
      throw new Error(`Could not list shops (${error.code ?? "unknown"})`);
    }
    return (data as ShopRow[] | null) ?? [];
  }

  let targetShopId = args.shopId;
  if (!targetShopId) {
    if (isProductionEnvironment()) {
      throw new Error("In Production, pass --shop-id <uuid> or --all-shops explicitly.");
    }
    targetShopId = validateDemoShopId(process.env.DEMO_SHOP_ID);
  }

  if (!isValidUuid(targetShopId)) {
    throw new Error("Provided --shop-id is not a valid UUID.");
  }

  const { data, error } = await admin.from("shops").select("id, name, slug").eq("id", targetShopId).maybeSingle();
  if (error) {
    throw new Error(`Could not load shop (${error.code ?? "unknown"})`);
  }
  if (!data) {
    throw new Error(`Shop not found for ID ${targetShopId}`);
  }
  return [data as ShopRow];
}

async function main() {
  if (!embeddingsConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured. Add it to .env.local or the environment before re-indexing.");
  }

  const args = parseArgs(process.argv.slice(2));
  const shops = await resolveTargetShops(args);
  console.log(`[reindex] Embedding model: ${embeddingModelName()}`);
  console.log(`[reindex] Target shops: ${shops.length}`);

  let totalIndexed = 0;
  let totalCleared = 0;
  let totalSkipped = 0;
  let totalFailed = 0;

  for (const shop of shops) {
    const repo = getAdminProductSearchRepository(shop.id);
    const summary = await repo.reindexAllProducts();
    totalIndexed += summary.indexed;
    totalCleared += summary.cleared;
    totalSkipped += summary.skipped;
    totalFailed += summary.failed;
    console.log(
      `[reindex] Shop "${shop.name}" (${shop.slug}): indexed=${summary.indexed}, cleared=${summary.cleared}, skipped=${summary.skipped}, failed=${summary.failed}`,
    );
  }

  console.log(
    `[reindex] Complete: indexed=${totalIndexed}, cleared=${totalCleared}, skipped=${totalSkipped}, failed=${totalFailed}`,
  );
  if (totalFailed > 0) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error("[reindex] Failed:", error instanceof Error ? error.message : "Unexpected error");
  process.exit(1);
});
