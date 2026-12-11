# ReplyMate AI

ReplyMate AI is a Bangla-English customer-support, checkout, payment, and order-management system for small Bangladeshi Facebook businesses. The demo shop is **Thread & Tone**.

## What works now

- Signed owner login and protected dashboard/API routes
- Bangla, English, Roman Bangla, and mixed-language support classification
- Gemini structured-output integration with a tested rules fallback
- Product/policy grounding and safe owner-approval routing
- Meta Messenger webhook verification, signature validation, webhook processing, and Send API
- Product, policy, conversation, order, payment, and analytics repositories
- Signed, expiring, tamper-resistant customer checkout links
- Cash on Delivery, manual bKash/Nagad review, and SSLCommerz sandbox flow
- Live Open-Meteo weather recommendations
- Server-side demo store today; MongoDB models and seed command ready for the database connection

## Local setup

```powershell
npm.cmd install
Copy-Item .env.example .env.local
npm.cmd run dev
```

Demo login (only while `NEXT_PUBLIC_DEMO_MODE=true`):

```text
owner@replymate.demo
demo123
```

## Quality commands

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run auth:hash-password -- "a-strong-password"
npm.cmd run db:seed
```

## Data modes

- `NEXT_PUBLIC_DEMO_MODE=true`: API routes use an in-memory server store. Changes survive page reloads but reset when the server/serverless instance restarts.
- `NEXT_PUBLIC_DEMO_MODE=false`: repositories use MongoDB. Set `MONGODB_URI`, run `npm.cmd run db:seed` once, and deploy.

Do not commit `.env.local`, credentials, tokens, or real customer data. See [Backend Integration Guide](docs/BACKEND_INTEGRATION_GUIDE.md) for architecture, API examples, Messenger setup, deployment steps, and the verification checklist.

## Git workflow

- Frontend base: `feature/nafis-frontend-ai`
- Backend/integrations: `feature/nafis-backend-integrations`
- Merge target: team-reviewed PR into `develop`; stable release goes from `develop` to `main`

The repository-local Git author is `Nafis Al Sami <nafisalsami1@gmail.com>` for this branch.
