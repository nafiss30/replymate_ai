import { z } from "zod";
import { isDemoFallbackAllowed, isProductionEnvironment } from "@/lib/supabase/validation";

export const loginInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").transform(v => v.toLowerCase()),
  password: z.string().min(6, "Password must be at least 6 characters").max(200),
});

export const signupInputSchema = z.object({
  ownerName: z.string().trim().min(2, "Owner name must be at least 2 characters").max(120),
  shopName: z.string().trim().min(2, "Shop name must be at least 2 characters").max(120),
  email: z.string().trim().email("Enter a valid email address").transform(v => v.toLowerCase()),
  phone: z.string().trim().min(7, "Enter a valid phone number").max(40),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

export const forgotPasswordInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").transform(v => v.toLowerCase()),
});

export const resetPasswordInputSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters").max(200),
    confirmPassword: z.string().min(8, "Confirm your password").max(200),
  })
  .refine(values => values.password === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/** Prevents open-redirect attacks on ?next= parameters after login/callback. */
export function sanitizeRedirectPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next) return fallback;
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed;
}

/** Resolves the public origin for Supabase email confirmation and password reset links. */
export function resolveAppOrigin(requestUrl: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.VERCEL_ENV !== "preview") {
    const configured = env.APP_URL?.trim();
    if (configured) {
      try {
        return new URL(configured).origin;
      } catch {
        // Fall back to request origin when APP_URL is malformed.
      }
    }
  }
  return new URL(requestUrl).origin;
}

/** Production NEVER allows demo login or DEMO_SHOP_ID bypasses. */
export function isDemoLoginAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isProductionEnvironment(env)) return false;
  return isDemoFallbackAllowed(env)
    && !env.NEXT_PUBLIC_SUPABASE_URL
    && !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
}
