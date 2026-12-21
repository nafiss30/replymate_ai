import { withOwner } from "@/lib/api/owner-route";
import { conversationsDataSource, rejectAiDraft } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const result = await rejectAiDraft((await params).id, ctx);
    return Response.json(result, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
      },
    });
  });
}
