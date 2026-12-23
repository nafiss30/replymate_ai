import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/config";

/**
 * User-scoped server Supabase client backed by HTTP cookies.
 * Uses only NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and enforces Row Level Security (RLS).
 * Never reads or exposes any server-only admin secret key.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where mutating response cookies is disallowed;
          // proxy.ts refreshes session cookies on incoming requests.
        }
      },
    },
  });
}
