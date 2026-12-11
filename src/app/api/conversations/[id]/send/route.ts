import { z } from "zod";
import { readJson, HttpError } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { getConversation, updateConversation } from "@/lib/data/operations-repository";
import { sendMessengerText } from "@/lib/integrations/messenger";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ body: z.string().trim().min(1).max(4000) });

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async () => {
    const { id } = await params;
    const { body } = schema.parse(await readJson(request));
    const conversation = await getConversation(id);
    let messageId = `shop-${Date.now()}`;
    if (conversation.channel === "Messenger") {
      const psid = id.startsWith("messenger-") ? id.slice("messenger-".length) : "";
      if (!psid) throw new HttpError(400, "Messenger recipient ID is missing");
      messageId = (await sendMessengerText(psid, body)).message_id;
    }
    const updated = await updateConversation(id, {
      aiDraft: body,
      status: "Approved",
      unread: 0,
      messages: [...conversation.messages.filter(message => !(message.sender === "ai" && message.time === "Draft")), { id: messageId, sender: "shop", body, time: new Date().toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" }) }],
    });
    return Response.json(updated);
  });
}
