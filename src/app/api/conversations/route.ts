import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import type { OwnerRepoContext } from "@/lib/data/catalog-repository";
import { conversationsDataSource, createConversation, listConversations } from "@/lib/data/operations-repository";

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async ctx => Response.json(await listConversations(ctx), { headers: responseHeaders(ctx) }));
}

export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    const body = await readJson(request).catch(() => ({}));
    const created = await createConversation(body, ctx);
    return Response.json(created, { status: 201, headers: responseHeaders(ctx) });
  });
}
