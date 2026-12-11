import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createOrder, listOrders } from "@/lib/data/operations-repository";

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await listOrders()));
}

export async function POST(request: Request) {
  return withOwner(request, async () => Response.json(await createOrder(await readJson(request)), { status: 201 }));
}
