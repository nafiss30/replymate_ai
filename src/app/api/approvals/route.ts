import { HttpError } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { conversationsDataSource, listApprovals } from "@/lib/data/operations-repository";
import type { ApprovalDecision } from "@/types";

const DECISIONS: readonly ApprovalDecision[] = ["pending", "approved", "rejected"];

export async function GET(request: Request) {
  return withOwner(request, async ctx => {
    const { searchParams } = new URL(request.url);
    const rawDecision = searchParams.get("decision");
    const conversationId = searchParams.get("conversationId") ?? undefined;
    let decision: ApprovalDecision | undefined;
    if (rawDecision && rawDecision !== "all") {
      if (!(DECISIONS as readonly string[]).includes(rawDecision)) {
        throw new HttpError(400, "Invalid decision filter. Use pending, approved, rejected, or all.");
      }
      decision = rawDecision as ApprovalDecision;
    }
    const items = await listApprovals({ decision, conversationId }, ctx);
    return Response.json(items, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
      },
    });
  });
}
