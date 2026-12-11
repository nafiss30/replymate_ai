# ReplyMate AI UI Guide

The UI is now connected to real Route Handlers. Client components use `src/lib/api/client.ts`; server pages use repositories directly. Seed records still originate in `src/data/mock-data.ts`, but the server demo store owns runtime changes.

Main routes: `/dashboard`, `/inbox`, `/simulator`, `/products`, `/policies`, `/orders`, `/cart`, `/payments`, `/analytics`, `/weather`, and `/settings`. Customer checkout uses `/checkout/[signed-token]`.

Keep loading, error, empty, and success states when changing a screen. Never read server secrets in a client component. The complete API and deployment instructions are in [BACKEND_INTEGRATION_GUIDE.md](BACKEND_INTEGRATION_GUIDE.md).
