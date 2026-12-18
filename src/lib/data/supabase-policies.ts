import "server-only";

import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";
import { demoShopId } from "@/lib/supabase/config";
import { createPolicyRepository } from "@/lib/data/policies-service";
import type { SupabaseTableClient } from "@/lib/data/products-service";

/** Server-only factory bound to the validated DEMO_SHOP_ID and secret-key Supabase client. */
export function getSupabasePolicyRepository() {
  const client = createDemoAdminSupabaseClient() as unknown as SupabaseTableClient;
  return createPolicyRepository(client, demoShopId());
}
