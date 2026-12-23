import { conversations, orders, payments, policies, products } from "@/data/mock-data";
import { isDemoFallbackAllowed } from "@/lib/supabase/validation";
import type { Conversation, Order, Payment, Policy, Product } from "@/types";

/**
 * Local-only non-durable fallback storage for development and automated tests.
 * Never active in Production; real traffic uses Supabase with Auth + RLS.
 */
export interface DemoStore {
  products: Product[];
  policies: Policy[];
  conversations: Conversation[];
  orders: Order[];
  payments: Payment[];
}

const globalForDemo = globalThis as typeof globalThis & { __replyMateDemoStore?: DemoStore };

export const demoStore: DemoStore = (globalForDemo.__replyMateDemoStore ??= {
  products: structuredClone(products),
  policies: structuredClone(policies),
  conversations: structuredClone(conversations),
  orders: structuredClone(orders),
  payments: structuredClone(payments),
});

export const demoMode = () => isDemoFallbackAllowed() && process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

export function demoId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function findDemoIndex<T extends { id: string }>(items: T[], id: string): number {
  return items.findIndex(item => item.id === id);
}
