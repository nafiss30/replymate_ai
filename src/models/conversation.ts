import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { conversationPriorities, conversationStatuses } from "@/lib/operations";
import type { Conversation } from "@/types";

const messageSchema = new Schema(
  {
    id: { type: String, required: true },
    sender: { type: String, enum: ["customer", "shop", "ai"], required: true },
    body: { type: String, required: true },
    time: { type: String, required: true },
  },
  { _id: false },
);

const conversationSchema = new Schema(
  {
    conversationId: { type: String, required: true, unique: true, index: true },
    customer: {
      name: { type: String, required: true, trim: true },
      initials: { type: String, required: true, trim: true },
      phone: { type: String, trim: true },
      location: { type: String, trim: true },
    },
    channel: { type: String, enum: ["Messenger", "Simulator"], required: true, index: true },
    preview: { type: String, required: true },
    intent: { type: String, required: true, index: true },
    sentiment: { type: String, required: true },
    confidence: { type: Number, required: true, min: 0, max: 100 },
    aiDraft: { type: String, default: "" },
    status: { type: String, enum: conversationStatuses, required: true, index: true },
    unread: { type: Number, min: 0, default: 0 },
    priority: { type: String, enum: conversationPriorities, default: "normal", index: true },
    reviewReasons: { type: [String], default: [] },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
);

export type ConversationDocument = InferSchemaType<typeof conversationSchema> & { updatedAt?: Date };

export const ConversationModel: Model<InferSchemaType<typeof conversationSchema>> = models.Conversation || model("Conversation", conversationSchema);

export function serializeConversation(doc: ConversationDocument): Conversation {
  if (!doc.customer) throw new Error("Conversation customer is missing");
  return {
    id: doc.conversationId,
    customer: {
      name: doc.customer.name,
      initials: doc.customer.initials,
      phone: doc.customer.phone ?? undefined,
      location: doc.customer.location ?? undefined,
    },
    channel: doc.channel as Conversation["channel"],
    preview: doc.preview,
    intent: doc.intent as Conversation["intent"],
    sentiment: doc.sentiment as Conversation["sentiment"],
    confidence: doc.confidence,
    aiDraft: doc.aiDraft ?? "",
    status: doc.status as Conversation["status"],
    unread: doc.unread ?? 0,
    updatedAt: doc.updatedAt?.toISOString() ?? new Date().toISOString(),
    priority: (doc.priority ?? "normal") as Conversation["priority"],
    reviewReasons: doc.reviewReasons ?? [],
    messages: (doc.messages ?? []).map(message => ({ id: message.id, sender: message.sender as Conversation["messages"][number]["sender"], body: message.body, time: message.time })),
  };
}
