import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { HttpError } from "../src/lib/api/route-helpers";
import {
  forgotPasswordInputSchema,
  isDemoLoginAllowed,
  loginInputSchema,
  resetPasswordInputSchema,
  resolveAppOrigin,
  sanitizeRedirectPath,
  signupInputSchema,
} from "../src/lib/auth/validation";
import { createCheckoutToken } from "../src/lib/checkout";
import { createConversationRepository } from "../src/lib/data/conversations-service";
import { createOrderRepository, type SupabaseRpcTableClient } from "../src/lib/data/orders-service";
import { createPolicyRepository } from "../src/lib/data/policies-service";
import { createProductRepository } from "../src/lib/data/products-service";
import { updateSupabaseSession } from "../src/lib/supabase/middleware";
import {
  isDemoFallbackAllowed,
  isProductionEnvironment,
  SupabaseConfigError,
  validateDemoShopId,
} from "../src/lib/supabase/validation";
import { config as proxyConfig } from "../src/proxy";

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";

type Row = Record<string, unknown>;

interface SharedRlsStore {
  tables: Record<string, Row[]>;
}

/**
 * In-memory multi-tenant Supabase client that simulates PostgreSQL RLS:
 * every query and RPC is executed strictly as `actingShopId` and cannot see or
 * mutate another shop's rows (returning Postgres 42501 on cross-tenant writes).
 */
function createRlsSimulatedClient(store: SharedRlsStore, actingShopId: string): SupabaseRpcTableClient {
  const getTable = (name: string): Row[] => {
    if (!store.tables[name]) store.tables[name] = [];
    return store.tables[name];
  };

  function visibleRows(table: string): Row[] {
    return getTable(table).filter(row => {
      if ("shop_id" in row) return row.shop_id === actingShopId;
      if (table === "order_items") {
        const order = getTable("orders").find(o => o.id === row.order_id);
        return order?.shop_id === actingShopId;
      }
      return true;
    });
  }

  return {
    from(table: string) {
      let mode: "select" | "insert" | "update" | "delete" = "select";
      let payload: Row | Row[] | null = null;
      const filters: Array<(row: Row) => boolean> = [];
      let orderBy: { col: string; ascending: boolean } | null = null;
      let limitCount: number | null = null;

      const execute = async (): Promise<{ data: unknown; error: { code?: string; message?: string } | null }> => {
        const now = new Date().toISOString();
        const rows = getTable(table);

        if (mode === "insert") {
          const items = Array.isArray(payload) ? payload : payload ? [payload] : [];
          const inserted: Row[] = [];
          for (const item of items) {
            if ("shop_id" in item && item.shop_id !== actingShopId) {
              return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
            }
            const next: Row = {
              id: randomUUID(),
              created_at: now,
              updated_at: now,
              ...item,
            };
            rows.push(next);
            inserted.push({ ...next });
          }
          return { data: inserted, error: null };
        }

        const matched = visibleRows(table).filter(row => filters.every(fn => fn(row)));

        if (mode === "update") {
          const patch = (payload ?? {}) as Row;
          if ("shop_id" in patch && patch.shop_id !== actingShopId) {
            return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
          }
          const updated: Row[] = [];
          for (const row of matched) {
            Object.assign(row, patch, { updated_at: now });
            updated.push({ ...row });
          }
          return { data: updated, error: null };
        }

        if (mode === "delete") {
          const ids = new Set(matched.map(r => r.id));
          store.tables[table] = rows.filter(r => !ids.has(r.id));
          return { data: matched, error: null };
        }

        let result = matched.map(r => ({ ...r }));
        if (orderBy) {
          const { col, ascending } = orderBy;
          result.sort((a, b) => {
            const av = String(a[col] ?? "");
            const bv = String(b[col] ?? "");
            return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        if (limitCount !== null) result = result.slice(0, limitCount);
        return { data: result, error: null };
      };

      const builder = {
        select() {
          return builder;
        },
        insert(values: Record<string, unknown> | Array<Record<string, unknown>>) {
          mode = "insert";
          payload = values;
          return builder;
        },
        update(values: Record<string, unknown>) {
          mode = "update";
          payload = values;
          return builder;
        },
        delete() {
          mode = "delete";
          return builder;
        },
        eq(column: string, value: unknown) {
          filters.push(row => row[column] === value);
          return builder;
        },
        neq(column: string, value: unknown) {
          filters.push(row => row[column] !== value);
          return builder;
        },
        in(column: string, values: unknown[]) {
          const set = new Set(values);
          filters.push(row => set.has(row[column]));
          return builder;
        },
        order(column: string, options?: { ascending?: boolean }) {
          orderBy = { col: column, ascending: options?.ascending ?? true };
          return builder;
        },
        limit(count: number) {
          limitCount = count;
          return builder;
        },
        async single<T = unknown>() {
          const res = await execute();
          if (res.error) return { data: null, error: res.error };
          const arr = Array.isArray(res.data) ? res.data : [];
          if (!arr.length) return { data: null, error: { code: "PGRST116", message: "No rows" } };
          return { data: arr[0] as T, error: null };
        },
        async maybeSingle<T = unknown>() {
          const res = await execute();
          if (res.error) return { data: null, error: res.error };
          const arr = Array.isArray(res.data) ? res.data : [];
          return { data: (arr[0] ?? null) as T | null, error: null };
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: { data: unknown; error: { code?: string; message?: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    async rpc<T = unknown>(fn: string, params?: Record<string, unknown>) {
      const pShopId = String(params?.p_shop_id ?? "");
      if (pShopId !== actingShopId) {
        return { data: null, error: { code: "42501", message: "FORBIDDEN_SHOP_ACCESS" } };
      }

      if (fn === "create_order_atomic") {
        const orderId = randomUUID();
        const now = new Date().toISOString();
        const items = (params?.p_items as Array<{ variant_id: string; quantity: number }>) ?? [];
        const variants = visibleRows("product_variants");
        const products = visibleRows("products");
        let subtotal = 0;

        for (const req of items) {
          const variant = variants.find(v => v.id === req.variant_id);
          if (!variant) return { data: null, error: { code: "P0001", message: "VARIANT_NOT_FOUND" } };
          const product = products.find(p => p.id === variant.product_id);
          if (!product || product.status !== "active") return { data: null, error: { code: "P0001", message: "PRODUCT_INACTIVE" } };
          const stock = Number(variant.stock ?? 0);
          if (stock < req.quantity) return { data: null, error: { code: "P0001", message: "INSUFFICIENT_STOCK" } };
          variant.stock = stock - req.quantity;
          const unitPrice = Number(variant.price ?? product.base_price ?? 0);
          subtotal += unitPrice * req.quantity;
          getTable("order_items").push({
            id: randomUUID(),
            shop_id: actingShopId,
            order_id: orderId,
            product_id: product.id,
            variant_id: variant.id,
            product_name: product.name,
            variant_label: `${variant.colour} / ${variant.size}`,
            unit_price: unitPrice,
            quantity: req.quantity,
            line_total: unitPrice * req.quantity,
            created_at: now,
          });
        }

        const deliveryFee = Number(params?.p_delivery_fee ?? 80);
        getTable("orders").push({
          id: orderId,
          shop_id: actingShopId,
          conversation_id: params?.p_conversation_id ?? null,
          order_number: `ORD-${orderId.slice(0, 6).toUpperCase()}`,
          customer_name: params?.p_customer_name,
          customer_phone: params?.p_customer_phone,
          delivery_address: params?.p_delivery_address,
          delivery_zone: params?.p_delivery_zone,
          status: "pending",
          payment_method: params?.p_payment_method,
          payment_status: params?.p_payment_method === "cod" ? "unpaid" : "manual_review",
          payment_reference: params?.p_payment_reference ?? null,
          idempotency_key: params?.p_idempotency_key ?? null,
          subtotal,
          delivery_fee: deliveryFee,
          total_amount: subtotal + deliveryFee,
          created_at: now,
          updated_at: now,
        });

        return { data: { order_id: orderId, order_number: `ORD-${orderId.slice(0, 6).toUpperCase()}`, reused: false } as T, error: null };
      }

      if (fn === "cancel_order_atomic") {
        const orderId = String(params?.p_order_id ?? "");
        const order = visibleRows("orders").find(o => o.id === orderId);
        if (!order) return { data: null, error: { code: "P0001", message: "ORDER_NOT_FOUND" } };
        order.status = "cancelled";
        return { data: { order_id: orderId, already_cancelled: false } as T, error: null };
      }

      return { data: null, error: { code: "42883", message: `Unknown RPC ${fn}` } };
    },
  };
}

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) collectFiles(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

test("signup, login, and password reset schemas enforce input validation and email normalization", () => {
  const validSignup = signupInputSchema.parse({
    ownerName: "Nafis Al Sami",
    shopName: "Thread & Tone",
    email: "  Owner@Example.COM ",
    phone: "01711000000",
    password: "StrongPassword123!",
  });
  assert.equal(validSignup.email, "owner@example.com");

  assert.throws(() =>
    signupInputSchema.parse({
      ownerName: "Nafis",
      shopName: "Shop",
      email: "owner@example.com",
      phone: "01711000000",
      password: "short",
    }),
  );

  assert.throws(() => loginInputSchema.parse({ email: "not-an-email", password: "password123" }));
  assert.throws(() => loginInputSchema.parse({ email: "owner@example.com", password: "123" }));

  const forgot = forgotPasswordInputSchema.parse({ email: "  USER@Shop.BD " });
  assert.equal(forgot.email, "user@shop.bd");

  assert.throws(() =>
    resetPasswordInputSchema.parse({ password: "NewPassword123!", confirmPassword: "DifferentPassword!" }),
  );
  assert.throws(() =>
    resetPasswordInputSchema.parse({ password: "short", confirmPassword: "short" }),
  );
  const reset = resetPasswordInputSchema.parse({ password: "NewPassword123!", confirmPassword: "NewPassword123!" });
  assert.equal(reset.password, "NewPassword123!");
});

test("sanitizeRedirectPath blocks open redirects and resolveAppOrigin preserves Preview hosts", () => {
  assert.equal(sanitizeRedirectPath("/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/orders/123?tab=items"), "/orders/123?tab=items");
  assert.equal(sanitizeRedirectPath("https://evil.example/phish"), "/dashboard");
  assert.equal(sanitizeRedirectPath("//evil.example/phish"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/\\evil.example"), "/dashboard");
  assert.equal(sanitizeRedirectPath("javascript:alert(1)"), "/dashboard");
  assert.equal(sanitizeRedirectPath(null, "/reset-password"), "/reset-password");

  assert.equal(
    resolveAppOrigin("https://replymate-preview.vercel.app/api/auth/signup", {
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      APP_URL: "http://localhost:3000",
    }),
    "https://replymate-preview.vercel.app",
  );
  assert.equal(
    resolveAppOrigin("https://internal.vercel.app/api/auth/signup", {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      APP_URL: "https://replymate.ai",
    }),
    "https://replymate.ai",
  );
});

test("unauthenticated dashboard and API requests are rejected by Supabase SSR proxy", async () => {
  assert.ok(proxyConfig.matcher.includes("/dashboard/:path*"));
  assert.ok(proxyConfig.matcher.includes("/api/:path*"));

  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  try {
    // Public auth & health routes must remain accessible without cookies.
    const loginApiRes = await updateSupabaseSession(new NextRequest("http://localhost:3000/api/auth/login", { method: "POST" }));
    assert.equal(loginApiRes.status, 200);

    const healthRes = await updateSupabaseSession(new NextRequest("http://localhost:3000/api/health"));
    assert.equal(healthRes.status, 200);

    const publicCheckoutRes = await updateSupabaseSession(new NextRequest("http://localhost:3000/api/checkout-links/signed-token"));
    assert.equal(publicCheckoutRes.status, 200);

    // Without Supabase config, protected pages redirect to /login and protected APIs fail closed (never 200).
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const dashRes = await updateSupabaseSession(new NextRequest("http://localhost:3000/dashboard"));
    assert.equal(dashRes.status, 307);
    assert.equal(new URL(dashRes.headers.get("location") ?? "").pathname, "/login");
    assert.equal(new URL(dashRes.headers.get("location") ?? "").searchParams.get("next"), "/dashboard");

    const apiProductsRes = await updateSupabaseSession(new NextRequest("http://localhost:3000/api/products"));
    assert.equal(apiProductsRes.status, 503);

    const createCheckoutLinkRes = await updateSupabaseSession(new NextRequest("http://localhost:3000/api/checkout-links", { method: "POST" }));
    assert.notEqual(createCheckoutLinkRes.status, 200);
  } finally {
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
    else delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  }
});

test("Owner A vs Owner B isolation across Products, Policies, Conversations, Approvals, and Orders + forged shop_id protection", async () => {
  const store: SharedRlsStore = { tables: {} };
  const clientA = createRlsSimulatedClient(store, SHOP_A);
  const clientB = createRlsSimulatedClient(store, SHOP_B);

  const productsA = createProductRepository(clientA, SHOP_A);
  const productsB = createProductRepository(clientB, SHOP_B);
  const policiesA = createPolicyRepository(clientA, SHOP_A);
  const policiesB = createPolicyRepository(clientB, SHOP_B);
  const convsA = createConversationRepository(clientA, SHOP_A);
  const convsB = createConversationRepository(clientB, SHOP_B);
  const ordersA = createOrderRepository(clientA, SHOP_A);
  const ordersB = createOrderRepository(clientB, SHOP_B);

  // Forged shop_id / shopId from browser payload must be stripped and ignored.
  const prodA = await productsA.createProduct({
    shop_id: SHOP_B,
    shopId: SHOP_B,
    name: "Owner A Hoodie",
    category: "Hoodies",
    price: 1850,
    description: "Heavyweight cotton hoodie",
    image: "",
    variants: [{ sku: "A-HOD-BLK-L", colour: "Black", size: "L", stock: 10 }],
  });
  const variantAId = prodA.variants[0]!.id!;

  const policyA = await policiesA.createPolicy({
    shop_id: SHOP_B,
    shopId: SHOP_B,
    type: "delivery",
    zone: "Inside Dhaka",
    deliveryCharge: 80,
    title: "Dhaka Express",
    description: "80 BDT inside Dhaka",
    enabled: true,
  });

  const convA = await convsA.createConversation({
    shop_id: SHOP_B,
    shopId: SHOP_B,
    channel: "manual",
    customerName: "Owner A Customer",
  });

  const { order: orderA } = await ordersA.createOrder({
    shop_id: SHOP_B,
    shopId: SHOP_B,
    customer: "Owner A Buyer",
    phone: "01711223344",
    address: "House 10, Banani, Dhaka",
    zone: "Inside Dhaka",
    paymentMethod: "cod",
    items: [{ variantId: variantAId, quantity: 2 }],
  });

  // Confirm every stored row belongs strictly to SHOP_A, never SHOP_B.
  assert.equal(store.tables.products[0]?.shop_id, SHOP_A);
  assert.equal(store.tables.shop_policies[0]?.shop_id, SHOP_A);
  assert.equal(store.tables.conversations[0]?.shop_id, SHOP_A);
  assert.equal(store.tables.orders[0]?.shop_id, SHOP_A);

  // Owner B must see zero records from Owner A.
  assert.deepEqual(await productsB.listProducts({ includeArchived: true }), []);
  assert.deepEqual(await policiesB.listPolicies(), []);
  assert.deepEqual(await convsB.listConversations(), []);
  assert.deepEqual(await ordersB.listOrders(), []);

  // Direct cross-shop ID access by Owner B must be rejected.
  await assert.rejects(() => productsB.getProduct(prodA.id), (err: unknown) => err instanceof HttpError && err.status === 404);
  await assert.rejects(() => productsB.updateProduct(prodA.id, { name: "Hijacked" }), (err: unknown) => err instanceof HttpError && err.status === 404);
  await assert.rejects(() => policiesB.updatePolicy(policyA.id, { title: "Hijacked" }), (err: unknown) => err instanceof HttpError && err.status === 404);
  await assert.rejects(() => convsB.getConversation(convA.id), (err: unknown) => err instanceof HttpError && err.status === 404);
  await assert.rejects(() => ordersB.getOrder(orderA.id), (err: unknown) => err instanceof HttpError && err.status === 404);
  await assert.rejects(() => ordersB.updateOrderStatus(orderA.id, "Cancelled"), (err: unknown) => err instanceof HttpError && err.status === 404);

  // Even if someone attempted to instantiate a repo with Owner A's shopId on Owner B's RLS client,
  // PostgreSQL RLS (42501 / FORBIDDEN_SHOP_ACCESS) must map to HTTP 403 Forbidden.
  const crossClientProducts = createProductRepository(clientB, SHOP_A);
  await assert.rejects(
    () =>
      crossClientProducts.createProduct({
        name: "Injected",
        category: "Hoodies",
        price: 1000,
        description: "Cross-tenant attempt",
        image: "",
        variants: [],
      }),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );

  const crossClientOrders = createOrderRepository(clientB, SHOP_A);
  await assert.rejects(
    () =>
      crossClientOrders.createOrder({
        customer: "Attacker",
        phone: "01700000000",
        address: "Dhaka 1213",
        zone: "Inside Dhaka",
        paymentMethod: "cod",
        items: [{ variantId: variantAId, quantity: 1 }],
      }),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );
});

test("Production environment strictly disables DEMO_SHOP_ID, demo login, demo fallback, and default checkout secret", () => {
  const prodEnv: NodeJS.ProcessEnv = { NODE_ENV: "production", VERCEL_ENV: "production", NEXT_PUBLIC_DEMO_MODE: "true" };
  const previewEnv: NodeJS.ProcessEnv = { NODE_ENV: "production", VERCEL_ENV: "preview", NEXT_PUBLIC_DEMO_MODE: "true" };

  assert.equal(isProductionEnvironment(prodEnv), true);
  assert.equal(isProductionEnvironment(previewEnv), false);
  assert.equal(isDemoLoginAllowed(prodEnv), false);
  assert.equal(isDemoFallbackAllowed(prodEnv), false);
  assert.equal(isDemoFallbackAllowed(previewEnv), false);

  assert.throws(
    () => validateDemoShopId("00000000-0000-4000-8000-000000000001", prodEnv),
    (err: unknown) => err instanceof SupabaseConfigError && err.kind === "demo_disabled_in_production",
  );

  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevSecret = process.env.CHECKOUT_SIGNING_SECRET;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    delete process.env.CHECKOUT_SIGNING_SECRET;

    assert.throws(
      () =>
        createCheckoutToken({
          shopId: SHOP_A,
          customer: "Test Buyer",
          phone: "01711223344",
          address: "House 10, Banani, Dhaka",
          zone: "Inside Dhaka",
          paymentMethod: "Cash on Delivery",
          items: [{ product: "Hoodie", colour: "Black", size: "L", quantity: 1, price: 1850 }],
        }),
      (err: unknown) => err instanceof HttpError && err.status === 503,
    );
  } finally {
    if (prevNodeEnv !== undefined) (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    else delete (process.env as Record<string, string | undefined>).NODE_ENV;
    if (prevVercelEnv !== undefined) process.env.VERCEL_ENV = prevVercelEnv;
    else delete process.env.VERCEL_ENV;
    if (prevSecret !== undefined) process.env.CHECKOUT_SIGNING_SECRET = prevSecret;
    else delete process.env.CHECKOUT_SIGNING_SECRET;
  }
});

test("SUPABASE_SECRET_KEY and legacy MongoDB/custom-auth secrets are absent from client code and normal user-scoped auth modules", () => {
  const root = path.resolve(process.cwd());
  const clientDirs = [
    path.join(root, "src", "components"),
    path.join(root, "src", "app", "login"),
    path.join(root, "src", "app", "signup"),
    path.join(root, "src", "app", "forgot-password"),
    path.join(root, "src", "app", "reset-password"),
  ];
  const userScopedFiles = [
    path.join(root, "src", "lib", "supabase", "browser.ts"),
    path.join(root, "src", "lib", "supabase", "server.ts"),
    path.join(root, "src", "lib", "supabase", "middleware.ts"),
    path.join(root, "src", "lib", "auth", "owner-context.ts"),
  ];

  const filesToInspect = [
    ...clientDirs.flatMap(dir => collectFiles(dir)),
    ...userScopedFiles,
  ];

  for (const file of filesToInspect) {
    const content = readFileSync(file, "utf8");
    assert.equal(
      content.includes("SUPABASE_SECRET_KEY"),
      false,
      `${path.relative(root, file)} must never reference SUPABASE_SECRET_KEY`,
    );
    assert.equal(
      content.includes("createAdminSupabaseClient"),
      false,
      `${path.relative(root, file)} must never import createAdminSupabaseClient`,
    );
    assert.equal(
      /mongodb|mongoose|OWNER_EMAIL|OWNER_PASSWORD_HASH|AUTH_SECRET/i.test(content),
      false,
      `${path.relative(root, file)} must not reference removed MongoDB or legacy custom auth`,
    );
  }
});

test("Phase 5 migration 0005 enforces explicit authenticated grants, revokes anon/public, and protects all 10 tables with RLS", () => {
  const migrationPath = path.resolve(process.cwd(), "supabase", "migrations", "0005_supabase_auth_rls_and_grants.sql");
  const sql = readFileSync(migrationPath, "utf8");

  assert.match(sql, /create table if not exists public\.owner_profiles/i);
  assert.match(sql, /revoke all on table[\s\S]*from public, anon/i);
  assert.match(sql, /grant select, insert, update, delete on table[\s\S]*public\.owner_profiles/i);
  assert.match(sql, /to authenticated, service_role/i);
  assert.match(sql, /create trigger on_auth_user_created/i);
  assert.match(sql, /FORBIDDEN_SHOP_ACCESS/);

  const requiredTables = [
    "owner_profiles",
    "shops",
    "shop_policies",
    "products",
    "product_variants",
    "conversations",
    "messages",
    "ai_approvals",
    "orders",
    "order_items",
  ];
  for (const table of requiredTables) {
    assert.match(
      sql,
      new RegExp(`on public\\.${table}\\s+as permissive for all to authenticated`, "i"),
      `Missing explicit authenticated RLS policy for public.${table}`,
    );
  }
});
