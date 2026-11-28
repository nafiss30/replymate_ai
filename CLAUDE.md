# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project

ReplyMate AI is a Bangla-English customer-support and order-management dashboard for small Bangladeshi businesses selling via Facebook Pages/Messenger (demo shop: "Thread & Tone"). This repo is currently a **frontend-only demo**: there are no API routes, no database, no auth, and no AI/Messenger/payment integrations. Backend work belongs to other team branches (see Team workflow).

## Commands

```bash
npm run dev        # dev server at http://localhost:3000 (/login → /dashboard demo flow)
npm run lint       # ESLint (flat config, eslint-config-next)
npm run typecheck  # tsc --noEmit (strict)
npm run build      # production build
```

There is no test framework. Before a PR, run `lint`, `typecheck`, and `build` (per `docs/FRONTEND_GUIDE.md`). Setup: copy `.env.example` to `.env.local` (`copy` on Windows).

All dependencies are pinned to `latest`, so Next.js/React/Tailwind/Zod APIs may be newer than your training data — check `node_modules/next/dist/docs/` before using Next APIs (e.g. route `params` are a `Promise` and must be awaited; Zod uses `z.email()`; Tailwind v4 via `@tailwindcss/postcss`, no `tailwind.config`).

## Architecture

- **Routing** (`src/app`): `/` (public home) and `/login` are top-level. All owner pages live in the `(dashboard)` route group, whose `layout.tsx` wraps them in `DashboardShell` (`src/components/layout/dashboard-shell.tsx` — sidebar/mobile drawer nav; add nav entries there when adding a page). The group also has shared `loading.tsx` and `error.tsx`. Dynamic routes (`inbox/[id]`, `orders/[id]`) use `generateStaticParams` over mock data and `notFound()` for unknown ids.
- **Page vs. component split**: page files are thin server components (header + one feature component). Interactivity lives in `"use client"` components grouped by feature under `src/components/<feature>/`, which hold local state seeded from mock data (e.g. `useState(seedOrders)`). Shared primitives are in `src/components/ui` (`Button`, `Card`, `Badge`, `Input`/`Label`); use `cn()` from `src/lib/utils.ts` for class merging and `formatCurrency()` for BDT.
- **Data boundary**:
  - `src/types/index.ts` — shared domain types (`Product`, `Policy`, `Conversation`, `Order`, `Payment`, …). These are the contract with the backend teams; coordinate changes.
  - `src/data/mock-data.ts` — the single source of seeded demo records. Don't define duplicate copies of catalog/conversation/order/payment/policy data in pages or components.
  - `src/lib/api/client.ts` — the `api` object that future backend calls go through. When `NEXT_PUBLIC_DEMO_MODE !== "false"`, reads return mock data with a simulated delay; writes always hit `/api/...`. Note: components currently import mock data directly rather than calling `api`; when an endpoint becomes available, update the client function and switch the component to it, preserving loading/empty/error/success states. Expected endpoints are listed in `docs/FRONTEND_GUIDE.md`.
- **Forms**: React Hook Form + Zod (`zodResolver`). Charts: Recharts (`src/components/charts`). Icons: lucide-react.
- **Safety UX**: the UI must visibly require owner review for complaints, angry sentiment, payment inquiries, unclear intent, and low-confidence AI drafts.

## Design tokens

Colors are used as Tailwind arbitrary values (e.g. `bg-[#F97316]`): background `#FFF7ED`, text/sidebar `#171717`, primary `#F97316`, primary hover `#EA580C`, soft surface `#FFEDD5`, border `#FED7AA`. Custom utilities such as `.focus-ring` and `animate-fade-in` are defined in `src/app/globals.css`. Layouts must work on mobile (drawer nav, stacked cards, horizontally scrollable tables).

## Constraints

- Never read server secrets (`MONGODB_URI`, `GEMINI_API_KEY`, `META_*`, `SSLCOMMERZ_*`) in client components or expose them via `NEXT_PUBLIC_` variables. Mock data must not contain real customer data.

## Team workflow

Feature branches per owner (`feature/nafis-frontend-ai`, `feature/omi-database-orders`, `feature/farzana-messaging-analytics`) → PR into `develop` (integration) → `main` (stable). Don't push directly to `develop` or `main`.
