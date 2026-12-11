import { z } from "zod";
import type { Order, OrderItem, OrderStatus, PaymentStatus } from "@/types";

export const conversationStatuses = ["Pending Review", "Approved", "Needs Human Reply", "Complaint", "Resolved"] as const;
export const conversationPriorities = ["high", "normal"] as const;
export const orderStatuses = ["Pending", "Confirmed", "Packed", "Shipped", "Delivered", "Cancelled", "Return Requested"] as const;
export const orderZones = ["Inside Dhaka", "Outside Dhaka", "Same-day Dhaka"] as const;
export const paymentMethods = ["Cash on Delivery", "bKash", "Nagad", "SSLCommerz Sandbox"] as const;
export const paymentStatuses = ["Pending", "Verified", "Rejected", "COD"] as const;

const messageSchema = z.object({
  id: z.string().trim().min(1),
  sender: z.enum(["customer", "shop", "ai"]),
  body: z.string().trim().min(1).max(4000),
  time: z.string().trim().min(1),
});

export const conversationInputSchema = z.object({
  id: z.string().trim().min(1),
  customer: z.object({
    name: z.string().trim().min(1),
    initials: z.string().trim().min(1).max(4),
    phone: z.string().trim().optional(),
    location: z.string().trim().optional(),
  }),
  channel: z.enum(["Messenger", "Simulator"]),
  preview: z.string().trim().min(1).max(1000),
  intent: z.enum(["Product Price", "Availability", "Size or Colour", "Product Advice", "Delivery Information", "Return or Exchange", "Order Status", "Payment Inquiry", "Complaint", "Unknown"]),
  sentiment: z.enum(["Normal", "Positive", "Confused", "Urgent", "Angry", "Complaint"]),
  confidence: z.number().min(0).max(100),
  aiDraft: z.string().max(4000).default(""),
  status: z.enum(conversationStatuses),
  unread: z.number().int().min(0).default(0),
  updatedAt: z.string().default(() => new Date().toISOString()),
  priority: z.enum(conversationPriorities).default("normal"),
  reviewReasons: z.array(z.string().trim().min(1)).default([]),
  messages: z.array(messageSchema).max(200).default([]),
});

export const conversationUpdateSchema = conversationInputSchema
  .pick({ aiDraft: true, status: true, unread: true, priority: true, reviewReasons: true, messages: true })
  .partial();

export const orderItemSchema = z.object({
  product: z.string().trim().min(1),
  size: z.string().trim().min(1),
  colour: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(100),
  price: z.number().min(0),
});

export const orderInputSchema = z.object({
  customer: z.string().trim().min(1),
  phone: z.string().trim().min(10),
  address: z.string().trim().min(3),
  zone: z.enum(orderZones),
  paymentMethod: z.enum(paymentMethods),
  items: z.array(orderItemSchema).min(1).max(50),
  deliveryCharge: z.number().min(0),
  conversationId: z.string().trim().optional(),
});

export const orderStatusSchema = z.object({ status: z.enum(orderStatuses) });

export const manualPaymentInputSchema = z.object({
  orderId: z.string().trim().min(1),
  customer: z.string().trim().min(1),
  method: z.enum(["bKash", "Nagad"]),
  transactionId: z.string().trim().min(5),
  amount: z.number().positive(),
});

export const manualPaymentReviewSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(["Verified", "Rejected"]),
});

export function calculateOrder(items: OrderItem[], deliveryCharge: number): Pick<Order, "subtotal" | "deliveryCharge" | "total"> {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return { subtotal, deliveryCharge, total: subtotal + deliveryCharge };
}

export function isOrderStatus(value: string): value is OrderStatus {
  return (orderStatuses as readonly string[]).includes(value);
}

export function isPaymentStatus(value: string): value is PaymentStatus {
  return (paymentStatuses as readonly string[]).includes(value);
}
