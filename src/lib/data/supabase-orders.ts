import "server-only";

import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";
import { demoShopId } from "@/lib/supabase/config";
import { createOrderRepository, type SupabaseRpcTableClient } from "@/lib/data/orders-service";

/** Server-only factory bound to the validated DEMO_SHOP_ID and secret-key Supabase client. */
export function getSupabaseOrderRepository() {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseRpcTableClient;
  return createOrderRepository(client, demoShopId());
}
