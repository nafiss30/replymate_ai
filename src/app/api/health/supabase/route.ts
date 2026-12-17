import { withOwner } from "@/lib/api/owner-route";
import { demoShopId } from "@/lib/supabase/config";
import { createDemoAdminSupabaseClient } from "@/lib/supabase/admin";

/** Owner-protected connectivity check. It intentionally returns no Supabase row or secret. */
export async function GET(request: Request) {
  return withOwner(request, async () => {
    const client = createDemoAdminSupabaseClient();
    const shopId = demoShopId();
    const { error } = await client.from("shops").select("id").eq("id", shopId).limit(1);
    if (error) {
      console.error("[supabase] health query failed", { errorType: "SupabaseQueryError", code: error.code || "unknown" });
      return Response.json({ ok: false, message: "Supabase is reachable but the schema query failed. Run the migration and check the project configuration." }, { status: 503 });
    }
    return Response.json({ ok: true, service: "supabase", demoShopConfigured: true }, { headers: { "Cache-Control": "no-store" } });
  });
}
