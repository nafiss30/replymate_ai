export type SupabaseConfigKind =
  | "missing_url"
  | "malformed_url"
  | "missing_publishable_key"
  | "missing_secret_key"
  | "invalid_demo_shop_id";

export class SupabaseConfigError extends Error {
  constructor(public readonly kind: SupabaseConfigKind, message: string) {
    super(message);
    this.name = "SupabaseConfigError";
  }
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

export function validateDemoShopId(value: string | undefined): string {
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new SupabaseConfigError("invalid_demo_shop_id", "DEMO_SHOP_ID must be a valid Supabase shop UUID.");
  }
  return value;
}
