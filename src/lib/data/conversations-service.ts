import { z } from "zod";
import { isValidUuid } from "@/lib/catalog";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import type { SupabaseErrorLike, SupabaseTableClient } from "@/lib/data/products-service";
import { intentLabels, type Fact, type SupportReplyResult } from "@/lib/support/types";
import type {
  AiApproval,
  AiEngine,
  ApprovalDecision,
  Conversation,
  ConversationStatus,
  FactReference,
  Intent,
  Message,
  Sentiment,
} from "@/types";

export type DbConversationChannel = "messenger" | "manual" | "other";
export type DbConversationStatus = "open" | "pending_review" | "resolved" | "closed";
export type DbMessageSenderType = "customer" | "owner" | "ai" | "system";

export interface ConversationRow {
  id: string;
  shop_id: string;
  channel: DbConversationChannel;
  external_customer_id: string | null;
  customer_name: string | null;
  status: DbConversationStatus;
  last_message_at: string | null;
  latest_intent?: string | null;
  latest_sentiment?: string | null;
  latest_confidence?: number | string | null;
  latest_engine?: AiEngine | null;
  priority?: "normal" | "high" | null;
  unread_count?: number | null;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  shop_id: string;
  conversation_id: string;
  sender_type: DbMessageSenderType;
  body: string;
  external_message_id: string | null;
  engine?: AiEngine | null;
  confidence?: number | string | null;
  analysis_metadata?: Record<string, unknown> | null;
  client_request_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiApprovalRow {
  id: string;
  shop_id: string;
  conversation_id: string;
  message_id: string | null;
  draft_text: string;
  final_text?: string | null;
  decision: ApprovalDecision;
  engine?: AiEngine | null;
  confidence?: number | string | null;
  intent?: string | null;
  sentiment?: string | null;
  reasons?: unknown;
  facts_used?: unknown;
  analysis_metadata?: Record<string, unknown> | null;
  sent_message_id?: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

const CONVERSATION_COLUMNS =
  "id, shop_id, channel, external_customer_id, customer_name, status, last_message_at, latest_intent, latest_sentiment, latest_confidence, latest_engine, priority, unread_count, created_at, updated_at";
const MESSAGE_COLUMNS =
  "id, shop_id, conversation_id, sender_type, body, external_message_id, engine, confidence, analysis_metadata, client_request_id, created_at, updated_at";
const APPROVAL_COLUMNS =
  "id, shop_id, conversation_id, message_id, draft_text, final_text, decision, engine, confidence, intent, sentiment, reasons, facts_used, analysis_metadata, sent_message_id, reviewed_by, reviewed_at, created_at, updated_at";

export const createConversationSchema = z.object({
  channel: z.enum(["messenger", "manual", "other", "Messenger", "Simulator"]).default("manual"),
  customerName: z.string().trim().min(1).max(160).default("Simulator customer"),
  externalCustomerId: z.string().trim().min(1).max(160).nullable().optional(),
});

export const createMessageSchema = z.object({
  senderType: z.enum(["customer", "owner", "ai", "system"]).default("customer"),
  body: z.string().trim().min(1, "Message cannot be empty").max(4000, "Message is too long"),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

export const updateConversationPatchSchema = z.object({
  status: z.enum([
    "open", "pending_review", "resolved", "closed",
    "Pending Review", "Approved", "Needs Human Reply", "Complaint", "Resolved",
  ]).optional(),
  priority: z.enum(["normal", "high"]).optional(),
  unread: z.number().int().min(0).optional(),
});

export const approveDraftSchema = z.object({
  editedText: z.string().trim().min(1, "Approved reply cannot be empty").max(4000, "Approved reply is too long").optional(),
});

function assertUuid(id: string, label: string): string {
  const trimmed = id.trim();
  if (!isValidUuid(trimmed)) {
    throw new HttpError(400, `Invalid ${label} ID format`);
  }
  return trimmed;
}

function stripUntrustedIds(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const copy = { ...(raw as Record<string, unknown>) };
  delete copy.shop_id;
  delete copy.shopId;
  return copy;
}

function mapSupabaseConversationError(error: SupabaseErrorLike, context: string): never {
  if (error.code === "22P02") {
    throw new HttpError(400, "Invalid identifier or value format.");
  }
  if (error.code === "23505") {
    throw new HttpError(409, "A conflicting conversation or message record already exists.");
  }
  if (error.code === "23514") {
    throw new HttpError(400, "Invalid conversation, message, or approval field value.");
  }
  if (error.code === "42703") {
    console.error("[supabase:conversations] missing Phase 3 columns", { context, code: error.code });
    throw new HttpError(503, "Database migration 0003_conversations_ai_metadata.sql must be applied in Supabase SQL Editor.");
  }
  if (error.code === "42501") {
    throw new HttpError(403, "You do not have permission to access this shop's conversations.");
  }
  console.error("[supabase:conversations] query failed", { context, code: error.code || "unknown" });
  throw new HttpError(503, "Conversation service is temporarily unavailable.");
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "CU";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" });
}

function formatUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return "Just now";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffMin = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  return date.toLocaleDateString("en-BD", { month: "short", day: "numeric" });
}

function normalizeChannelToDb(channel: string): DbConversationChannel {
  if (channel === "Messenger" || channel === "messenger") return "messenger";
  if (channel === "Simulator" || channel === "manual") return "manual";
  return "other";
}

function mapChannelToUi(channel: DbConversationChannel): Conversation["channel"] {
  return channel === "messenger" ? "Messenger" : "Simulator";
}

function mapStatusToDb(status: string): DbConversationStatus {
  switch (status) {
    case "Resolved":
    case "resolved":
      return "resolved";
    case "closed":
      return "closed";
    case "Pending Review":
    case "Needs Human Reply":
    case "Complaint":
    case "pending_review":
      return "pending_review";
    default:
      return "open";
  }
}

const VALID_INTENTS: readonly Intent[] = [
  "Product Price", "Availability", "Size or Colour", "Product Advice",
  "Delivery Information", "Return or Exchange", "Order Status",
  "Payment Inquiry", "Complaint", "Unknown",
];

function normalizeIntent(value: string | null | undefined): Intent {
  if (!value) return "Unknown";
  if ((VALID_INTENTS as readonly string[]).includes(value)) return value as Intent;
  if (value in intentLabels) return intentLabels[value as keyof typeof intentLabels];
  return "Unknown";
}

const VALID_SENTIMENTS: readonly Sentiment[] = ["Normal", "Positive", "Confused", "Urgent", "Angry", "Complaint"];

function normalizeSentiment(value: string | null | undefined): Sentiment {
  if (value && (VALID_SENTIMENTS as readonly string[]).includes(value)) return value as Sentiment;
  return "Normal";
}

function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function parseFactArray(raw: unknown): FactReference[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== "string" || typeof obj.text !== "string") return [];
    const source = obj.source === "product" || obj.source === "policy" || obj.source === "order" || obj.source === "lookup"
      ? obj.source
      : "lookup";
    return [{ id: obj.id, source, text: obj.text }];
  });
}

/** Allow-listed analysis metadata persisted in DB. Never includes secrets, API keys, or hidden prompts. */
export function buildSafeAnalysisMetadata(result: SupportReplyResult): Record<string, unknown> {
  return {
    intent: result.analysis.intent,
    intentLabel: intentLabels[result.analysis.intent],
    alsoAsks: result.analysis.alsoAsks,
    language: result.analysis.language,
    product: result.analysis.product,
    size: result.analysis.size,
    colour: result.analysis.colour,
    confidence: Number(result.analysis.confidence.toFixed(3)),
    engine: result.engine,
    decision: result.decision,
    reasons: result.reasons.slice(0, 10),
    factsUsed: result.facts.slice(0, 20).map((fact: Fact) => ({
      id: fact.id,
      source: fact.source,
      text: fact.text.slice(0, 500),
    })),
  };
}

export function deriveSentimentForResult(result: SupportReplyResult): Sentiment {
  const intents = [result.analysis.intent, ...result.analysis.alsoAsks];
  if (intents.includes("complaint")) return "Complaint";
  if (result.analysis.confidence < 0.6) return "Confused";
  return "Normal";
}

function deriveUiConversationStatus(row: ConversationRow, latestApproval: AiApproval | null): ConversationStatus {
  if (row.status === "resolved" || row.status === "closed") return "Resolved";
  const intent = normalizeIntent(row.latest_intent);
  if (row.priority === "high" || intent === "Complaint") {
    return latestApproval?.decision === "approved" && row.status === "open" ? "Approved" : "Complaint";
  }
  if (latestApproval) {
    if (latestApproval.decision === "pending") {
      return intent === "Payment Inquiry" ? "Needs Human Reply" : "Pending Review";
    }
    if (latestApproval.decision === "rejected") return "Needs Human Reply";
    if (latestApproval.decision === "approved") return "Approved";
  }
  if (row.status === "pending_review") return "Pending Review";
  return "Approved";
}

export function serializeMessageRow(row: MessageRow): Message {
  const confidence = toNumber(row.confidence);
  return {
    id: row.id,
    sender: row.sender_type === "customer" ? "customer" : row.sender_type === "ai" ? "ai" : "shop",
    body: row.body,
    time: formatMessageTime(row.created_at),
    engine: row.engine ?? undefined,
    confidence: confidence === null ? undefined : Math.round(confidence * 100),
    createdAt: row.created_at,
  };
}

export function serializeApprovalRow(row: AiApprovalRow): AiApproval {
  const confidence = toNumber(row.confidence);
  return {
    id: row.id,
    conversationId: row.conversation_id,
    messageId: row.message_id,
    draftText: row.draft_text,
    finalText: row.final_text ?? null,
    decision: row.decision,
    engine: row.engine ?? "rules",
    confidence: confidence === null ? null : Math.round(confidence * 100),
    intent: row.intent ?? null,
    sentiment: row.sentiment ?? null,
    reasons: parseStringArray(row.reasons),
    factsUsed: parseFactArray(row.facts_used),
    sentMessageId: row.sent_message_id ?? null,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeConversationRow(
  row: ConversationRow,
  messageRows: MessageRow[],
  approvalRows: AiApprovalRow[],
): Conversation {
  const messages = messageRows
    .filter(msg => msg.sender_type !== "system")
    .map(serializeMessageRow);
  const approvals = approvalRows.map(serializeApprovalRow);
  const latestApproval = approvals[0] ?? null;
  const lastCustomerMessage = [...messageRows].reverse().find(msg => msg.sender_type === "customer");
  const lastMessage = messageRows[messageRows.length - 1];
  const lastAiMessage = [...messageRows].reverse().find(msg => msg.sender_type === "ai");
  const lastAiFacts = parseFactArray(lastAiMessage?.analysis_metadata?.factsUsed);
  const rawConfidence = toNumber(row.latest_confidence);
  const confidencePct = rawConfidence !== null
    ? Math.round(rawConfidence * 100)
    : latestApproval?.confidence ?? 0;

  const customerName = row.customer_name?.trim() || "Simulator customer";
  const intent = normalizeIntent(row.latest_intent ?? latestApproval?.intent);
  const sentiment = normalizeSentiment(row.latest_sentiment ?? latestApproval?.sentiment);
  const engine: AiEngine | undefined = row.latest_engine ?? latestApproval?.engine ?? lastAiMessage?.engine ?? undefined;
  const factsUsed = latestApproval?.factsUsed?.length ? latestApproval.factsUsed : lastAiFacts;

  return {
    id: row.id,
    customer: {
      name: customerName,
      initials: initialsOf(customerName),
    },
    channel: mapChannelToUi(row.channel),
    preview: lastCustomerMessage?.body ?? lastMessage?.body ?? "No messages yet",
    intent,
    sentiment,
    confidence: confidencePct,
    aiDraft: latestApproval ? (latestApproval.finalText ?? latestApproval.draftText) : (lastAiMessage?.body ?? ""),
    status: deriveUiConversationStatus(row, latestApproval),
    unread: row.unread_count ?? 0,
    updatedAt: formatUpdatedAt(row.last_message_at ?? row.updated_at),
    priority: row.priority ?? (intent === "Complaint" ? "high" : "normal"),
    reviewReasons: latestApproval?.reasons ?? [],
    engine,
    factsUsed,
    latestApproval,
    approvals,
    messages,
  };
}

export function createConversationRepository(client: SupabaseTableClient, rawShopId: string) {
  const shopId = assertUuid(rawShopId, "shop");

  async function fetchConversationRow(id: string): Promise<ConversationRow> {
    const conversationId = assertUuid(id, "conversation");
    const { data, error } = await client
      .from("conversations")
      .select(CONVERSATION_COLUMNS)
      .eq("id", conversationId)
      .eq("shop_id", shopId)
      .maybeSingle<ConversationRow>();
    if (error) mapSupabaseConversationError(error, "fetchConversationRow");
    if (!data) throw notFound("Conversation");
    return data;
  }

  async function fetchMessagesForConversations(conversationIds: string[]): Promise<MessageRow[]> {
    if (!conversationIds.length) return [];
    const { data, error } = await client
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("shop_id", shopId)
      .in("conversation_id", conversationIds)
      .order("created_at", { ascending: true });
    if (error) mapSupabaseConversationError(error, "fetchMessagesForConversations");
    return (data as MessageRow[] | null) ?? [];
  }

  async function fetchApprovalsForConversations(conversationIds: string[]): Promise<AiApprovalRow[]> {
    if (!conversationIds.length) return [];
    const { data, error } = await client
      .from("ai_approvals")
      .select(APPROVAL_COLUMNS)
      .eq("shop_id", shopId)
      .in("conversation_id", conversationIds)
      .order("created_at", { ascending: false });
    if (error) mapSupabaseConversationError(error, "fetchApprovalsForConversations");
    return (data as AiApprovalRow[] | null) ?? [];
  }

  async function createConversation(rawInput: unknown = {}): Promise<Conversation> {
    const parsed = createConversationSchema.parse(stripUntrustedIds(rawInput));
    const { data, error } = await client
      .from("conversations")
      .insert({
        shop_id: shopId,
        channel: normalizeChannelToDb(parsed.channel),
        customer_name: parsed.customerName,
        external_customer_id: parsed.externalCustomerId ?? null,
        status: "open",
        priority: "normal",
        unread_count: 0,
      })
      .select(CONVERSATION_COLUMNS)
      .single<ConversationRow>();

    if (error) mapSupabaseConversationError(error, "createConversation");
    if (!data) throw new HttpError(500, "Conversation could not be created.");
    return serializeConversationRow(data, [], []);
  }

  async function listConversations(): Promise<Conversation[]> {
    // Fetch conversations, messages, and approvals in parallel (all scoped strictly to shop_id).
    const [convRes, msgRes, appRes] = await Promise.all([
      client
        .from("conversations")
        .select(CONVERSATION_COLUMNS)
        .eq("shop_id", shopId)
        .order("updated_at", { ascending: false }),
      client
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .eq("shop_id", shopId)
        .order("created_at", { ascending: true }),
      client
        .from("ai_approvals")
        .select(APPROVAL_COLUMNS)
        .eq("shop_id", shopId)
        .order("created_at", { ascending: false }),
    ]);

    if (convRes.error) mapSupabaseConversationError(convRes.error, "listConversations");
    if (msgRes.error) mapSupabaseConversationError(msgRes.error, "fetchMessagesForConversations");
    if (appRes.error) mapSupabaseConversationError(appRes.error, "fetchApprovalsForConversations");

    const rows = (convRes.data as ConversationRow[] | null) ?? [];
    if (!rows.length) return [];

    const messageRows = (msgRes.data as MessageRow[] | null) ?? [];
    const approvalRows = (appRes.data as AiApprovalRow[] | null) ?? [];

    const messagesByConv = new Map<string, MessageRow[]>();
    for (const msg of messageRows) {
      const list = messagesByConv.get(msg.conversation_id);
      if (list) list.push(msg);
      else messagesByConv.set(msg.conversation_id, [msg]);
    }
    const approvalsByConv = new Map<string, AiApprovalRow[]>();
    for (const approval of approvalRows) {
      const list = approvalsByConv.get(approval.conversation_id);
      if (list) list.push(approval);
      else approvalsByConv.set(approval.conversation_id, [approval]);
    }

    return rows.map(row =>
      serializeConversationRow(row, messagesByConv.get(row.id) ?? [], approvalsByConv.get(row.id) ?? []),
    );
  }

  async function getConversation(id: string): Promise<Conversation> {
    const row = await fetchConversationRow(id);
    const [messageRows, approvalRows] = await Promise.all([
      fetchMessagesForConversations([row.id]),
      fetchApprovalsForConversations([row.id]),
    ]);
    return serializeConversationRow(row, messageRows, approvalRows);
  }

  async function listMessages(conversationId: string): Promise<Message[]> {
    const row = await fetchConversationRow(conversationId);
    const messageRows = await fetchMessagesForConversations([row.id]);
    return messageRows.filter(msg => msg.sender_type !== "system").map(serializeMessageRow);
  }

  /** Strictly isolated per (conversation_id, shop_id) context for grounded AI turns. */
  async function getRecentHistory(
    conversationId: string,
    limit = 6,
  ): Promise<Array<{ sender: "customer" | "shop"; body: string }>> {
    const row = await fetchConversationRow(conversationId);
    const messageRows = await fetchMessagesForConversations([row.id]);
    return messageRows
      .filter(msg => msg.sender_type === "customer" || msg.sender_type === "owner" || msg.sender_type === "ai")
      .slice(-limit)
      .map(msg => ({
        sender: msg.sender_type === "customer" ? "customer" : "shop",
        body: msg.body,
      }));
  }

  async function createMessage(conversationId: string, rawInput: unknown): Promise<{ message: Message; duplicate: boolean }> {
    const conv = await fetchConversationRow(conversationId);
    const parsed = createMessageSchema.parse(stripUntrustedIds(rawInput));

    if (parsed.clientRequestId) {
      const { data: existing, error: lookupError } = await client
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .eq("shop_id", shopId)
        .eq("conversation_id", conv.id)
        .eq("client_request_id", parsed.clientRequestId)
        .maybeSingle<MessageRow>();
      if (lookupError) mapSupabaseConversationError(lookupError, "createMessage:idempotency");
      if (existing) {
        return { message: serializeMessageRow(existing), duplicate: true };
      }
    }

    const nowIso = new Date().toISOString();
    const { data, error } = await client
      .from("messages")
      .insert({
        shop_id: shopId,
        conversation_id: conv.id,
        sender_type: parsed.senderType,
        body: parsed.body,
        client_request_id: parsed.clientRequestId ?? null,
      })
      .select(MESSAGE_COLUMNS)
      .single<MessageRow>();

    if (error) mapSupabaseConversationError(error, "createMessage");
    if (!data) throw new HttpError(500, "Message could not be created.");

    await client
      .from("conversations")
      .update({ last_message_at: nowIso })
      .eq("id", conv.id)
      .eq("shop_id", shopId);

    return { message: serializeMessageRow(data), duplicate: false };
  }

  async function findExistingTurnByClientRequestId(conversationId: string, clientRequestId: string): Promise<{
    customerMessage: MessageRow;
    aiMessage: MessageRow | null;
    approval: AiApprovalRow | null;
  } | null> {
    const { data: existingCustomer, error } = await client
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("shop_id", shopId)
      .eq("conversation_id", conversationId)
      .eq("client_request_id", clientRequestId)
      .maybeSingle<MessageRow>();

    if (error) mapSupabaseConversationError(error, "findExistingTurnByClientRequestId");
    if (!existingCustomer) return null;

    const [{ data: existingApproval }, { data: existingAi }] = await Promise.all([
      client
        .from("ai_approvals")
        .select(APPROVAL_COLUMNS)
        .eq("shop_id", shopId)
        .eq("conversation_id", conversationId)
        .eq("message_id", existingCustomer.id)
        .maybeSingle<AiApprovalRow>(),
      client
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .eq("shop_id", shopId)
        .eq("conversation_id", conversationId)
        .eq("client_request_id", `${clientRequestId}:reply`)
        .maybeSingle<MessageRow>(),
    ]);

    return {
      customerMessage: existingCustomer,
      aiMessage: existingAi ?? null,
      approval: existingApproval ?? null,
    };
  }

  async function recordAiTurn({
    conversationId,
    customerBody,
    result,
    clientRequestId,
  }: {
    conversationId: string;
    customerBody: string;
    result: SupportReplyResult;
    clientRequestId?: string;
  }): Promise<{
    conversationId: string;
    customerMessageId: string;
    aiMessageId?: string;
    approvalId?: string;
    duplicate: boolean;
  }> {
    const conv = await fetchConversationRow(conversationId);

    if (clientRequestId) {
      const existing = await findExistingTurnByClientRequestId(conv.id, clientRequestId);
      if (existing) {
        return {
          conversationId: conv.id,
          customerMessageId: existing.customerMessage.id,
          aiMessageId: existing.aiMessage?.id,
          approvalId: existing.approval?.id,
          duplicate: true,
        };
      }
    }

    const nowIso = new Date().toISOString();
    const safeMetadata = buildSafeAnalysisMetadata(result);
    const sentiment = deriveSentimentForResult(result);
    const intentLabel = intentLabels[result.analysis.intent];
    const isComplaint = result.analysis.intent === "complaint" || result.analysis.alsoAsks.includes("complaint");

    const { data: customerRow, error: customerError } = await client
      .from("messages")
      .insert({
        shop_id: shopId,
        conversation_id: conv.id,
        sender_type: "customer",
        body: customerBody,
        client_request_id: clientRequestId ?? null,
      })
      .select(MESSAGE_COLUMNS)
      .single<MessageRow>();

    if (customerError) mapSupabaseConversationError(customerError, "recordAiTurn:customerMessage");
    if (!customerRow) throw new HttpError(500, "Customer message could not be saved.");

    let aiMessageId: string | undefined;
    let approvalId: string | undefined;

    if (result.decision === "auto_reply") {
      const { data: aiRow, error: aiError } = await client
        .from("messages")
        .insert({
          shop_id: shopId,
          conversation_id: conv.id,
          sender_type: "ai",
          body: result.reply,
          engine: result.engine,
          confidence: Number(result.analysis.confidence.toFixed(3)),
          analysis_metadata: safeMetadata,
          client_request_id: clientRequestId ? `${clientRequestId}:reply` : null,
        })
        .select(MESSAGE_COLUMNS)
        .single<MessageRow>();

      if (aiError) mapSupabaseConversationError(aiError, "recordAiTurn:aiMessage");
      aiMessageId = aiRow?.id;
    } else {
      const { data: approvalRow, error: approvalError } = await client
        .from("ai_approvals")
        .insert({
          shop_id: shopId,
          conversation_id: conv.id,
          message_id: customerRow.id,
          draft_text: result.reply,
          decision: "pending",
          engine: result.engine,
          confidence: Number(result.analysis.confidence.toFixed(3)),
          intent: intentLabel,
          sentiment,
          reasons: result.reasons,
          facts_used: result.facts.map(fact => ({ id: fact.id, source: fact.source, text: fact.text })),
          analysis_metadata: safeMetadata,
        })
        .select(APPROVAL_COLUMNS)
        .single<AiApprovalRow>();

      if (approvalError) mapSupabaseConversationError(approvalError, "recordAiTurn:approval");
      approvalId = approvalRow?.id;
    }

    const nextPriority = isComplaint || conv.priority === "high" ? "high" : "normal";
    const { error: convUpdateError } = await client
      .from("conversations")
      .update({
        status: result.decision === "needs_approval" ? "pending_review" : "open",
        latest_intent: intentLabel,
        latest_sentiment: sentiment,
        latest_confidence: Number(result.analysis.confidence.toFixed(3)),
        latest_engine: result.engine,
        priority: nextPriority,
        unread_count: result.decision === "needs_approval" ? (conv.unread_count ?? 0) + 1 : 0,
        last_message_at: nowIso,
      })
      .eq("id", conv.id)
      .eq("shop_id", shopId);

    if (convUpdateError) mapSupabaseConversationError(convUpdateError, "recordAiTurn:updateConversation");

    return {
      conversationId: conv.id,
      customerMessageId: customerRow.id,
      aiMessageId,
      approvalId,
      duplicate: false,
    };
  }

  async function updateConversation(id: string, rawInput: unknown): Promise<Conversation> {
    const conv = await fetchConversationRow(id);
    const parsed = updateConversationPatchSchema.parse(stripUntrustedIds(rawInput));

    const patch: Record<string, unknown> = {};
    if (parsed.status !== undefined) {
      patch.status = mapStatusToDb(parsed.status);
      if (parsed.status === "Complaint") patch.priority = "high";
      if (parsed.status === "Resolved" || parsed.status === "resolved") patch.unread_count = 0;
    }
    if (parsed.priority !== undefined) patch.priority = parsed.priority;
    if (parsed.unread !== undefined) patch.unread_count = parsed.unread;

    if (Object.keys(patch).length > 0) {
      const { error } = await client
        .from("conversations")
        .update(patch)
        .eq("id", conv.id)
        .eq("shop_id", shopId);
      if (error) mapSupabaseConversationError(error, "updateConversation");
    }

    return getConversation(conv.id);
  }

  async function sendOwnerReply(conversationId: string, body: string): Promise<Conversation> {
    const conv = await fetchConversationRow(conversationId);
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 4000) {
      throw new HttpError(400, "Reply message must be between 1 and 4000 characters.");
    }

    const nowIso = new Date().toISOString();
    const { error: msgError } = await client
      .from("messages")
      .insert({
        shop_id: shopId,
        conversation_id: conv.id,
        sender_type: "owner",
        body: trimmed,
      })
      .select(MESSAGE_COLUMNS)
      .single<MessageRow>();
    if (msgError) mapSupabaseConversationError(msgError, "sendOwnerReply:insertMessage");

    const { error: convError } = await client
      .from("conversations")
      .update({
        status: "open",
        unread_count: 0,
        last_message_at: nowIso,
      })
      .eq("id", conv.id)
      .eq("shop_id", shopId);
    if (convError) mapSupabaseConversationError(convError, "sendOwnerReply:updateConversation");

    return getConversation(conv.id);
  }

  async function listApprovals(options: { decision?: ApprovalDecision; conversationId?: string } = {}): Promise<AiApproval[]> {
    let query = client
      .from("ai_approvals")
      .select(APPROVAL_COLUMNS)
      .eq("shop_id", shopId);

    if (options.decision) query = query.eq("decision", options.decision);
    if (options.conversationId) {
      const convId = assertUuid(options.conversationId, "conversation");
      query = query.eq("conversation_id", convId);
    }

    const { data, error } = await query.order("created_at", { ascending: false });
    if (error) mapSupabaseConversationError(error, "listApprovals");
    return ((data as AiApprovalRow[] | null) ?? []).map(serializeApprovalRow);
  }

  async function fetchApprovalRow(id: string): Promise<AiApprovalRow> {
    const approvalId = assertUuid(id, "approval");
    const { data, error } = await client
      .from("ai_approvals")
      .select(APPROVAL_COLUMNS)
      .eq("id", approvalId)
      .eq("shop_id", shopId)
      .maybeSingle<AiApprovalRow>();
    if (error) mapSupabaseConversationError(error, "fetchApprovalRow");
    if (!data) throw notFound("Approval draft");
    return data;
  }

  async function approveDraft(
    approvalId: string,
    rawInput: unknown = {},
  ): Promise<{ approval: AiApproval; message: Message; conversation: Conversation }> {
    const existing = await fetchApprovalRow(approvalId);
    if (existing.decision !== "pending" || existing.sent_message_id) {
      throw new HttpError(409, `This approval draft has already been ${existing.decision}.`);
    }

    const parsed = approveDraftSchema.parse(stripUntrustedIds(rawInput));
    const finalText = parsed.editedText ?? existing.draft_text;
    const nowIso = new Date().toISOString();

    const { data: sentMessageRow, error: msgError } = await client
      .from("messages")
      .insert({
        shop_id: shopId,
        conversation_id: existing.conversation_id,
        sender_type: "owner",
        body: finalText,
        engine: existing.engine ?? "rules",
        confidence: existing.confidence ?? null,
        analysis_metadata: existing.analysis_metadata ?? null,
      })
      .select(MESSAGE_COLUMNS)
      .single<MessageRow>();

    if (msgError) mapSupabaseConversationError(msgError, "approveDraft:insertMessage");
    if (!sentMessageRow) throw new HttpError(500, "Approved reply could not be saved.");

    const { data: updatedApproval, error: approvalError } = await client
      .from("ai_approvals")
      .update({
        decision: "approved",
        final_text: finalText,
        reviewed_at: nowIso,
        sent_message_id: sentMessageRow.id,
      })
      .eq("id", existing.id)
      .eq("shop_id", shopId)
      .select(APPROVAL_COLUMNS)
      .single<AiApprovalRow>();

    if (approvalError) mapSupabaseConversationError(approvalError, "approveDraft:updateApproval");

    const { data: remainingPending } = await client
      .from("ai_approvals")
      .select("id")
      .eq("shop_id", shopId)
      .eq("conversation_id", existing.conversation_id)
      .eq("decision", "pending");
    const pendingCount = Array.isArray(remainingPending) ? remainingPending.length : 0;

    const { error: convError } = await client
      .from("conversations")
      .update({
        status: pendingCount > 0 ? "pending_review" : "open",
        unread_count: pendingCount,
        last_message_at: nowIso,
      })
      .eq("id", existing.conversation_id)
      .eq("shop_id", shopId);
    if (convError) mapSupabaseConversationError(convError, "approveDraft:updateConversation");

    const conversation = await getConversation(existing.conversation_id);
    return {
      approval: serializeApprovalRow(updatedApproval ?? { ...existing, decision: "approved", final_text: finalText, sent_message_id: sentMessageRow.id, reviewed_at: nowIso }),
      message: serializeMessageRow(sentMessageRow),
      conversation,
    };
  }

  async function rejectDraft(approvalId: string): Promise<{ approval: AiApproval; conversation: Conversation }> {
    const existing = await fetchApprovalRow(approvalId);
    if (existing.decision !== "pending") {
      throw new HttpError(409, `This approval draft has already been ${existing.decision}.`);
    }

    const nowIso = new Date().toISOString();
    const { data: updatedApproval, error: approvalError } = await client
      .from("ai_approvals")
      .update({
        decision: "rejected",
        reviewed_at: nowIso,
      })
      .eq("id", existing.id)
      .eq("shop_id", shopId)
      .select(APPROVAL_COLUMNS)
      .single<AiApprovalRow>();

    if (approvalError) mapSupabaseConversationError(approvalError, "rejectDraft:updateApproval");

    const { data: remainingPending } = await client
      .from("ai_approvals")
      .select("id")
      .eq("shop_id", shopId)
      .eq("conversation_id", existing.conversation_id)
      .eq("decision", "pending");
    const pendingCount = Array.isArray(remainingPending) ? remainingPending.length : 0;

    const { error: convError } = await client
      .from("conversations")
      .update({
        status: "pending_review",
        unread_count: pendingCount,
      })
      .eq("id", existing.conversation_id)
      .eq("shop_id", shopId);
    if (convError) mapSupabaseConversationError(convError, "rejectDraft:updateConversation");

    const conversation = await getConversation(existing.conversation_id);
    return {
      approval: serializeApprovalRow(updatedApproval ?? { ...existing, decision: "rejected", reviewed_at: nowIso }),
      conversation,
    };
  }

  return {
    shopId,
    createConversation,
    listConversations,
    getConversation,
    listMessages,
    getRecentHistory,
    createMessage,
    findExistingTurnByClientRequestId,
    recordAiTurn,
    updateConversation,
    sendOwnerReply,
    listApprovals,
    approveDraft,
    rejectDraft,
  };
}
