import { ZodError } from "zod";
import { conversations, defaultWeather, orders, payments, policies, products } from "@/data/mock-data";
import { deriveProductFields, policyInputSchema, productInputSchema, productStatus, type PolicyInput, type ProductInput } from "@/lib/catalog";
import { computeOrderTotals, formatOrderTimestamp, generateNextOrderId, orderInputSchema, orderStatusUpdateSchema, type OrderInput } from "@/lib/orders";
import type { SupportReplyResult, SupportRequest } from "@/lib/support/types";
import type { Conversation, Order, OrderStatus, Payment, Policy, Product, WeatherRecommendation } from "@/types";

export const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) { super(message); this.name = "ApiError"; }
}

/**
 * Browsers resolve "/api/..." against the page. On the server (route handlers such as /api/support/reply)
 * fetch needs an absolute URL, so use APP_URL, then Vercel's deployment URL, then the local dev server.
 */
function baseUrl() {
  if (typeof window !== "undefined") return "";
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT || 3000}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl()}${path}`, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    throw new ApiError(details?.message || "Request failed", response.status, details);
  }
  return response.json() as Promise<T>;
}

const mock = async <T>(value: T): Promise<T> => new Promise(resolve => setTimeout(() => resolve(value), 250));

// Demo-mode writes go to this in-memory copy, so edits survive client-side navigation until reload.
// Simulator escalations, draft orders, and order status updates live here too.
// Note: the browser and the server each have their own copy.
const demoStore = {
  products: structuredClone(products),
  policies: structuredClone(policies),
  conversations: structuredClone(conversations),
  orders: structuredClone(orders),
};

/** Runs a demo-mode write with the same validation and error shape the API routes use. */
async function demoWrite<T>(write: () => T): Promise<T> {
  try {
    return await mock(write());
  } catch (error) {
    if (error instanceof ZodError) throw new ApiError(error.issues[0]?.message ?? "Invalid request", 400, error.issues);
    throw error;
  }
}

function demoFind<T extends { id: string }>(items: T[], id: string, what: string): number {
  const index = items.findIndex(item => item.id.toLowerCase() === id.toLowerCase());
  if (index === -1) throw new ApiError(`${what} not found`, 404);
  return index;
}

function demoSaveProduct(id: string, input: ProductInput): Product {
  const fields = deriveProductFields(productInputSchema.parse(input));
  return { ...fields, id, status: productStatus(fields.stock) };
}

function demoSavePolicy(id: string, input: PolicyInput): Policy {
  return { ...policyInputSchema.parse(input), id, updatedAt: new Date().toISOString() };
}

function demoCreateOrder(input: OrderInput): Order {
  const parsed = orderInputSchema.parse(input);
  const id = (parsed.id ?? generateNextOrderId(demoStore.orders.map(item => item.id))).toUpperCase();
  const totals = computeOrderTotals(parsed.items, parsed.zone);
  return {
    id,
    customer: parsed.customer,
    phone: parsed.phone,
    address: parsed.address,
    zone: parsed.zone,
    paymentMethod: parsed.paymentMethod,
    status: parsed.status,
    items: parsed.items,
    ...totals,
    createdAt: parsed.createdAt || formatOrderTimestamp(),
    conversationId: parsed.conversationId,
  };
}

export const api = {
  products: {
    list: (): Promise<Product[]> => demoMode ? mock([...demoStore.products]) : request("/api/products"),
    get: (id: string): Promise<Product> => demoMode ? demoWrite(() => demoStore.products[demoFind(demoStore.products, id, "Product")]) : request(`/api/products/${id}`),
    create: (payload: ProductInput): Promise<Product> => demoMode
      ? demoWrite(() => { const product = demoSaveProduct(`demo-${crypto.randomUUID()}`, payload); demoStore.products.unshift(product); return product; })
      : request("/api/products", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<ProductInput>): Promise<Product> => demoMode
      ? demoWrite(() => { const index = demoFind(demoStore.products, id, "Product"); return (demoStore.products[index] = demoSaveProduct(id, { ...demoStore.products[index], ...payload })); })
      : request(`/api/products/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    remove: (id: string): Promise<{ id: string }> => demoMode
      ? demoWrite(() => { demoStore.products.splice(demoFind(demoStore.products, id, "Product"), 1); return { id }; })
      : request(`/api/products/${id}`, { method: "DELETE" }),
  },
  policies: {
    list: (): Promise<Policy[]> => demoMode ? mock([...demoStore.policies]) : request("/api/policies"),
    create: (payload: PolicyInput): Promise<Policy> => demoMode
      ? demoWrite(() => { const policy = demoSavePolicy(`demo-${crypto.randomUUID()}`, payload); demoStore.policies.push(policy); return policy; })
      : request("/api/policies", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<PolicyInput>): Promise<Policy> => demoMode
      ? demoWrite(() => { const index = demoFind(demoStore.policies, id, "Policy"); return (demoStore.policies[index] = demoSavePolicy(id, { ...demoStore.policies[index], ...payload })); })
      : request(`/api/policies/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    remove: (id: string): Promise<{ id: string }> => demoMode
      ? demoWrite(() => { demoStore.policies.splice(demoFind(demoStore.policies, id, "Policy"), 1); return { id }; })
      : request(`/api/policies/${id}`, { method: "DELETE" }),
  },
  conversations: {
    list: (): Promise<Conversation[]> => demoMode ? mock([...demoStore.conversations]) : request("/api/conversations"),
    get: (id: string): Promise<Conversation> => demoMode ? demoWrite(() => demoStore.conversations[demoFind(demoStore.conversations, id, "Conversation")]) : request(`/api/conversations/${id}`),
    messages: (id: string): Promise<Conversation["messages"]> => demoMode ? mock(demoStore.conversations.find(item => item.id === id)?.messages || []) : request(`/api/conversations/${id}/messages`),
    /** Creates or replaces a conversation, e.g. a simulator message held for approval. Newest first. */
    upsert: (conversation: Conversation): Promise<Conversation> => demoMode
      ? demoWrite(() => { demoStore.conversations = [conversation, ...demoStore.conversations.filter(item => item.id !== conversation.id)]; return conversation; })
      : request(`/api/conversations/${conversation.id}`, { method: "PUT", body: JSON.stringify(conversation) }),
  },
  support: {
    /** Always hits the server route: classification and reply drafting need the server-side API key. */
    reply: (payload: SupportRequest): Promise<SupportReplyResult> => request("/api/support/reply", { method: "POST", body: JSON.stringify(payload) }),
  },
  orders: {
    list: (): Promise<Order[]> => demoMode ? mock([...demoStore.orders]) : request("/api/orders"),
    get: (id: string): Promise<Order> => demoMode
      ? demoWrite(() => demoStore.orders[demoFind(demoStore.orders, id, "Order")])
      : request(`/api/orders/${encodeURIComponent(id)}`),
    track: (query: string): Promise<Order[]> => demoMode
      ? demoWrite(() => {
        const cleaned = query.trim();
        if (!cleaned) return [];
        const normalized = cleaned.replace(/\s+/g, "").toLowerCase();
        const digits = cleaned.replace(/\D/g, "");
        return demoStore.orders.filter(item =>
          item.id.toLowerCase() === normalized || (digits.length >= 6 && item.phone.replace(/\D/g, "").includes(digits.slice(-8))),
        );
      })
      : request(`/api/orders?track=${encodeURIComponent(query.trim())}`),
    create: (payload: OrderInput): Promise<Order> => demoMode
      ? demoWrite(() => { const order = demoCreateOrder(payload); demoStore.orders.unshift(order); return order; })
      : request("/api/orders", { method: "POST", body: JSON.stringify(payload) }),
    updateStatus: (id: string, status: OrderStatus): Promise<Order> => demoMode
      ? demoWrite(() => {
        const parsed = orderStatusUpdateSchema.parse({ status });
        const index = demoFind(demoStore.orders, id, "Order");
        demoStore.orders[index] = { ...demoStore.orders[index], status: parsed.status };
        return demoStore.orders[index];
      })
      : request(`/api/orders/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  },
  payments: {
    list: (): Promise<Payment[]> => demoMode ? mock(payments) : request("/api/payments/manual"),
    verifyManual: (id: string, status: "Verified" | "Rejected"): Promise<Payment> => request("/api/payments/manual", { method: "PATCH", body: JSON.stringify({ id, status }) }),
  },
  analytics: {
    overview: <T>(): Promise<T> => request("/api/analytics/overview"),
  },
  weather: {
    recommend: (city: string): Promise<WeatherRecommendation> => demoMode ? mock({ ...defaultWeather, city }) : request("/api/weather/recommend", { method: "POST", body: JSON.stringify({ city }) }),
  },
};
