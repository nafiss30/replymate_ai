import { createHmac, timingSafeEqual } from "node:crypto";
import { getConversation, upsertConversation } from "@/lib/data/operations-repository";
import { HttpError } from "@/lib/api/route-helpers";
import { handleCustomerMessage } from "@/lib/support/pipeline";
import { intentLabels } from "@/lib/support/types";
import type { Conversation, ConversationStatus, Message, Sentiment } from "@/types";

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v27.0";
const REQUEST_TIMEOUT_MS = 15_000;

export interface MessengerWebhookEvent {
  sender?: { id?: string };
  timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean };
}

export interface MessengerWebhookBody {
  object?: string;
  entry?: Array<{ messaging?: MessengerWebhookEvent[] }>;
}

function required(name: "META_PAGE_ID" | "META_PAGE_ACCESS_TOKEN"): string {
  const value = process.env[name];
  if (!value) throw new HttpError(503, `${name} is not configured`);
  return value;
}

export function verifyMessengerSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret || !signatureHeader?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody).digest("hex"), "utf8");
  const actual = Buffer.from(signatureHeader.slice(7), "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function sendMessengerText(recipientId: string, text: string): Promise<{ recipient_id: string; message_id: string }> {
  const pageId = required("META_PAGE_ID");
  const accessToken = required("META_PAGE_ACCESS_TOKEN");
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pageId)}/messages`);
  url.searchParams.set("access_token", accessToken);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { text } }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });
  const body = await response.json().catch(() => null) as { recipient_id?: string; message_id?: string; error?: { message?: string } } | null;
  if (!response.ok || !body?.recipient_id || !body.message_id) {
    throw new HttpError(502, body?.error?.message || "Meta Send API request failed");
  }
  return { recipient_id: body.recipient_id, message_id: body.message_id };
}

async function profileFor(psid: string): Promise<Conversation["customer"]> {
  const accessToken = required("META_PAGE_ACCESS_TOKEN");
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(psid)}`);
  url.search = new URLSearchParams({ fields: "first_name,last_name", access_token: accessToken }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), cache: "no-store" });
    const body = await response.json() as { first_name?: string; last_name?: string };
    const name = [body.first_name, body.last_name].filter(Boolean).join(" ") || "Messenger customer";
    return { name, initials: name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "MC" };
  } catch {
    return { name: "Messenger customer", initials: "MC" };
  }
}

async function existingConversation(id: string): Promise<Conversation | null> {
  try {
    return await getConversation(id);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

const timeLabel = (timestamp?: number) => new Date(timestamp ?? Date.now()).toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" });

function heldStatus(intent: string): ConversationStatus {
  if (intent === "complaint") return "Complaint";
  if (intent === "payment") return "Needs Human Reply";
  return "Pending Review";
}

function sentiment(intent: string, confidence: number): Sentiment {
  if (intent === "complaint") return "Complaint";
  if (confidence < 0.6) return "Confused";
  return "Normal";
}

/** Process one Messenger text event. Duplicate message IDs are ignored for webhook retry safety. */
export async function processMessengerEvent(event: MessengerWebhookEvent): Promise<void> {
  const senderId = event.sender?.id;
  const message = event.message;
  const text = message?.text?.trim();
  if (!senderId || !message || !text || message.is_echo) return;
  const conversationId = `messenger-${senderId}`;
  const current = await existingConversation(conversationId);
  const messageId = message.mid || `${conversationId}-${event.timestamp || Date.now()}`;
  if (current?.messages.some(message => message.id === messageId)) return;

  const priorMessages = current?.messages.filter(message => message.sender !== "ai") ?? [];
  const history = priorMessages.slice(-6).map(message => ({ sender: message.sender === "customer" ? "customer" as const : "shop" as const, body: message.body }));
  const result = await handleCustomerMessage({ message: text, history });
  const customer = current?.customer ?? await profileFor(senderId);
  const messages: Message[] = [
    ...priorMessages,
    { id: messageId, sender: "customer", body: text, time: timeLabel(event.timestamp) },
  ];
  const autoReply = result.decision === "auto_reply";
  if (autoReply) {
    const sent = await sendMessengerText(senderId, result.reply);
    messages.push({ id: sent.message_id, sender: "shop", body: result.reply, time: timeLabel() });
  } else {
    messages.push({ id: `${messageId}-draft`, sender: "ai", body: result.reply, time: "Draft" });
  }

  await upsertConversation({
    id: conversationId,
    customer,
    channel: "Messenger",
    preview: text,
    intent: intentLabels[result.analysis.intent],
    sentiment: sentiment(result.analysis.intent, result.analysis.confidence),
    confidence: Math.round(result.analysis.confidence * 100),
    aiDraft: result.reply,
    status: autoReply ? "Approved" : heldStatus(result.analysis.intent),
    unread: autoReply ? 0 : (current?.unread ?? 0) + 1,
    updatedAt: new Date().toISOString(),
    priority: result.analysis.intent === "complaint" ? "high" : "normal",
    reviewReasons: result.reasons,
    messages,
  });
}

export function webhookEvents(body: MessengerWebhookBody): MessengerWebhookEvent[] {
  if (body.object !== "page") throw new HttpError(400, "Unsupported Meta webhook object");
  return (body.entry ?? []).flatMap(entry => entry.messaging ?? []);
}
