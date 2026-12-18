import { connectToDatabase } from "@/lib/db/mongodb";
import { demoId, demoMode, demoStore, findDemoIndex } from "@/lib/data/demo-store";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import { productsDataSource, type ProductsDataSource } from "@/lib/data/catalog-repository";
import { calculateOrder, conversationInputSchema, conversationUpdateSchema, deliveryFeeForZone, manualPaymentInputSchema, orderInputSchema } from "@/lib/operations";
import type { SupportReplyResult } from "@/lib/support/types";
import { ConversationModel, serializeConversation, type ConversationDocument } from "@/models/conversation";
import { OrderModel, serializeOrder, type OrderDocument } from "@/models/order";
import { PaymentModel, serializePayment, type PaymentDocument } from "@/models/payment";
import type { AiApproval, AnalyticsOverview, ApprovalDecision, Conversation, Message, Order, OrderPaymentStatus, OrderStatus, Payment, PaymentStatus } from "@/types";

const now = () => new Date().toISOString();

export function conversationsDataSource(): ProductsDataSource {
  return productsDataSource();
}

export function ordersDataSource(): ProductsDataSource {
  return productsDataSource();
}

async function supabaseConversations() {
  const { getSupabaseConversationRepository } = await import("@/lib/data/supabase-conversations");
  return getSupabaseConversationRepository();
}

async function supabaseOrders() {
  const { getSupabaseOrderRepository } = await import("@/lib/data/supabase-orders");
  return getSupabaseOrderRepository();
}

function conversationDocument(conversation: Conversation) {
  return {
    conversationId: conversation.id, customer: conversation.customer, channel: conversation.channel,
    preview: conversation.preview, intent: conversation.intent, sentiment: conversation.sentiment,
    confidence: conversation.confidence, aiDraft: conversation.aiDraft, status: conversation.status,
    unread: conversation.unread, priority: conversation.priority, reviewReasons: conversation.reviewReasons,
    messages: conversation.messages,
  };
}

export async function createConversation(input: unknown = {}): Promise<Conversation> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).createConversation(input);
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

export async function listConversations(): Promise<Conversation[]> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).listConversations();
  }
  if (demoMode()) return structuredClone(demoStore.conversations);
  await connectToDatabase();
  const docs = await ConversationModel.find().sort({ updatedAt: -1 }).lean<ConversationDocument[]>();
  return docs.map(serializeConversation);
}

export async function getConversation(id: string): Promise<Conversation> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).getConversation(id);
  }
  if (demoMode()) {
    const conversation = demoStore.conversations.find(item => item.id === id);
    if (!conversation) throw notFound("Conversation");
    return structuredClone(conversation);
  }
  await connectToDatabase();
  const doc = await ConversationModel.findOne({ conversationId: id }).lean<ConversationDocument>();
  if (!doc) throw notFound("Conversation");
  return serializeConversation(doc);
}

export async function listConversationMessages(conversationId: string): Promise<Message[]> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).listMessages(conversationId);
  }
  return (await getConversation(conversationId)).messages;
}

export async function createConversationMessage(conversationId: string, input: unknown): Promise<{ message: Message; duplicate: boolean }> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).createMessage(conversationId, input);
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

export async function getRecentConversationHistory(conversationId: string, limit = 6): Promise<Array<{ sender: "customer" | "shop"; body: string }>> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).getRecentHistory(conversationId, limit);
  }
  const conv = await getConversation(conversationId);
  return conv.messages
    .filter(msg => !(msg.sender === "ai" && msg.time === "Draft"))
    .slice(-limit)
    .map(msg => ({ sender: msg.sender === "customer" ? "customer" : "shop", body: msg.body }));
}

export async function recordAiConversationTurn(params: {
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
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).recordAiTurn(params);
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

export async function sendOwnerConversationReply(conversationId: string, body: string): Promise<Conversation> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).sendOwnerReply(conversationId, body);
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

export async function listApprovals(options: { decision?: ApprovalDecision; conversationId?: string } = {}): Promise<AiApproval[]> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).listApprovals(options);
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
): Promise<{ approval: AiApproval; message: Message; conversation: Conversation }> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).approveDraft(approvalId, input);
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

export async function rejectAiDraft(approvalId: string): Promise<{ approval: AiApproval; conversation: Conversation }> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).rejectDraft(approvalId);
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

export async function upsertConversation(input: Conversation): Promise<Conversation> {
  if (conversationsDataSource() === "supabase") {
    // Legacy client upsert route: prefer POST /api/support/reply with conversationId or POST /api/conversations.
    const created = await createConversation({ channel: input.channel, customerName: input.customer?.name || "Simulator customer" });
    return created;
  }
  const conversation = conversationInputSchema.parse(input) as Conversation;
  if (demoMode()) {
    demoStore.conversations = [conversation, ...demoStore.conversations.filter(item => item.id !== conversation.id)];
    return structuredClone(conversation);
  }
  await connectToDatabase();
  const doc = await ConversationModel.findOneAndUpdate(
    { conversationId: conversation.id },
    conversationDocument(conversation),
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean<ConversationDocument>();
  if (!doc) throw new Error("Conversation could not be saved");
  return serializeConversation(doc);
}

export async function updateConversation(id: string, input: Partial<Conversation>): Promise<Conversation> {
  if (conversationsDataSource() === "supabase") {
    return (await supabaseConversations()).updateConversation(id, input);
  }
  const changes = conversationUpdateSchema.parse(input);
  if (demoMode()) {
    const index = findDemoIndex(demoStore.conversations, id);
    if (index < 0) throw notFound("Conversation");
    const updated = { ...demoStore.conversations[index], ...changes, updatedAt: now() } as Conversation;
    demoStore.conversations[index] = updated;
    return structuredClone(updated);
  }
  await connectToDatabase();
  const doc = await ConversationModel.findOneAndUpdate({ conversationId: id }, changes, { new: true, runValidators: true }).lean<ConversationDocument>();
  if (!doc) throw notFound("Conversation");
  return serializeConversation(doc);
}

export async function listOrders(): Promise<Order[]> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).listOrders();
  }
  if (demoMode()) return structuredClone(demoStore.orders);
  await connectToDatabase();
  const docs = await OrderModel.find().sort({ createdAt: -1 }).lean<OrderDocument[]>();
  return docs.map(serializeOrder);
}

export async function getOrder(id: string): Promise<Order> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).getOrder(id);
  }
  if (demoMode()) {
    const order = demoStore.orders.find(item => item.id === id);
    if (!order) throw notFound("Order");
    return structuredClone(order);
  }
  await connectToDatabase();
  const doc = await OrderModel.findOne({ orderId: id }).lean<OrderDocument>();
  if (!doc) throw notFound("Order");
  return serializeOrder(doc);
}

function nextOrderId(): string {
  const largest = demoStore.orders.reduce((max, order) => Math.max(max, Number(order.id.match(/\d+/)?.[0] ?? 0)), 2040);
  return `RM-${largest + 1}`;
}

export async function createOrderWithMeta(input: unknown): Promise<{ order: Order; reused: boolean }> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).createOrder(input);
  }
  const fields = orderInputSchema.parse(input);
  const deliveryCharge = deliveryFeeForZone(fields.zone);
  const totals = calculateOrder(fields.items, deliveryCharge);
  const orderId = demoMode() ? nextOrderId() : `RM-${Date.now().toString().slice(-8)}`;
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
  if (demoMode()) {
    demoStore.orders.unshift(order);
    return { order: structuredClone(order), reused: false };
  }
  await connectToDatabase();
  const orderFields = {
    customer: order.customer, phone: order.phone, address: order.address, zone: order.zone,
    paymentMethod: order.paymentMethod, status: order.status, items: order.items, subtotal: order.subtotal,
    deliveryCharge: order.deliveryCharge, total: order.total, conversationId: order.conversationId,
  };
  const doc = await OrderModel.create({ ...orderFields, orderId });
  return { order: serializeOrder(doc.toObject() as OrderDocument), reused: false };
}

export async function createOrder(input: unknown): Promise<Order> {
  return (await createOrderWithMeta(input)).order;
}

export async function updateOrderStatus(id: string, status: OrderStatus | string): Promise<Order> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).updateOrderStatus(id, status);
  }
  if (demoMode()) {
    const index = findDemoIndex(demoStore.orders, id);
    if (index < 0) throw notFound("Order");
    demoStore.orders[index] = { ...demoStore.orders[index], status: status as OrderStatus };
    return structuredClone(demoStore.orders[index]);
  }
  await connectToDatabase();
  const doc = await OrderModel.findOneAndUpdate({ orderId: id }, { status }, { new: true, runValidators: true }).lean<OrderDocument>();
  if (!doc) throw notFound("Order");
  return serializeOrder(doc);
}

export async function updateOrderPaymentStatus(id: string, input: unknown): Promise<Order> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).updateOrderPaymentStatus(id, input);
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

export async function listPayments(): Promise<Payment[]> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).listPayments();
  }
  if (demoMode()) return structuredClone(demoStore.payments);
  await connectToDatabase();
  const docs = await PaymentModel.find().sort({ createdAt: -1 }).lean<PaymentDocument[]>();
  return docs.map(serializePayment);
}

export async function createManualPayment(input: unknown): Promise<Payment> {
  const fields = manualPaymentInputSchema.parse(input);
  if (ordersDataSource() === "supabase") {
    const updated = await updateOrderPaymentStatus(fields.orderId, {
      paymentStatus: "manual_review",
      paymentReference: fields.transactionId,
    });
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
  if (demoMode()) {
    demoStore.payments.unshift(payment);
    return structuredClone(payment);
  }
  await connectToDatabase();
  const doc = await PaymentModel.create({ ...fields, paymentId: payment.id, status: payment.status });
  return serializePayment(doc.toObject() as PaymentDocument);
}

export async function recordCodPayment(order: Order): Promise<Payment> {
  if (ordersDataSource() === "supabase") {
    return {
      id: order.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customer: order.customer,
      method: "Cash on Delivery",
      amount: order.total,
      status: "COD",
      paymentStatus: order.paymentStatus ?? "unpaid",
      submittedAt: order.createdAt,
    };
  }
  const payment: Payment = {
    id: `COD-${order.id}`,
    orderId: order.id,
    customer: order.customer,
    method: "Cash on Delivery",
    amount: order.total,
    status: "COD",
    submittedAt: now(),
  };
  if (demoMode()) {
    demoStore.payments = [payment, ...demoStore.payments.filter(item => item.id !== payment.id)];
    return structuredClone(payment);
  }
  await connectToDatabase();
  const doc = await PaymentModel.findOneAndUpdate(
    { paymentId: payment.id },
    { ...payment, paymentId: payment.id, id: undefined, submittedAt: undefined },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean<PaymentDocument>();
  if (!doc) throw new Error("COD payment could not be recorded");
  return serializePayment(doc);
}

export async function reviewPayment(id: string, status: Extract<PaymentStatus, "Verified" | "Rejected">): Promise<Payment> {
  if (ordersDataSource() === "supabase") {
    return (await supabaseOrders()).reviewPayment(id, status);
  }
  if (demoMode()) {
    const index = findDemoIndex(demoStore.payments, id);
    if (index < 0) throw notFound("Payment");
    demoStore.payments[index] = { ...demoStore.payments[index], status };
    return structuredClone(demoStore.payments[index]);
  }
  await connectToDatabase();
  const doc = await PaymentModel.findOneAndUpdate({ paymentId: id }, { status }, { new: true, runValidators: true }).lean<PaymentDocument>();
  if (!doc) throw notFound("Payment");
  return serializePayment(doc);
}

export async function analyticsOverview(): Promise<AnalyticsOverview> {
  const [conversations, orders] = await Promise.all([listConversations(), listOrders()]);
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
