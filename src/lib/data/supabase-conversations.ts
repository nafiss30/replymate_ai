import "server-only";

import type { AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import { createConversationRepository } from "@/lib/data/conversations-service";

/** User-scoped RLS conversation repository for authenticated owner requests. Never uses SUPABASE_SECRET_KEY. */
export function getUserConversationRepository(ctx: Pick<AuthenticatedOwnerContext, "supabase" | "shop">) {
  return createConversationRepository(ctx.supabase, ctx.shop.id);
}
