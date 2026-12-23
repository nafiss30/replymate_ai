import { z } from "zod";
import type { AiEngine, Intent } from "@/types";

// Shared (client-safe) contract for POST /api/support/reply. No secrets or LLM code here.

export const supportIntents = ["price", "availability", "size_colour", "product_advice", "delivery", "return", "order_status", "payment", "complaint", "unknown"] as const;
export type SupportIntent = (typeof supportIntents)[number];

export const supportLanguages = ["bn", "en", "mixed"] as const;
export type SupportLanguage = (typeof supportLanguages)[number];

/** Maps API intent keys to the labels the inbox UI already uses. */
export const intentLabels: Record<SupportIntent, Intent> = {
  price: "Product Price",
  availability: "Availability",
  size_colour: "Size or Colour",
  product_advice: "Product Advice",
  delivery: "Delivery Information",
  return: "Return or Exchange",
  order_status: "Order Status",
  payment: "Payment Inquiry",
  complaint: "Complaint",
  unknown: "Unknown",
};

/** Intents that always need an owner, whatever the confidence. */
export const ALWAYS_REVIEW_INTENTS: readonly SupportIntent[] = ["payment", "complaint"];
/** Classifications below this confidence (0–1) go to the approval inbox. */
export const MIN_AUTO_REPLY_CONFIDENCE = 0.75;

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const supportImageSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(1).max(4_000_000),
});

/** The classifier's structured output: the spec's six fields plus `alsoAsks` for multi-question messages. */
export const messageAnalysisSchema = z.object({
  intent: z.enum(supportIntents),
  product: z.string().nullable(),
  size: z.string().nullable(),
  colour: z.string().nullable(),
  language: z.enum(supportLanguages),
  confidence: z.number().min(0).max(1),
  /** Secondary intents in the same message, e.g. "Black L আছে? Dhaka delivery charge কত?" → availability + delivery. */
  alsoAsks: z.array(z.enum(supportIntents)).default([]),
});
export type MessageAnalysis = z.infer<typeof messageAnalysisSchema>;

export type FactSource = "product" | "policy" | "order" | "lookup";
export interface Fact {
  id: string;
  source: FactSource;
  text: string;
}

export type SupportDecision = "auto_reply" | "needs_approval";

export interface SupportReplyResult {
  analysis: MessageAnalysis;
  facts: Fact[];
  /** The reply text. For `needs_approval` this is a draft for the owner, not sent to the customer. */
  reply: string;
  decision: SupportDecision;
  /** Why the message was held for approval; empty for auto replies. */
  reasons: string[];
  /** "llm" when Gemini succeeded; "rules" when keyword fallback was used. */
  engine: AiEngine;
  /** Persistence metadata returned when saved to Supabase conversations/messages/ai_approvals. */
  conversationId?: string;
  customerMessageId?: string;
  aiMessageId?: string;
  approvalId?: string;
  duplicate?: boolean;
  dataSource?: "supabase" | "mock-fallback";
}

export const historyMessageSchema = z.object({
  sender: z.enum(["customer", "shop"]),
  body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});

export const supportRequestSchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(MAX_MESSAGE_LENGTH, `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`),
  /** Optional customer product image. The current pipeline keeps it attached to the request for future vision processing. */
  image: supportImageSchema.optional(),
  /** Recent turns for context (oldest first). Ignored when conversationId is persisted in Supabase (server loads isolated history). */
  history: z.array(historyMessageSchema).max(6).default([]),
  /** Existing Supabase conversation UUID to append to (strictly scoped to DEMO_SHOP_ID on server). */
  conversationId: z.string().trim().min(1).max(120).optional(),
  /** Persist conversation, messages, and approvals on the server. */
  persist: z.boolean().optional(),
  customerName: z.string().trim().min(1).max(160).optional(),
  channel: z.enum(["Simulator", "Messenger", "manual", "messenger"]).optional(),
  /** Client idempotency key to prevent duplicate messages and duplicate replies on retries. */
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});
export type SupportRequest = z.input<typeof supportRequestSchema>;
