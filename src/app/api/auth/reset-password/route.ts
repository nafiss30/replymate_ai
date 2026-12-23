import { NextResponse } from "next/server";
import { HttpError, readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { resetPasswordInputSchema } from "@/lib/auth/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const { password } = resetPasswordInputSchema.parse(await readJson(request));
    const supabase = await createServerSupabaseClient();

    const {
      data: { user },
      error: sessionError,
    } = await supabase.auth.getUser();

    if (sessionError || !user) {
      throw new HttpError(401, "Your password reset link has expired or is invalid. Request a new reset link.");
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      throw new HttpError(400, error.message || "Could not update password.");
    }

    return NextResponse.json(
      { ok: true, message: "Password updated successfully." },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
