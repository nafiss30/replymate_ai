export type Intent =
  | "Product Price"
  | "Availability"
  | "Size or Colour"
  | "Product Advice"
  | "Delivery Information"
  | "Return or Exchange"
  | "Order Status"
  | "Payment Inquiry"
  | "Complaint"
  | "Unknown";

export type Sentiment = "Normal" | "Positive" | "Confused" | "Urgent" | "Angry" | "Complaint";
export type ConversationStatus = "Pending Review" | "Approved" | "Needs Human Reply" | "Complaint" | "Resolved";
export type OrderStatus = "Pending" | "Confirmed" | "Processing" | "Shipped" | "Delivered" | "Cancelled";
export type PaymentStatus = "Pending" | "Verified" | "Rejected" | "COD";
export type OrderPaymentStatus = "unpaid" | "manual_review" | "paid" | "rejected";
export type OrderPaymentMethod = "Cash on Delivery" | "bKash" | "Nagad" | "Manual Payment";

export type AiEngine = "llm" | "rules";
export type ApprovalDecision = "pending" | "approved" | "rejected";

export interface FactReference {
  id: string;
  source: "product" | "policy" | "order" | "lookup";
  text: string;
}

export interface AiApproval {
  id: string;
  conversationId: string;
  messageId?: string | null;
  draftText: string;
  finalText?: string | null;
  decision: ApprovalDecision;
  engine: AiEngine;
  confidence?: number | null;
  intent?: string | null;
  sentiment?: string | null;
  reasons: string[];
  factsUsed: FactReference[];
  sentMessageId?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  sender: "customer" | "shop" | "ai";
  body: string;
  time: string;
  engine?: AiEngine;
  confidence?: number;
  createdAt?: string;
}

export interface Conversation {
  id: string;
  customer: { name: string; initials: string; phone?: string; location?: string };
  channel: "Messenger" | "Simulator";
  preview: string;
  intent: Intent;
  sentiment: Sentiment;
  confidence: number;
  aiDraft: string;
  status: ConversationStatus;
  unread: number;
  updatedAt: string;
  priority?: "high" | "normal";
  /** Why the AI held this draft for owner approval (set by /api/support/reply escalations). */
  reviewReasons?: string[];
  engine?: AiEngine;
  factsUsed?: FactReference[];
  latestApproval?: AiApproval | null;
  approvals?: AiApproval[];
  messages: Message[];
}

export interface ProductVariant {
  id: string;
  size: string;
  colour: string;
  stock: number;
  sku: string;
  /** Optional variant-specific price override in BDT; null/undefined uses the product base price. */
  price?: number | null;
}

export type ProductStatus = "Active" | "Low stock" | "Out of stock";
export type ProductCatalogStatus = "active" | "inactive" | "archived";

export interface Product {
  id: string;
  name: string;
  /** Image URL; the UI falls back to `emoji` when empty. */
  image?: string;
  emoji: string;
  price: number;
  description: string;
  sizes: string[];
  colours: string[];
  /** Total units on hand. When `variants` exist this is their summed stock. */
  stock: number;
  category: string;
  fabric: string;
  season: string;
  warmth: "Light" | "Medium" | "Warm";
  weatherTags: string[];
  /** Derived from `stock`; never stored. */
  status: ProductStatus;
  /** Persistent Supabase catalog lifecycle status. */
  catalogStatus?: ProductCatalogStatus;
  /** Optional per size/colour stock breakdown. */
  variants: ProductVariant[];
  createdAt?: string;
  updatedAt?: string;
}

export type PolicyType = "delivery" | "return" | "exchange" | "payment" | "custom";

export interface Policy {
  id: string;
  type: PolicyType;
  title: string;
  description: string;
  enabled: boolean;
  /** Delivery policies only: zone name, charge in BDT, and delivery time text. */
  zone?: string;
  deliveryCharge?: number;
  deliveryTime?: string;
  /** ISO timestamp. */
  updatedAt: string;
}

export interface OrderItem {
  productId?: string;
  variantId?: string;
  product: string;
  size: string;
  colour: string;
  quantity: number;
  price: number;
}

export interface Order {
  id: string;
  orderNumber?: string;
  customer: string;
  phone: string;
  address: string;
  zone: "Inside Dhaka" | "Outside Dhaka" | "Same-day Dhaka";
  paymentMethod: OrderPaymentMethod;
  paymentStatus?: OrderPaymentStatus;
  paymentReference?: string | null;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  deliveryCharge: number;
  total: number;
  createdAt: string;
  conversationId?: string;
}

export interface Payment {
  id: string;
  orderId: string;
  orderNumber?: string;
  customer: string;
  method: OrderPaymentMethod;
  transactionId?: string;
  amount: number;
  status: PaymentStatus;
  paymentStatus?: OrderPaymentStatus;
  submittedAt: string;
}

export interface WeatherRecommendation {
  city: string;
  temperature: number;
  feelsLike: number;
  humidity?: number;
  condition: string;
  chanceOfRain: number;
  observedAt?: string;
  timezone?: string;
  tags: string[];
  productIds: string[];
}

export interface AnalyticsOverview {
  generatedAt: string;
  totals: {
    conversations: number;
    messages: number;
    aiReplies: number;
    pendingApprovals: number;
    complaints: number;
    orders: number;
    deliveredOrders: number;
    revenue: number;
    automationRate: number;
    averageConfidence: number;
  };
  orderSummary: Array<{ name: OrderStatus; value: number }>;
  intentSummary: Array<{ intent: Intent; count: number }>;
  sentimentSummary: Array<{ sentiment: Sentiment; count: number }>;
}

export interface IntegrationCheck {
  key: "database" | "gemini" | "messenger" | "weather" | "auth";
  label: string;
  configured: boolean;
  detail: string;
}

export interface IntegrationStatus {
  ready: boolean;
  demoMode: boolean;
  checkedAt: string;
  checks: IntegrationCheck[];
}

export interface CheckoutItem {
  productId?: string;
  variantId?: string;
  product: string;
  size: string;
  colour: string;
  quantity: number;
  price: number;
}

export interface CheckoutSession {
  checkoutId: string;
  shopId?: string;
  customer: string;
  phone: string;
  email?: string;
  address: string;
  zone: Order["zone"];
  paymentMethod: Order["paymentMethod"];
  items: CheckoutItem[];
  deliveryCharge: number;
  subtotal: number;
  total: number;
  expiresAt: string;
}

export interface CheckoutLinkResult {
  token: string;
  url: string;
  expiresAt: string;
}
