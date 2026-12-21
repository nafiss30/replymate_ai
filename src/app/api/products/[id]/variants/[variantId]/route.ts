import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { deleteProductVariant, productsDataSource, updateProductVariant, type OwnerRepoContext } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string; variantId: string }> };

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": productsDataSource(ctx),
  };
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const { id, variantId } = await params;
    const updated = await updateProductVariant(id, variantId, await readJson(request), ctx);
    return Response.json(updated, { headers: responseHeaders(ctx) });
  });
}

export async function DELETE(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const { id, variantId } = await params;
    const removed = await deleteProductVariant(id, variantId, ctx);
    return Response.json(removed, { headers: responseHeaders(ctx) });
  });
}
