import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { productsDataSource, updateProductVariantStock } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string; variantId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const { id, variantId } = await params;
    const updated = await updateProductVariantStock(id, variantId, await readJson(request), ctx);
    return Response.json(updated, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": productsDataSource(ctx),
      },
    });
  });
}
