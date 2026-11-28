import { z } from "zod";
import type { Product, ProductStatus } from "@/types";

// Shared by the API routes (server validation), the API client (demo-mode writes), and seed data.

export const LOW_STOCK_THRESHOLD = 5;

export function productStatus(stock: number): ProductStatus {
  if (stock <= 0) return "Out of stock";
  if (stock <= LOW_STOCK_THRESHOLD) return "Low stock";
  return "Active";
}

const trimmedList = z.array(z.string().trim().min(1)).transform(list => Array.from(new Set(list)));

const variantSchema = z.object({
  id: z.string().min(1),
  size: z.string().trim().min(1),
  colour: z.string().trim().min(1),
  stock: z.number().int().min(0),
  sku: z.string().trim().default(""),
});

export const productInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  image: z.union([z.url("Image must be a valid URL"), z.literal("")]).default(""),
  emoji: z.string().trim().default("👕"),
  price: z.number().min(0, "Price cannot be negative"),
  description: z.string().trim().default(""),
  sizes: trimmedList.default([]),
  colours: trimmedList.default([]),
  stock: z.number().int().min(0, "Stock cannot be negative").default(0),
  category: z.string().trim().default("Uncategorised"),
  fabric: z.string().trim().default(""),
  season: z.string().trim().default("All season"),
  warmth: z.enum(["Light", "Medium", "Warm"]).default("Light"),
  weatherTags: trimmedList.default([]),
  variants: z.array(variantSchema).default([]),
});

export const productUpdateSchema = productInputSchema.partial();

export type ProductInput = z.input<typeof productInputSchema>;
export type ProductFields = Omit<Product, "id" | "status">;

/**
 * When a product has variants, they are the source of truth for stock, sizes, and colours.
 * Without variants, the top-level sizes/colours/stock are used as entered.
 */
export function deriveProductFields<T extends Pick<ProductFields, "sizes" | "colours" | "stock" | "variants">>(fields: T): T {
  if (!fields.variants.length) return fields;
  return {
    ...fields,
    stock: fields.variants.reduce((sum, variant) => sum + variant.stock, 0),
    sizes: Array.from(new Set([...fields.sizes, ...fields.variants.map(variant => variant.size)])),
    colours: Array.from(new Set([...fields.colours, ...fields.variants.map(variant => variant.colour)])),
  };
}

export const policyTypes = ["delivery", "return", "exchange", "payment", "custom"] as const;

export const policyInputSchema = z
  .object({
    type: z.enum(policyTypes).default("custom"),
    title: z.string().trim().min(1, "Title is required"),
    description: z.string().trim().default(""),
    enabled: z.boolean().default(true),
    zone: z.string().trim().optional(),
    deliveryCharge: z.number().min(0, "Delivery charge cannot be negative").optional(),
    deliveryTime: z.string().trim().optional(),
  })
  .refine(policy => policy.type !== "delivery" || (policy.zone && policy.deliveryCharge !== undefined), {
    message: "Delivery policies need a zone and a delivery charge",
    path: ["zone"],
  });

export const policyUpdateSchema = z.object({
  type: z.enum(policyTypes).optional(),
  title: z.string().trim().min(1, "Title is required").optional(),
  description: z.string().trim().optional(),
  enabled: z.boolean().optional(),
  zone: z.string().trim().optional(),
  deliveryCharge: z.number().min(0, "Delivery charge cannot be negative").optional(),
  deliveryTime: z.string().trim().optional(),
});

export type PolicyInput = z.input<typeof policyInputSchema>;
