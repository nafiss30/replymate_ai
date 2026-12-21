import "server-only";

import type { AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";
import { demoShopId } from "@/lib/supabase/config";
import { createPolicyRepository } from "@/lib/data/policies-service";
import type { SupabaseTableClient } from "@/lib/data/products-service";

/** User-scoped RLS policy repository for authenticated owner requests. Never uses SUPABASE_SECRET_KEY. */
export function getUserPolicyRepository(ctx: Pick<AuthenticatedOwnerContext, "supabase" | "shop">) {
  return createPolicyRepository(ctx.supabase, ctx.shop.id);
}

/** Non-production CLI helper (e.g. scripts/check-gemini.ts). Blocked automatically in Production. */
export function getDemoAdminPolicyRepository() {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseTableClient;
  return createPolicyRepository(client, demoShopId());
}
