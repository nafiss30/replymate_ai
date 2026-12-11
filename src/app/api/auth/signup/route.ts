import { NextResponse } from "next/server";
import { createSessionToken, registerOwner, SESSION_COOKIE } from "@/lib/auth";
import { readJson, withErrorHandling } from "@/lib/api/route-helpers";

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const owner = await registerOwner(await readJson(request));
    const response = NextResponse.json({ owner }, { status: 201 });
    response.cookies.set(SESSION_COOKIE, createSessionToken(owner.email), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  });
}
