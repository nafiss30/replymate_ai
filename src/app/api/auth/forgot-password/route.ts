import { NextResponse } from "next/server";
import { readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { forgotPasswordInputSchema, resolveAppOrigin } from "@/lib/auth/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const { email } = forgotPasswordInputSchema.parse(await readJson(request));
    const supabase = await createServerSupabaseClient();
    const redirectTo = `${resolveAppOrigin(request.url)}/auth/callback?next=/reset-password`;

    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      console.error("[auth] password reset request failed", { status: error.status ?? "unknown" });
    }

    // Always return a generic response so callers cannot enumerate registered emails.
    return NextResponse.json(
      {
        ok: true,
        message: "If an account exists for that email, a password reset link has been sent.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
