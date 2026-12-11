import { connectToDatabase } from "@/lib/db/mongodb";
import { demoId, demoMode, demoStore, findDemoIndex } from "@/lib/data/demo-store";
import { notFound } from "@/lib/api/route-helpers";
import { calculateOrder, conversationInputSchema, conversationUpdateSchema, manualPaymentInputSchema, orderInputSchema } from "@/lib/operations";
import { ConversationModel, serializeConversation, type ConversationDocument } from "@/models/conversation";
import { OrderModel, serializeOrder, type OrderDocument } from "@/models/order";
import { PaymentModel, serializePayment, type PaymentDocument } from "@/models/payment";
import type { AnalyticsOverview, Conversation, Order, OrderStatus, Payment, PaymentStatus } from "@/types";

const now = () => new Date().toISOString();

function conversationDocument(conversation: Conversation) {
  return {
    conversationId: conversation.id, customer: conversation.customer, channel: conversation.channel,
    preview: conversation.preview, intent: conversation.intent, sentiment: conversation.sentiment,
    confidence: conversation.confidence, aiDraft: conversation.aiDraft, status: conversation.status,
    unread: conversation.unread, priority: conversation.priority, reviewReasons: conversation.reviewReasons,
    messages: conversation.messages,
  };
}

export async function listConversations(): Promise<Conversation[]> {
  if (demoMode()) return structuredClone(demoStore.conversations);
  await connectToDatabase();
  const docs = await ConversationModel.find().sort({ updatedAt: -1 }).lean<ConversationDocument[]>();
  return docs.map(serializeConversation);
}

export async function getConversation(id: string): Promise<Conversation> {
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

export async function upsertConversation(input: Conversation): Promise<Conversation> {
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
  if (demoMode()) return structuredClone(demoStore.orders);
  await connectToDatabase();
  const docs = await OrderModel.find().sort({ createdAt: -1 }).lean<OrderDocument[]>();
  return docs.map(serializeOrder);
}

export async function getOrder(id: string): Promise<Order> {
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

export async function createOrder(input: unknown): Promise<Order> {
  const fields = orderInputSchema.parse(input);
  const totals = calculateOrder(fields.items, fields.deliveryCharge);
  const orderId = demoMode() ? nextOrderId() : `RM-${Date.now().toString().slice(-8)}`;
  const order: Order = { ...fields, ...totals, id: orderId, status: "Pending", createdAt: now() };
  if (demoMode()) {
    demoStore.orders.unshift(order);
    return structuredClone(order);
  }
  await connectToDatabase();
  const orderFields = {
    customer: order.customer, phone: order.phone, address: order.address, zone: order.zone,
    paymentMethod: order.paymentMethod, status: order.status, items: order.items, subtotal: order.subtotal,
    deliveryCharge: order.deliveryCharge, total: order.total, conversationId: order.conversationId,
  };
  const doc = await OrderModel.create({ ...orderFields, orderId });
  return serializeOrder(doc.toObject() as OrderDocument);
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<Order> {
  if (demoMode()) {
    const index = findDemoIndex(demoStore.orders, id);
    if (index < 0) throw notFound("Order");
    demoStore.orders[index] = { ...demoStore.orders[index], status };
    return structuredClone(demoStore.orders[index]);
  }
  await connectToDatabase();
  const doc = await OrderModel.findOneAndUpdate({ orderId: id }, { status }, { new: true, runValidators: true }).lean<OrderDocument>();
  if (!doc) throw notFound("Order");
  return serializeOrder(doc);
}

export async function listPayments(): Promise<Payment[]> {
  if (demoMode()) return structuredClone(demoStore.payments);
  await connectToDatabase();
  const docs = await PaymentModel.find().sort({ createdAt: -1 }).lean<PaymentDocument[]>();
  return docs.map(serializePayment);
}

export async function createManualPayment(input: unknown): Promise<Payment> {
  const fields = manualPaymentInputSchema.parse(input);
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

export async function recordGatewayPayment(input: {
  order: Order;
  transactionId: string;
  amount: number;
  status: Extract<PaymentStatus, "Pending" | "Verified" | "Rejected">;
  gatewayPayload: unknown;
}): Promise<Payment> {
  const payment: Payment = {
    id: `SSL-${input.transactionId}`,
    orderId: input.order.id,
    customer: input.order.customer,
    method: "SSLCommerz Sandbox",
    transactionId: input.transactionId,
    amount: input.amount,
    status: input.status,
    submittedAt: now(),
  };
  if (demoMode()) {
    demoStore.payments = [payment, ...demoStore.payments.filter(item => item.transactionId !== input.transactionId)];
    return structuredClone(payment);
  }
  await connectToDatabase();
  const doc = await PaymentModel.findOneAndUpdate(
    { transactionId: input.transactionId },
    { paymentId: payment.id, orderId: payment.orderId, customer: payment.customer, method: payment.method, transactionId: payment.transactionId, amount: payment.amount, status: payment.status, gatewayPayload: input.gatewayPayload },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean<PaymentDocument>();
  if (!doc) throw new Error("Gateway payment could not be recorded");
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
