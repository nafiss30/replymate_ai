import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { getProduct, productsDataSource, removeProduct, updateProduct } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": productsDataSource(),
  };
}

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await getProduct((await params).id), { headers: responseHeaders() }));
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await updateProduct((await params).id, await readJson(request)), { headers: responseHeaders() }));
}

export async function DELETE(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await removeProduct((await params).id), { headers: responseHeaders() }));
}
