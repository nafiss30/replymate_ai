import { withOwner } from "@/lib/api/owner-route";
import { archiveProduct, productsDataSource } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const archived = await archiveProduct((await params).id, ctx);
    return Response.json(archived, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": productsDataSource(ctx),
      },
    });
  });
}
