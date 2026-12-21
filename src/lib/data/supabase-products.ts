import "server-only";

import type { AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";
import { demoShopId } from "@/lib/supabase/config";
import { createProductRepository, type SupabaseTableClient } from "@/lib/data/products-service";

/** User-scoped RLS product repository for authenticated owner requests. Never uses SUPABASE_SECRET_KEY. */
export function getUserProductRepository(ctx: Pick<AuthenticatedOwnerContext, "supabase" | "shop">) {
  return createProductRepository(ctx.supabase, ctx.shop.id);
}

/** Non-production CLI helper (e.g. scripts/check-gemini.ts). Blocked automatically in Production. */
export function getDemoAdminProductRepository() {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseTableClient;
  return createProductRepository(client, demoShopId());
}
