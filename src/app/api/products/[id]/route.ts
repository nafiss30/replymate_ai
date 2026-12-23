import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { getProduct, productsDataSource, removeProduct, updateProduct, type OwnerRepoContext } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": productsDataSource(ctx),
  };
}

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async ctx => Response.json(await getProduct((await params).id, ctx), { headers: responseHeaders(ctx) }));
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx => Response.json(await updateProduct((await params).id, await readJson(request), ctx), { headers: responseHeaders(ctx) }));
}

export async function DELETE(request: Request, { params }: Context) {
  return withOwner(request, async ctx => Response.json(await removeProduct((await params).id, ctx), { headers: responseHeaders(ctx) }));
}
