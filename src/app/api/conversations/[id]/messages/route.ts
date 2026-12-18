import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { conversationsDataSource, createConversationMessage, listConversationMessages } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ id: string }> };

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": conversationsDataSource(),
  };
}

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async () =>
    Response.json(await listConversationMessages((await params).id), { headers: responseHeaders() }),
  );
}

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async () => {
    const result = await createConversationMessage((await params).id, await readJson(request));
    return Response.json(result.message, { status: result.duplicate ? 200 : 201, headers: responseHeaders() });
  });
}
