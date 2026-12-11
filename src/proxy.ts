import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const publicApi = path.startsWith("/api/auth/")
    || path === "/api/health"
    || path === "/api/integrations/messenger/webhook"
    || path.startsWith("/api/payments/sslcommerz/")
    || (path.startsWith("/api/checkout-links/") && path !== "/api/checkout-links/");
  if (path.startsWith("/api/") && publicApi) return NextResponse.next();
  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ message: "Authentication required" }, { status: 401 });
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/dashboard/:path*", "/inbox/:path*", "/simulator/:path*", "/products/:path*", "/policies/:path*",
    "/orders/:path*", "/cart/:path*", "/analytics/:path*", "/weather/:path*", "/settings/:path*", "/payments/:path*",
    "/api/:path*",
  ],
};
