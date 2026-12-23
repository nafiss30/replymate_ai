import "server-only";

import { cache } from "react";
import { HttpError } from "@/lib/api/route-helpers";
import type { SupabaseRpcTableClient } from "@/lib/data/orders-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { decodeDemoSession, DEMO_SESSION_COOKIE } from "@/lib/auth/demo-session";
import { isDemoLoginAllowed } from "@/lib/auth/validation";

export interface AuthenticatedOwnerContext {
  supabase: SupabaseRpcTableClient;
  isDemo?: boolean;
  user: {
    id: string;
    email: string;
  };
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
const OWNER_WORKSPACE_CACHE_TTL_MS = 120_000;

interface CachedWorkspace {
  owner: AuthenticatedOwnerContext["owner"];
  shop: AuthenticatedOwnerContext["shop"];
  expiresAt: number;
}

const globalForWorkspaceCache = globalThis as typeof globalThis & {
  __replyMateWorkspaceCache?: Map<string, CachedWorkspace>;
};
const workspaceCache = (globalForWorkspaceCache.__replyMateWorkspaceCache ??= new Map());

function getCachedWorkspace(userId: string): CachedWorkspace | null {
  const entry = workspaceCache.get(userId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    workspaceCache.delete(userId);
    return null;
  }
  return entry;
}

function setCachedWorkspace(
  userId: string,
  owner: AuthenticatedOwnerContext["owner"],
  shop: AuthenticatedOwnerContext["shop"],
): void {
  // Bound memory in long-lived server processes.
  if (workspaceCache.size > 500) {
    workspaceCache.clear();
  }
  workspaceCache.set(userId, {
    owner,
    shop,
    expiresAt: Date.now() + OWNER_WORKSPACE_CACHE_TTL_MS,
  });
}

async function loadAuthenticatedOwner(): Promise<AuthenticatedOwnerContext> {
  if (isDemoLoginAllowed()) {
    const owner = decodeDemoSession((await cookies()).get(DEMO_SESSION_COOKIE)?.value);
    if (!owner) throw new HttpError(401, "Authentication required");
    return {
      supabase: null as unknown as SupabaseRpcTableClient,
      isDemo: true,
      user: { id: owner.id, email: owner.email },
      owner: {
        id: owner.id,
        email: owner.email,
        name: owner.ownerName,
        initials: initialsFrom(owner.ownerName),
        phone: owner.phone || null,
      },
      shop: {
        id: "00000000-0000-4000-8000-000000000001",
        name: owner.shopName,
        slug: owner.shopName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "demo-shop",
        phone: owner.phone || null,
      },
    };
  }
  const supabase = await createServerSupabaseClient();

  // Prefer fast cryptographic JWT verification via getClaims() to avoid an extra
  // Auth HTTP roundtrip on every page/API request; fall back to getUser() if needed.
  let userId: string | null = null;
  let userEmail: string | null = null;
  let meta: Record<string, unknown> = {};

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as Record<string, unknown> | undefined;
  if (!claimsError && typeof claims?.sub === "string" && typeof claims?.email === "string" && claims.email) {
    userId = claims.sub;
    userEmail = claims.email;
    if (claims.user_metadata && typeof claims.user_metadata === "object") {
      meta = claims.user_metadata as Record<string, unknown>;
    }
  } else {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user || !user.email) {
      throw new HttpError(401, "Authentication required");
    }
    userId = user.id;
    userEmail = user.email;
    meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  }

  // Fast path: reuse verified owner/shop metadata on warm server instances.
  // Every business DB query still runs through this request's RLS-enforced supabase client.
  const cached = getCachedWorkspace(userId);
  if (cached && cached.owner.email === userEmail) {
    return {
      supabase: supabase as unknown as SupabaseRpcTableClient,
      user: { id: userId, email: userEmail },
      owner: cached.owner,
      shop: cached.shop,
    };
  }

  const fallbackName =
    (typeof meta.owner_name === "string" && meta.owner_name.trim())
    || userEmail.split("@")[0]
    || "Shop Owner";
  const fallbackShopName =
    (typeof meta.shop_name === "string" && meta.shop_name.trim())
    || `${fallbackName} Shop`;
  const fallbackPhone = typeof meta.phone === "string" && meta.phone.trim() ? meta.phone.trim() : null;

  // Fetch shop and owner profile in parallel to eliminate a sequential network roundtrip.
  const [shopResult, profileResult] = await Promise.all([
    supabase
      .from("shops")
      .select("id, name, slug, phone")
      .eq("owner_id", userId)
      .maybeSingle<{ id: string; name: string; slug: string; phone: string | null }>(),
    supabase
      .from("owner_profiles")
      .select("full_name, phone")
      .eq("id", userId)
      .maybeSingle<{ full_name: string; phone: string | null }>(),
  ]);

  let { data: shop, error: shopError } = shopResult;
  const profile = profileResult.data;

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
      .eq("owner_id", userId)
      .maybeSingle<{ id: string; name: string; slug: string; phone: string | null }>();
    shop = reloaded.data;
    shopError = reloaded.error;
    if (shopError || !shop) {
      throw new HttpError(503, "Shop workspace could not be initialized for your account.");
    }
  }

  const ownerName = profile?.full_name?.trim() || fallbackName;
  const ownerInfo: AuthenticatedOwnerContext["owner"] = {
    id: userId,
    email: userEmail,
    name: ownerName,
    initials: initialsFrom(ownerName),
    phone: profile?.phone ?? fallbackPhone,
  };
  const shopInfo: AuthenticatedOwnerContext["shop"] = {
    id: shop.id,
    name: shop.name,
    slug: shop.slug,
    phone: shop.phone,
  };

  setCachedWorkspace(userId, ownerInfo, shopInfo);

  return {
    supabase: supabase as unknown as SupabaseRpcTableClient,
    user: {
      id: userId,
      email: userEmail,
    },
    owner: ownerInfo,
    shop: shopInfo,
  };
}

/**
 * Memoized per-request so DashboardLayout and nested Server Components share a
 * single Supabase auth + shop lookup instead of repeating remote roundtrips.
 */
export const requireAuthenticatedOwner = cache(loadAuthenticatedOwner);
