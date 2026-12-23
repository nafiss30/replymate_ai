import { z } from "zod";
import type { Product, ProductCatalogStatus, ProductStatus } from "@/types";

// Shared by the API routes (server validation), repositories, and client components.

export const LOW_STOCK_THRESHOLD = 5;

export const productCatalogStatuses = ["active", "inactive", "archived"] as const satisfies readonly ProductCatalogStatus[];
export const editableProductCatalogStatuses = ["active", "inactive"] as const;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export const uuidSchema = z.string().trim().regex(UUID_REGEX, "Invalid UUID format");

export function productStatus(stock: number): ProductStatus {
  if (stock <= 0) return "Out of stock";
  if (stock <= LOW_STOCK_THRESHOLD) return "Low stock";
  return "Active";
}

export function categoryEmoji(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (normalized.includes("hoodie")) return "🧥";
  if (normalized.includes("shirt") && !normalized.includes("t-shirt") && !normalized.includes("tee")) return "👔";
  if (normalized.includes("trouser") || normalized.includes("pant") || normalized.includes("jeans") || normalized.includes("cargo")) return "👖";
  if (normalized.includes("jacket") || normalized.includes("shell") || normalized.includes("coat")) return "🌧️";
  if (normalized.includes("sweater") || normalized.includes("knit")) return "🧶";
  if (normalized.includes("dress") || normalized.includes("saree") || normalized.includes("kurti")) return "👗";
  if (normalized.includes("shoe") || normalized.includes("sneaker")) return "👟";
  return "👕";
}

const safeImageUrl = z
  .union([
    z
      .string()
      .trim()
      .url("Image must be a valid URL")
      .refine(value => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          return false;
        }
      }, "Image URL must start with http:// or https://"),
    z.literal(""),
  ])
  .default("");

const trimmedList = z.array(z.string().trim().min(1)).transform(list => Array.from(new Set(list)));

const nullableText = z
  .union([z.string().trim().max(60), z.null()])
  .optional()
  .transform(value => {
    if (!value) return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  });

const nullablePrice = z
  .union([
    z.number().finite("Variant price must be a valid number").min(0, "Variant price cannot be negative"),
    z.null(),
  ])
  .optional()
  .transform(value => (value === undefined ? null : value));

const optionalNullableText = z
  .union([z.string().trim().max(60), z.null()])
  .transform(value => {
    if (!value) return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  })
  .optional();

const optionalNullablePrice = z
  .union([
    z.number().finite("Variant price must be a valid number").min(0, "Variant price cannot be negative"),
    z.null(),
  ])
  .optional();

export const variantCreateSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required").max(120, "SKU must be 120 characters or fewer"),
  size: nullableText,
  colour: nullableText,
  stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").default(0),
  price: nullablePrice,
});

export const variantUpdateSchema = z
  .object({
    sku: z.string().trim().min(1, "SKU is required").max(120, "SKU must be 120 characters or fewer").optional(),
    size: optionalNullableText,
    colour: optionalNullableText,
    stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").optional(),
    price: optionalNullablePrice,
  })
  .refine(data => Object.keys(data).length > 0, {
    message: "Provide at least one variant field to update",
  });

export const variantStockUpdateSchema = z.object({
  stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative"),
});

export type VariantCreateInput = z.input<typeof variantCreateSchema>;
export type VariantUpdateInput = z.input<typeof variantUpdateSchema>;
export type VariantStockUpdateInput = z.input<typeof variantStockUpdateSchema>;

const variantSchema = z.object({
  id: z.string().min(1).optional(),
  size: z.string().trim().default(""),
  colour: z.string().trim().default(""),
  stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative"),
  sku: z.string().trim().max(120, "SKU must be 120 characters or fewer").default(""),
  price: nullablePrice,
});

export const productInputSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(160, "Name must be 160 characters or fewer"),
  image: safeImageUrl,
  emoji: z.string().trim().default("👕"),
  price: z.number().finite("Price must be a valid number").min(0, "Price cannot be negative"),
  description: z.string().trim().max(5000, "Description is too long").default(""),
  sizes: trimmedList.default([]),
  colours: trimmedList.default([]),
  stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").default(0),
  category: z.string().trim().min(1, "Category cannot be empty").max(120).default("Uncategorized"),
  fabric: z.string().trim().default(""),
  season: z.string().trim().default("All season"),
  warmth: z.enum(["Light", "Medium", "Warm"]).default("Light"),
  weatherTags: trimmedList.default([]),
  catalogStatus: z.enum(productCatalogStatuses).default("active"),
  variants: z.array(variantSchema).default([]),
});

export const productUpdateSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(160, "Name must be 160 characters or fewer").optional(),
    image: safeImageUrl.optional(),
    emoji: z.string().trim().optional(),
    price: z.number().finite("Price must be a valid number").min(0, "Price cannot be negative").optional(),
    description: z.string().trim().max(5000, "Description is too long").optional(),
    sizes: trimmedList.optional(),
    colours: trimmedList.optional(),
    stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").optional(),
    category: z.string().trim().min(1, "Category cannot be empty").max(120).optional(),
    fabric: z.string().trim().optional(),
    season: z.string().trim().optional(),
    warmth: z.enum(["Light", "Medium", "Warm"]).optional(),
    weatherTags: trimmedList.optional(),
    catalogStatus: z.enum(productCatalogStatuses).optional(),
    variants: z.array(variantSchema).optional(),
  })
  .refine(data => Object.keys(data).length > 0, {
    message: "Provide at least one product field to update",
  });

export type ProductInput = z.input<typeof productInputSchema>;
export type ProductUpdateInput = z.input<typeof productUpdateSchema>;
export type ProductFields = Omit<Product, "id" | "status">;

/**
 * When a product has variants, they are the source of truth for stock, sizes, and colours.
 * Without variants, the top-level sizes/colours/stock are used as entered.
 */
export function deriveProductFields<
  T extends {
    sizes: string[];
    colours: string[];
    stock: number;
    variants: ReadonlyArray<{ size: string; colour: string; stock: number }>;
  },
>(fields: T): T {
  if (!fields.variants.length) return fields;
  return {
    ...fields,
    stock: fields.variants.reduce((sum, variant) => sum + variant.stock, 0),
    sizes: Array.from(new Set([...fields.sizes, ...fields.variants.map(variant => variant.size).filter(Boolean)])),
    colours: Array.from(new Set([...fields.colours, ...fields.variants.map(variant => variant.colour).filter(Boolean)])),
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
