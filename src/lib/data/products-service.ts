import {
  categoryEmoji,
  isValidUuid,
  productInputSchema,
  productStatus,
  productUpdateSchema,
  variantCreateSchema,
  variantStockUpdateSchema,
  variantUpdateSchema,
} from "@/lib/catalog";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import { inferClothingAttributes } from "@/lib/support/banglish";
import type { Product, ProductCatalogStatus, ProductVariant } from "@/types";

export interface ProductRow {
  id: string;
  shop_id: string;
  name: string;
  description: string;
  category: string;
  image_url: string | null;
  base_price: number | string;
  status: ProductCatalogStatus;
  created_at: string;
  updated_at: string;
}

export interface ProductVariantRow {
  id: string;
  shop_id: string;
  product_id: string;
  sku: string;
  size: string | null;
  colour: string | null;
  stock: number;
  price: number | string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string;
}

export interface SupabaseQueryResult<T> {
  data: T | null;
  error: SupabaseErrorLike | null;
}

export interface SupabaseQueryBuilder<T = unknown> extends PromiseLike<SupabaseQueryResult<T>> {
  select(columns?: string): SupabaseQueryBuilder<T>;
  insert(values: Record<string, unknown> | Array<Record<string, unknown>>): SupabaseQueryBuilder<T>;
  update(values: Record<string, unknown>): SupabaseQueryBuilder<T>;
  delete(): SupabaseQueryBuilder<T>;
  eq(column: string, value: unknown): SupabaseQueryBuilder<T>;
  neq(column: string, value: unknown): SupabaseQueryBuilder<T>;
  in(column: string, values: readonly unknown[]): SupabaseQueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): SupabaseQueryBuilder<T>;
  maybeSingle<R = T>(): PromiseLike<SupabaseQueryResult<R>>;
  single<R = T>(): PromiseLike<SupabaseQueryResult<R>>;
}

export interface SupabaseTableClient {
  from(table: string): SupabaseQueryBuilder;
}

export interface ListProductsOptions {
  includeArchived?: boolean;
  status?: ProductCatalogStatus;
}

const PRODUCT_COLUMNS = "id, shop_id, name, description, category, image_url, base_price, status, created_at, updated_at";
const VARIANT_COLUMNS = "id, shop_id, product_id, sku, size, colour, stock, price, created_at, updated_at";

function assertUuid(id: string, label: string): string {
  const trimmed = id.trim();
  if (!isValidUuid(trimmed)) {
    throw new HttpError(400, `Invalid ${label} ID format`);
  }
  return trimmed;
}

function toNumber(value: number | string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapSupabaseError(error: SupabaseErrorLike, context: string): never {
  if (error.code === "23505") {
    throw new HttpError(409, "A variant with this SKU already exists in your shop.");
  }
  if (error.code === "23514") {
    throw new HttpError(400, "Invalid product or variant values. Check name, price, SKU, and stock.");
  }
  if (error.code === "22P02") {
    throw new HttpError(400, "Invalid identifier or value format.");
  }
  if (error.code === "23503") {
    throw new HttpError(409, "This record is referenced by an existing order and cannot be removed.");
  }
  if (error.code === "42501") {
    throw new HttpError(403, "You do not have permission to access this shop's catalog.");
  }
  console.error("[supabase:products] query failed", { context, code: error.code || "unknown" });
  throw new HttpError(503, "Product catalog database is temporarily unavailable.");
}

function normalizeProductPayload(raw: unknown, mode: "create" | "update"): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const source = { ...(raw as Record<string, unknown>) };
  // Never trust browser-provided shop_id or shopId.
  delete source.shop_id;
  delete source.shopId;

  if (source.price === undefined && source.basePrice !== undefined) {
    source.price = source.basePrice;
  }
  if (source.price === undefined && source.base_price !== undefined) {
    source.price = source.base_price;
  }
  if (source.image === undefined && source.imageUrl !== undefined) {
    source.image = source.imageUrl ?? "";
  }
  if (source.image === undefined && source.image_url !== undefined) {
    source.image = source.image_url ?? "";
  }
  if (source.catalogStatus === undefined && source.status !== undefined) {
    if (source.status === "active" || source.status === "inactive" || source.status === "archived") {
      source.catalogStatus = source.status;
    } else if (mode === "create" || (source.status !== "Active" && source.status !== "Low stock" && source.status !== "Out of stock")) {
      source.catalogStatus = source.status;
    }
  }
  delete source.status;
  delete source.basePrice;
  delete source.base_price;
  delete source.imageUrl;
  delete source.image_url;
  return source;
}

function normalizeVariantPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const source = { ...(raw as Record<string, unknown>) };
  delete source.shop_id;
  delete source.shopId;
  delete source.product_id;
  delete source.productId;
  if (source.colour === undefined && source.color !== undefined) {
    source.colour = source.color;
  }
  delete source.color;
  return source;
}

export function serializeVariantRow(row: ProductVariantRow): ProductVariant {
  return {
    id: row.id,
    sku: row.sku,
    size: row.size ?? "",
    colour: row.colour ?? "",
    stock: row.stock,
    price: row.price === null || row.price === undefined ? null : toNumber(row.price),
  };
}

export function serializeProductRow(row: ProductRow, variantRows: ProductVariantRow[]): Product {
  const variants = variantRows.map(serializeVariantRow);
  const totalStock = variants.reduce((sum, variant) => sum + variant.stock, 0);
  const sizes = Array.from(new Set(variants.map(variant => variant.size).filter(Boolean)));
  const colours = Array.from(new Set(variants.map(variant => variant.colour).filter(Boolean)));
  const basePrice = toNumber(row.base_price);

  const inferred = inferClothingAttributes({
    name: row.name,
    category: row.category || "Uncategorized",
    description: row.description ?? "",
  });

  return {
    id: row.id,
    name: row.name,
    image: row.image_url ?? "",
    emoji: categoryEmoji(row.category),
    price: basePrice,
    description: row.description ?? "",
    sizes,
    colours,
    stock: totalStock,
    category: row.category || "Uncategorized",
    fabric: inferred.fabric,
    season: inferred.season,
    warmth: inferred.warmth,
    weatherTags: inferred.weatherTags,
    status: productStatus(totalStock),
    catalogStatus: row.status,
    variants,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createProductRepository(client: SupabaseTableClient, rawShopId: string) {
  const shopId = assertUuid(rawShopId, "shop");

  async function fetchProductRow(id: string): Promise<ProductRow> {
    const productId = assertUuid(id, "product");
    const { data, error } = await client
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("id", productId)
      .eq("shop_id", shopId)
      .maybeSingle<ProductRow>();
    if (error) mapSupabaseError(error, "fetchProductRow");
    if (!data) throw notFound("Product");
    return data;
  }

  async function fetchVariantRowsForProducts(productIds: string[]): Promise<ProductVariantRow[]> {
    if (!productIds.length) return [];
    const { data, error } = await client
      .from("product_variants")
      .select(VARIANT_COLUMNS)
      .eq("shop_id", shopId)
      .in("product_id", productIds)
      .order("created_at", { ascending: true });
    if (error) mapSupabaseError(error, "fetchVariantRowsForProducts");
    return (data as ProductVariantRow[] | null) ?? [];
  }

  async function listProducts(options: ListProductsOptions = {}): Promise<Product[]> {
    let query = client
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("shop_id", shopId);

    if (options.status) {
      query = query.eq("status", options.status);
    } else if (!options.includeArchived) {
      query = query.neq("status", "archived");
    }

    // Fetch products and variants in parallel (both scoped strictly to shop_id) to cut roundtrips in half.
    const [productsRes, variantsRes] = await Promise.all([
      query.order("created_at", { ascending: false }),
      client
        .from("product_variants")
        .select(VARIANT_COLUMNS)
        .eq("shop_id", shopId)
        .order("created_at", { ascending: true }),
    ]);

    if (productsRes.error) mapSupabaseError(productsRes.error, "listProducts");
    if (variantsRes.error) mapSupabaseError(variantsRes.error, "fetchVariantRowsForProducts");

    const rows = (productsRes.data as ProductRow[] | null) ?? [];
    if (!rows.length) return [];

    const variantRows = (variantsRes.data as ProductVariantRow[] | null) ?? [];
    const variantsByProduct = new Map<string, ProductVariantRow[]>();
    for (const variant of variantRows) {
      const list = variantsByProduct.get(variant.product_id);
      if (list) list.push(variant);
      else variantsByProduct.set(variant.product_id, [variant]);
    }
    return rows.map(row => serializeProductRow(row, variantsByProduct.get(row.id) ?? []));
  }

  async function getProduct(id: string): Promise<Product> {
    const row = await fetchProductRow(id);
    const variants = await fetchVariantRowsForProducts([row.id]);
    return serializeProductRow(row, variants);
  }

  async function createProduct(rawInput: unknown): Promise<Product> {
    const normalized = normalizeProductPayload(rawInput, "create");
    const parsed = productInputSchema.parse(normalized);

    if (parsed.catalogStatus === "archived") {
      throw new HttpError(400, "New products cannot be created in archived status.");
    }

    const validatedVariants = parsed.variants.map(variant =>
      variantCreateSchema.parse({
        sku: variant.sku,
        size: variant.size,
        colour: variant.colour,
        stock: variant.stock,
        price: variant.price,
      }),
    );

    const seenSkus = new Set<string>();
    for (const variant of validatedVariants) {
      if (seenSkus.has(variant.sku)) {
        throw new HttpError(409, `Duplicate SKU "${variant.sku}" in request.`);
      }
      seenSkus.add(variant.sku);
    }

    const { data: createdRow, error: createError } = await client
      .from("products")
      .insert({
        shop_id: shopId,
        name: parsed.name,
        description: parsed.description,
        category: parsed.category,
        image_url: parsed.image || null,
        base_price: parsed.price,
        status: parsed.catalogStatus,
      })
      .select(PRODUCT_COLUMNS)
      .single<ProductRow>();

    if (createError) mapSupabaseError(createError, "createProduct");
    if (!createdRow) throw new HttpError(500, "Product could not be created.");

    if (!validatedVariants.length) {
      return serializeProductRow(createdRow, []);
    }

    const variantPayload = validatedVariants.map(variant => ({
      shop_id: shopId,
      product_id: createdRow.id,
      sku: variant.sku,
      size: variant.size,
      colour: variant.colour,
      stock: variant.stock,
      price: variant.price,
    }));

    const { data: createdVariants, error: variantError } = await client
      .from("product_variants")
      .insert(variantPayload)
      .select(VARIANT_COLUMNS);

    if (variantError) {
      // Best-effort cleanup so a failed variant insert does not leave an orphan product behind.
      await client.from("products").delete().eq("id", createdRow.id).eq("shop_id", shopId);
      mapSupabaseError(variantError, "createProduct:variants");
    }

    return serializeProductRow(createdRow, (createdVariants as ProductVariantRow[] | null) ?? []);
  }

  async function updateProduct(id: string, rawInput: unknown): Promise<Product> {
    const current = await fetchProductRow(id);
    if (current.status === "archived") {
      throw new HttpError(409, "Archived products cannot be edited.");
    }

    const normalized = normalizeProductPayload(rawInput, "update");
    const parsed = productUpdateSchema.parse(normalized);

    const updateValues: Record<string, unknown> = {};
    if (parsed.name !== undefined) updateValues.name = parsed.name;
    if (parsed.description !== undefined) updateValues.description = parsed.description;
    if (parsed.category !== undefined) updateValues.category = parsed.category;
    if (parsed.image !== undefined) updateValues.image_url = parsed.image || null;
    if (parsed.price !== undefined) updateValues.base_price = parsed.price;
    if (parsed.catalogStatus !== undefined) updateValues.status = parsed.catalogStatus;

    if (!Object.keys(updateValues).length) {
      throw new HttpError(400, "Provide at least one product field to update.");
    }

    const { data: updatedRow, error } = await client
      .from("products")
      .update(updateValues)
      .eq("id", current.id)
      .eq("shop_id", shopId)
      .select(PRODUCT_COLUMNS)
      .maybeSingle<ProductRow>();

    if (error) mapSupabaseError(error, "updateProduct");
    if (!updatedRow) throw notFound("Product");

    const variants = await fetchVariantRowsForProducts([updatedRow.id]);
    return serializeProductRow(updatedRow, variants);
  }

  async function archiveProduct(id: string): Promise<Product> {
    const current = await fetchProductRow(id);
    if (current.status === "archived") {
      const variants = await fetchVariantRowsForProducts([current.id]);
      return serializeProductRow(current, variants);
    }

    const { data: archivedRow, error } = await client
      .from("products")
      .update({ status: "archived" })
      .eq("id", current.id)
      .eq("shop_id", shopId)
      .select(PRODUCT_COLUMNS)
      .maybeSingle<ProductRow>();

    if (error) mapSupabaseError(error, "archiveProduct");
    if (!archivedRow) throw notFound("Product");

    const variants = await fetchVariantRowsForProducts([archivedRow.id]);
    return serializeProductRow(archivedRow, variants);
  }

  async function restoreProduct(id: string): Promise<Product> {
    const current = await fetchProductRow(id);
    if (current.status !== "archived") {
      const variants = await fetchVariantRowsForProducts([current.id]);
      return serializeProductRow(current, variants);
    }

    const { data: restoredRow, error } = await client
      .from("products")
      .update({ status: "active" })
      .eq("id", current.id)
      .eq("shop_id", shopId)
      .select(PRODUCT_COLUMNS)
      .maybeSingle<ProductRow>();

    if (error) mapSupabaseError(error, "restoreProduct");
    if (!restoredRow) throw notFound("Product");

    const variants = await fetchVariantRowsForProducts([restoredRow.id]);
    return serializeProductRow(restoredRow, variants);
  }

  async function createVariant(productId: string, rawInput: unknown): Promise<ProductVariant> {
    const product = await fetchProductRow(productId);
    if (product.status === "archived") {
      throw new HttpError(409, "Cannot add variants to an archived product.");
    }

    const parsed = variantCreateSchema.parse(normalizeVariantPayload(rawInput));

    const { data, error } = await client
      .from("product_variants")
      .insert({
        shop_id: shopId,
        product_id: product.id,
        sku: parsed.sku,
        size: parsed.size,
        colour: parsed.colour,
        stock: parsed.stock,
        price: parsed.price,
      })
      .select(VARIANT_COLUMNS)
      .single<ProductVariantRow>();

    if (error) mapSupabaseError(error, "createVariant");
    if (!data) throw new HttpError(500, "Variant could not be created.");
    return serializeVariantRow(data);
  }

  async function updateVariant(productId: string, rawVariantId: string, rawInput: unknown): Promise<ProductVariant> {
    const product = await fetchProductRow(productId);
    if (product.status === "archived") {
      throw new HttpError(409, "Cannot modify variants of an archived product.");
    }
    const variantId = assertUuid(rawVariantId, "variant");
    const parsed = variantUpdateSchema.parse(normalizeVariantPayload(rawInput));

    const updateValues: Record<string, unknown> = {};
    if (parsed.sku !== undefined) updateValues.sku = parsed.sku;
    if (parsed.size !== undefined) updateValues.size = parsed.size;
    if (parsed.colour !== undefined) updateValues.colour = parsed.colour;
    if (parsed.stock !== undefined) updateValues.stock = parsed.stock;
    if (parsed.price !== undefined) updateValues.price = parsed.price;

    const { data, error } = await client
      .from("product_variants")
      .update(updateValues)
      .eq("id", variantId)
      .eq("product_id", product.id)
      .eq("shop_id", shopId)
      .select(VARIANT_COLUMNS)
      .maybeSingle<ProductVariantRow>();

    if (error) mapSupabaseError(error, "updateVariant");
    if (!data) throw notFound("Variant");
    return serializeVariantRow(data);
  }

  async function updateVariantStock(productId: string, rawVariantId: string, rawInput: unknown): Promise<ProductVariant> {
    const product = await fetchProductRow(productId);
    if (product.status === "archived") {
      throw new HttpError(409, "Cannot update stock for an archived product.");
    }
    const variantId = assertUuid(rawVariantId, "variant");
    const parsed = variantStockUpdateSchema.parse(normalizeVariantPayload(rawInput));

    const { data, error } = await client
      .from("product_variants")
      .update({ stock: parsed.stock })
      .eq("id", variantId)
      .eq("product_id", product.id)
      .eq("shop_id", shopId)
      .select(VARIANT_COLUMNS)
      .maybeSingle<ProductVariantRow>();

    if (error) mapSupabaseError(error, "updateVariantStock");
    if (!data) throw notFound("Variant");
    return serializeVariantRow(data);
  }

  async function deleteVariant(productId: string, rawVariantId: string): Promise<{ id: string }> {
    const product = await fetchProductRow(productId);
    if (product.status === "archived") {
      throw new HttpError(409, "Cannot remove variants from an archived product.");
    }
    const variantId = assertUuid(rawVariantId, "variant");

    const { data, error } = await client
      .from("product_variants")
      .delete()
      .eq("id", variantId)
      .eq("product_id", product.id)
      .eq("shop_id", shopId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) mapSupabaseError(error, "deleteVariant");
    if (!data) throw notFound("Variant");
    return { id: data.id };
  }

  return {
    shopId,
    listProducts,
    getProduct,
    createProduct,
    updateProduct,
    archiveProduct,
    restoreProduct,
    createVariant,
    updateVariant,
    updateVariantStock,
    deleteVariant,
  };
}
