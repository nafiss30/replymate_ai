import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decodeDemoSession, DEMO_SESSION_COOKIE } from "@/lib/auth/demo-session";
import { isDemoLoginAllowed } from "@/lib/auth/validation";

function isPublicApiPath(path: string): boolean {
  return (
    path.startsWith("/api/auth/")
    || path === "/api/health"
    || path === "/api/integrations/messenger/webhook"
    || (path.startsWith("/api/checkout-links/") && path !== "/api/checkout-links/")
  );
}

/**
 * Refreshes the Supabase Auth session via SSR cookies and enforces authentication
 * on protected dashboard pages and owner API routes.
 */
export async function updateSupabaseSession(request: NextRequest): Promise<NextResponse> {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/") && isPublicApiPath(path)) {
    return NextResponse.next({ request });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    if (isDemoLoginAllowed() && decodeDemoSession(request.cookies.get(DEMO_SESSION_COOKIE)?.value)) {
      return NextResponse.next({ request });
    }
    if (path.startsWith("/api/")) {
      return NextResponse.json({ message: "Supabase Auth is not configured." }, { status: 503 });
    }
    const login = new URL("/login", request.url);
    login.searchParams.set("next", path);
    return NextResponse.redirect(login);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Verify JWT claims cryptographically via Supabase SSR (fast local JWKS check + automatic token refresh).
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ message: "Authentication required" }, { status: 401 });
    }
    const login = new URL("/login", request.url);
    login.searchParams.set("next", path);
    return NextResponse.redirect(login);
  }

  return response;
}
