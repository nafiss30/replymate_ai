# Supabase Phase 1

This phase adds the ReplyMate business-data foundation without moving authentication. The existing MongoDB/custom owner login remains temporarily active and is planned for removal during the later Supabase Auth migration.

## What is included

- `supabase/migrations/0001_replymate_core.sql`: shops, policies, products, variants/inventory, conversations, messages, AI approvals, orders, and order items.
- `supabase/seed.sql`: one safe Thread & Tone demo shop and realistic policy records. It contains no credentials or real customer data.
- `src/lib/supabase/server.ts`: server client using the publishable key for future authenticated operations.
- `src/lib/supabase/admin.ts`: server-only secret-key client for the temporary demo-shop workflow.
- `GET /api/health/supabase`: owner-protected connectivity check. It returns no rows, secrets, or database contents.

All business tables have UUID keys, timestamps, foreign keys, indexes, constraints, and Row Level Security. There are no anonymous read/write policies. Until authentication migration, demo access must stay in server routes using the secret-key client and a validated `DEMO_SHOP_ID`.

## Manual Supabase setup

1. Open [supabase.com](https://supabase.com), create a project or select the project for ReplyMate, and wait until the database is ready.
2. Open **SQL Editor**, create a new query, paste the complete contents of `supabase/migrations/0001_replymate_core.sql`, and click **Run**.
3. Open another SQL Editor query, paste the complete contents of `supabase/seed.sql`, and click **Run**.
4. The seed uses this non-secret demo shop ID. Copy it into the environment variable; do not change it unless you also change the seed file:

   `00000000-0000-4000-8000-000000000001`

5. Open **Project Settings → API Keys** and copy the **Project URL**, **publishable key**, and **secret key**. Never paste the secret key into chat, source code, a browser field, or a `NEXT_PUBLIC_` variable.

## Recovery after a partial migration

Do not run the seed until the migration completes successfully. First run this read-only query in Supabase SQL Editor to see whether any ReplyMate tables already exist:

```sql
select table_schema, table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'shops', 'shop_policies', 'products', 'product_variants',
    'conversations', 'messages', 'ai_approvals', 'orders', 'order_items'
  )
order by table_name;
```

Because this is a new empty database, if the query shows partial ReplyMate tables, confirm that they contain no data and run this cleanup. It only names the Phase 1 tables and helper functions; it does not touch Supabase Auth users or unrelated tables:

```sql
drop table if exists
  public.order_items,
  public.orders,
  public.ai_approvals,
  public.messages,
  public.conversations,
  public.product_variants,
  public.products,
  public.shop_policies,
  public.shops
  cascade;

drop function if exists public.owns_shop(uuid);
drop function if exists public.set_updated_at();
```

Then run the complete `supabase/migrations/0001_replymate_core.sql` file again. The corrected migration has a unique `(id, shop_id)` constraint on every table used as the target of a composite foreign key, including `messages`. Run `supabase/seed.sql` only after the migration succeeds.

## Local variables

In the project root `.env.local`, add these lines and fill in the values yourself:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
DEMO_SHOP_ID=00000000-0000-4000-8000-000000000001
```

Restart the dev server after saving. `.env.local` is ignored by Git.

## Vercel Preview variables

Open the Vercel project → **Settings → Environment Variables**. Add the four variables above with the **Preview** target selected. Keep `SUPABASE_SECRET_KEY` server-only. Redeploy the feature branch after saving variables.

The current UI still uses the existing API routes and demo store. This phase does not migrate Product UI, Conversations UI, Orders UI, Messenger, Vector Search, Supabase Auth, or SSLCommerz.

## Health check

After logging in as the owner on the local or Preview deployment, open:

```text
/api/health/supabase
```

Success returns `{ "ok": true, "service": "supabase", "demoShopConfigured": true }`. A missing variable, invalid URL/UUID, missing migration, or failed Supabase query returns a safe error without exposing the key or database contents. A real Supabase health response is required before calling the connection verified.
