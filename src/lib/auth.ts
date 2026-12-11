import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongodb";
import { HttpError } from "@/lib/api/route-helpers";
import { UserModel } from "@/models/user";

export const SESSION_COOKIE = "replymate_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const scrypt = promisify(scryptCallback);

const loginSchema = z.object({ email: z.email().transform(value => value.toLowerCase()), password: z.string().min(6).max(200) });
export const signupSchema = z.object({
  ownerName: z.string().trim().min(2),
  shopName: z.string().trim().min(2),
  email: z.email().transform(value => value.toLowerCase()),
  phone: z.string().trim().min(10),
  password: z.string().min(8).max(200),
});

type SessionPayload = { email: string; role: "owner"; exp: number };

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NEXT_PUBLIC_DEMO_MODE !== "false") return "replymate-demo-auth-secret-not-for-production";
  throw new HttpError(503, "AUTH_SECRET is not configured");
}

const sessionSignature = (payload: string) => createHmac("sha256", authSecret()).update(payload).digest("base64url");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64) as Buffer;
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, saltText, keyText, extra] = stored.split("$");
  if (algorithm !== "scrypt" || !saltText || !keyText || extra) return false;
  const salt = Buffer.from(saltText, "base64url");
  const expected = Buffer.from(keyText, "base64url");
  const actual = await scrypt(password, salt, expected.length) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createSessionToken(email: string): string {
  const payload: SessionPayload = { email, role: "owner", exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sessionSignature(encoded)}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = Buffer.from(sessionSignature(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SessionPayload;
    return value.role === "owner" && value.exp > Math.floor(Date.now() / 1000) && z.email().safeParse(value.email).success ? value : null;
  } catch {
    return null;
  }
}

function cookieValue(request: Request, name: string): string | null {
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  for (const cookie of cookies) {
    const [key, ...parts] = cookie.trim().split("=");
    if (key === name) return decodeURIComponent(parts.join("="));
  }
  return null;
}

export function requireOwner(request: Request): SessionPayload {
  const session = verifySessionToken(cookieValue(request, SESSION_COOKIE));
  if (!session) throw new HttpError(401, "Authentication required");
  return session;
}

export async function authenticateOwner(input: unknown): Promise<{ email: string }> {
  const { email, password } = loginSchema.parse(input);
  const configuredEmail = process.env.OWNER_EMAIL?.toLowerCase();
  const configuredHash = process.env.OWNER_PASSWORD_HASH;
  if (configuredEmail && configuredHash && email === configuredEmail && await verifyPassword(password, configuredHash)) return { email };

  // Safe local fallback. It is disabled automatically when demo mode is off.
  if (process.env.NEXT_PUBLIC_DEMO_MODE !== "false" && email === "owner@replymate.demo" && password === "demo123") return { email };

  if (process.env.MONGODB_URI) {
    await connectToDatabase();
    const user = await UserModel.findOne({ email }).select("+passwordHash").lean<{ email: string; passwordHash: string }>();
    if (user && await verifyPassword(password, user.passwordHash)) return { email: user.email };
  }
  throw new HttpError(401, "Invalid email or password");
}

export async function registerOwner(input: unknown): Promise<{ id: string; email: string; name: string }> {
  const fields = signupSchema.parse(input);
  await connectToDatabase();
  if (await UserModel.exists({ email: fields.email })) throw new HttpError(409, "An account with this email already exists");
  const user = await UserModel.create({
    name: fields.ownerName,
    shopName: fields.shopName,
    email: fields.email,
    phone: fields.phone,
    passwordHash: await hashPassword(fields.password),
  });
  return { id: user._id.toString(), email: user.email, name: user.name };
}
