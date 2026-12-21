import { z } from "zod";
import { isValidUuid } from "@/lib/catalog";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import type { SupabaseErrorLike, SupabaseQueryResult, SupabaseTableClient } from "@/lib/data/products-service";
import { deliveryFeeForZone, orderPaymentStatuses, orderZones, paymentMethods } from "@/lib/operations";
import type { Order, OrderItem, OrderPaymentMethod, OrderPaymentStatus, OrderStatus, Payment, PaymentStatus } from "@/types";

export type DbOrderStatus = "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
export type DbPaymentMethod = "cod" | "manual";
export type DbPaymentProvider = "cash" | "bkash" | "nagad" | "manual";

export interface OrderRow {
  id: string;
  shop_id: string;
  conversation_id: string | null;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  delivery_zone: "Inside Dhaka" | "Outside Dhaka" | "Same-day Dhaka";
  payment_method: DbPaymentMethod;
  payment_provider: DbPaymentProvider | null;
  payment_status: OrderPaymentStatus;
  payment_reference: string | null;
  idempotency_key: string | null;
  stock_restored?: boolean;
  status: DbOrderStatus;
  currency: string;
  subtotal: number | string;
  delivery_fee: number | string;
  total: number | string;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  shop_id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  unit_price: number | string;
  line_total: number | string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseRpcTableClient extends SupabaseTableClient {
  rpc<R = unknown>(fn: string, params?: Record<string, unknown>): PromiseLike<SupabaseQueryResult<R>>;
}

const ORDER_COLUMNS =
  "id, shop_id, conversation_id, order_number, customer_name, customer_phone, delivery_address, delivery_zone, payment_method, payment_provider, payment_status, payment_reference, idempotency_key, stock_restored, status, currency, subtotal, delivery_fee, total, created_at, updated_at";
const ORDER_ITEM_COLUMNS =
  "id, shop_id, order_id, product_id, variant_id, product_name, variant_label, quantity, unit_price, line_total, created_at, updated_at";

const ORDER_NUMBER_REGEX = /^RM-[A-Z0-9]{4,16}$/i;

const createOrderItemInputSchema = z.object({
  variantId: z.string().trim().refine(isValidUuid, "Each order item must reference a valid variantId UUID"),
  quantity: z.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(100, "Quantity cannot exceed 100"),
});

export const createSupabaseOrderSchema = z.object({
  customer: z.string().trim().min(2, "Customer name must be at least 2 characters").max(160),
  phone: z.string().trim().min(7, "Phone number must be at least 7 characters").max(40),
  address: z.string().trim().min(5, "Delivery address must be at least 5 characters").max(1000),
  zone: z.enum(orderZones).default("Inside Dhaka"),
  paymentMethod: z.enum([...paymentMethods, "cod", "manual"]).default("Cash on Delivery"),
  paymentReference: z.string().trim().max(120).nullable().optional(),
  items: z.array(createOrderItemInputSchema).min(1, "Order must contain at least one item").max(50),
  conversationId: z.string().trim().nullable().optional(),
  idempotencyKey: z.string().trim().min(1).max(120).nullable().optional(),
});

export const updateOrderPaymentSchema = z.object({
  paymentStatus: z.enum(orderPaymentStatuses),
  paymentReference: z.string().trim().max(120).nullable().optional(),
});

function toNumber(value: number | string | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function stripUntrustedOrderFields(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const source = { ...(raw as Record<string, unknown>) };
  // Never trust shop_id, price, totals, deliveryCharge, status, or paymentStatus from the browser.
  delete source.shop_id;
  delete source.shopId;
  delete source.subtotal;
  delete source.total;
  delete source.deliveryCharge;
  delete source.deliveryFee;
  delete source.delivery_fee;
  delete source.status;
  delete source.paymentStatus;
  delete source.payment_status;

  if (source.customer === undefined && source.customerName !== undefined) source.customer = source.customerName;
  if (source.phone === undefined && source.customerPhone !== undefined) source.phone = source.customerPhone;
  if (source.address === undefined && source.deliveryAddress !== undefined) source.address = source.deliveryAddress;
  if (source.zone === undefined && source.deliveryZone !== undefined) source.zone = source.deliveryZone;
  if (source.paymentReference === undefined && source.transactionId !== undefined) source.paymentReference = source.transactionId;

  if (Array.isArray(source.items)) {
    source.items = source.items.map(item => {
      if (!item || typeof item !== "object") return item;
      const itemCopy = item as Record<string, unknown>;
      return {
        variantId: itemCopy.variantId ?? itemCopy.variant_id,
        quantity: itemCopy.quantity,
      };
    });
  }
  return source;
}

function normalizePaymentInput(method: string): { dbMethod: DbPaymentMethod; provider: DbPaymentProvider } {
  switch (method) {
    case "Cash on Delivery":
    case "cod":
      return { dbMethod: "cod", provider: "cash" };
    case "bKash":
      return { dbMethod: "manual", provider: "bkash" };
    case "Nagad":
      return { dbMethod: "manual", provider: "nagad" };
    case "Manual Payment":
    case "manual":
      return { dbMethod: "manual", provider: "manual" };
    default:
      throw new HttpError(400, "Unsupported payment method. Use Cash on Delivery or Manual Payment.");
  }
}

function mapPaymentMethodToUi(method: DbPaymentMethod, provider: DbPaymentProvider | null): OrderPaymentMethod {
  if (method === "cod") return "Cash on Delivery";
  if (provider === "bkash") return "bKash";
  if (provider === "nagad") return "Nagad";
  return "Manual Payment";
}

export function mapOrderStatusToDb(status: string): DbOrderStatus {
  switch (status.toLowerCase()) {
    case "pending":
      return "pending";
    case "confirmed":
      return "confirmed";
    case "processing":
    case "packed":
      return "processing";
    case "shipped":
      return "shipped";
    case "delivered":
      return "delivered";
    case "cancelled":
      return "cancelled";
    default:
      throw new HttpError(400, "Invalid order status.");
  }
}

export function mapOrderStatusToUi(status: DbOrderStatus): OrderStatus {
  switch (status) {
    case "pending":
      return "Pending";
    case "confirmed":
      return "Confirmed";
    case "processing":
      return "Processing";
    case "shipped":
      return "Shipped";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled";
  }
}

function mapPaymentStatusToLegacyBadge(method: DbPaymentMethod, status: OrderPaymentStatus): PaymentStatus {
  if (status === "paid") return "Verified";
  if (status === "rejected") return "Rejected";
  if (method === "cod" && status === "unpaid") return "COD";
  return "Pending";
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-BD", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function parseVariantLabel(label: string | null): { colour: string; size: string } {
  if (!label) return { colour: "Default", size: "Standard" };
  const parts = label.split("/").map(p => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { colour: parts[0], size: parts[1] };
  return { colour: parts[0] || "Default", size: "Standard" };
}

function mapSupabaseOrderError(error: SupabaseErrorLike, context: string): never {
  const msg = error.message || "";
  if (msg.includes("VARIANT_NOT_FOUND")) {
    throw new HttpError(404, "Selected product variant was not found in this shop.");
  }
  if (msg.includes("CONVERSATION_NOT_FOUND")) {
    throw new HttpError(404, "Referenced conversation was not found in this shop.");
  }
  if (msg.includes("PRODUCT_INACTIVE")) {
    throw new HttpError(409, "Inactive or archived products cannot be ordered.");
  }
  if (msg.includes("INSUFFICIENT_STOCK")) {
    throw new HttpError(409, "Insufficient stock for one or more requested variants.");
  }
  if (msg.includes("INVALID_QUANTITY") || msg.includes("EMPTY_ORDER_ITEMS")) {
    throw new HttpError(400, "Order must contain valid items with quantity of at least 1.");
  }
  if (msg.includes("ORDER_NOT_FOUND")) {
    throw notFound("Order");
  }
  if (msg.includes("ORDER_CANNOT_BE_CANCELLED")) {
    throw new HttpError(409, "Shipped or delivered orders cannot be cancelled.");
  }
  if (error.code === "42883" || error.code === "42703" || error.code === "PGRST202" || error.code === "PGRST204") {
    console.error("[supabase:orders] missing Phase 4 schema or RPC", { context, code: error.code });
    throw new HttpError(503, "Database migration 0004_orders_payment_and_atomic_rpc.sql must be applied in Supabase SQL Editor.");
  }
  if (error.code === "22P02") {
    throw new HttpError(400, "Invalid identifier or field format.");
  }
  if (error.code === "23514") {
    throw new HttpError(400, "Invalid order field value.");
  }
  if (error.code === "42501" || msg.includes("FORBIDDEN_SHOP_ACCESS")) {
    throw new HttpError(403, "You do not have permission to access this shop's orders.");
  }
  console.error("[supabase:orders] query failed", { context, code: error.code || "unknown" });
  throw new HttpError(503, "Orders database is temporarily unavailable.");
}

export function serializeOrderRow(row: OrderRow, itemRows: OrderItemRow[]): Order {
  const items: OrderItem[] = itemRows.map(item => {
    const { colour, size } = parseVariantLabel(item.variant_label);
    return {
      productId: item.product_id ?? undefined,
      variantId: item.variant_id ?? undefined,
      product: item.product_name,
      colour,
      size,
      quantity: item.quantity,
      price: toNumber(item.unit_price),
    };
  });

  return {
    id: row.id,
    orderNumber: row.order_number,
    customer: row.customer_name,
    phone: row.customer_phone,
    address: row.delivery_address,
    zone: row.delivery_zone,
    paymentMethod: mapPaymentMethodToUi(row.payment_method, row.payment_provider),
    paymentStatus: row.payment_status,
    paymentReference: row.payment_reference,
    status: mapOrderStatusToUi(row.status),
    items,
    subtotal: toNumber(row.subtotal),
    deliveryCharge: toNumber(row.delivery_fee),
    total: toNumber(row.total),
    createdAt: formatDate(row.created_at),
    conversationId: row.conversation_id ?? undefined,
  };
}

export function serializeOrderToPayment(row: OrderRow): Payment {
  return {
    id: row.id,
    orderId: row.id,
    orderNumber: row.order_number,
    customer: row.customer_name,
    method: mapPaymentMethodToUi(row.payment_method, row.payment_provider),
    transactionId: row.payment_reference ?? undefined,
    amount: toNumber(row.total),
    status: mapPaymentStatusToLegacyBadge(row.payment_method, row.payment_status),
    paymentStatus: row.payment_status,
    submittedAt: formatDate(row.created_at),
  };
}

export function createOrderRepository(client: SupabaseRpcTableClient, rawShopId: string) {
  const shopId = rawShopId.trim();
  if (!isValidUuid(shopId)) {
    throw new HttpError(400, "Invalid shop ID format.");
  }

  async function fetchOrderRow(idOrNumber: string): Promise<OrderRow> {
    const trimmed = idOrNumber.trim();
    const isUuid = isValidUuid(trimmed);
    const isOrderNum = ORDER_NUMBER_REGEX.test(trimmed);
    if (!isUuid && !isOrderNum) {
      throw new HttpError(400, "Invalid order ID format.");
    }
    const query = client
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("shop_id", shopId);
    const { data, error } = isUuid
      ? await query.eq("id", trimmed).maybeSingle<OrderRow>()
      : await query.eq("order_number", trimmed.toUpperCase()).maybeSingle<OrderRow>();
    if (error) mapSupabaseOrderError(error, "fetchOrderRow");
    if (!data) throw notFound("Order");
    return data;
  }

  async function fetchOrderItems(orderIds: string[]): Promise<OrderItemRow[]> {
    if (!orderIds.length) return [];
    const { data, error } = await client
      .from("order_items")
      .select(ORDER_ITEM_COLUMNS)
      .eq("shop_id", shopId)
      .in("order_id", orderIds)
      .order("created_at", { ascending: true });
    if (error) mapSupabaseOrderError(error, "fetchOrderItems");
    return (data as OrderItemRow[] | null) ?? [];
  }

  async function listOrders(): Promise<Order[]> {
    // Fetch orders and order_items in parallel (both scoped strictly to shop_id).
    const [ordersRes, itemsRes] = await Promise.all([
      client
        .from("orders")
        .select(ORDER_COLUMNS)
        .eq("shop_id", shopId)
        .order("created_at", { ascending: false }),
      client
        .from("order_items")
        .select(ORDER_ITEM_COLUMNS)
        .eq("shop_id", shopId)
        .order("created_at", { ascending: true }),
    ]);

    if (ordersRes.error) mapSupabaseOrderError(ordersRes.error, "listOrders");
    if (itemsRes.error) mapSupabaseOrderError(itemsRes.error, "fetchOrderItems");

    const rows = (ordersRes.data as OrderRow[] | null) ?? [];
    if (!rows.length) return [];

    const itemRows = (itemsRes.data as OrderItemRow[] | null) ?? [];
    const itemsByOrder = new Map<string, OrderItemRow[]>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.order_id);
      if (list) list.push(item);
      else itemsByOrder.set(item.order_id, [item]);
    }
    return rows.map(row => serializeOrderRow(row, itemsByOrder.get(row.id) ?? []));
  }

  async function getOrder(idOrNumber: string): Promise<Order> {
    const row = await fetchOrderRow(idOrNumber);
    const items = await fetchOrderItems([row.id]);
    return serializeOrderRow(row, items);
  }

  async function createOrder(rawInput: unknown): Promise<{ order: Order; reused: boolean }> {
    const parsed = createSupabaseOrderSchema.parse(stripUntrustedOrderFields(rawInput));
    const { dbMethod, provider } = normalizePaymentInput(parsed.paymentMethod);
    const deliveryFee = deliveryFeeForZone(parsed.zone);

    let conversationId: string | null = null;
    if (parsed.conversationId) {
      if (!isValidUuid(parsed.conversationId)) {
        throw new HttpError(400, "Invalid conversationId UUID format.");
      }
      conversationId = parsed.conversationId;
    }

    const rpcItems = parsed.items.map(item => ({
      variant_id: item.variantId,
      quantity: item.quantity,
    }));

    const { data, error } = await client.rpc<{ order_id: string; order_number?: string; reused?: boolean }>("create_order_atomic", {
      p_shop_id: shopId,
      p_customer_name: parsed.customer,
      p_customer_phone: parsed.phone,
      p_delivery_address: parsed.address,
      p_delivery_zone: parsed.zone,
      p_payment_method: dbMethod,
      p_payment_provider: provider,
      p_payment_reference: parsed.paymentReference ?? null,
      p_delivery_fee: deliveryFee,
      p_items: rpcItems,
      p_conversation_id: conversationId,
      p_idempotency_key: parsed.idempotencyKey ?? null,
    });

    if (error) mapSupabaseOrderError(error, "createOrder");
    if (!data?.order_id) throw new HttpError(500, "Order could not be created.");

    const order = await getOrder(data.order_id);
    return { order, reused: Boolean(data.reused) };
  }

  async function updateOrderStatus(idOrNumber: string, rawStatus: string): Promise<Order> {
    const existing = await fetchOrderRow(idOrNumber);
    const nextDbStatus = mapOrderStatusToDb(rawStatus);

    if (nextDbStatus === "cancelled") {
      const { error } = await client.rpc("cancel_order_atomic", {
        p_shop_id: shopId,
        p_order_id: existing.id,
      });
      if (error) mapSupabaseOrderError(error, "cancelOrder");
      return getOrder(existing.id);
    }

    if (existing.status === "cancelled") {
      throw new HttpError(409, "Cancelled orders cannot be reopened or modified.");
    }

    const { error } = await client
      .from("orders")
      .update({ status: nextDbStatus })
      .eq("id", existing.id)
      .eq("shop_id", shopId);
    if (error) mapSupabaseOrderError(error, "updateOrderStatus");

    return getOrder(existing.id);
  }

  async function updateOrderPaymentStatus(idOrNumber: string, rawInput: unknown): Promise<Order> {
    const existing = await fetchOrderRow(idOrNumber);
    if (existing.status === "cancelled") {
      throw new HttpError(409, "Cannot update payment status for a cancelled order.");
    }
    const parsed = updateOrderPaymentSchema.parse(rawInput);

    const patch: Record<string, unknown> = {
      payment_status: parsed.paymentStatus,
    };
    if (parsed.paymentReference !== undefined) {
      patch.payment_reference = parsed.paymentReference ? parsed.paymentReference.trim() : null;
    }

    const { error } = await client
      .from("orders")
      .update(patch)
      .eq("id", existing.id)
      .eq("shop_id", shopId);
    if (error) mapSupabaseOrderError(error, "updateOrderPaymentStatus");

    return getOrder(existing.id);
  }

  async function listPayments(): Promise<Payment[]> {
    const { data, error } = await client
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false });
    if (error) mapSupabaseOrderError(error, "listPayments");
    const rows = (data as OrderRow[] | null) ?? [];
    return rows.map(serializeOrderToPayment);
  }

  async function reviewPayment(orderIdOrNumber: string, decision: "Verified" | "Rejected"): Promise<Payment> {
    const nextPaymentStatus: OrderPaymentStatus = decision === "Verified" ? "paid" : "rejected";
    await updateOrderPaymentStatus(orderIdOrNumber, { paymentStatus: nextPaymentStatus });
    const updatedRow = await fetchOrderRow(orderIdOrNumber);
    return serializeOrderToPayment(updatedRow);
  }

  return {
    shopId,
    listOrders,
    getOrder,
    createOrder,
    updateOrderStatus,
    updateOrderPaymentStatus,
    listPayments,
    reviewPayment,
  };
}
