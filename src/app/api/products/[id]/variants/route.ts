import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createProductVariant, productsDataSource } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const variant = await createProductVariant((await params).id, await readJson(request), ctx);
    return Response.json(variant, {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": productsDataSource(ctx),
      },
    });
  });
}
