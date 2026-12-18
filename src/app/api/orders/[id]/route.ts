import { withOwner } from "@/lib/api/owner-route";
import { getOrder, ordersDataSource } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async () =>
    Response.json(await getOrder((await params).id), {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": ordersDataSource(),
      },
    }),
  );
}
