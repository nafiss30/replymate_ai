import { after } from "next/server";
import { HttpError, withErrorHandling } from "@/lib/api/route-helpers";
import { processMessengerEvent, verifyMessengerSignature, webhookEvents, type MessengerWebhookBody } from "@/lib/integrations/messenger";

export const maxDuration = 30;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.META_VERIFY_TOKEN && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return Response.json({ message: "Webhook verification failed" }, { status: 403 });
}

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const rawBody = await request.text();
    if (!verifyMessengerSignature(rawBody, request.headers.get("x-hub-signature-256"))) {
      throw new HttpError(401, "Invalid Meta webhook signature");
    }
    let body: MessengerWebhookBody;
    try {
      body = JSON.parse(rawBody) as MessengerWebhookBody;
    } catch {
      throw new HttpError(400, "Webhook body must be valid JSON");
    }
    const events = webhookEvents(body);
    after(async () => {
      const results = await Promise.allSettled(events.map(processMessengerEvent));
      for (const result of results) if (result.status === "rejected") console.error("[messenger] event failed", result.reason);
    });
    return Response.json({ received: true, events: events.length });
  });
}
