import "server-only";
import {
  validateDemoShopId,
  validateServiceRoleKey,
  validateSupabaseAnonKey,
  validateSupabaseUrl,
} from "@/lib/supabase/validation";

export { SupabaseConfigError } from "@/lib/supabase/validation";

export function supabaseUrl(): string {
  return validateSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function supabaseAnonKey(): string {
  return validateSupabaseAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function supabaseServiceRoleKey(): string {
  return validateServiceRoleKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function demoShopId(): string {
  return validateDemoShopId(process.env.DEMO_SHOP_ID);
}
