import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { approveAiDraft, conversationsDataSource } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const body = await readJson(request).catch(() => ({}));
    const result = await approveAiDraft((await params).id, body, ctx);
    return Response.json(result, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
      },
    });
  });
}
