import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import {
  conversationsDataSource,
  createConversation,
  getRecentConversationHistory,
  recordAiConversationTurn,
} from "@/lib/data/operations-repository";
import { handleCustomerMessage } from "@/lib/support/pipeline";
import { supportRequestSchema } from "@/lib/support/types";

// POST { message, history?, conversationId?, persist?, customerName?, channel?, clientRequestId? } → SupportReplyResult.
// Uses the authenticated owner's RLS-scoped Supabase client; never trusts browser shop_id.
export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    const raw = await readJson(request);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      delete (raw as Record<string, unknown>).shop_id;
      delete (raw as Record<string, unknown>).shopId;
    }
    const input = supportRequestSchema.parse(raw);
    const dataSource = conversationsDataSource(ctx);
    const shouldPersist = Boolean(input.persist || input.conversationId);

    let conversationId = input.conversationId;
    let history = input.history;

    if (shouldPersist) {
      if (!conversationId) {
        const created = await createConversation(
          {
            channel: input.channel ?? "manual",
            customerName: input.customerName ?? "Simulator customer",
          },
          ctx,
        );
        conversationId = created.id;
        history = [];
      } else {
        history = await getRecentConversationHistory(conversationId, 6, ctx);
      }
    }

    const result = await handleCustomerMessage({ message: input.message, history }, ctx);

    if (shouldPersist && conversationId) {
      const saved = await recordAiConversationTurn(
        {
          conversationId,
          customerBody: input.message,
          result,
          clientRequestId: input.clientRequestId,
        },
        ctx,
      );
      return Response.json(
        {
          ...result,
          conversationId: saved.conversationId,
          customerMessageId: saved.customerMessageId,
          aiMessageId: saved.aiMessageId,
          approvalId: saved.approvalId,
          duplicate: saved.duplicate,
          dataSource,
        },
        {
          headers: {
            "Cache-Control": "no-store",
            "X-ReplyMate-Data-Source": dataSource,
          },
        },
      );
    }

    return Response.json(
      { ...result, dataSource },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-ReplyMate-Data-Source": dataSource,
        },
      },
    );
  });
}
