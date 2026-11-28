import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { productStatus } from "@/lib/catalog";
import type { Product } from "@/types";

const variantSchema = new Schema(
  {
    id: { type: String, required: true },
    size: { type: String, required: true, trim: true },
    colour: { type: String, required: true, trim: true },
    stock: { type: Number, required: true, min: 0 },
    sku: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    image: { type: String, default: "", trim: true },
    emoji: { type: String, default: "👕" },
    price: { type: Number, required: true, min: 0 },
    description: { type: String, default: "", trim: true },
    sizes: { type: [String], default: [] },
    colours: { type: [String], default: [] },
    stock: { type: Number, required: true, min: 0, default: 0 },
    category: { type: String, default: "Uncategorised", trim: true, index: true },
    fabric: { type: String, default: "", trim: true },
    season: { type: String, default: "All season" },
    warmth: { type: String, enum: ["Light", "Medium", "Warm"], default: "Light" },
    weatherTags: { type: [String], default: [] },
    variants: { type: [variantSchema], default: [] },
  },
  { timestamps: true },
);

export type ProductDocument = InferSchemaType<typeof productSchema> & { _id: { toString(): string } };

// `models.Product` guards against OverwriteModelError on dev hot reload.
export const ProductModel: Model<InferSchemaType<typeof productSchema>> = models.Product || model("Product", productSchema);

export function serializeProduct(doc: ProductDocument): Product {
  return {
    id: doc._id.toString(),
    name: doc.name,
    image: doc.image ?? "",
    emoji: doc.emoji ?? "👕",
    price: doc.price,
    description: doc.description ?? "",
    sizes: doc.sizes ?? [],
    colours: doc.colours ?? [],
    stock: doc.stock,
    category: doc.category ?? "Uncategorised",
    fabric: doc.fabric ?? "",
    season: doc.season ?? "All season",
    warmth: (doc.warmth ?? "Light") as Product["warmth"],
    weatherTags: doc.weatherTags ?? [],
    status: productStatus(doc.stock),
    variants: (doc.variants ?? []).map(variant => ({ id: variant.id, size: variant.size, colour: variant.colour, stock: variant.stock, sku: variant.sku ?? "" })),
  };
}
