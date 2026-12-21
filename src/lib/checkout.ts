import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { HttpError } from "@/lib/api/route-helpers";
import { isValidUuid } from "@/lib/catalog";
import { calculateOrder, deliveryFeeForZone, orderItemSchema, orderZones, paymentMethods } from "@/lib/operations";
import { isDemoFallbackAllowed } from "@/lib/supabase/validation";
import type { CheckoutSession } from "@/types";

const checkoutRequestSchema = z.object({
  shopId: z.string().trim().refine(isValidUuid, "Invalid shop ID").optional(),
  customer: z.string().trim().min(2),
  phone: z.string().trim().min(7),
  email: z.email().optional(),
  address: z.string().trim().min(5),
  zone: z.enum(orderZones),
  paymentMethod: z.enum(paymentMethods),
  items: z.array(orderItemSchema.extend({ productId: z.string().optional(), variantId: z.string().optional() })).min(1).max(50),
  deliveryCharge: z.number().min(0).optional(),
});

const tokenPayloadSchema = checkoutRequestSchema.extend({
  checkoutId: z.string().uuid(),
  deliveryCharge: z.number().min(0),
  expiresAt: z.string().datetime(),
});
const encoder = new TextEncoder();

function signingSecret(): string {
  const secret = process.env.CHECKOUT_SIGNING_SECRET?.trim();
  if (secret) return secret;
  if (isDemoFallbackAllowed()) return "replymate-demo-signing-key-not-for-production";
  throw new HttpError(503, "CHECKOUT_SIGNING_SECRET is not configured");
}

const sign = (payload: string) => createHmac("sha256", signingSecret()).update(payload).digest("base64url");

export function createCheckoutToken(input: unknown, ttlMinutes = 60): { token: string; session: CheckoutSession } {
  const fields = checkoutRequestSchema.parse(input);
  const deliveryCharge = deliveryFeeForZone(fields.zone);
  const totals = calculateOrder(fields.items, deliveryCharge);
  const session: CheckoutSession = {
    checkoutId: randomUUID(),
    ...fields,
    ...totals,
    expiresAt: new Date(Date.now() + ttlMinutes * 60_000).toISOString(),
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return { token: `${payload}.${sign(payload)}`, session };
}

export function verifyCheckoutToken(token: string): CheckoutSession {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) throw new HttpError(400, "Invalid checkout link");
  const expected = encoder.encode(sign(payload));
  const actual = encoder.encode(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new HttpError(400, "Invalid checkout link");
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid checkout link");
  }
  const fields = tokenPayloadSchema.parse(decoded);
  if (Date.parse(fields.expiresAt) <= Date.now()) throw new HttpError(410, "Checkout link has expired");
  const deliveryCharge = deliveryFeeForZone(fields.zone);
  const totals = calculateOrder(fields.items, deliveryCharge);
  return { ...fields, ...totals };
}
