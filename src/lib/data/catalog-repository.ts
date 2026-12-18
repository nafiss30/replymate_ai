import {
  deriveProductFields,
  policyInputSchema,
  policyUpdateSchema,
  productInputSchema,
  productStatus,
  productUpdateSchema,
  variantCreateSchema,
  variantStockUpdateSchema,
  variantUpdateSchema,
} from "@/lib/catalog";
import { connectToDatabase } from "@/lib/db/mongodb";
import { demoId, demoMode, demoStore, findDemoIndex } from "@/lib/data/demo-store";
import { assertObjectId, HttpError, notFound } from "@/lib/api/route-helpers";
import type { ListProductsOptions } from "@/lib/data/products-service";
import { PolicyModel, serializePolicy, type PolicyDocument } from "@/models/policy";
import type { Policy, Product, ProductVariant } from "@/types";

export type ProductsDataSource = "supabase" | "mock-fallback";

function hasAnySupabaseServerEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL
      || process.env.SUPABASE_SECRET_KEY
      || process.env.DEMO_SHOP_ID,
  );
}

/**
 * Products use Supabase whenever Supabase server env is configured (or when demo mode is off).
 * Mock fallback is kept strictly for local/test environments where no Supabase env vars exist at all.
 */
export function productsDataSource(): ProductsDataSource {
  if (hasAnySupabaseServerEnv() || !demoMode()) return "supabase";
  return "mock-fallback";
}

async function supabaseProducts() {
  const { getSupabaseProductRepository } = await import("@/lib/data/supabase-products");
  return getSupabaseProductRepository();
}

export async function listProducts(options: ListProductsOptions = {}): Promise<Product[]> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).listProducts(options);
  }
  const products = structuredClone(demoStore.products).map(item => ({
    ...item,
    catalogStatus: item.catalogStatus ?? "active",
  }));
  if (options.status) return products.filter(item => item.catalogStatus === options.status);
  if (!options.includeArchived) return products.filter(item => item.catalogStatus !== "archived");
  return products;
}

export async function getProduct(id: string): Promise<Product> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).getProduct(id);
  }
  const product = demoStore.products.find(item => item.id === id);
  if (!product) throw notFound("Product");
  return structuredClone({ ...product, catalogStatus: product.catalogStatus ?? "active" });
}

export async function createProduct(input: unknown): Promise<Product> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).createProduct(input);
  }
  const parsed = productInputSchema.parse(input);
  if (parsed.catalogStatus === "archived") {
    throw new HttpError(400, "New products cannot be created in archived status.");
  }
  const fields = deriveProductFields({
    ...parsed,
    variants: parsed.variants.map(variant => ({
      ...variant,
      id: variant.id || demoId("var"),
    })),
  });
  const product: Product = { ...fields, id: demoId("product"), status: productStatus(fields.stock) };
  demoStore.products.unshift(product);
  return structuredClone(product);
}

export async function updateProduct(id: string, input: unknown): Promise<Product> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).updateProduct(id, input);
  }
  const current = await getProduct(id);
  if (current.catalogStatus === "archived") {
    throw new HttpError(409, "Archived products cannot be edited.");
  }
  const changes = productUpdateSchema.parse(input);
  const parsed = productInputSchema.parse({ ...current, ...changes });
  const fields = deriveProductFields({
    ...parsed,
    variants: parsed.variants.map(variant => ({
      ...variant,
      id: variant.id || demoId("var"),
    })),
  });
  const index = findDemoIndex(demoStore.products, id);
  if (index < 0) throw notFound("Product");
  const product: Product = { ...fields, id, status: productStatus(fields.stock) };
  demoStore.products[index] = product;
  return structuredClone(product);
}

export async function archiveProduct(id: string): Promise<Product> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).archiveProduct(id);
  }
  const index = findDemoIndex(demoStore.products, id);
  if (index < 0) throw notFound("Product");
  demoStore.products[index] = { ...demoStore.products[index], catalogStatus: "archived" };
  return structuredClone(demoStore.products[index]);
}

export async function restoreProduct(id: string): Promise<Product> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).restoreProduct(id);
  }
  const index = findDemoIndex(demoStore.products, id);
  if (index < 0) throw notFound("Product");
  demoStore.products[index] = { ...demoStore.products[index], catalogStatus: "active" };
  return structuredClone(demoStore.products[index]);
}

export async function removeProduct(id: string): Promise<Product> {
  return archiveProduct(id);
}

export async function createProductVariant(productId: string, input: unknown): Promise<ProductVariant> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).createVariant(productId, input);
  }
  const index = findDemoIndex(demoStore.products, productId);
  if (index < 0) throw notFound("Product");
  if (demoStore.products[index].catalogStatus === "archived") {
    throw new HttpError(409, "Cannot add variants to an archived product.");
  }
  const parsed = variantCreateSchema.parse(input);
  if (demoStore.products.some(item => item.variants.some(variant => variant.sku === parsed.sku))) {
    throw new HttpError(409, "A variant with this SKU already exists in your shop.");
  }
  const variant: ProductVariant = {
    id: demoId("var"),
    sku: parsed.sku,
    size: parsed.size ?? "",
    colour: parsed.colour ?? "",
    stock: parsed.stock,
    price: parsed.price,
  };
  const updated = deriveProductFields({
    ...demoStore.products[index],
    variants: [...demoStore.products[index].variants, variant],
  });
  demoStore.products[index] = { ...updated, id: productId, status: productStatus(updated.stock) };
  return structuredClone(variant);
}

export async function updateProductVariant(productId: string, variantId: string, input: unknown): Promise<ProductVariant> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).updateVariant(productId, variantId, input);
  }
  const index = findDemoIndex(demoStore.products, productId);
  if (index < 0) throw notFound("Product");
  if (demoStore.products[index].catalogStatus === "archived") {
    throw new HttpError(409, "Cannot modify variants of an archived product.");
  }
  const parsed = variantUpdateSchema.parse(input);
  const target = demoStore.products[index].variants.find(item => item.id === variantId);
  if (!target) throw notFound("Variant");
  if (parsed.sku && parsed.sku !== target.sku && demoStore.products.some(item => item.variants.some(variant => variant.sku === parsed.sku))) {
    throw new HttpError(409, "A variant with this SKU already exists in your shop.");
  }
  const updatedVariant: ProductVariant = {
    ...target,
    sku: parsed.sku ?? target.sku,
    size: parsed.size !== undefined ? (parsed.size ?? "") : target.size,
    colour: parsed.colour !== undefined ? (parsed.colour ?? "") : target.colour,
    stock: parsed.stock ?? target.stock,
    price: parsed.price !== undefined ? parsed.price : target.price,
  };
  const updatedProduct = deriveProductFields({
    ...demoStore.products[index],
    variants: demoStore.products[index].variants.map(item => (item.id === variantId ? updatedVariant : item)),
  });
  demoStore.products[index] = { ...updatedProduct, id: productId, status: productStatus(updatedProduct.stock) };
  return structuredClone(updatedVariant);
}

export async function updateProductVariantStock(productId: string, variantId: string, input: unknown): Promise<ProductVariant> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).updateVariantStock(productId, variantId, input);
  }
  const parsed = variantStockUpdateSchema.parse(input);
  return updateProductVariant(productId, variantId, { stock: parsed.stock });
}

export async function deleteProductVariant(productId: string, variantId: string): Promise<{ id: string }> {
  if (productsDataSource() === "supabase") {
    return (await supabaseProducts()).deleteVariant(productId, variantId);
  }
  const index = findDemoIndex(demoStore.products, productId);
  if (index < 0) throw notFound("Product");
  if (demoStore.products[index].catalogStatus === "archived") {
    throw new HttpError(409, "Cannot remove variants from an archived product.");
  }
  const exists = demoStore.products[index].variants.some(item => item.id === variantId);
  if (!exists) throw notFound("Variant");
  const remaining = demoStore.products[index].variants.filter(item => item.id !== variantId);
  const updatedProduct = remaining.length
    ? deriveProductFields({ ...demoStore.products[index], variants: remaining })
    : { ...demoStore.products[index], variants: [], sizes: [], colours: [], stock: 0 };
  demoStore.products[index] = { ...updatedProduct, id: productId, status: productStatus(updatedProduct.stock) };
  return { id: variantId };
}

async function supabasePolicies() {
  const { getSupabasePolicyRepository } = await import("@/lib/data/supabase-policies");
  return getSupabasePolicyRepository();
}

export async function listPolicies(): Promise<Policy[]> {
  if (productsDataSource() === "supabase") {
    return (await supabasePolicies()).listPolicies();
  }
  if (demoMode()) return structuredClone(demoStore.policies);
  await connectToDatabase();
  const docs = await PolicyModel.find().sort({ createdAt: 1 }).lean<PolicyDocument[]>();
  return docs.map(serializePolicy);
}

export async function getPolicy(id: string): Promise<Policy> {
  if (demoMode()) {
    const policy = demoStore.policies.find(item => item.id === id);
    if (!policy) throw notFound("Policy");
    return structuredClone(policy);
  }
  await connectToDatabase();
  assertObjectId(id, "Policy");
  const doc = await PolicyModel.findById(id).lean<PolicyDocument>();
  if (!doc) throw notFound("Policy");
  return serializePolicy(doc);
}

export async function createPolicy(input: unknown): Promise<Policy> {
  const fields = policyInputSchema.parse(input);
  if (demoMode()) {
    const policy: Policy = { ...fields, id: demoId("policy"), updatedAt: new Date().toISOString() };
    demoStore.policies.push(policy);
    return structuredClone(policy);
  }
  await connectToDatabase();
  const doc = await PolicyModel.create(fields);
  return serializePolicy(doc.toObject() as PolicyDocument);
}

export async function updatePolicy(id: string, input: unknown): Promise<Policy> {
  const changes = policyUpdateSchema.parse(input);
  const current = await getPolicy(id);
  const fields = policyInputSchema.parse({ ...current, ...changes });
  if (demoMode()) {
    const index = findDemoIndex(demoStore.policies, id);
    if (index < 0) throw notFound("Policy");
    const policy: Policy = { ...fields, id, updatedAt: new Date().toISOString() };
    demoStore.policies[index] = policy;
    return structuredClone(policy);
  }
  const doc = await PolicyModel.findByIdAndUpdate(id, fields, { new: true, runValidators: true }).lean<PolicyDocument>();
  if (!doc) throw notFound("Policy");
  return serializePolicy(doc);
}

export async function removePolicy(id: string): Promise<{ id: string }> {
  if (demoMode()) {
    const index = findDemoIndex(demoStore.policies, id);
    if (index < 0) throw notFound("Policy");
    demoStore.policies.splice(index, 1);
    return { id };
  }
  await connectToDatabase();
  assertObjectId(id, "Policy");
  if (!await PolicyModel.findByIdAndDelete(id)) throw notFound("Policy");
  return { id };
}
