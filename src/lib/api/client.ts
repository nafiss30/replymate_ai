import type { PolicyInput, ProductInput, ProductUpdateInput, VariantCreateInput, VariantUpdateInput } from "@/lib/catalog";
import type { SupportReplyResult, SupportRequest } from "@/lib/support/types";
import type {
  AiApproval, AnalyticsOverview, ApprovalDecision, CheckoutLinkResult, CheckoutSession, Conversation, IntegrationStatus,
  Message, Order, OrderPaymentMethod, OrderPaymentStatus, OrderStatus, Payment, Policy, Product, ProductCatalogStatus, ProductVariant, WeatherRecommendation,
} from "@/types";

export const demoMode = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export type ProductsSource = "supabase" | "mock-fallback";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

interface CachedGetEntry {
  data: unknown;
  sourceHeader: string | null;
  expiresAt: number;
}

const CLIENT_GET_CACHE_TTL_MS = 25_000;
const clientGetCache = new Map<string, CachedGetEntry>();
const inFlightGets = new Map<string, Promise<{ data: unknown; sourceHeader: string | null }>>();

/** Clears all browser-side GET cache entries (called on logout, login, and any data mutation). */
export function clearApiClientCache(): void {
  clientGetCache.clear();
  inFlightGets.clear();
}

async function requestWithResponse<T>(path: string, init?: RequestInit): Promise<{ data: T; response: Response }> {
  const method = (init?.method ?? "GET").toUpperCase();
  const isCacheableGet = method === "GET" && !path.startsWith("/api/products/search") && !path.startsWith("/api/checkout-links/");

  if (method !== "GET") {
    // Any mutation immediately invalidates cached GET responses so UI always shows fresh persisted state.
    clientGetCache.clear();
  } else if (isCacheableGet) {
    const cached = clientGetCache.get(path);
    if (cached && Date.now() < cached.expiresAt) {
      const headers = new Headers();
      if (cached.sourceHeader) headers.set("X-ReplyMate-Data-Source", cached.sourceHeader);
      return { data: cached.data as T, response: new Response(null, { status: 200, headers }) };
    }
    const pending = inFlightGets.get(path);
    if (pending) {
      const resolved = await pending;
      const headers = new Headers();
      if (resolved.sourceHeader) headers.set("X-ReplyMate-Data-Source", resolved.sourceHeader);
      return { data: resolved.data as T, response: new Response(null, { status: 200, headers }) };
    }
  }

  const runFetch = async () => {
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
    return { data: body as T, response };
  };

  if (!isCacheableGet) {
    return runFetch();
  }

  const promise = runFetch()
    .then(({ data, response }) => {
      const sourceHeader = response.headers.get("X-ReplyMate-Data-Source");
      clientGetCache.set(path, {
        data,
        sourceHeader,
        expiresAt: Date.now() + CLIENT_GET_CACHE_TTL_MS,
      });
      return { data: data as unknown, sourceHeader };
    })
    .finally(() => {
      inFlightGets.delete(path);
    });

  inFlightGets.set(path, promise);
  const resolved = await promise;
  const headers = new Headers();
  if (resolved.sourceHeader) headers.set("X-ReplyMate-Data-Source", resolved.sourceHeader);
  return { data: resolved.data as T, response: new Response(null, { status: 200, headers }) };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await requestWithResponse<T>(path, init);
  return data;
}

function buildProductsQuery(options?: { includeArchived?: boolean; status?: ProductCatalogStatus | "all" }): string {
  if (!options) return "/api/products";
  const params = new URLSearchParams();
  if (options.includeArchived) params.set("includeArchived", "true");
  if (options.status) params.set("status", options.status);
  const query = params.toString();
  return query ? `/api/products?${query}` : "/api/products";
}

export const api = {
  products: {
    list: (options?: { includeArchived?: boolean; status?: ProductCatalogStatus | "all" }): Promise<Product[]> =>
      request(buildProductsQuery(options)),
    listWithSource: async (options?: { includeArchived?: boolean; status?: ProductCatalogStatus | "all" }): Promise<{ products: Product[]; source: ProductsSource }> => {
      const { data, response } = await requestWithResponse<Product[]>(buildProductsQuery(options));
      const header = response.headers.get("X-ReplyMate-Data-Source");
      return { products: data, source: header === "mock-fallback" ? "mock-fallback" : "supabase" };
    },
    get: (id: string): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}`),
    create: (payload: ProductInput): Promise<Product> => request("/api/products", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: string, payload: ProductUpdateInput): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    archive: (id: string): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}/archive`, { method: "POST" }),
    restore: (id: string): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}/restore`, { method: "POST" }),
    remove: (id: string): Promise<Product> => request(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE" }),
    createVariant: (productId: string, payload: VariantCreateInput): Promise<ProductVariant> =>
      request(`/api/products/${encodeURIComponent(productId)}/variants`, { method: "POST", body: JSON.stringify(payload) }),
    updateVariant: (productId: string, variantId: string, payload: VariantUpdateInput): Promise<ProductVariant> =>
      request(`/api/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    updateVariantStock: (productId: string, variantId: string, stock: number): Promise<ProductVariant> =>
      request(`/api/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`, { method: "PATCH", body: JSON.stringify({ stock }) }),
    removeVariant: (productId: string, variantId: string): Promise<{ id: string }> =>
      request(`/api/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`, { method: "DELETE" }),
    search: (query: string, limit = 8): Promise<{
      query: string;
      matches: Array<{ product: Product; similarity: number }>;
      model?: string;
      mode: "semantic" | "empty" | "unconfigured";
    }> => request(`/api/products/search?q=${encodeURIComponent(query)}&limit=${encodeURIComponent(String(limit))}`),
    reindex: (): Promise<{ shopId: string; model: string; indexed: number; cleared: number; skipped: number; failed: number }> =>
      request("/api/products/reindex", { method: "POST" }),
  },
  policies: {
    list: (): Promise<Policy[]> => request("/api/policies"),
    create: (payload: PolicyInput): Promise<Policy> => request("/api/policies", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<PolicyInput>): Promise<Policy> => request(`/api/policies/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    remove: (id: string): Promise<{ id: string }> => request(`/api/policies/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  conversations: {
    list: (): Promise<Conversation[]> => request("/api/conversations"),
    listWithSource: async (): Promise<{ conversations: Conversation[]; source: ProductsSource }> => {
      const { data, response } = await requestWithResponse<Conversation[]>("/api/conversations");
      const header = response.headers.get("X-ReplyMate-Data-Source");
      return { conversations: data, source: header === "mock-fallback" ? "mock-fallback" : "supabase" };
    },
    create: (payload?: { channel?: "Simulator" | "Messenger" | "manual" | "messenger"; customerName?: string }): Promise<Conversation> =>
      request("/api/conversations", { method: "POST", body: JSON.stringify(payload ?? {}) }),
    get: (id: string): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(id)}`),
    messages: (id: string): Promise<Conversation["messages"]> => request(`/api/conversations/${encodeURIComponent(id)}/messages`),
    createMessage: (id: string, payload: { body: string; senderType?: "customer" | "owner"; clientRequestId?: string }): Promise<Message> =>
      request(`/api/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify(payload) }),
    upsert: (conversation: Conversation): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(conversation.id)}`, { method: "PUT", body: JSON.stringify(conversation) }),
    update: (id: string, payload: Partial<Conversation>): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
    send: (id: string, body: string): Promise<Conversation> => request(`/api/conversations/${encodeURIComponent(id)}/send`, { method: "POST", body: JSON.stringify({ body }) }),
  },
  approvals: {
    list: (options?: { decision?: ApprovalDecision | "all"; conversationId?: string }): Promise<AiApproval[]> => {
      const params = new URLSearchParams();
      if (options?.decision) params.set("decision", options.decision);
      if (options?.conversationId) params.set("conversationId", options.conversationId);
      const query = params.toString();
      return request(query ? `/api/approvals?${query}` : "/api/approvals");
    },
    approve: (approvalId: string, editedText?: string): Promise<{ approval: AiApproval; message: Message; conversation: Conversation }> =>
      request(`/api/approvals/${encodeURIComponent(approvalId)}/approve`, {
        method: "POST",
        body: JSON.stringify(editedText !== undefined ? { editedText } : {}),
      }),
    reject: (approvalId: string): Promise<{ approval: AiApproval; conversation: Conversation }> =>
      request(`/api/approvals/${encodeURIComponent(approvalId)}/reject`, { method: "POST" }),
  },
  support: {
    reply: (payload: SupportRequest): Promise<SupportReplyResult> => request("/api/support/reply", { method: "POST", body: JSON.stringify(payload) }),
  },
  orders: {
    list: (): Promise<Order[]> => request("/api/orders"),
    get: (id: string): Promise<Order> => request(`/api/orders/${encodeURIComponent(id)}`),
    create: (payload: {
      customer: string;
      phone: string;
      address: string;
      zone: Order["zone"];
      paymentMethod: OrderPaymentMethod;
      paymentReference?: string;
      items: Array<{ variantId: string; quantity: number }>;
      conversationId?: string;
      idempotencyKey?: string;
    }): Promise<Order> => request("/api/orders", { method: "POST", body: JSON.stringify(payload) }),
    updateStatus: (id: string, status: OrderStatus): Promise<Order> => request(`/api/orders/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    updatePaymentStatus: (id: string, payload: { paymentStatus: OrderPaymentStatus; paymentReference?: string }): Promise<Order> =>
      request(`/api/orders/${encodeURIComponent(id)}/payment`, { method: "PATCH", body: JSON.stringify(payload) }),
  },
  payments: {
    list: (): Promise<Payment[]> => request("/api/payments/manual"),
    submitManual: (payload: Omit<Payment, "id" | "status" | "submittedAt">): Promise<Payment> => request("/api/payments/manual", { method: "POST", body: JSON.stringify(payload) }),
    verifyManual: (id: string, status: "Verified" | "Rejected"): Promise<Payment> => request("/api/payments/manual", { method: "PATCH", body: JSON.stringify({ id, status }) }),
  },
  checkoutLinks: {
    create: (payload: {
      customer: string;
      phone: string;
      email?: string;
      address: string;
      zone: Order["zone"];
      paymentMethod: OrderPaymentMethod;
      items: Array<{ productId?: string; variantId: string; quantity: number }>;
    }): Promise<CheckoutLinkResult> => request("/api/checkout-links", { method: "POST", body: JSON.stringify(payload) }),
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
