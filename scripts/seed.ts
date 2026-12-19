// Seeds MongoDB with the demo catalog (products and policies) from src/data/mock-data.ts.
// Usage: npm run db:seed            -> only seeds empty collections
//        npm run db:seed -- --reset -> deletes existing products and policies first
import mongoose from "mongoose";
import { orders, policies, products } from "@/data/mock-data";
import { deriveProductFields, policyInputSchema, productInputSchema } from "@/lib/catalog";
import { connectToDatabase } from "@/lib/db/mongodb";
import { computeOrderTotals, orderInputSchema } from "@/lib/orders";
import { OrderModel } from "@/models/order";
import { PolicyModel } from "@/models/policy";
import { ProductModel } from "@/models/product";

type SeedableModel = {
  deleteMany(filter: object): PromiseLike<unknown>;
  countDocuments(): PromiseLike<number>;
  insertMany(docs: object[]): PromiseLike<unknown>;
};

async function seedCollection(label: string, model: SeedableModel, records: object[], reset: boolean) {
  if (reset) await model.deleteMany({});
  const existing = await model.countDocuments();
  if (existing > 0) return console.log(`${label}: ${existing} already present, skipped (use --reset to replace)`);
  await model.insertMany(records);
  console.log(`${label}: inserted ${records.length}`);
}

async function main() {
  const reset = process.argv.includes("--reset");
  await connectToDatabase();
  // Parsing validates the seed data and strips mock ids/derived fields; MongoDB assigns _id and timestamps.
  await seedCollection("products", ProductModel, products.map(product => deriveProductFields(productInputSchema.parse(product))), reset);
  await seedCollection("policies", PolicyModel, policies.map(policy => policyInputSchema.parse(policy)), reset);
  await seedCollection("orders", OrderModel, orders.map(order => {
    const parsed = orderInputSchema.parse(order);
    const totals = computeOrderTotals(parsed.items, parsed.zone);
    return {
      orderId: (parsed.id ?? order.id).toUpperCase(),
      customer: parsed.customer,
      phone: parsed.phone,
      address: parsed.address,
      zone: parsed.zone,
      paymentMethod: parsed.paymentMethod,
      status: parsed.status,
      items: parsed.items,
      ...totals,
      createdAtLabel: parsed.createdAt || order.createdAt,
      conversationId: parsed.conversationId,
    };
  }), reset);
}

main()
  .catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
