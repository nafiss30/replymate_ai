import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { HttpError } from "../src/lib/api/route-helpers";
import {
  createOrderRepository,
  type OrderItemRow,
  type OrderRow,
  type SupabaseRpcTableClient,
} from "../src/lib/data/orders-service";
import type {
  ProductRow,
  ProductVariantRow,
  SupabaseErrorLike,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "../src/lib/data/products-service";
import { paymentMethods } from "../src/lib/operations";

const SHOP_A = "00000000-0000-4000-8000-000000000001";
const SHOP_B = "00000000-0000-4000-8000-000000000002";

/**
 * In-memory PostgreSQL simulator faithfully mirroring 0004_orders_payment_and_atomic_rpc.sql:
 * - transactional rollback on create_order_atomic failure (zero partial orders / zero inconsistent stock)
 * - idempotency_key deduplication
 * - cancel_order_atomic single-time stock restoration
 * - strict shop_id scoping on every query and RPC
 */
class FakeOrdersSupabaseDb {
  products: ProductRow[] = [];
  product_variants: ProductVariantRow[] = [];
  orders: OrderRow[] = [];
  order_items: OrderItemRow[] = [];

  createClient(): SupabaseRpcTableClient {
    return {
      from: (table: string) => this.builder(table),
      rpc: <R = unknown>(fn: string, params: Record<string, unknown> = {}) => this.executeRpc<R>(fn, params),
    };
  }

  private async executeRpc<R>(fn: string, params: Record<string, unknown>): Promise<SupabaseQueryResult<R>> {
    // Snapshot state before RPC to simulate PostgreSQL transaction rollback on any error.
    const snapVariants = structuredClone(this.product_variants);
    const snapOrders = structuredClone(this.orders);
    const snapItems = structuredClone(this.order_items);

    try {
      if (fn === "create_order_atomic") {
        const shopId = String(params.p_shop_id ?? "");
        const deliveryFee = Number(params.p_delivery_fee);
        const paymentMethod = String(params.p_payment_method) as "cod" | "manual";
        const paymentProvider = (params.p_payment_provider as OrderRow["payment_provider"]) ?? (paymentMethod === "cod" ? "cash" : "manual");
        const paymentRef = params.p_payment_reference ? String(params.p_payment_reference).trim() : null;
        const idempotencyKey = params.p_idempotency_key ? String(params.p_idempotency_key).trim() : null;
        const rawItems = (params.p_items as Array<{ variant_id: string; quantity: number }>) ?? [];

        if (idempotencyKey) {
          const existing = this.orders.find(o => o.shop_id === shopId && o.idempotency_key === idempotencyKey);
          if (existing) {
            return {
              data: { order_id: existing.id, order_number: existing.order_number, reused: true } as unknown as R,
              error: null,
            };
          }
        }

        // Aggregate duplicate variant lines in deterministic order
        const aggregated = new Map<string, number>();
        for (const item of rawItems) {
          aggregated.set(item.variant_id, (aggregated.get(item.variant_id) ?? 0) + item.quantity);
        }

        let subtotal = 0;
        const resolvedItems: Array<{
          product_id: string;
          variant_id: string;
          product_name: string;
          variant_label: string;
          quantity: number;
          unit_price: number;
        }> = [];

        for (const [variantId, quantity] of aggregated.entries()) {
          if (!Number.isInteger(quantity) || quantity <= 0) {
            throw { code: "22023", message: "INVALID_QUANTITY" } satisfies SupabaseErrorLike;
          }
          const variant = this.product_variants.find(v => v.id === variantId && v.shop_id === shopId);
          if (!variant) {
            throw { code: "P0002", message: "VARIANT_NOT_FOUND" } satisfies SupabaseErrorLike;
          }
          const product = this.products.find(p => p.id === variant.product_id && p.shop_id === shopId);
          if (!product) {
            throw { code: "P0002", message: "VARIANT_NOT_FOUND" } satisfies SupabaseErrorLike;
          }
          if (product.status !== "active") {
            throw { code: "P0001", message: "PRODUCT_INACTIVE" } satisfies SupabaseErrorLike;
          }
          if (variant.stock < quantity) {
            throw { code: "P0001", message: "INSUFFICIENT_STOCK" } satisfies SupabaseErrorLike;
          }

          const unitPrice = variant.price !== null && variant.price !== undefined ? Number(variant.price) : Number(product.base_price);
          subtotal += unitPrice * quantity;
          variant.stock -= quantity;

          const label = [variant.colour, variant.size].filter(Boolean).join(" / ") || variant.sku;
          resolvedItems.push({
            product_id: product.id,
            variant_id: variant.id,
            product_name: product.name,
            variant_label: label,
            quantity,
            unit_price: unitPrice,
          });
        }

        const now = new Date().toISOString();
        const orderId = randomUUID();
        const orderNumber = `RM-${orderId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
        const paymentStatus: OrderRow["payment_status"] =
          paymentMethod === "cod" ? "unpaid" : paymentRef ? "manual_review" : "unpaid";

        this.orders.push({
          id: orderId,
          shop_id: shopId,
          conversation_id: params.p_conversation_id ? String(params.p_conversation_id) : null,
          order_number: orderNumber,
          customer_name: String(params.p_customer_name).trim(),
          customer_phone: String(params.p_customer_phone).trim(),
          delivery_address: String(params.p_delivery_address).trim(),
          delivery_zone: params.p_delivery_zone as OrderRow["delivery_zone"],
          payment_method: paymentMethod,
          payment_provider: paymentProvider,
          payment_status: paymentStatus,
          payment_reference: paymentRef,
          idempotency_key: idempotencyKey,
          stock_restored: false,
          status: "pending",
          currency: "BDT",
          subtotal,
          delivery_fee: deliveryFee,
          total: subtotal + deliveryFee,
          created_at: now,
          updated_at: now,
        });

        for (const item of resolvedItems) {
          this.order_items.push({
            id: randomUUID(),
            shop_id: shopId,
            order_id: orderId,
            product_id: item.product_id,
            variant_id: item.variant_id,
            product_name: item.product_name,
            variant_label: item.variant_label,
            quantity: item.quantity,
            unit_price: item.unit_price,
            line_total: item.quantity * item.unit_price,
            created_at: now,
            updated_at: now,
          });
        }

        return {
          data: { order_id: orderId, order_number: orderNumber, reused: false } as unknown as R,
          error: null,
        };
      }

      if (fn === "cancel_order_atomic") {
        const shopId = String(params.p_shop_id ?? "");
        const orderId = String(params.p_order_id ?? "");
        const order = this.orders.find(o => o.id === orderId && o.shop_id === shopId);
        if (!order) throw { code: "P0002", message: "ORDER_NOT_FOUND" } satisfies SupabaseErrorLike;
        if (order.status === "shipped" || order.status === "delivered") {
          throw { code: "P0001", message: "ORDER_CANNOT_BE_CANCELLED" } satisfies SupabaseErrorLike;
        }
        if (order.status === "cancelled" && order.stock_restored) {
          return { data: { order_id: order.id, status: "cancelled", stock_restored: true } as unknown as R, error: null };
        }
        for (const item of this.order_items.filter(i => i.order_id === order.id && i.shop_id === shopId && i.variant_id)) {
          const variant = this.product_variants.find(v => v.id === item.variant_id && v.shop_id === shopId);
          if (variant) variant.stock += item.quantity;
        }
        order.status = "cancelled";
        order.stock_restored = true;
        order.updated_at = new Date().toISOString();
        return { data: { order_id: order.id, status: "cancelled", stock_restored: true } as unknown as R, error: null };
      }

      return { data: null, error: { code: "42883", message: `Unknown RPC ${fn}` } };
    } catch (err) {
      // Atomic rollback!
      this.product_variants = snapVariants;
      this.orders = snapOrders;
      this.order_items = snapItems;
      return { data: null, error: err as SupabaseErrorLike };
    }
  }

  private getTable(table: string): Array<Record<string, unknown>> | null {
    if (table === "orders") return this.orders as unknown as Array<Record<string, unknown>>;
    if (table === "order_items") return this.order_items as unknown as Array<Record<string, unknown>>;
    return null;
  }

  private builder(table: string): SupabaseQueryBuilder {
    let action: "select" | "update" = "select";
    let payload: Record<string, unknown> | null = null;
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let sortBy: { column: string; ascending: boolean } | null = null;
    let mode: "many" | "single" | "maybeSingle" = "many";

    const execute = async <R = unknown>(): Promise<SupabaseQueryResult<R>> => {
      const list = this.getTable(table);
      if (!list) return { data: null, error: { code: "42P01", message: `Unknown table ${table}` } };
      const matched = list.filter(row => filters.every(fn => fn(row)));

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

      const now = new Date().toISOString();
      const updated: Array<Record<string, unknown>> = [];
      for (const row of matched) {
        Object.assign(row, payload ?? {}, { updated_at: now });
        updated.push(structuredClone(row));
      }
      return finish(updated);

      function finish<T>(rows: T[]): SupabaseQueryResult<R> {
        if (mode === "single") {
          if (rows.length !== 1) return { data: null, error: { code: "PGRST116", message: "Expected single row" } };
          return { data: rows[0] as unknown as R, error: null };
        }
        if (mode === "maybeSingle") {
          if (rows.length > 1) return { data: null, error: { code: "PGRST116", message: "Multiple rows" } };
          return { data: (rows[0] ?? null) as unknown as R, error: null };
        }
        return { data: rows as unknown as R, error: null };
      }
    };

    const builder: SupabaseQueryBuilder = {
      select() { return builder; },
      insert() { return builder; },
      update(values) { action = "update"; payload = values; return builder; },
      delete() { return builder; },
      eq(column, value) { filters.push(row => row[column] === value); return builder; },
      neq(column, value) { filters.push(row => row[column] !== value); return builder; },
      in(column, values) { const set = new Set(values); filters.push(row => set.has(row[column])); return builder; },
      order(column, options) { sortBy = { column, ascending: options?.ascending ?? true }; return builder; },
      single<R>() { mode = "single"; return execute<R>(); },
      maybeSingle<R>() { mode = "maybeSingle"; return execute<R>(); },
      then(onfulfilled, onrejected) { return execute().then(onfulfilled, onrejected); },
    };
    return builder;
  }
}

function seedFixtureDb() {
  const db = new FakeOrdersSupabaseDb();
  const now = "2026-12-19T00:00:00.000Z";
  const prodActiveA = "10000000-0000-4000-8000-000000000001";
  const prodInactiveA = "10000000-0000-4000-8000-000000000002";
  const prodShopB = "10000000-0000-4000-8000-000000000009";
  const varBlackL = "20000000-0000-4000-8000-000000000001";
  const varBlackXL = "20000000-0000-4000-8000-000000000002";
  const varInactive = "20000000-0000-4000-8000-000000000003";
  const varShopB = "20000000-0000-4000-8000-000000000009";

  db.products.push(
    { id: prodActiveA, shop_id: SHOP_A, name: "Midnight Oversized Hoodie", description: "", category: "Hoodie", image_url: null, base_price: 1950, status: "active", created_at: now, updated_at: now },
    { id: prodInactiveA, shop_id: SHOP_A, name: "Archived Vintage Tee", description: "", category: "T-shirt", image_url: null, base_price: 700, status: "inactive", created_at: now, updated_at: now },
    { id: prodShopB, shop_id: SHOP_B, name: "Other Shop Jacket", description: "", category: "Jacket", image_url: null, base_price: 2500, status: "active", created_at: now, updated_at: now },
  );
  db.product_variants.push(
    { id: varBlackL, shop_id: SHOP_A, product_id: prodActiveA, sku: "MOH-BLK-L", size: "L", colour: "Black", stock: 10, price: null, created_at: now, updated_at: now },
    { id: varBlackXL, shop_id: SHOP_A, product_id: prodActiveA, sku: "MOH-BLK-XL", size: "XL", colour: "Black", stock: 2, price: 2100, created_at: now, updated_at: now },
    { id: varInactive, shop_id: SHOP_A, product_id: prodInactiveA, sku: "AVT-BLK-M", size: "M", colour: "Black", stock: 5, price: null, created_at: now, updated_at: now },
    { id: varShopB, shop_id: SHOP_B, product_id: prodShopB, sku: "OSJ-BLK-L", size: "L", colour: "Black", stock: 8, price: null, created_at: now, updated_at: now },
  );

  return { db, varBlackL, varBlackXL, varInactive, varShopB };
}

test("valid COD order, valid manual-payment order, tampered browser price rejection, and persistence after refresh", async () => {
  const { db, varBlackL, varBlackXL } = seedFixtureDb();
  const repo = createOrderRepository(db.createClient(), SHOP_A);

  // 1. Valid COD order with tampered browser price/total/deliveryCharge/paymentStatus -> server ignores ALL client pricing & status!
  const codResult = await repo.createOrder({
    shop_id: SHOP_B,
    customer: "Nusrat Jahan",
    phone: "01700123456",
    address: "Dhanmondi 8A, Dhaka",
    zone: "Inside Dhaka",
    paymentMethod: "Cash on Delivery",
    paymentStatus: "paid", // spoofed — must be ignored!
    deliveryCharge: 0, // spoofed — must use 80!
    subtotal: 1, // spoofed!
    total: 1, // spoofed!
    items: [{ variantId: varBlackL, quantity: 2, price: 1 }], // spoofed price 1 -> must use 1950!
    idempotencyKey: "cod-order-1",
  });
  assert.equal(codResult.reused, false);
  assert.equal(codResult.order.subtotal, 3900);
  assert.equal(codResult.order.deliveryCharge, 80);
  assert.equal(codResult.order.total, 3980);
  assert.equal(codResult.order.paymentMethod, "Cash on Delivery");
  assert.equal(codResult.order.paymentStatus, "unpaid");
  assert.equal(codResult.order.status, "Pending");
  assert.equal(db.product_variants.find(v => v.id === varBlackL)?.stock, 8);

  // 2. Valid Manual Payment (bKash) order using variant price override (2100) + Outside Dhaka (130)
  const manualResult = await repo.createOrder({
    customer: "Samia Rahman",
    phone: "01922445566",
    address: "Kandirpar, Comilla",
    zone: "Outside Dhaka",
    paymentMethod: "bKash",
    paymentReference: "BK7F9P2LQ1",
    items: [{ variantId: varBlackXL, quantity: 1 }],
    idempotencyKey: "manual-order-1",
  });
  assert.equal(manualResult.order.subtotal, 2100);
  assert.equal(manualResult.order.deliveryCharge, 130);
  assert.equal(manualResult.order.total, 2230);
  assert.equal(manualResult.order.paymentMethod, "bKash");
  assert.equal(manualResult.order.paymentStatus, "manual_review");
  assert.equal(manualResult.order.paymentReference, "BK7F9P2LQ1");
  assert.equal(db.product_variants.find(v => v.id === varBlackXL)?.stock, 1);

  // Owner verifies manual payment -> paid, and moves status to Processing
  await repo.reviewPayment(manualResult.order.id, "Verified");
  await repo.updateOrderStatus(manualResult.order.id, "Processing");

  // 3. Persistence after refresh (fresh repository reading same store)
  const freshRepo = createOrderRepository(db.createClient(), SHOP_A);
  const reloadedOrders = await freshRepo.listOrders();
  assert.equal(reloadedOrders.length, 2);
  const reloadedManual = await freshRepo.getOrder(manualResult.order.id);
  assert.equal(reloadedManual.paymentStatus, "paid");
  assert.equal(reloadedManual.status, "Processing");
  assert.equal(reloadedManual.total, 2230);
});

test("rejects invalid/inactive products, rolls back stock atomically on insufficient stock, and deduplicates submissions", async () => {
  const { db, varBlackL, varBlackXL, varInactive } = seedFixtureDb();
  const repo = createOrderRepository(db.createClient(), SHOP_A);

  // 1. Invalid product/variant UUID (does not exist)
  await assert.rejects(
    () =>
      repo.createOrder({
        customer: "Test User",
        phone: "01711111111",
        address: "Mirpur 10, Dhaka",
        zone: "Inside Dhaka",
        paymentMethod: "Cash on Delivery",
        items: [{ variantId: "99999999-0000-4000-8000-000000000000", quantity: 1 }],
      }),
    error => error instanceof HttpError && error.status === 404,
  );
  assert.equal(db.orders.length, 0);

  // 2. Inactive product cannot be ordered
  await assert.rejects(
    () =>
      repo.createOrder({
        customer: "Test User",
        phone: "01711111111",
        address: "Mirpur 10, Dhaka",
        zone: "Inside Dhaka",
        paymentMethod: "Cash on Delivery",
        items: [{ variantId: varInactive, quantity: 1 }],
      }),
    error => error instanceof HttpError && error.status === 409,
  );
  assert.equal(db.product_variants.find(v => v.id === varInactive)?.stock, 5);

  // 3. Multi-item order where 1st item is in stock (varBlackL stock 10) and 2nd item exceeds stock (varBlackXL stock 2 < 5):
  // MUST fail AND roll back varBlackL stock back to 10 (no partial order, no inconsistent inventory)!
  await assert.rejects(
    () =>
      repo.createOrder({
        customer: "Atomic Test",
        phone: "01722222222",
        address: "Uttara Sector 7, Dhaka",
        zone: "Inside Dhaka",
        paymentMethod: "Cash on Delivery",
        items: [
          { variantId: varBlackL, quantity: 3 },
          { variantId: varBlackXL, quantity: 5 },
        ],
      }),
    error => error instanceof HttpError && error.status === 409,
  );
  assert.equal(db.orders.length, 0);
  assert.equal(db.order_items.length, 0);
  assert.equal(db.product_variants.find(v => v.id === varBlackL)?.stock, 10);
  assert.equal(db.product_variants.find(v => v.id === varBlackXL)?.stock, 2);

  // 4. Duplicate submission with same idempotencyKey returns reused order and deducts stock ONLY ONCE
  const first = await repo.createOrder({
    customer: "Idempotent Customer",
    phone: "01733333333",
    address: "Banani, Dhaka",
    zone: "Same-day Dhaka",
    paymentMethod: "Cash on Delivery",
    items: [{ variantId: varBlackL, quantity: 3 }],
    idempotencyKey: "dup-key-1",
  });
  const second = await repo.createOrder({
    customer: "Idempotent Customer",
    phone: "01733333333",
    address: "Banani, Dhaka",
    zone: "Same-day Dhaka",
    paymentMethod: "Cash on Delivery",
    items: [{ variantId: varBlackL, quantity: 3 }],
    idempotencyKey: "dup-key-1",
  });
  assert.equal(first.reused, false);
  assert.equal(second.reused, true);
  assert.equal(second.order.id, first.order.id);
  assert.equal(db.orders.length, 1);
  assert.equal(db.product_variants.find(v => v.id === varBlackL)?.stock, 7);
});

test("cancellation atomically restores stock once, blocks reopening, and rejects cross-shop access", async () => {
  const { db, varBlackL, varShopB } = seedFixtureDb();
  const repoA = createOrderRepository(db.createClient(), SHOP_A);
  const repoB = createOrderRepository(db.createClient(), SHOP_B);

  const { order } = await repoA.createOrder({
    customer: "Cancel Test",
    phone: "01744444444",
    address: "Gulshan 1, Dhaka",
    zone: "Inside Dhaka",
    paymentMethod: "Cash on Delivery",
    items: [{ variantId: varBlackL, quantity: 4 }],
  });
  assert.equal(db.product_variants.find(v => v.id === varBlackL)?.stock, 6);

  // Cancel restores stock from 6 -> 10
  const cancelled = await repoA.updateOrderStatus(order.id, "Cancelled");
  assert.equal(cancelled.status, "Cancelled");
  assert.equal(db.product_variants.find(v => v.id === varBlackL)?.stock, 10);

  // Calling cancel a second time does NOT double-restore stock
  await repoA.updateOrderStatus(order.id, "Cancelled");
  assert.equal(db.product_variants.find(v => v.id === varBlackL)?.stock, 10);

  // Reopening a cancelled order is blocked
  await assert.rejects(
    () => repoA.updateOrderStatus(order.id, "Confirmed"),
    error => error instanceof HttpError && error.status === 409,
  );

  // Cross-shop access: Shop A cannot order Shop B's variant, and Shop B cannot read/update/cancel Shop A's order
  await assert.rejects(
    () =>
      repoA.createOrder({
        customer: "Cross Shop Attack",
        phone: "01755555555",
        address: "Dhaka",
        zone: "Inside Dhaka",
        paymentMethod: "Cash on Delivery",
        items: [{ variantId: varShopB, quantity: 1 }],
      }),
    error => error instanceof HttpError && error.status === 404,
  );
  await assert.rejects(() => repoB.getOrder(order.id), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => repoB.updateOrderStatus(order.id, "Shipped"), error => error instanceof HttpError && error.status === 404);
  await assert.rejects(() => repoB.reviewPayment(order.id, "Verified"), error => error instanceof HttpError && error.status === 404);
});

test("SSLCommerz is completely removed and Supabase orders binding is server-only", async () => {
  assert.equal((paymentMethods as readonly string[]).includes("SSLCommerz Sandbox"), false);

  const serverModule = await readFile(new URL("../src/lib/data/supabase-orders.ts", import.meta.url), "utf8");
  assert.match(serverModule, /import ["']server-only["']/);

  for (const relativePath of [
    "../src/components/cart/cart-workspace.tsx",
    "../src/components/checkout/checkout-form.tsx",
    "../src/components/orders/order-table.tsx",
    "../src/components/orders/order-detail.tsx",
    "../src/components/payments/payment-table.tsx",
  ]) {
    const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
    assert.doesNotMatch(source, /SSLCommerz/i);
    assert.doesNotMatch(source, /SUPABASE_SECRET_KEY/);
  }
});
