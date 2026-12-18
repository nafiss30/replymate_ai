import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ZodError } from "zod";
import { HttpError } from "../src/lib/api/route-helpers";
import {
  createProductRepository,
  type ProductRow,
  type ProductVariantRow,
  type SupabaseErrorLike,
  type SupabaseQueryBuilder,
  type SupabaseQueryResult,
  type SupabaseTableClient,
} from "../src/lib/data/products-service";

const SHOP_A = "00000000-0000-4000-8000-000000000001";
const SHOP_B = "00000000-0000-4000-8000-000000000002";

/**
 * In-memory PostgreSQL/Supabase simulator enforcing Phase 1 table constraints:
 * - UUID primary keys and timestamps
 * - unique (shop_id, sku) on product_variants
 * - composite FK (product_id, shop_id) -> products(id, shop_id)
 * - check constraints on base_price, stock, price
 */
class FakeSupabaseDb {
  products: ProductRow[] = [];
  product_variants: ProductVariantRow[] = [];

  createClient(): SupabaseTableClient {
    return {
      from: (table: string) => this.builder(table),
    };
  }

  private builder(table: string): SupabaseQueryBuilder {
    let action: "select" | "insert" | "update" | "delete" = "select";
    let payload: Record<string, unknown> | Array<Record<string, unknown>> | null = null;
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let sortBy: { column: string; ascending: boolean } | null = null;
    let mode: "many" | "single" | "maybeSingle" = "many";

    const execute = async <R = unknown>(): Promise<SupabaseQueryResult<R>> => {
      try {
        if (table !== "products" && table !== "product_variants") {
          return { data: null, error: { code: "42P01", message: `Unknown table ${table}` } };
        }
        const now = new Date().toISOString();

        if (action === "insert") {
          const rows = Array.isArray(payload) ? payload : [payload ?? {}];
          if (table === "products") {
            const inserted: ProductRow[] = rows.map(raw => {
              const basePrice = Number(raw.base_price);
              if (!Number.isFinite(basePrice) || basePrice < 0) {
                throw { code: "23514", message: "base_price check violation" } satisfies SupabaseErrorLike;
              }
              return {
                id: typeof raw.id === "string" ? raw.id : randomUUID(),
                shop_id: String(raw.shop_id),
                name: String(raw.name),
                description: String(raw.description ?? ""),
                category: String(raw.category ?? "Uncategorized"),
                image_url: raw.image_url ? String(raw.image_url) : null,
                base_price: basePrice,
                status: (raw.status as ProductRow["status"]) ?? "active",
                created_at: now,
                updated_at: now,
              };
            });
            this.products.push(...inserted);
            return finish(inserted);
          } else {
            const inserted: ProductVariantRow[] = [];
            for (const raw of rows) {
              const shopId = String(raw.shop_id);
              const productId = String(raw.product_id);
              const sku = String(raw.sku);
              const stock = Number(raw.stock);
              const price = raw.price === null || raw.price === undefined ? null : Number(raw.price);
              if (!this.products.some(p => p.id === productId && p.shop_id === shopId)) {
                throw { code: "23503", message: "foreign key violation" } satisfies SupabaseErrorLike;
              }
              if (
                this.product_variants.some(v => v.shop_id === shopId && v.sku === sku)
                || inserted.some(v => v.shop_id === shopId && v.sku === sku)
              ) {
                throw { code: "23505", message: "duplicate key value violates unique constraint" } satisfies SupabaseErrorLike;
              }
              if (!Number.isInteger(stock) || stock < 0 || (price !== null && price < 0)) {
                throw { code: "23514", message: "check constraint violation" } satisfies SupabaseErrorLike;
              }
              inserted.push({
                id: typeof raw.id === "string" ? raw.id : randomUUID(),
                shop_id: shopId,
                product_id: productId,
                sku,
                size: raw.size ? String(raw.size) : null,
                colour: raw.colour ? String(raw.colour) : null,
                stock,
                price,
                created_at: now,
                updated_at: now,
              });
            }
            this.product_variants.push(...inserted);
            return finish(inserted);
          }
        }

        const sourceList = (table === "products" ? this.products : this.product_variants) as unknown as Array<Record<string, unknown>>;
        const matched = sourceList.filter(row => filters.every(fn => fn(row)));

        if (action === "select") {
          const result = [...matched];
          if (sortBy) {
            const { column, ascending } = sortBy;
            result.sort((a, b) => {
              const av = String(a[column] ?? "");
              const bv = String(b[column] ?? "");
              return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
            });
          }
          return finish(result.map(row => structuredClone(row)));
        }

        if (action === "update") {
          const patch = (payload ?? {}) as Record<string, unknown>;
          const updatedRows: Array<Record<string, unknown>> = [];
          for (const row of matched) {
            if (table === "product_variants" && typeof patch.sku === "string") {
              const collision = this.product_variants.some(
                v => v.id !== row.id && v.shop_id === row.shop_id && v.sku === patch.sku,
              );
              if (collision) {
                throw { code: "23505", message: "duplicate sku" } satisfies SupabaseErrorLike;
              }
            }
            Object.assign(row, patch, { updated_at: now });
            updatedRows.push(structuredClone(row));
          }
          return finish(updatedRows);
        }

        if (action === "delete") {
          const matchedSet = new Set(matched);
          if (table === "products") {
            const deletedIds = new Set(matched.map(row => String(row.id)));
            this.products = this.products.filter(row => !matchedSet.has(row as unknown as Record<string, unknown>));
            this.product_variants = this.product_variants.filter(v => !deletedIds.has(v.product_id));
          } else {
            this.product_variants = this.product_variants.filter(row => !matchedSet.has(row as unknown as Record<string, unknown>));
          }
          return finish(matched.map(row => structuredClone(row)));
        }

        return { data: null, error: { code: "UNKNOWN", message: "Unsupported action" } };
      } catch (err) {
        return { data: null, error: err as SupabaseErrorLike };
      }

      function finish<T>(rows: T[]): SupabaseQueryResult<R> {
        if (mode === "single") {
          if (rows.length !== 1) return { data: null, error: { code: "PGRST116", message: "Expected single row" } };
          return { data: rows[0] as unknown as R, error: null };
        }
        if (mode === "maybeSingle") {
          if (rows.length > 1) return { data: null, error: { code: "PGRST116", message: "Multiple rows returned" } };
          return { data: (rows[0] ?? null) as unknown as R, error: null };
        }
        return { data: rows as unknown as R, error: null };
      }
    };

    const builder: SupabaseQueryBuilder = {
      select() {
        return builder;
      },
      insert(values) {
        action = "insert";
        payload = values;
        return builder;
      },
      update(values) {
        action = "update";
        payload = values;
        return builder;
      },
      delete() {
        action = "delete";
        return builder;
      },
      eq(column, value) {
        filters.push(row => row[column] === value);
        return builder;
      },
      neq(column, value) {
        filters.push(row => row[column] !== value);
        return builder;
      },
      in(column, values) {
        const set = new Set(values);
        filters.push(row => set.has(row[column]));
        return builder;
      },
      order(column, options) {
        sortBy = { column, ascending: options?.ascending ?? true };
        return builder;
      },
      single<R>() {
        mode = "single";
        return execute<R>();
      },
      maybeSingle<R>() {
        mode = "maybeSingle";
        return execute<R>();
      },
      then(onfulfilled, onrejected) {
        return execute().then(onfulfilled, onrejected);
      },
    };

    return builder;
  }
}

test("create product, edit product, add Black/L & Black/XL variants, update stock, change price, and verify persistence after refresh", async () => {
  const db = new FakeSupabaseDb();
  const repo = createProductRepository(db.createClient(), SHOP_A);

  // 1. Create product (including spoofed shop_id that must be ignored)
  const created = await repo.createProduct({
    shop_id: SHOP_B,
    name: "Midnight Oversized Hoodie",
    description: "320 GSM brushed cotton hoodie for winter.",
    category: "Hoodie",
    imageUrl: "https://example.com/hoodie.jpg",
    basePrice: 1890,
    catalogStatus: "active",
  });
  assert.equal(created.name, "Midnight Oversized Hoodie");
  assert.equal(created.price, 1890);
  assert.equal(created.catalogStatus, "active");
  assert.equal(created.stock, 0);
  assert.equal(db.products[0]?.shop_id, SHOP_A);

  // 2. Edit product & change base price
  const edited = await repo.updateProduct(created.id, {
    name: "Midnight Heavy Hoodie",
    price: 1990,
    description: "Updated winter hoodie description.",
    catalogStatus: "inactive",
  });
  assert.equal(edited.name, "Midnight Heavy Hoodie");
  assert.equal(edited.price, 1990);
  assert.equal(edited.catalogStatus, "inactive");

  await repo.updateProduct(created.id, { catalogStatus: "active" });

  // 3. Add Black/L and Black/XL variants
  const blackL = await repo.createVariant(created.id, {
    sku: "MHH-BLK-L",
    colour: "Black",
    size: "L",
    stock: 10,
    price: null,
  });
  const blackXL = await repo.createVariant(created.id, {
    sku: "MHH-BLK-XL",
    colour: "Black",
    size: "XL",
    stock: 4,
    price: 2090,
  });
  assert.equal(blackL.sku, "MHH-BLK-L");
  assert.equal(blackXL.price, 2090);

  // 4. Update stock on Black/L and change price on Black/XL
  const restocked = await repo.updateVariantStock(created.id, blackL.id, { stock: 15 });
  assert.equal(restocked.stock, 15);

  const repriced = await repo.updateVariant(created.id, blackXL.id, { price: 2150, stock: 6 });
  assert.equal(repriced.price, 2150);
  assert.equal(repriced.stock, 6);

  // 5. Simulate page refresh with a brand-new repository instance reading from the same backing store
  const freshRepo = createProductRepository(db.createClient(), SHOP_A);
  const reloadedList = await freshRepo.listProducts({ includeArchived: true });
  assert.equal(reloadedList.length, 1);
  assert.equal(reloadedList[0].name, "Midnight Heavy Hoodie");
  assert.equal(reloadedList[0].price, 1990);
  assert.equal(reloadedList[0].stock, 21);
  assert.equal(reloadedList[0].status, "Active");
  assert.deepEqual(reloadedList[0].sizes, ["L", "XL"]);
  assert.deepEqual(reloadedList[0].colours, ["Black"]);
  assert.equal(reloadedList[0].variants.length, 2);
  assert.equal(reloadedList[0].variants[1].price, 2150);
});

test("rejects invalid price, negative stock, malformed UUID, and duplicate SKU", async () => {
  const db = new FakeSupabaseDb();
  const repo = createProductRepository(db.createClient(), SHOP_A);

  // Invalid product price
  await assert.rejects(
    () => repo.createProduct({ name: "Bad Price Tee", price: -100, category: "T-shirt" }),
    error => error instanceof ZodError,
  );

  // Malformed UUID
  await assert.rejects(
    () => repo.getProduct("not-a-valid-uuid"),
    error => error instanceof HttpError && error.status === 400,
  );

  const product = await repo.createProduct({ name: "Breeze Cotton Shirt", price: 1290, category: "Shirt" });

  // Invalid price on product update
  await assert.rejects(
    () => repo.updateProduct(product.id, { price: -1 }),
    error => error instanceof ZodError,
  );

  // Negative stock & negative variant price on variant create
  await assert.rejects(
    () => repo.createVariant(product.id, { sku: "BCS-BLK-L", colour: "Black", size: "L", stock: -5 }),
    error => error instanceof ZodError,
  );
  await assert.rejects(
    () => repo.createVariant(product.id, { sku: "BCS-BLK-L", colour: "Black", size: "L", stock: 5, price: -50 }),
    error => error instanceof ZodError,
  );

  const v1 = await repo.createVariant(product.id, { sku: "BCS-BLK-L", colour: "Black", size: "L", stock: 5 });

  // Negative stock on stock update
  await assert.rejects(
    () => repo.updateVariantStock(product.id, v1.id, { stock: -1 }),
    error => error instanceof ZodError,
  );

  // Duplicate SKU in the same shop
  await assert.rejects(
    () => repo.createVariant(product.id, { sku: "BCS-BLK-L", colour: "Black", size: "XL", stock: 3 }),
    error => error instanceof HttpError && error.status === 409,
  );

  // Duplicate SKU on product create with initial variants rolls back cleanly
  await assert.rejects(
    () => repo.createProduct({
      name: "Duplicate SKU Product",
      price: 990,
      category: "T-shirt",
      variants: [{ sku: "BCS-BLK-L", colour: "White", size: "M", stock: 2 }],
    }),
    error => error instanceof HttpError && error.status === 409,
  );
  assert.equal((await repo.listProducts({ includeArchived: true })).length, 1);
});

test("archive product persists and blocks edits, variant changes, and stock updates", async () => {
  const db = new FakeSupabaseDb();
  const repo = createProductRepository(db.createClient(), SHOP_A);

  const product = await repo.createProduct({ name: "Classic Knit Sweater", price: 1690, category: "Sweater" });
  const variant = await repo.createVariant(product.id, { sku: "CKS-BRN-M", colour: "Brown", size: "M", stock: 8 });

  const archived = await repo.archiveProduct(product.id);
  assert.equal(archived.catalogStatus, "archived");

  // Default list hides archived products; includeArchived returns them
  assert.equal((await repo.listProducts()).length, 0);
  assert.equal((await repo.listProducts({ includeArchived: true })).length, 1);
  assert.equal((await repo.listProducts({ status: "archived" })).length, 1);

  // Edits, variant adds, variant updates, stock updates, and variant deletes are blocked
  await assert.rejects(
    () => repo.updateProduct(product.id, { price: 1500 }),
    error => error instanceof HttpError && error.status === 409,
  );
  await assert.rejects(
    () => repo.createVariant(product.id, { sku: "CKS-BRN-L", colour: "Brown", size: "L", stock: 3 }),
    error => error instanceof HttpError && error.status === 409,
  );
  await assert.rejects(
    () => repo.updateVariant(product.id, variant.id, { price: 1400 }),
    error => error instanceof HttpError && error.status === 409,
  );
  await assert.rejects(
    () => repo.updateVariantStock(product.id, variant.id, { stock: 20 }),
    error => error instanceof HttpError && error.status === 409,
  );
  await assert.rejects(
    () => repo.deleteVariant(product.id, variant.id),
    error => error instanceof HttpError && error.status === 409,
  );

  // Restoring an archived product unlocks edits and stock updates again and persists after refresh
  const restored = await repo.restoreProduct(product.id);
  assert.equal(restored.catalogStatus, "active");
  const updatedAfterRestore = await repo.updateVariantStock(product.id, variant.id, { stock: 20 });
  assert.equal(updatedAfterRestore.stock, 20);
  const freshRepo = createProductRepository(db.createClient(), SHOP_A);
  const reloaded = await freshRepo.getProduct(product.id);
  assert.equal(reloaded.catalogStatus, "active");
  assert.equal(reloaded.stock, 20);
});

test("blocks cross-shop ID access for read, edit, archive, restore, variant, and stock operations", async () => {
  const db = new FakeSupabaseDb();
  const shopA = createProductRepository(db.createClient(), SHOP_A);
  const shopB = createProductRepository(db.createClient(), SHOP_B);

  const otherShopProduct = await shopB.createProduct({ name: "Other Shop Jacket", price: 2500, category: "Jacket" });
  const otherShopVariant = await shopB.createVariant(otherShopProduct.id, {
    sku: "SHARED-SKU-01",
    colour: "Black",
    size: "L",
    stock: 7,
  });

  // Shop A cannot see, edit, archive, restore, or modify Shop B's product or variant
  assert.equal((await shopA.listProducts({ includeArchived: true })).length, 0);
  await assert.rejects(() => shopA.getProduct(otherShopProduct.id), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.updateProduct(otherShopProduct.id, { price: 100 }), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.archiveProduct(otherShopProduct.id), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.restoreProduct(otherShopProduct.id), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.createVariant(otherShopProduct.id, { sku: "HACK-1", stock: 1 }), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.updateVariant(otherShopProduct.id, otherShopVariant.id, { stock: 99 }), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.updateVariantStock(otherShopProduct.id, otherShopVariant.id, { stock: 99 }), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => shopA.deleteVariant(otherShopProduct.id, otherShopVariant.id), error => error instanceof HttpError && error.status === 404);

  // Same SKU in Shop A does not conflict with Shop B (per-shop uniqueness)
  const ownProduct = await shopA.createProduct({ name: "Own Shop Jacket", price: 2200, category: "Jacket" });
  const ownVariant = await shopA.createVariant(ownProduct.id, { sku: "SHARED-SKU-01", colour: "Black", size: "L", stock: 5 });
  assert.equal(ownVariant.sku, "SHARED-SKU-01");
});

test("Supabase product server binding is marked server-only and never exposes secret key in client UI", async () => {
  const serverModule = await readFile(new URL("../src/lib/data/supabase-products.ts", import.meta.url), "utf8");
  assert.match(serverModule, /import ["']server-only["']/);

  const clientUi = await readFile(new URL("../src/components/products/product-manager.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(clientUi, /SUPABASE_SECRET_KEY/);
  assert.doesNotMatch(clientUi, /supabase\/admin/);
});
