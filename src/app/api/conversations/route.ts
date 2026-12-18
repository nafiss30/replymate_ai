import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { conversationsDataSource, createConversation, listConversations } from "@/lib/data/operations-repository";

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": conversationsDataSource(),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await listConversations(), { headers: responseHeaders() }));
}

export async function POST(request: Request) {
  return withOwner(request, async () => {
    const body = await readJson(request).catch(() => ({}));
    const created = await createConversation(body);
    return Response.json(created, { status: 201, headers: responseHeaders() });
  });
}
