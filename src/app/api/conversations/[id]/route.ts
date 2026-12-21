import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import type { OwnerRepoContext } from "@/lib/data/catalog-repository";
import { conversationsDataSource, getConversation, updateConversation, upsertConversation } from "@/lib/data/operations-repository";
import type { Conversation } from "@/types";

type Context = { params: Promise<{ id: string }> };

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
  };
}

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async ctx => Response.json(await getConversation((await params).id, ctx), { headers: responseHeaders(ctx) }));
}

export async function PUT(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const { id } = await params;
    const body = await readJson(request) as Omit<Conversation, "id">;
    return Response.json(await upsertConversation({ ...body, id }, ctx), { headers: responseHeaders(ctx) });
  });
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async ctx =>
    Response.json(await updateConversation((await params).id, await readJson(request) as Partial<Conversation>, ctx), { headers: responseHeaders(ctx) }),
  );
}
