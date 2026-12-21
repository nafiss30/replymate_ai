import "server-only";

import type { AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import { createOrderRepository, type SupabaseRpcTableClient } from "@/lib/data/orders-service";
import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";

/** User-scoped RLS order repository for authenticated owner requests. Never uses SUPABASE_SECRET_KEY. */
export function getUserOrderRepository(ctx: Pick<AuthenticatedOwnerContext, "supabase" | "shop">) {
  return createOrderRepository(ctx.supabase, ctx.shop.id);
}

/**
 * Minimal server-only admin repository used strictly for public customer checkout link confirmation
 * where shopId comes exclusively from an HMAC-SHA256 verified server token (never browser input).
 */
export function getVerifiedCheckoutOrderRepository(signedShopId: string) {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseRpcTableClient;
  return createOrderRepository(client, signedShopId);
}
