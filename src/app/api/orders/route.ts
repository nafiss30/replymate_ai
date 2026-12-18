import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createOrderWithMeta, listOrders, ordersDataSource } from "@/lib/data/operations-repository";

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": ordersDataSource(),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await listOrders(), { headers: responseHeaders() }));
}

export async function POST(request: Request) {
  return withOwner(request, async () => {
    const { order, reused } = await createOrderWithMeta(await readJson(request));
    return Response.json(order, { status: reused ? 200 : 201, headers: responseHeaders() });
  });
}
