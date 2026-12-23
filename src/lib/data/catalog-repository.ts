import {
  embeddingsConfigured,
  hasEmbeddingRelevantProductChange,
} from "@/lib/ai/embeddings";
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
import { demoId, demoStore, findDemoIndex } from "@/lib/data/demo-store";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import type { AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import type { ListProductsOptions } from "@/lib/data/products-service";
import type { ReindexSummary, SemanticSearchResult } from "@/lib/data/product-search-service";
import { isDemoFallbackAllowed } from "@/lib/supabase/validation";
import type { Policy, Product, ProductVariant } from "@/types";

export type ProductsDataSource = "supabase" | "mock-fallback";
export type OwnerRepoContext = Pick<AuthenticatedOwnerContext, "supabase" | "shop" | "isDemo">;

function hasSupabaseEnv(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

/**
 * Normal authenticated requests always use the user-scoped RLS Supabase client.
 * Mock fallback is strictly disallowed in Production and Preview.
 */
export function productsDataSource(ownerCtx?: OwnerRepoContext): ProductsDataSource {
  if ((ownerCtx && !ownerCtx.isDemo) || hasSupabaseEnv() || !isDemoFallbackAllowed()) return "supabase";
  return "mock-fallback";
}

async function productRepo(ownerCtx?: OwnerRepoContext) {
  if (ownerCtx) {
    const { getUserProductRepository } = await import("@/lib/data/supabase-products");
    return getUserProductRepository(ownerCtx);
  }
  const { getDemoAdminProductRepository } = await import("@/lib/data/supabase-products");
  return getDemoAdminProductRepository();
}

async function policyRepo(ownerCtx?: OwnerRepoContext) {
  if (ownerCtx) {
    const { getUserPolicyRepository } = await import("@/lib/data/supabase-policies");
    return getUserPolicyRepository(ownerCtx);
  }
  const { getDemoAdminPolicyRepository } = await import("@/lib/data/supabase-policies");
  return getDemoAdminPolicyRepository();
}

async function productSearchRepo(ownerCtx?: OwnerRepoContext) {
  if (ownerCtx) {
    const { getUserProductSearchRepository } = await import("@/lib/data/supabase-product-search");
    return getUserProductSearchRepository(ownerCtx);
  }
  const { demoShopId } = await import("@/lib/supabase/config");
  const { getAdminProductSearchRepository } = await import("@/lib/data/supabase-product-search");
  return getAdminProductSearchRepository(demoShopId());
}

/** Best-effort non-fatal re-index when semantic product fields change. */
async function syncProductEmbeddingBestEffort(
  productId: string,
  mode: "index" | "clear",
  ownerCtx?: OwnerRepoContext,
): Promise<void> {
  if (productsDataSource(ownerCtx) !== "supabase") return;
  if (mode === "index" && !embeddingsConfigured()) return;
  try {
    const searchRepo = await productSearchRepo(ownerCtx);
    if (mode === "clear") {
      await searchRepo.clearProductEmbedding(productId);
    } else {
      await searchRepo.indexProduct(productId);
    }
  } catch (error) {
    console.warn("[catalog] best-effort embedding sync skipped", {
      productId,
      mode,
      reason: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function searchCatalogProducts(
  query: string,
  options: { limit?: number; threshold?: number } = {},
  ownerCtx?: OwnerRepoContext,
): Promise<SemanticSearchResult> {
  if (productsDataSource(ownerCtx) !== "supabase") {
    return { query: query.trim(), matches: [], model: "unavailable" };
  }
  const repo = await productSearchRepo(ownerCtx);
  return repo.searchProducts(query, options);
}

export async function reindexCatalogProducts(ownerCtx?: OwnerRepoContext): Promise<ReindexSummary> {
  if (productsDataSource(ownerCtx) !== "supabase") {
    throw new HttpError(503, "Supabase is not configured for semantic re-indexing.");
  }
  const repo = await productSearchRepo(ownerCtx);
  return repo.reindexAllProducts();
}

export async function listProducts(options: ListProductsOptions = {}, ownerCtx?: OwnerRepoContext): Promise<Product[]> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await productRepo(ownerCtx)).listProducts(options);
  }
  const products = structuredClone(demoStore.products).map(item => ({
    ...item,
    catalogStatus: item.catalogStatus ?? "active",
  }));
  if (options.status) return products.filter(item => item.catalogStatus === options.status);
  if (!options.includeArchived) return products.filter(item => item.catalogStatus !== "archived");
  return products;
}

export async function getProduct(id: string, ownerCtx?: OwnerRepoContext): Promise<Product> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await productRepo(ownerCtx)).getProduct(id);
  }
  const product = demoStore.products.find(item => item.id === id);
  if (!product) throw notFound("Product");
  return structuredClone({ ...product, catalogStatus: product.catalogStatus ?? "active" });
}

export async function createProduct(input: unknown, ownerCtx?: OwnerRepoContext): Promise<Product> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const created = await (await productRepo(ownerCtx)).createProduct(input);
    await syncProductEmbeddingBestEffort(created.id, created.catalogStatus === "active" ? "index" : "clear", ownerCtx);
    return created;
  }
  const parsed = productInputSchema.parse(input);
  if (parsed.catalogStatus === "archived") {
    throw new HttpError(400, "New products cannot be created in archived status.");
  }
  const fields = deriveProductFields({
    ...parsed,
    variants: parsed.variants.map(variant => ({ ...variant, id: variant.id || demoId("var") })),
  });
  const product: Product = { ...fields, id: demoId("product"), status: productStatus(fields.stock) };
  demoStore.products.unshift(product);
  return structuredClone(product);
}

export async function updateProduct(id: string, input: unknown, ownerCtx?: OwnerRepoContext): Promise<Product> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const repo = await productRepo(ownerCtx);
    const before = await repo.getProduct(id);
    const updated = await repo.updateProduct(id, input);
    if (hasEmbeddingRelevantProductChange(before, updated)) {
      await syncProductEmbeddingBestEffort(updated.id, updated.catalogStatus === "active" ? "index" : "clear", ownerCtx);
    }
    return updated;
  }
  const current = await getProduct(id);
  if (current.catalogStatus === "archived") {
    throw new HttpError(409, "Archived products cannot be edited.");
  }
  const changes = productUpdateSchema.parse(input);
  const parsed = productInputSchema.parse({ ...current, ...changes });
  const fields = deriveProductFields({
    ...parsed,
    variants: parsed.variants.map(variant => ({ ...variant, id: variant.id || demoId("var") })),
  });
  const index = findDemoIndex(demoStore.products, id);
  if (index < 0) throw notFound("Product");
  const product: Product = { ...fields, id, status: productStatus(fields.stock) };
  demoStore.products[index] = product;
  return structuredClone(product);
}

export async function archiveProduct(id: string, ownerCtx?: OwnerRepoContext): Promise<Product> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const archived = await (await productRepo(ownerCtx)).archiveProduct(id);
    await syncProductEmbeddingBestEffort(archived.id, "clear", ownerCtx);
    return archived;
  }
  const index = findDemoIndex(demoStore.products, id);
  if (index < 0) throw notFound("Product");
  demoStore.products[index] = { ...demoStore.products[index], catalogStatus: "archived" };
  return structuredClone(demoStore.products[index]);
}

export async function restoreProduct(id: string, ownerCtx?: OwnerRepoContext): Promise<Product> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const restored = await (await productRepo(ownerCtx)).restoreProduct(id);
    await syncProductEmbeddingBestEffort(restored.id, "index", ownerCtx);
    return restored;
  }
  const index = findDemoIndex(demoStore.products, id);
  if (index < 0) throw notFound("Product");
  demoStore.products[index] = { ...demoStore.products[index], catalogStatus: "active" };
  return structuredClone(demoStore.products[index]);
}

export async function removeProduct(id: string, ownerCtx?: OwnerRepoContext): Promise<Product> {
  return archiveProduct(id, ownerCtx);
}

export async function createProductVariant(productId: string, input: unknown, ownerCtx?: OwnerRepoContext): Promise<ProductVariant> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const variant = await (await productRepo(ownerCtx)).createVariant(productId, input);
    await syncProductEmbeddingBestEffort(productId, "index", ownerCtx);
    return variant;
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

export async function updateProductVariant(
  productId: string,
  variantId: string,
  input: unknown,
  ownerCtx?: OwnerRepoContext,
): Promise<ProductVariant> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const variant = await (await productRepo(ownerCtx)).updateVariant(productId, variantId, input);
    const body = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
    if ("colour" in body || "color" in body || "size" in body) {
      await syncProductEmbeddingBestEffort(productId, "index", ownerCtx);
    }
    return variant;
  }
  const index = findDemoIndex(demoStore.products, productId);
  if (index < 0) throw notFound("Product");
  if (demoStore.products[index].catalogStatus === "archived") {
    throw new HttpError(409, "Cannot modify variants of an archived product.");
  }
  const parsed = variantUpdateSchema.parse(input);
  const target = demoStore.products[index].variants.find(item => item.id === variantId);
  if (!target) throw notFound("Variant");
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

export async function updateProductVariantStock(
  productId: string,
  variantId: string,
  input: unknown,
  ownerCtx?: OwnerRepoContext,
): Promise<ProductVariant> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await productRepo(ownerCtx)).updateVariantStock(productId, variantId, input);
  }
  const parsed = variantStockUpdateSchema.parse(input);
  return updateProductVariant(productId, variantId, { stock: parsed.stock });
}

export async function deleteProductVariant(
  productId: string,
  variantId: string,
  ownerCtx?: OwnerRepoContext,
): Promise<{ id: string }> {
  if (productsDataSource(ownerCtx) === "supabase") {
    const removed = await (await productRepo(ownerCtx)).deleteVariant(productId, variantId);
    await syncProductEmbeddingBestEffort(productId, "index", ownerCtx);
    return removed;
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

export async function listPolicies(ownerCtx?: OwnerRepoContext): Promise<Policy[]> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await policyRepo(ownerCtx)).listPolicies();
  }
  return structuredClone(demoStore.policies);
}

export async function getPolicy(id: string, ownerCtx?: OwnerRepoContext): Promise<Policy> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await policyRepo(ownerCtx)).getPolicy(id);
  }
  const policy = demoStore.policies.find(item => item.id === id);
  if (!policy) throw notFound("Policy");
  return structuredClone(policy);
}

export async function createPolicy(input: unknown, ownerCtx?: OwnerRepoContext): Promise<Policy> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await policyRepo(ownerCtx)).createPolicy(input);
  }
  const fields = policyInputSchema.parse(input);
  const policy: Policy = { ...fields, id: demoId("policy"), updatedAt: new Date().toISOString() };
  demoStore.policies.push(policy);
  return structuredClone(policy);
}

export async function updatePolicy(id: string, input: unknown, ownerCtx?: OwnerRepoContext): Promise<Policy> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await policyRepo(ownerCtx)).updatePolicy(id, input);
  }
  const changes = policyUpdateSchema.parse(input);
  const current = await getPolicy(id);
  const fields = policyInputSchema.parse({ ...current, ...changes });
  const index = findDemoIndex(demoStore.policies, id);
  if (index < 0) throw notFound("Policy");
  const policy: Policy = { ...fields, id, updatedAt: new Date().toISOString() };
  demoStore.policies[index] = policy;
  return structuredClone(policy);
}

export async function removePolicy(id: string, ownerCtx?: OwnerRepoContext): Promise<{ id: string }> {
  if (productsDataSource(ownerCtx) === "supabase") {
    return (await policyRepo(ownerCtx)).removePolicy(id);
  }
  const index = findDemoIndex(demoStore.policies, id);
  if (index < 0) throw notFound("Policy");
  demoStore.policies.splice(index, 1);
  return { id };
}
