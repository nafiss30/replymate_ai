import type { PolicyInput, ProductInput } from "@/lib/catalog";
import type { SupportReplyResult, SupportRequest } from "@/lib/support/types";
import type {
  AnalyticsOverview, CheckoutLinkResult, CheckoutSession, Conversation, IntegrationStatus,
  Order, OrderStatus, Payment, Policy, Product, WeatherRecommendation,
} from "@/types";

export const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body as { message?: string; details?: unknown } | null;
    throw new ApiError(error?.message || "Request failed", response.status, error?.details);
  }
  return body as T;
}

export const api = {
  products: {
    list: (): Promise<Product[]> => request("/api/products"),
    get: (id: string): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}`),
    create: (payload: ProductInput): Promise<Product> => request("/api/products", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<ProductInput>): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    remove: (id: string): Promise<{ id: string }> => request(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  policies: {
    list: (): Promise<Policy[]> => request("/api/policies"),
    create: (payload: PolicyInput): Promise<Policy> => request("/api/policies", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<PolicyInput>): Promise<Policy> => request(`/api/policies/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    remove: (id: string): Promise<{ id: string }> => request(`/api/policies/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  conversations: {
    list: (): Promise<Conversation[]> => request("/api/conversations"),
    get: (id: string): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(id)}`),
    messages: (id: string): Promise<Conversation["messages"]> => request(`/api/conversations/${encodeURIComponent(id)}/messages`),
    upsert: (conversation: Conversation): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(conversation.id)}`, { method: "PUT", body: JSON.stringify(conversation) }),
    update: (id: string, payload: Partial<Conversation>): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    send: (id: string, body: string): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(id)}/send`, { method: "POST", body: JSON.stringify({ body }) }),
  },
  support: {
    reply: (payload: SupportRequest): Promise<SupportReplyResult> => request("/api/support/reply", { method: "POST", body: JSON.stringify(payload) }),
  },
  orders: {
    list: (): Promise<Order[]> => request("/api/orders"),
    get: (id: string): Promise<Order> => request(`/api/orders/${encodeURIComponent(id)}`),
    create: (payload: Omit<Order, "id" | "status" | "subtotal" | "total" | "createdAt">): Promise<Order> => request("/api/orders", { method: "POST", body: JSON.stringify(payload) }),
    updateStatus: (id: string, status: OrderStatus): Promise<Order> => request(`/api/orders/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  },
  payments: {
    list: (): Promise<Payment[]> => request("/api/payments/manual"),
    submitManual: (payload: Omit<Payment, "id" | "status" | "submittedAt">): Promise<Payment> => request("/api/payments/manual", { method: "POST", body: JSON.stringify(payload) }),
    verifyManual: (id: string, status: "Verified" | "Rejected"): Promise<Payment> => request("/api/payments/manual", { method: "PATCH", body: JSON.stringify({ id, status }) }),
    initiateSslCommerz: (orderId: string, customerEmail: string, checkoutToken: string): Promise<{ transactionId: string; gatewayUrl: string; sessionKey: string }> => request("/api/payments/sslcommerz/initiate", { method: "POST", body: JSON.stringify({ orderId, customerEmail, checkoutToken }) }),
  },
  checkoutLinks: {
    create: (payload: Omit<CheckoutSession, "checkoutId" | "subtotal" | "total" | "expiresAt">): Promise<CheckoutLinkResult> => request("/api/checkout-links", { method: "POST", body: JSON.stringify(payload) }),
    get: (token: string): Promise<CheckoutSession> => request(`/api/checkout-links/${encodeURIComponent(token)}`),
    confirm: (token: string, transactionId?: string): Promise<{ order: Order; reused: boolean }> => request(`/api/checkout-links/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify({ transactionId }) }),
  },
  analytics: {
    overview: (): Promise<AnalyticsOverview> => request("/api/analytics/overview"),
  },
  weather: {
    recommend: (city: string): Promise<WeatherRecommendation> => request("/api/weather/recommend", { method: "POST", body: JSON.stringify({ city }) }),
  },
  integrations: {
    status: (): Promise<IntegrationStatus> => request("/api/health"),
  },
};
