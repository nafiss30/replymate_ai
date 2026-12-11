import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { orderStatuses, orderZones, paymentMethods } from "@/lib/operations";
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
    orderId: { type: String, required: true, unique: true, index: true },
    customer: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    zone: { type: String, enum: orderZones, required: true },
    paymentMethod: { type: String, enum: paymentMethods, required: true },
    status: { type: String, enum: orderStatuses, default: "Pending", index: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryCharge: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    conversationId: { type: String, trim: true, index: true },
  },
  { timestamps: true },
);

export type OrderDocument = InferSchemaType<typeof orderSchema> & { createdAt?: Date };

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
    items: doc.items.map(item => ({ product: item.product, size: item.size, colour: item.colour, quantity: item.quantity, price: item.price })),
    subtotal: doc.subtotal,
    deliveryCharge: doc.deliveryCharge,
    total: doc.total,
    createdAt: doc.createdAt?.toISOString() ?? new Date().toISOString(),
    conversationId: doc.conversationId ?? undefined,
  };
}
