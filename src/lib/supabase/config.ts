import "server-only";
import {
  validateDemoShopId,
  validateSupabasePublishableKey,
  validateSupabaseSecretKey,
  validateSupabaseUrl,
} from "@/lib/supabase/validation";

export { SupabaseConfigError } from "@/lib/supabase/validation";

export function supabaseUrl(): string {
  return validateSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function supabasePublishableKey(): string {
  return validateSupabasePublishableKey(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export function supabaseSecretKey(): string {
  return validateSupabaseSecretKey(process.env.SUPABASE_SECRET_KEY);
}

/** Legacy non-production helper only. Disabled automatically in Production. */
export function demoShopId(): string {
  return validateDemoShopId(process.env.DEMO_SHOP_ID, process.env);
}
