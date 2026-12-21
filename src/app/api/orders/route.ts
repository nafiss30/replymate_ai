import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import type { OwnerRepoContext } from "@/lib/data/catalog-repository";
import { createOrderWithMeta, listOrders, ordersDataSource } from "@/lib/data/operations-repository";

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": ordersDataSource(ctx),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async ctx => Response.json(await listOrders(ctx), { headers: responseHeaders(ctx) }));
}

export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    const { order, reused } = await createOrderWithMeta(await readJson(request), ctx);
    return Response.json(order, { status: reused ? 200 : 201, headers: responseHeaders(ctx) });
  });
}
