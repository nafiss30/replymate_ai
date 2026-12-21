import { NextResponse } from "next/server";
import { HttpError, readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { loginInputSchema } from "@/lib/auth/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const { email, password } = loginInputSchema.parse(await readJson(request));
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      const msg = error?.message?.toLowerCase() ?? "";
      if (msg.includes("email not confirmed")) {
        throw new HttpError(403, "Please verify your email address before signing in. Check your inbox for the confirmation link.");
      }
      throw new HttpError(401, "Invalid email or password");
    }

    return NextResponse.json(
      {
        owner: {
          id: data.user.id,
          email: data.user.email,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
