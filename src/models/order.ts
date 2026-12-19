import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { orderStatuses, orderZones, paymentMethods } from "@/lib/orders";
import type { Order } from "@/types";

const orderItemSchema = new Schema(
  {
    product: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true },
    colour: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true, trim: true, index: true },
    customer: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, index: true },
    address: { type: String, required: true, trim: true },
    zone: { type: String, enum: orderZones, required: true, default: "Inside Dhaka" },
    paymentMethod: { type: String, enum: paymentMethods, required: true, default: "Cash on Delivery" },
    status: { type: String, enum: orderStatuses, required: true, default: "Pending", index: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryCharge: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    createdAtLabel: { type: String, default: "" },
    conversationId: { type: String, trim: true },
  },
  { timestamps: true },
);

export type OrderDocument = InferSchemaType<typeof orderSchema> & { _id: { toString(): string } };

export const OrderModel: Model<InferSchemaType<typeof orderSchema>> = models.Order || model("Order", orderSchema);

export function serializeOrder(doc: OrderDocument): Order {
  return {
    id: doc.orderId,
    customer: doc.customer,
    phone: doc.phone,
    address: doc.address,
    zone: doc.zone as Order["zone"],
    paymentMethod: doc.paymentMethod as Order["paymentMethod"],
    status: doc.status as Order["status"],
    items: (doc.items ?? []).map(item => ({
      product: item.product,
      size: item.size,
      colour: item.colour,
      quantity: item.quantity,
      price: item.price,
    })),
    subtotal: doc.subtotal,
    deliveryCharge: doc.deliveryCharge,
    total: doc.total,
    createdAt: doc.createdAtLabel || new Date(doc.createdAt ?? Date.now()).toLocaleString("en-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
    conversationId: doc.conversationId ?? undefined,
  };
}
