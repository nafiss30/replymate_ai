# Supabase Phase 1

This phase adds the ReplyMate business-data foundation without moving authentication. The existing MongoDB/custom owner login remains temporarily active and is planned for removal during the later Supabase Auth migration.

## What is included

- `supabase/migrations/0001_replymate_core.sql`: shops, policies, products, variants/inventory, conversations, messages, AI approvals, orders, and order items.
- `supabase/seed.sql`: one safe Thread & Tone demo shop and realistic policy records. It contains no credentials or real customer data.
- `src/lib/supabase/server.ts`: server client using the anonymous key for future authenticated operations.
- `src/lib/supabase/admin.ts`: server-only service-role client for the temporary demo-shop workflow.
- `GET /api/health/supabase`: owner-protected connectivity check. It returns no rows, secrets, or database contents.

All business tables have UUID keys, timestamps, foreign keys, indexes, constraints, and Row Level Security. There are no anonymous read/write policies. Until authentication migration, demo access must stay in server routes using the service-role client and a validated `DEMO_SHOP_ID`.

## Manual Supabase setup

1. Open [supabase.com](https://supabase.com), create a project or select the project for ReplyMate, and wait until the database is ready.
2. Open **SQL Editor**, create a new query, paste the complete contents of `supabase/migrations/0001_replymate_core.sql`, and click **Run**.
3. Open another SQL Editor query, paste the complete contents of `supabase/seed.sql`, and click **Run**.
4. The seed uses this non-secret demo shop ID. Copy it into the environment variable; do not change it unless you also change the seed file:

   `00000000-0000-4000-8000-000000000001`

5. Open **Project Settings → API** and copy the **Project URL**, **anon public key**, and **service_role key**. Never paste the service-role key into chat, source code, a browser field, or a `NEXT_PUBLIC_` variable.

## Local variables

In the project root `.env.local`, add these lines and fill in the values yourself:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DEMO_SHOP_ID=00000000-0000-4000-8000-000000000001
```

Restart the dev server after saving. `.env.local` is ignored by Git.

## Vercel Preview variables

Open the Vercel project → **Settings → Environment Variables**. Add the four variables above with the **Preview** target selected. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. Redeploy the feature branch after saving variables.

The current UI still uses the existing API routes and demo store. This phase does not migrate Product UI, Conversations UI, Orders UI, Messenger, Vector Search, Supabase Auth, or SSLCommerz.

## Health check

After logging in as the owner on the local or Preview deployment, open:

```text
/api/health/supabase
```

Success returns `{ "ok": true, "service": "supabase", "demoShopConfigured": true }`. A missing variable, invalid URL/UUID, missing migration, or failed Supabase query returns a safe error without exposing the key or database contents. A real Supabase health response is required before calling the connection verified.
