import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { policyTypes } from "@/lib/catalog";
import type { Policy } from "@/types";

const policySchema = new Schema(
  {
    type: { type: String, enum: policyTypes, required: true, default: "custom", index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    enabled: { type: Boolean, default: true },
    // Delivery policies: one document per zone.
    zone: { type: String, trim: true },
    deliveryCharge: { type: Number, min: 0 },
    deliveryTime: { type: String, trim: true },
  },
  { timestamps: true },
);

export type PolicyDocument = InferSchemaType<typeof policySchema> & { _id: { toString(): string } };

export const PolicyModel: Model<InferSchemaType<typeof policySchema>> = models.Policy || model("Policy", policySchema);

export function serializePolicy(doc: PolicyDocument): Policy {
  return {
    id: doc._id.toString(),
    type: doc.type as Policy["type"],
    title: doc.title,
    description: doc.description ?? "",
    enabled: doc.enabled ?? true,
    zone: doc.zone ?? undefined,
    deliveryCharge: doc.deliveryCharge ?? undefined,
    deliveryTime: doc.deliveryTime ?? undefined,
    updatedAt: (doc.updatedAt ?? new Date()).toISOString(),
  };
}
