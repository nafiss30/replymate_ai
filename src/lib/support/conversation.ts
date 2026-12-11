import type { Conversation, ConversationStatus, Message, Sentiment } from "@/types";
import { intentLabels, type SupportReplyResult } from "./types";

// Client-safe: turns a held SupportReplyResult into an approval-inbox Conversation.

export interface TranscriptMessage {
  id: string;
  sender: "customer" | "shop";
  body: string;
  at: Date;
}

const timeLabel = (date: Date) => date.toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" });

function statusFor(result: SupportReplyResult): ConversationStatus {
  const intents = [result.analysis.intent, ...result.analysis.alsoAsks];
  if (intents.includes("complaint")) return "Complaint";
  if (intents.includes("payment")) return "Needs Human Reply";
  return "Pending Review";
}

function sentimentFor(result: SupportReplyResult): Sentiment {
  if (result.analysis.intent === "complaint") return "Complaint";
  return result.analysis.confidence < 0.6 ? "Confused" : "Normal";
}

export function toInboxConversation({ id, customer, transcript, result, channel = "Simulator" }: {
  id: string;
  customer: Conversation["customer"];
  transcript: TranscriptMessage[];
  result: SupportReplyResult;
  channel?: Conversation["channel"];
}): Conversation {
  const messages: Message[] = transcript.map(message => ({ id: message.id, sender: message.sender, body: message.body, time: timeLabel(message.at) }));
  messages.push({ id: `${id}-draft-${transcript.length}`, sender: "ai", body: result.reply, time: "Draft" });
  const lastCustomer = [...transcript].reverse().find(message => message.sender === "customer");
  const status = statusFor(result);
  return {
    id,
    customer,
    channel,
    preview: lastCustomer?.body ?? "",
    intent: intentLabels[result.analysis.intent],
    sentiment: sentimentFor(result),
    confidence: Math.round(result.analysis.confidence * 100),
    aiDraft: result.reply,
    status,
    unread: transcript.filter(message => message.sender === "customer").length,
    updatedAt: "Just now",
    priority: status === "Complaint" ? "high" : "normal",
    reviewReasons: result.reasons,
    messages,
  };
}
