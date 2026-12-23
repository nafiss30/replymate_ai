import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import type { OwnerRepoContext } from "@/lib/data/catalog-repository";
import { conversationsDataSource, createConversationMessage, listConversationMessages } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ id: string }> };

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
  };
}

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async ctx =>
    Response.json(await listConversationMessages((await params).id, ctx), { headers: responseHeaders(ctx) }),
  );
}

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const result = await createConversationMessage((await params).id, await readJson(request), ctx);
    return Response.json(result.message, { status: result.duplicate ? 200 : 201, headers: responseHeaders(ctx) });
  });
}
