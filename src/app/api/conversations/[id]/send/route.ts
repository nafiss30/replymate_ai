import { z } from "zod";
import { readJson, HttpError } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { conversationsDataSource, getConversation, sendOwnerConversationReply } from "@/lib/data/operations-repository";
import { sendMessengerText } from "@/lib/integrations/messenger";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ body: z.string().trim().min(1).max(4000) });

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async ctx => {
    const { id } = await params;
    const { body } = schema.parse(await readJson(request));
    const conversation = await getConversation(id, ctx);
    if (conversation.channel === "Messenger") {
      const psid = id.startsWith("messenger-") ? id.slice("messenger-".length) : "";
      if (!psid) throw new HttpError(400, "Messenger recipient ID is missing");
      await sendMessengerText(psid, body);
    }
    const updated = await sendOwnerConversationReply(id, body, ctx);
    return Response.json(updated, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": conversationsDataSource(ctx),
      },
    });
  });
}
