export type SupabaseConfigKind =
  | "missing_url"
  | "malformed_url"
  | "missing_publishable_key"
  | "missing_secret_key"
  | "invalid_demo_shop_id"
  | "demo_disabled_in_production";

export class SupabaseConfigError extends Error {
  constructor(public readonly kind: SupabaseConfigKind, message: string) {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

export function isProductionEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "production" || (env.NODE_ENV === "production" && env.VERCEL_ENV !== "preview");
}

/** Demo/development fallback is strictly forbidden in Production. */
export function isDemoFallbackAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isProductionEnvironment(env)) return false;
  if (env.VERCEL_ENV === "preview") return false;
  return env.NEXT_PUBLIC_DEMO_MODE !== "false";
}

export function validateSupabaseUrl(value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new SupabaseConfigError("missing_url", "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL to the deployment environment.");
  }
  if (value !== value.trim()) {
    throw new SupabaseConfigError("malformed_url", "Supabase configuration is invalid. NEXT_PUBLIC_SUPABASE_URL must not have surrounding spaces.");
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || !parsed.hostname) throw new Error("invalid Supabase URL");
  } catch {
    throw new SupabaseConfigError("malformed_url", "Supabase configuration is invalid. NEXT_PUBLIC_SUPABASE_URL must be a complete https:// URL.");
  }
  return value;
}

export function validateSupabasePublishableKey(value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new SupabaseConfigError("missing_publishable_key", "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the deployment environment.");
  }
  return value;
}

export function validateSupabaseSecretKey(value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new SupabaseConfigError("missing_secret_key", "Supabase server access is not configured. Add SUPABASE_SECRET_KEY to the server environment.");
  }
  return value;
}

export function validateDemoShopId(value: string | undefined, env: NodeJS.ProcessEnv = process.env): string {
  if (isProductionEnvironment(env)) {
    throw new SupabaseConfigError("demo_disabled_in_production", "DEMO_SHOP_ID access is disabled in Production.");
  }
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new SupabaseConfigError("invalid_demo_shop_id", "DEMO_SHOP_ID must be a valid Supabase shop UUID.");
  }
  return value;
}
