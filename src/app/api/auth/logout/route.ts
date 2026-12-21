import { NextResponse } from "next/server";
import { withErrorHandling } from "@/lib/api/route-helpers";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST() {
  return withErrorHandling(async () => {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
    return NextResponse.json({ signedOut: true }, { headers: { "Cache-Control": "no-store" } });
  });
}
