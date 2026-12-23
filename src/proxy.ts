import type { NextRequest } from "next/server";
import { updateSupabaseSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return updateSupabaseSession(request);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/inbox/:path*",
    "/simulator/:path*",
    "/products/:path*",
    "/policies/:path*",
    "/orders/:path*",
    "/cart/:path*",
    "/analytics/:path*",
    "/weather/:path*",
    "/settings/:path*",
    "/payments/:path*",
    "/api/:path*",
  ],
};
