import { createHmac, timingSafeEqual } from "node:crypto";

export const DEMO_SESSION_COOKIE = "replymate_demo_session";
const DEMO_SESSION_SECRET = "replymate-local-demo-only-secret";

export interface DemoOwner {
  id: string;
  email: string;
  ownerName: string;
  shopName: string;
  phone: string;
}

function sign(value: string): string {
  return createHmac("sha256", process.env.DEMO_AUTH_SECRET || DEMO_SESSION_SECRET).update(value).digest("base64url");
}

export function encodeDemoSession(owner: DemoOwner): string {
  const payload = Buffer.from(JSON.stringify(owner), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeDemoSession(value: string | undefined): DemoOwner | null {
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const owner = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as DemoOwner;
    return owner.id && owner.email && owner.ownerName && owner.shopName ? owner : null;
  } catch {
    return null;
  }
}

export function demoCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  };
}
