import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseSecretKey, supabaseUrl } from "@/lib/supabase/config";

/** Temporary pre-auth demo client. Keep this secret-key module in server-only code paths. */
export function createDemoAdminSupabaseClient() {
  return createClient(supabaseUrl(), supabaseSecretKey(), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
