import { conversations, orders, payments, policies, products } from "@/data/mock-data";
import type { Conversation, Order, Payment, Policy, Product } from "@/types";

/**
 * Server-side demo storage.
 *
 * The store survives Next.js hot reloads in local development, but it is intentionally
 * non-durable. Production uses the same repositories with MongoDB when demo mode is off.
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

export const demoMode = () => process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

export function demoId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function findDemoIndex<T extends { id: string }>(items: T[], id: string): number {
  return items.findIndex(item => item.id === id);
}
