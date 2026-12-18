import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { deleteProductVariant, productsDataSource, updateProductVariant } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string; variantId: string }> };

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": productsDataSource(),
  };
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async () => {
    const { id, variantId } = await params;
    const updated = await updateProductVariant(id, variantId, await readJson(request));
    return Response.json(updated, { headers: responseHeaders() });
  });
}

export async function DELETE(request: Request, { params }: Context) {
  return withOwner(request, async () => {
    const { id, variantId } = await params;
    const removed = await deleteProductVariant(id, variantId);
    return Response.json(removed, { headers: responseHeaders() });
  });
}
