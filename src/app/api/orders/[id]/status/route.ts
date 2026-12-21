import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { ordersDataSource, updateOrderStatus } from "@/lib/data/operations-repository";
import { orderStatusSchema } from "@/lib/operations";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const { status } = orderStatusSchema.parse(await readJson(request));
    return Response.json(await updateOrderStatus((await params).id, status, ctx), {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": ordersDataSource(ctx),
      },
    });
  });
}
