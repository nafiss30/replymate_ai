import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { createCheckoutToken, verifyCheckoutToken } from "../src/lib/checkout";
import { calculateOrder } from "../src/lib/operations";
import { verifyMessengerSignature } from "../src/lib/integrations/messenger";
import { detectLanguage } from "../src/lib/support/rules";
import { handleCustomerMessage } from "../src/lib/support/pipeline";
import { SupabaseConfigError, validateDemoShopId, validateSupabasePublishableKey, validateSupabaseSecretKey, validateSupabaseUrl } from "../src/lib/supabase/validation";
import { formatBdDate, formatBdDateTime, formatBdTime } from "../src/lib/utils";

process.env.NEXT_PUBLIC_DEMO_MODE = "true";

test("detects Bangla, English, Roman Bangla, and mixed messages", () => {
  assert.equal(detectLanguage("এই শার্টের দাম কত?"), "bn");
  assert.equal(detectLanguage("What is the price?"), "en");
  assert.equal(detectLanguage("eta dam koto"), "bn");
  assert.equal(detectLanguage("Black hoodie এর দাম কত?"), "mixed");
});

test("calculates order totals on the server", () => {
  assert.deepEqual(calculateOrder([{ product: "Shirt", size: "M", colour: "Black", quantity: 2, price: 1200 }], 80), { subtotal: 2400, deliveryCharge: 80, total: 2480 });
});

test("checkout token verifies authentic payload and rejects tampering", () => {
  const input = { customer: "Nafis", phone: "01700123456", address: "Dhaka", zone: "Inside Dhaka" as const, paymentMethod: "Cash on Delivery" as const, deliveryCharge: 80, items: [{ product: "Shirt", size: "M", colour: "Black", quantity: 1, price: 1200 }] };
  const { token, session } = createCheckoutToken(input);
  assert.equal(verifyCheckoutToken(token).total, 1280);
  assert.equal(verifyCheckoutToken(token).checkoutId, session.checkoutId);
  assert.throws(() => verifyCheckoutToken(`${token.slice(0, -1)}x`), /Invalid checkout link/);
  assert.throws(() => verifyCheckoutToken(createCheckoutToken(input, -1).token), /expired/);
});

test("Meta webhook signature uses the configured app secret", () => {
  process.env.META_APP_SECRET = "test-app-secret";
  const body = JSON.stringify({ object: "page", entry: [] });
  const signature = `sha256=${createHmac("sha256", process.env.META_APP_SECRET).update(body).digest("hex")}`;
  assert.equal(verifyMessengerSignature(body, signature), true);
  assert.equal(verifyMessengerSignature(`${body}x`, signature), false);
});

test("Supabase environment validation enforces URL, keys, and blocks DEMO_SHOP_ID in Production", () => {
  assert.equal(validateSupabaseUrl("https://example.supabase.co"), "https://example.supabase.co");
  assert.equal(validateSupabasePublishableKey("test-publishable-key"), "test-publishable-key");
  assert.equal(validateSupabaseSecretKey("test-secret-key"), "test-secret-key");
  assert.equal(validateDemoShopId("00000000-0000-4000-8000-000000000001", { NODE_ENV: "development" }), "00000000-0000-4000-8000-000000000001");
  assert.throws(
    () => validateDemoShopId("00000000-0000-4000-8000-000000000001", { NODE_ENV: "production", VERCEL_ENV: "production" }),
    error => error instanceof SupabaseConfigError && error.kind === "demo_disabled_in_production",
  );
  assert.throws(() => validateSupabaseUrl("postgres://example"), error => error instanceof SupabaseConfigError && error.kind === "malformed_url");
  assert.throws(() => validateSupabasePublishableKey(undefined), error => error instanceof SupabaseConfigError && error.kind === "missing_publishable_key");
  assert.throws(() => validateSupabaseSecretKey(undefined), error => error instanceof SupabaseConfigError && error.kind === "missing_secret_key");
  assert.throws(() => validateDemoShopId("not-a-uuid", { NODE_ENV: "development" }), error => error instanceof SupabaseConfigError && error.kind === "invalid_demo_shop_id");
});

test("Supabase admin client is marked server-only and never uses a public secret key name", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/lib/supabase/admin.ts", import.meta.url), "utf8");
  assert.match(source, /import ["']server-only["']/);
  assert.doesNotMatch(source, /NEXT_PUBLIC_SUPABASE_SECRET_KEY/);
});

test("missing Gemini key uses rules and still holds payment and complaint messages", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    for (const message of ["I paid with bKash, did you receive it?", "I have a complaint about bad service"]) {
      const result = await handleCustomerMessage({ message });
      assert.equal(result.engine, "rules");
      assert.equal(result.decision, "needs_approval");
    }
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("Gemini request failure falls back to rules without crashing", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-key-not-real";
  globalThis.fetch = async () => { throw new Error("simulated provider outage"); };
  try {
    const result = await handleCustomerMessage({ message: "What is the price of the hoodie?" });
    assert.equal(result.engine, "rules");
    assert.equal(result.decision, "needs_approval");
    assert.ok(result.reasons.some(reason => reason.includes("AI unavailable")));
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("Gemini draft failure labels the rules template correctly", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  let calls = 0;
  process.env.GEMINI_API_KEY = "test-key-not-real";
  globalThis.fetch = async () => {
    calls++;
    if (calls > 1) throw new Error("simulated draft outage");
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({
        intent: "price", product: "Midnight Oversized Hoodie", size: null, colour: null,
        language: "en", confidence: 0.95, alsoAsks: [],
      }) }] } }],
    });
  };
  try {
    const result = await handleCustomerMessage({ message: "What is the price of the Midnight Oversized Hoodie?" });
    assert.equal(result.engine, "rules");
    assert.equal(result.decision, "needs_approval");
    assert.ok(result.reasons.some(reason => reason.includes("used template draft")));
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("date and time formatters always render Bangladesh Standard Time (Asia/Dhaka, UTC+6)", () => {
  // 2026-12-21T15:30:00Z must always format as 9:30 pm on Dec 21, 2026 in Asia/Dhaka (even on UTC servers)
  const utcIso = "2026-12-21T15:30:00.000Z";
  assert.match(formatBdTime(utcIso), /9:30\s*pm/i);
  assert.match(formatBdDate(utcIso), /21\s*Dec|Dec\s*21/i);
  assert.match(formatBdDateTime(utcIso), /2026.*9:30\s*pm/i);

  // Midnight boundary check: 2026-12-21T19:00:00Z is already Dec 22, 1:00 am in Dhaka
  const nextDayInDhaka = "2026-12-21T19:00:00.000Z";
  assert.match(formatBdTime(nextDayInDhaka), /1:00\s*am/i);
  assert.match(formatBdDate(nextDayInDhaka), /22\s*Dec|Dec\s*22/i);
});
