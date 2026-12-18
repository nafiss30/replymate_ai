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
// GEMINI_API_KEY and SUPABASE_SECRET_KEY are read only on the server.
export async function POST(request: Request) {
  return withOwner(request, async () => {
    const raw = await readJson(request);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      delete (raw as Record<string, unknown>).shop_id;
      delete (raw as Record<string, unknown>).shopId;
    }
    const input = supportRequestSchema.parse(raw);
    const dataSource = conversationsDataSource();
    const shouldPersist = Boolean(input.persist || input.conversationId);

    let conversationId = input.conversationId;
    let history = input.history;

    if (shouldPersist) {
      if (!conversationId) {
        const created = await createConversation({
          channel: input.channel ?? "manual",
          customerName: input.customerName ?? "Simulator customer",
        });
        conversationId = created.id;
        history = [];
      } else {
        // Strictly isolate conversation context by loading history only from this shop's conversation.
        history = await getRecentConversationHistory(conversationId, 6);
      }
    }

    const result = await handleCustomerMessage({ message: input.message, history });

    if (shouldPersist && conversationId) {
      const saved = await recordAiConversationTurn({
        conversationId,
        customerBody: input.message,
        result,
        clientRequestId: input.clientRequestId,
      });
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
