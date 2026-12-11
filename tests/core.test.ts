import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { createCheckoutToken, verifyCheckoutToken } from "../src/lib/checkout";
import { calculateOrder } from "../src/lib/operations";
import { verifyMessengerSignature } from "../src/lib/integrations/messenger";
import { detectLanguage } from "../src/lib/support/rules";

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
