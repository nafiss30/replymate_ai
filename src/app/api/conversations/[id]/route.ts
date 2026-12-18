import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { conversationsDataSource, getConversation, updateConversation, upsertConversation } from "@/lib/data/operations-repository";
import type { Conversation } from "@/types";

type Context = { params: Promise<{ id: string }> };

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": conversationsDataSource(),
  };
}

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await getConversation((await params).id), { headers: responseHeaders() }));
}

export async function PUT(request: Request, { params }: Context) {
  return withOwner(request, async () => {
    const { id } = await params;
    const body = await readJson(request) as Omit<Conversation, "id">;
    return Response.json(await upsertConversation({ ...body, id }), { headers: responseHeaders() });
  });
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async () =>
    Response.json(await updateConversation((await params).id, await readJson(request) as Partial<Conversation>), { headers: responseHeaders() }),
  );
}
