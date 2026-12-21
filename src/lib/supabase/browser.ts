"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser-safe Supabase client using only NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
 * Never imports or accesses any server-only secret key.
 */
export function createBrowserSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase browser configuration is missing.");
  }
  return createBrowserClient(url, key);
}
