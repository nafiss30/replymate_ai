import { demoId, demoStore, findDemoIndex } from "@/lib/data/demo-store";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import { productsDataSource, type OwnerRepoContext, type ProductsDataSource } from "@/lib/data/catalog-repository";
import { calculateOrder, conversationInputSchema, conversationUpdateSchema, deliveryFeeForZone, manualPaymentInputSchema, orderInputSchema } from "@/lib/operations";
import type { SupportReplyResult } from "@/lib/support/types";
import type {
  AiApproval,
  AnalyticsOverview,
  ApprovalDecision,
  Conversation,
  Message,
  Order,
  OrderPaymentStatus,
  OrderStatus,
  Payment,
  PaymentStatus,
} from "@/types";

const now = () => new Date().toISOString();

export function conversationsDataSource(ownerCtx?: OwnerRepoContext): ProductsDataSource {
  return productsDataSource(ownerCtx);
}

export function ordersDataSource(ownerCtx?: OwnerRepoContext): ProductsDataSource {
  return productsDataSource(ownerCtx);
}

async function userConversationsRepo(ownerCtx?: OwnerRepoContext) {
  if (!ownerCtx) {
    throw new HttpError(401, "Authentication required");
  }
  const { getUserConversationRepository } = await import("@/lib/data/supabase-conversations");
  return getUserConversationRepository(ownerCtx);
}

async function userOrdersRepo(ownerCtx?: OwnerRepoContext) {
  if (!ownerCtx) {
    throw new HttpError(401, "Authentication required");
  }
  const { getUserOrderRepository } = await import("@/lib/data/supabase-orders");
  return getUserOrderRepository(ownerCtx);
}

export async function createConversation(input: unknown = {}, ownerCtx?: OwnerRepoContext): Promise<Conversation> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).createConversation(input);
  }
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const customerName = typeof obj.customerName === "string" && obj.customerName.trim() ? obj.customerName.trim() : "Simulator customer";
  const conversation: Conversation = {
    id: demoId("conv"),
    customer: { name: customerName, initials: customerName.slice(0, 2).toUpperCase() },
    channel: obj.channel === "Messenger" || obj.channel === "messenger" ? "Messenger" : "Simulator",
    preview: "No messages yet",
    intent: "Unknown",
    sentiment: "Normal",
    confidence: 0,
    aiDraft: "",
    status: "Pending Review",
    unread: 0,
    updatedAt: "Just now",
    priority: "normal",
    reviewReasons: [],
    messages: [],
  };
  demoStore.conversations.unshift(conversation);
  return structuredClone(conversation);
}

export async function listConversations(ownerCtx?: OwnerRepoContext): Promise<Conversation[]> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).listConversations();
  }
  return structuredClone(demoStore.conversations);
}

export async function getConversation(id: string, ownerCtx?: OwnerRepoContext): Promise<Conversation> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).getConversation(id);
  }
  const conversation = demoStore.conversations.find(item => item.id === id);
  if (!conversation) throw notFound("Conversation");
  return structuredClone(conversation);
}

export async function listConversationMessages(conversationId: string, ownerCtx?: OwnerRepoContext): Promise<Message[]> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).listMessages(conversationId);
  }
  return (await getConversation(conversationId)).messages;
}

export async function createConversationMessage(
  conversationId: string,
  input: unknown,
  ownerCtx?: OwnerRepoContext,
): Promise<{ message: Message; duplicate: boolean }> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).createMessage(conversationId, input);
  }
  const index = findDemoIndex(demoStore.conversations, conversationId);
  if (index < 0) throw notFound("Conversation");
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const body = typeof obj.body === "string" ? obj.body.trim() : "";
  if (!body) throw new HttpError(400, "Message cannot be empty");
  const senderType = obj.senderType === "owner" ? "shop" : obj.senderType === "ai" ? "ai" : "customer";
  const message: Message = {
    id: demoId("msg"),
    sender: senderType,
    body,
    time: new Date().toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" }),
    createdAt: now(),
  };
  demoStore.conversations[index].messages.push(message);
  if (senderType === "customer") demoStore.conversations[index].preview = body;
  demoStore.conversations[index].updatedAt = "Just now";
  return { message: structuredClone(message), duplicate: false };
}

export async function getRecentConversationHistory(
  conversationId: string,
  limit = 6,
  ownerCtx?: OwnerRepoContext,
): Promise<Array<{ sender: "customer" | "shop"; body: string }>> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).getRecentHistory(conversationId, limit);
  }
  const conv = await getConversation(conversationId);
  return conv.messages
    .filter(msg => !(msg.sender === "ai" && msg.time === "Draft"))
    .slice(-limit)
    .map(msg => ({ sender: msg.sender === "customer" ? "customer" : "shop", body: msg.body }));
}

export async function recordAiConversationTurn(
  params: {
    conversationId: string;
    customerBody: string;
    result: SupportReplyResult;
    clientRequestId?: string;
  },
  ownerCtx?: OwnerRepoContext,
): Promise<{
  conversationId: string;
  customerMessageId: string;
  aiMessageId?: string;
  approvalId?: string;
  duplicate: boolean;
}> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).recordAiTurn(params);
  }
  const index = findDemoIndex(demoStore.conversations, params.conversationId);
  if (index < 0) throw notFound("Conversation");
  const conv = demoStore.conversations[index];
  const customerMessageId = demoId("msg");
  const time = new Date().toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" });
  conv.messages.push({ id: customerMessageId, sender: "customer", body: params.customerBody, time });
  conv.preview = params.customerBody;
  conv.confidence = Math.round(params.result.analysis.confidence * 100);
  conv.engine = params.result.engine;
  conv.factsUsed = params.result.facts;
  conv.reviewReasons = params.result.reasons;
  conv.updatedAt = "Just now";
  if (params.result.decision === "auto_reply") {
    const aiMessageId = demoId("ai");
    conv.messages.push({ id: aiMessageId, sender: "ai", body: params.result.reply, time, engine: params.result.engine, confidence: conv.confidence });
    conv.aiDraft = params.result.reply;
    conv.status = "Approved";
    return { conversationId: conv.id, customerMessageId, aiMessageId, duplicate: false };
  }
  const approvalId = demoId("apr");
  const approval: AiApproval = {
    id: approvalId,
    conversationId: conv.id,
    messageId: customerMessageId,
    draftText: params.result.reply,
    finalText: null,
    decision: "pending",
    engine: params.result.engine,
    confidence: conv.confidence,
    intent: conv.intent,
    sentiment: conv.sentiment,
    reasons: params.result.reasons,
    factsUsed: params.result.facts,
    createdAt: now(),
    updatedAt: now(),
  };
  conv.aiDraft = params.result.reply;
  conv.status = params.result.analysis.intent === "complaint" ? "Complaint" : params.result.analysis.intent === "payment" ? "Needs Human Reply" : "Pending Review";
  conv.latestApproval = approval;
  conv.approvals = [approval, ...(conv.approvals ?? [])];
  return { conversationId: conv.id, customerMessageId, approvalId, duplicate: false };
}

export async function sendOwnerConversationReply(
  conversationId: string,
  body: string,
  ownerCtx?: OwnerRepoContext,
): Promise<Conversation> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).sendOwnerReply(conversationId, body);
  }
  const conv = await getConversation(conversationId);
  return updateConversation(conversationId, {
    aiDraft: body,
    status: "Approved",
    unread: 0,
    messages: [
      ...conv.messages.filter(message => !(message.sender === "ai" && message.time === "Draft")),
      { id: demoId("shop"), sender: "shop", body, time: new Date().toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" }) },
    ],
  });
}

export async function listApprovals(
  options: { decision?: ApprovalDecision; conversationId?: string } = {},
  ownerCtx?: OwnerRepoContext,
): Promise<AiApproval[]> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).listApprovals(options);
  }
  const all = demoStore.conversations.flatMap(conv => conv.approvals ?? []);
  return structuredClone(
    all.filter(item =>
      (!options.decision || item.decision === options.decision)
      && (!options.conversationId || item.conversationId === options.conversationId),
    ),
  );
}

export async function approveAiDraft(
  approvalId: string,
  input: unknown = {},
  ownerCtx?: OwnerRepoContext,
): Promise<{ approval: AiApproval; message: Message; conversation: Conversation }> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).approveDraft(approvalId, input);
  }
  for (const conv of demoStore.conversations) {
    const approval = conv.approvals?.find(item => item.id === approvalId);
    if (!approval) continue;
    if (approval.decision !== "pending") throw new HttpError(409, `This approval draft has already been ${approval.decision}.`);
    const edited = (input && typeof input === "object" ? (input as { editedText?: string }).editedText : undefined)?.trim();
    const finalText = edited || approval.draftText;
    const message: Message = {
      id: demoId("shop"),
      sender: "shop",
      body: finalText,
      time: new Date().toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" }),
    };
    conv.messages.push(message);
    approval.decision = "approved";
    approval.finalText = finalText;
    approval.sentMessageId = message.id;
    approval.reviewedAt = now();
    conv.latestApproval = approval;
    conv.aiDraft = finalText;
    conv.status = "Approved";
    conv.unread = 0;
    return { approval: structuredClone(approval), message: structuredClone(message), conversation: structuredClone(conv) };
  }
  throw notFound("Approval draft");
}

export async function rejectAiDraft(
  approvalId: string,
  ownerCtx?: OwnerRepoContext,
): Promise<{ approval: AiApproval; conversation: Conversation }> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).rejectDraft(approvalId);
  }
  for (const conv of demoStore.conversations) {
    const approval = conv.approvals?.find(item => item.id === approvalId);
    if (!approval) continue;
    if (approval.decision !== "pending") throw new HttpError(409, `This approval draft has already been ${approval.decision}.`);
    approval.decision = "rejected";
    approval.reviewedAt = now();
    conv.latestApproval = approval;
    conv.status = "Needs Human Reply";
    return { approval: structuredClone(approval), conversation: structuredClone(conv) };
  }
  throw notFound("Approval draft");
}

export async function upsertConversation(input: Conversation, ownerCtx?: OwnerRepoContext): Promise<Conversation> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return createConversation({ channel: input.channel, customerName: input.customer?.name || "Simulator customer" }, ownerCtx);
  }
  const conversation = conversationInputSchema.parse(input) as Conversation;
  demoStore.conversations = [conversation, ...demoStore.conversations.filter(item => item.id !== conversation.id)];
  return structuredClone(conversation);
}

export async function updateConversation(id: string, input: Partial<Conversation>, ownerCtx?: OwnerRepoContext): Promise<Conversation> {
  if (conversationsDataSource(ownerCtx) === "supabase") {
    return (await userConversationsRepo(ownerCtx)).updateConversation(id, input);
  }
  const changes = conversationUpdateSchema.parse(input);
  const index = findDemoIndex(demoStore.conversations, id);
  if (index < 0) throw notFound("Conversation");
  const updated = { ...demoStore.conversations[index], ...changes, updatedAt: now() } as Conversation;
  demoStore.conversations[index] = updated;
  return structuredClone(updated);
}

export async function listOrders(ownerCtx?: OwnerRepoContext): Promise<Order[]> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).listOrders();
  }
  return structuredClone(demoStore.orders);
}

export async function getOrder(id: string, ownerCtx?: OwnerRepoContext): Promise<Order> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).getOrder(id);
  }
  const order = demoStore.orders.find(item => item.id === id);
  if (!order) throw notFound("Order");
  return structuredClone(order);
}

function nextOrderId(): string {
  const largest = demoStore.orders.reduce((max, order) => Math.max(max, Number(order.id.match(/\d+/)?.[0] ?? 0)), 2040);
  return `RM-${largest + 1}`;
}

export async function createOrderWithMeta(
  input: unknown,
  ownerCtx?: OwnerRepoContext,
): Promise<{ order: Order; reused: boolean }> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).createOrder(input);
  }
  const fields = orderInputSchema.parse(input);
  const deliveryCharge = deliveryFeeForZone(fields.zone);
  const totals = calculateOrder(fields.items, deliveryCharge);
  const orderId = nextOrderId();
  const paymentStatus: OrderPaymentStatus = fields.paymentMethod === "Cash on Delivery"
    ? "unpaid"
    : fields.paymentReference
      ? "manual_review"
      : "unpaid";
  const order: Order = {
    ...fields,
    ...totals,
    id: orderId,
    orderNumber: orderId,
    paymentStatus,
    paymentReference: fields.paymentReference ?? null,
    status: "Pending",
    createdAt: now(),
  };
  demoStore.orders.unshift(order);
  return { order: structuredClone(order), reused: false };
}

/** Public customer checkout confirmation scoped strictly to the HMAC-signed shopId. */
export async function createOrderForVerifiedCheckout(
  signedShopId: string,
  input: unknown,
): Promise<{ order: Order; reused: boolean }> {
  const { getVerifiedCheckoutOrderRepository } = await import("@/lib/data/supabase-orders");
  return getVerifiedCheckoutOrderRepository(signedShopId).createOrder(input);
}

export async function createOrder(input: unknown, ownerCtx?: OwnerRepoContext): Promise<Order> {
  return (await createOrderWithMeta(input, ownerCtx)).order;
}

export async function updateOrderStatus(
  id: string,
  status: OrderStatus | string,
  ownerCtx?: OwnerRepoContext,
): Promise<Order> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).updateOrderStatus(id, status);
  }
  const index = findDemoIndex(demoStore.orders, id);
  if (index < 0) throw notFound("Order");
  demoStore.orders[index] = { ...demoStore.orders[index], status: status as OrderStatus };
  return structuredClone(demoStore.orders[index]);
}

export async function updateOrderPaymentStatus(
  id: string,
  input: unknown,
  ownerCtx?: OwnerRepoContext,
): Promise<Order> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).updateOrderPaymentStatus(id, input);
  }
  const index = findDemoIndex(demoStore.orders, id);
  if (index < 0) throw notFound("Order");
  const obj = (input && typeof input === "object" ? input : {}) as { paymentStatus?: OrderPaymentStatus; paymentReference?: string | null };
  demoStore.orders[index] = {
    ...demoStore.orders[index],
    paymentStatus: obj.paymentStatus ?? demoStore.orders[index].paymentStatus,
    paymentReference: obj.paymentReference !== undefined ? obj.paymentReference : demoStore.orders[index].paymentReference,
  };
  return structuredClone(demoStore.orders[index]);
}

export async function listPayments(ownerCtx?: OwnerRepoContext): Promise<Payment[]> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).listPayments();
  }
  return structuredClone(demoStore.payments);
}

export async function createManualPayment(input: unknown, ownerCtx?: OwnerRepoContext): Promise<Payment> {
  const fields = manualPaymentInputSchema.parse(input);
  if (ordersDataSource(ownerCtx) === "supabase") {
    const updated = await updateOrderPaymentStatus(
      fields.orderId,
      { paymentStatus: "manual_review", paymentReference: fields.transactionId },
      ownerCtx,
    );
    return {
      id: updated.id,
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      customer: updated.customer,
      method: updated.paymentMethod,
      transactionId: updated.paymentReference ?? fields.transactionId,
      amount: updated.total,
      status: "Pending",
      paymentStatus: "manual_review",
      submittedAt: updated.createdAt,
    };
  }
  const payment: Payment = { ...fields, id: demoId("PAY"), status: "Pending", submittedAt: now() };
  demoStore.payments.unshift(payment);
  return structuredClone(payment);
}

export async function reviewPayment(
  id: string,
  status: Extract<PaymentStatus, "Verified" | "Rejected">,
  ownerCtx?: OwnerRepoContext,
): Promise<Payment> {
  if (ordersDataSource(ownerCtx) === "supabase") {
    return (await userOrdersRepo(ownerCtx)).reviewPayment(id, status);
  }
  const index = findDemoIndex(demoStore.payments, id);
  if (index < 0) throw notFound("Payment");
  demoStore.payments[index] = { ...demoStore.payments[index], status };
  return structuredClone(demoStore.payments[index]);
}

export function computeAnalyticsOverview(conversations: Conversation[], orders: Order[]): AnalyticsOverview {
  const messages = conversations.flatMap(item => item.messages);
  const aiReplies = messages.filter(message => message.sender === "ai" || message.sender === "shop").length;
  const confidenceTotal = conversations.reduce((sum, item) => sum + item.confidence, 0);
  const countBy = <T extends string>(values: T[]) => new Map<T, number>(values.map(value => [value, values.filter(item => item === value).length]));
  const orderCounts = countBy(orders.map(order => order.status));
  const intentCounts = countBy(conversations.map(item => item.intent));
  const sentimentCounts = countBy(conversations.map(item => item.sentiment));

  return {
    generatedAt: now(),
    totals: {
      conversations: conversations.length,
      messages: messages.length,
      aiReplies,
      pendingApprovals: conversations.filter(item => item.status === "Pending Review" || item.status === "Needs Human Reply").length,
      complaints: conversations.filter(item => item.status === "Complaint").length,
      orders: orders.length,
      deliveredOrders: orderCounts.get("Delivered") ?? 0,
      revenue: orders.filter(order => order.status !== "Cancelled").reduce((sum, order) => sum + order.total, 0),
      automationRate: messages.length ? Math.round((aiReplies / messages.length) * 1000) / 10 : 0,
      averageConfidence: conversations.length ? Math.round((confidenceTotal / conversations.length) * 10) / 10 : 0,
    },
    orderSummary: Array.from(orderCounts, ([name, value]) => ({ name, value })),
    intentSummary: Array.from(intentCounts, ([intent, count]) => ({ intent, count })),
    sentimentSummary: Array.from(sentimentCounts, ([sentiment, count]) => ({ sentiment, count })),
  };
}

export async function analyticsOverview(ownerCtx?: OwnerRepoContext): Promise<AnalyticsOverview> {
  const [conversations, orders] = await Promise.all([listConversations(ownerCtx), listOrders(ownerCtx)]);
  return computeAnalyticsOverview(conversations, orders);
}
