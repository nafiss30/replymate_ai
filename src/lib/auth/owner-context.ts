import "server-only";

import type { User } from "@supabase/supabase-js";
import { HttpError } from "@/lib/api/route-helpers";
import type { SupabaseRpcTableClient } from "@/lib/data/orders-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface AuthenticatedOwnerContext {
  supabase: SupabaseRpcTableClient;
  user: User;
  owner: {
    id: string;
    email: string;
    name: string;
    initials: string;
    phone: string | null;
  };
  shop: {
    id: string;
    name: string;
    slug: string;
    phone: string | null;
  };
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "OW";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Resolves the authenticated Supabase user and their owned shop strictly via
 * the user-scoped RLS Supabase client (never using server admin secret keys or browser shop_id).
 */
export async function requireAuthenticatedOwner(): Promise<AuthenticatedOwnerContext> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    throw new HttpError(401, "Authentication required");
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fallbackName =
    (typeof meta.owner_name === "string" && meta.owner_name.trim())
    || user.email.split("@")[0]
    || "Shop Owner";
  const fallbackShopName =
    (typeof meta.shop_name === "string" && meta.shop_name.trim())
    || `${fallbackName} Shop`;
  const fallbackPhone = typeof meta.phone === "string" && meta.phone.trim() ? meta.phone.trim() : null;

  let { data: shop, error: shopError } = await supabase
    .from("shops")
    .select("id, name, slug, phone")
    .eq("owner_id", user.id)
    .maybeSingle<{ id: string; name: string; slug: string; phone: string | null }>();

  if (shopError) {
    if (shopError.code === "42501" || shopError.code === "42P01") {
      console.error("[auth] RLS or grants missing for shops", { code: shopError.code });
      throw new HttpError(503, "Database migration 0005_supabase_auth_rls_and_grants.sql must be applied in Supabase SQL Editor.");
    }
    console.error("[auth] shop lookup failed", { code: shopError.code || "unknown" });
    throw new HttpError(503, "Could not load your shop workspace.");
  }

  if (!shop) {
    const { error: provisionError } = await supabase.rpc("ensure_owner_workspace", {
      p_full_name: fallbackName,
      p_shop_name: fallbackShopName,
      p_phone: fallbackPhone,
    });
    if (provisionError) {
      console.error("[auth] workspace provisioning failed", { code: provisionError.code || "unknown" });
      throw new HttpError(503, "Database migration 0005_supabase_auth_rls_and_grants.sql must be applied in Supabase SQL Editor.");
    }
    const reloaded = await supabase
      .from("shops")
      .select("id, name, slug, phone")
      .eq("owner_id", user.id)
      .maybeSingle<{ id: string; name: string; slug: string; phone: string | null }>();
    shop = reloaded.data;
    shopError = reloaded.error;
    if (shopError || !shop) {
      throw new HttpError(503, "Shop workspace could not be initialized for your account.");
    }
  }

  const { data: profile } = await supabase
    .from("owner_profiles")
    .select("full_name, phone")
    .eq("id", user.id)
    .maybeSingle<{ full_name: string; phone: string | null }>();

  const ownerName = profile?.full_name?.trim() || fallbackName;

  return {
    supabase: supabase as unknown as SupabaseRpcTableClient,
    user,
    owner: {
      id: user.id,
      email: user.email,
      name: ownerName,
      initials: initialsFrom(ownerName),
      phone: profile?.phone ?? fallbackPhone,
    },
    shop: {
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      phone: shop.phone,
    },
  };
}
