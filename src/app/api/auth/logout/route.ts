import { NextResponse } from "next/server";
import { withErrorHandling } from "@/lib/api/route-helpers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isDemoLoginAllowed } from "@/lib/auth/validation";

export async function POST() {
  return withErrorHandling(async () => {
    if (isDemoLoginAllowed()) {
      const response = NextResponse.json({ signedOut: true });
      response.cookies.delete("replymate_demo_session");
      return response;
    }
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
    return NextResponse.json({ signedOut: true }, { headers: { "Cache-Control": "no-store" } });
  });
}
