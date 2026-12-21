import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { ordersDataSource, updateOrderPaymentStatus } from "@/lib/data/operations-repository";
import { orderPaymentStatusSchema } from "@/lib/operations";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const payload = orderPaymentStatusSchema.parse(await readJson(request));
    return Response.json(await updateOrderPaymentStatus((await params).id, payload, ctx), {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": ordersDataSource(ctx),
      },
    });
  });
}
