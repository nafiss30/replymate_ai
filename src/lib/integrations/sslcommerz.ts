import { z } from "zod";
import { HttpError } from "@/lib/api/route-helpers";
import type { Order } from "@/types";

const TIMEOUT_MS = 20_000;

const initiationResponseSchema = z.object({
  status: z.string(),
  failedreason: z.string().optional(),
  sessionkey: z.string().optional(),
  GatewayPageURL: z.string().url().optional(),
});

export const validationResponseSchema = z.object({
  status: z.string(),
  tran_id: z.string(),
  amount: z.coerce.number(),
  currency: z.string(),
  risk_level: z.coerce.number().default(0),
  val_id: z.string().optional(),
  bank_tran_id: z.string().optional(),
}).passthrough();

function credentials() {
  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
  if (!storeId || !storePassword) throw new HttpError(503, "SSLCommerz credentials are not configured");
  return { storeId, storePassword };
}

const origin = () => process.env.SSLCOMMERZ_IS_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";

async function gatewayFetch(url: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new HttpError(502, "Could not connect to SSLCommerz");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new HttpError(502, "SSLCommerz returned an invalid response");
  return body;
}

export async function initiateSslCommerz(order: Order, customerEmail: string, requestUrl: string) {
  const { storeId, storePassword } = credentials();
  const appOrigin = process.env.APP_URL || new URL(requestUrl).origin;
  const transactionId = `${order.id}-${Date.now().toString().slice(-8)}`;
  const callback = (status: "success" | "fail" | "cancel") => new URL(`/api/payments/sslcommerz/callback/${status}`, appOrigin).toString();
  const form = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: order.total.toFixed(2),
    currency: "BDT",
    tran_id: transactionId,
    success_url: callback("success"),
    fail_url: callback("fail"),
    cancel_url: callback("cancel"),
    ipn_url: new URL("/api/payments/sslcommerz/ipn", appOrigin).toString(),
    cus_name: order.customer,
    cus_email: customerEmail,
    cus_add1: order.address,
    cus_city: order.zone,
    cus_country: "Bangladesh",
    cus_phone: order.phone,
    shipping_method: "Courier",
    product_name: order.items.map(item => item.product).join(", ").slice(0, 255),
    product_category: "Clothing",
    product_profile: "general",
    value_a: order.id,
  });
  const parsed = initiationResponseSchema.parse(await gatewayFetch(`${origin()}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  }));
  if (parsed.status !== "SUCCESS" || !parsed.GatewayPageURL || !parsed.sessionkey) {
    throw new HttpError(502, parsed.failedreason || "SSLCommerz could not create a payment session");
  }
  return { transactionId, gatewayUrl: parsed.GatewayPageURL, sessionKey: parsed.sessionkey };
}

export async function validateSslCommerz(validationId: string) {
  const { storeId, storePassword } = credentials();
  const url = new URL(`${origin()}/validator/api/validationserverAPI.php`);
  url.search = new URLSearchParams({ val_id: validationId, store_id: storeId, store_passwd: storePassword, format: "json" }).toString();
  return validationResponseSchema.parse(await gatewayFetch(url.toString()));
}

export function orderIdFromTransaction(transactionId: string): string | null {
  return transactionId.match(/^(RM-\d+)/)?.[1] ?? null;
}
