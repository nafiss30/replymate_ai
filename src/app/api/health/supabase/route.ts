import { withOwner } from "@/lib/api/owner-route";

/** Owner-protected RLS connectivity check. Never uses SUPABASE_SECRET_KEY or returns secrets. */
export async function GET(request: Request) {
  return withOwner(request, async ctx => {
    const { error } = await ctx.supabase.from("shops").select("id").eq("id", ctx.shop.id).maybeSingle();
    if (error) {
      console.error("[supabase] RLS health query failed", { errorType: "SupabaseQueryError", code: error.code || "unknown" });
      return Response.json(
        { ok: false, message: "Supabase is reachable but the RLS query failed. Apply migration 0005_supabase_auth_rls_and_grants.sql." },
        { status: 503 },
      );
    }
    return Response.json(
      { ok: true, service: "supabase", rlsAuthenticated: true, shopConfigured: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
