# CLAUDE.md

@AGENTS.md

## Project

ReplyMate AI is a Next.js 16 Bangla-English support and commerce application. It is no longer frontend-only. Route Handlers live under `src/app/api`, repositories under `src/lib/data`, provider adapters under `src/lib/integrations`, and Mongoose models under `src/models`.

## Commands

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

Read the applicable Next.js guide in `node_modules/next/dist/docs/` before changing framework conventions.

## Architecture rules

- Browser components call `src/lib/api/client.ts`.
- Route Handlers validate untrusted input with Zod and call repositories/provider adapters.
- Server Components call repositories directly; they do not HTTP-call their own Route Handlers.
- Repositories select the in-memory demo store or MongoDB through `NEXT_PUBLIC_DEMO_MODE`.
- `proxy.ts` protects owner pages and private APIs. Auth, health, signed checkout, Messenger webhook, and payment callbacks are intentionally public.
- Never expose `MONGODB_URI`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `META_*`, `AUTH_SECRET`, or signing secrets in client code.
- Complaints, payments, unclear intent, low confidence, missing facts, and ungrounded numbers require owner review.

See `docs/BACKEND_INTEGRATION_GUIDE.md` for contracts and operational setup.
