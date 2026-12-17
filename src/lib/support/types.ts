import { z } from "zod";
import type { Intent } from "@/types";

// Shared (client-safe) contract for POST /api/support/reply. No secrets or LLM code here.

export const supportIntents = ["price", "availability", "size_colour", "delivery", "return", "order_status", "payment", "complaint", "unknown"] as const;
export type SupportIntent = (typeof supportIntents)[number];

export const supportLanguages = ["bn", "en", "mixed"] as const;
export type SupportLanguage = (typeof supportLanguages)[number];

/** Maps API intent keys to the labels the inbox UI already uses. */
export const intentLabels: Record<SupportIntent, Intent> = {
  price: "Product Price",
  availability: "Availability",
  size_colour: "Size or Colour",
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
export const MAX_IMAGE_DATA_LENGTH = 3_000_000;
export const supportedImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;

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
  /** "llm" when GEMINI_API_KEY is set; "rules" is the keyword fallback for credential-free demos. */
  engine: "llm" | "rules";
}

export const historyMessageSchema = z.object({
  sender: z.enum(["customer", "shop"]),
  body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});

export const supportRequestSchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(MAX_MESSAGE_LENGTH, `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`),
  image: z.object({
    name: z.string().trim().min(1).max(200),
    mimeType: z.enum(supportedImageTypes),
    data: z.string().min(1).max(MAX_IMAGE_DATA_LENGTH),
  }).optional(),
  /** Recent turns for context (oldest first). Used only to resolve references like "this one" or "XL আছে?". */
  history: z.array(historyMessageSchema).max(6).default([]),
});
export type SupportRequest = z.input<typeof supportRequestSchema>;
