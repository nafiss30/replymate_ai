import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { getPolicy, productsDataSource, removePolicy, updatePolicy } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async ctx =>
    Response.json(await getPolicy((await params).id, ctx), {
      headers: { "Cache-Control": "no-store", "X-ReplyMate-Data-Source": productsDataSource(ctx) },
    }),
  );
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx =>
    Response.json(await updatePolicy((await params).id, await readJson(request), ctx), {
      headers: { "Cache-Control": "no-store", "X-ReplyMate-Data-Source": productsDataSource(ctx) },
    }),
  );
}

export async function DELETE(request: Request, { params }: Context) {
  return withOwner(request, async ctx =>
    Response.json(await removePolicy((await params).id, ctx), {
      headers: { "Cache-Control": "no-store", "X-ReplyMate-Data-Source": productsDataSource(ctx) },
    }),
  );
}
