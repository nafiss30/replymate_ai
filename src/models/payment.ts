import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { paymentMethods, paymentStatuses } from "@/lib/operations";
import type { Payment } from "@/types";

const paymentSchema = new Schema(
  {
    paymentId: { type: String, required: true, unique: true, index: true },
    orderId: { type: String, required: true, index: true },
    customer: { type: String, required: true, trim: true },
    method: { type: String, enum: paymentMethods, required: true },
    transactionId: { type: String, trim: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: paymentStatuses, required: true, index: true },
    gatewayPayload: { type: Schema.Types.Mixed, select: false },
  },
  { timestamps: true },
);

export type PaymentDocument = InferSchemaType<typeof paymentSchema> & { createdAt?: Date };

export const PaymentModel: Model<InferSchemaType<typeof paymentSchema>> = models.Payment || model("Payment", paymentSchema);

export function serializePayment(doc: PaymentDocument): Payment {
  return {
    id: doc.paymentId,
    orderId: doc.orderId,
    customer: doc.customer,
    method: doc.method as Payment["method"],
    transactionId: doc.transactionId ?? undefined,
    amount: doc.amount,
    status: doc.status as Payment["status"],
    submittedAt: doc.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}
