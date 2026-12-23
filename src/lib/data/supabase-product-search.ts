import "server-only";

import type { AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import type { SupabaseRpcTableClient } from "@/lib/data/orders-service";
import { createProductSearchRepository } from "@/lib/data/product-search-service";
import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";

/** User-scoped RLS product search repository for authenticated owner requests. */
export function getUserProductSearchRepository(ctx: Pick<AuthenticatedOwnerContext, "supabase" | "shop">) {
  return createProductSearchRepository(ctx.supabase, ctx.shop.id);
}

/** Controlled server-only repository for CLI re-indexing scripts (never imported by browser code). */
export function getAdminProductSearchRepository(shopId: string) {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseRpcTableClient;
  return createProductSearchRepository(client, shopId);
}
