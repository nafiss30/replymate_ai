import { NextResponse } from "next/server";
import { HttpError, readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { isDemoLoginAllowed, resolveAppOrigin, signupInputSchema } from "@/lib/auth/validation";
import { demoCookieOptions, encodeDemoSession } from "@/lib/auth/demo-session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const fields = signupInputSchema.parse(await readJson(request));
    if (isDemoLoginAllowed()) {
      const response = NextResponse.json({
        owner: { id: "demo-owner", email: fields.email, name: fields.ownerName },
        requiresEmailVerification: false,
        message: "Demo owner account created locally.",
      }, { status: 201, headers: { "Cache-Control": "no-store" } });
      response.cookies.set("replymate_demo_session", encodeDemoSession({
        id: "demo-owner",
        email: fields.email,
        ownerName: fields.ownerName,
        shopName: fields.shopName,
        phone: fields.phone,
      }), demoCookieOptions());
      return response;
    }
    const supabase = await createServerSupabaseClient();
    const emailRedirectTo = `${resolveAppOrigin(request.url)}/auth/callback?next=/dashboard`;

    const { data, error } = await supabase.auth.signUp({
      email: fields.email,
      password: fields.password,
      options: {
        emailRedirectTo,
        data: {
          owner_name: fields.ownerName,
          shop_name: fields.shopName,
          phone: fields.phone,
        },
      },
    });

    if (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes("already registered") || lower.includes("already exists")) {
        throw new HttpError(409, "An account with this email already exists.");
      }
      if (lower.includes("rate limit") || error.status === 429) {
        throw new HttpError(429, "Too many signup attempts. Please wait a moment and try again.");
      }
      throw new HttpError(400, error.message || "Account creation failed.");
    }

    // Supabase returns a user with empty identities when email enumeration protection catches an existing email.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new HttpError(409, "An account with this email already exists.");
    }

    if (!data.user) {
      throw new HttpError(400, "Account creation could not be completed.");
    }

    const requiresEmailVerification = !data.session;

    if (data.session) {
      // Ensure owner profile + shop exist immediately if email verification is disabled.
      await supabase.rpc("ensure_owner_workspace", {
        p_full_name: fields.ownerName,
        p_shop_name: fields.shopName,
        p_phone: fields.phone,
      });
    }

    return NextResponse.json(
      {
        owner: {
          id: data.user.id,
          email: data.user.email,
          name: fields.ownerName,
        },
        requiresEmailVerification,
        message: requiresEmailVerification
          ? "Account created! Please check your email and click the verification link before signing in."
          : "Account and shop workspace created.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  });
}
