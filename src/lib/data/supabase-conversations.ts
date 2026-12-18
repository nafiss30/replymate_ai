import "server-only";

import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";
import { demoShopId } from "@/lib/supabase/config";
import { createConversationRepository } from "@/lib/data/conversations-service";
import type { SupabaseTableClient } from "@/lib/data/products-service";

/** Server-only factory bound to the validated DEMO_SHOP_ID and secret-key Supabase client. */
export function getSupabaseConversationRepository() {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseTableClient;
  return createConversationRepository(client, demoShopId());
}
