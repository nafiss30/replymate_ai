# ReplyMate AI Backend & Integration Guide

## 1. Project idea

ReplyMate AI helps a Facebook shop receive Messenger questions, understand Bangla/English/Roman Bangla, answer only from the shop catalog and policies, hold risky replies for the owner, create customer checkout links, verify payments, and track orders from one dashboard.

The main demonstration story is:

```text
Customer Messenger message
  → Meta webhook
  → language/intent analysis
  → product + policy + order fact lookup
  → safety decision
      → safe: Meta Send API reply
      → risky/uncertain: owner Inbox draft
  → signed checkout link
  → order + payment record
  → analytics dashboard
```

## 2. Explainable architecture

```text
Browser UI
  → Next.js Route Handler (auth + Zod validation)
  → Repository interface
      → demo store when NEXT_PUBLIC_DEMO_MODE=true
      → MongoDB/Mongoose when NEXT_PUBLIC_DEMO_MODE=false

Public providers
  Meta webhook → signature check → support pipeline → Send API/repository
  Open-Meteo → weather adapter → catalog scoring
  SSLCommerz → session API → hosted gateway → IPN validation → payment/order update
```

This separation is important: pages do not know which database is used, secrets never enter browser JavaScript, and switching to MongoDB does not require rewriting the UI or API contracts.

## 3. Environment setup

Copy `.env.example` to `.env.local`. Generate strong random values for `AUTH_SECRET` and `CHECKOUT_SIGNING_SECRET`. Generate the owner password hash with:

```powershell
npm.cmd run auth:hash-password -- "your-strong-password"
```

Put the output in `OWNER_PASSWORD_HASH`; put the owner email in `OWNER_EMAIL`. Do not paste secrets into source files or Git.

Credential-free local mode works with `NEXT_PUBLIC_DEMO_MODE=true`. Gemini falls back to tested rules, Messenger remains unconfigured, Open-Meteo works without a key, and COD/manual payment flows work locally.

### Gemini live check

1. Open the project's `.env.local` in VS Code. Keep this file private; it is ignored by Git.
2. Find `GEMINI_API_KEY=` and paste your own key after `=`. Do not add spaces or quotes. Never paste the key into chat or a terminal command.
3. Set `GEMINI_MODEL=gemini-3.5-flash-lite` for the stable Flash-Lite model. The model name is not a secret. `gemini-3.8-flash` also exists but may require a paid tier. `GEMINI_MODEL` overrides the default in `src/lib/support/llm.ts`.
4. Save `.env.local`, then run `npm.cmd run ai:live-check` in a new project terminal. The script sends one Bangla, one English, and one Roman Bangla sample through the same support pipeline as the API. It prints each engine, decision, and reply; it never prints the key. Each live result should say `Engine: llm`.
5. To test without a key, temporarily leave `GEMINI_API_KEY=` blank and rerun the command. All three results should say `Engine: rules` and explain the fallback. Put the key back only in `.env.local`.

If a configured key cannot reach Gemini or the model rejects a request, the script shows the rules fallback and exits nonzero. The customer-facing pipeline holds provider failures for owner review. Payment and complaint messages always require owner review.

## 4. Important APIs

Owner APIs require the signed HttpOnly login cookie. Public exceptions are health, auth, signed checkout, Meta webhook, and SSLCommerz callbacks.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Owner login |
| `GET/POST` | `/api/products` | Catalog list/create |
| `PATCH/DELETE` | `/api/products/[id]` | Catalog update/delete |
| `GET/POST` | `/api/policies` | Policy list/create |
| `POST` | `/api/support/reply` | Analyze and draft a grounded reply |
| `GET/PATCH` | `/api/conversations/[id]` | Read/review Inbox item |
| `POST` | `/api/conversations/[id]/send` | Send through Meta or save simulator reply |
| `GET/POST` | `/api/orders` | List/create orders |
| `PATCH` | `/api/orders/[id]/status` | Update fulfilment status |
| `GET/POST/PATCH` | `/api/payments/manual` | Manual payment workflow |
| `POST` | `/api/checkout-links` | Owner creates signed link |
| `GET/POST` | `/api/checkout-links/[token]` | Customer reads/confirms checkout |
| `POST` | `/api/weather/recommend` | Live weather + catalog recommendation |
| `GET` | `/api/analytics/overview` | Repository-backed aggregates |
| `GET` | `/api/health` | Environment readiness, never secret values |

Example support call after owner login:

```json
POST /api/support/reply
{
  "message": "eta dam koto",
  "history": []
}
```

The response contains `analysis`, matched `facts`, `reply`, `decision`, `reasons`, and `engine`. A `needs_approval` reply is a draft and must not be sent automatically.

## 5. Meta Messenger setup

1. Create a Meta app and add the Messenger product.
2. Connect the Facebook Page and copy its Page ID and Page access token.
3. Create your own long random verify token.
4. Set `META_VERIFY_TOKEN`, `META_APP_SECRET`, `META_PAGE_ID`, and `META_PAGE_ACCESS_TOKEN` in the deployment environment.
5. Deploy over HTTPS and use this callback URL:

```text
https://YOUR-DOMAIN/api/integrations/messenger/webhook
```

6. In Meta Webhooks, verify the callback with the same verify token and subscribe the Page to `messages` and `messaging_postbacks` as needed.
7. Send a real Page message. Meta sends a signed POST. The route verifies `X-Hub-Signature-256`, acknowledges quickly, then processes the event in `after()`.
8. Safe messages use `POST /PAGE_ID/messages`. Complaints, payment questions, unclear intent, low confidence, or missing facts appear in the owner Inbox. “Approve & send” calls the same Send API adapter.

The webhook is public by design, but unsigned payloads receive `401`. Duplicate message IDs are ignored for retry safety.

## 6. Checkout and payments

The owner builds a cart at `/cart`. The server calculates the total and issues an HMAC-signed link with an expiry and unique checkout ID. The customer cannot safely change the amount, method, address, or items by editing the URL; the server verifies the signature and recalculates totals.

- COD creates an order and COD payment record.
- bKash/Nagad requires a transaction ID and creates a pending manual review.
- SSLCommerz creates the order, opens the hosted sandbox gateway, validates IPN data using the validation API, compares amount/currency/risk, records the payment, and confirms only a safe verified order.

For SSLCommerz, add sandbox Store ID/password and keep `SSLCOMMERZ_IS_LIVE=false`. The callback page is informational; IPN validation is authoritative.

## 7. Database connection day

No application rewrite is required:

1. Create MongoDB and obtain the connection string.
2. Set `MONGODB_URI` in `.env.local`/deployment secrets.
3. Set `NEXT_PUBLIC_DEMO_MODE=false`.
4. Run `npm.cmd run db:seed` once. Add `-- --reset` only when intentionally replacing existing demo collections.
5. Run tests, typecheck, lint, and build.
6. Deploy and re-run the end-to-end checklist.

The seed command covers products, policies, conversations, orders, and payments. Owner signup also requires the database; deploy-time owner credentials can be used without it.

## 8. Verification checklist

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run dev
```

Then verify:

- `/api/health` returns JSON and no secret values.
- A private API returns `401` before login.
- Demo owner login sets an HttpOnly cookie; private APIs then return data.
- Simulator detects Bangla, English, Roman Bangla, and mixed messages.
- A complaint/payment question is held in Inbox.
- Product/policy changes survive page refresh in the same server process.
- A signed checkout creates only one order even after repeat submit.
- COD/manual payment appears at `/payments`.
- Dhaka weather returns live Open-Meteo data and catalog matches.
- Meta and SSLCommerz live checks are done only after their credentials are configured.

## 9. What to say in the viva/demo

“The Route Handler is the trust boundary. It authenticates the owner or verifies a public signature/token, validates input with Zod, then calls a repository or provider adapter. The repository hides whether data comes from the demo store or MongoDB. AI replies are grounded in catalog and policy facts; risky intents and ungrounded answers are held for human approval. Payment callbacks are not trusted directly—the IPN is validated with SSLCommerz before an order is confirmed.”
