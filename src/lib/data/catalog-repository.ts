import { deriveProductFields, policyInputSchema, productInputSchema, productStatus, productUpdateSchema, policyUpdateSchema } from "@/lib/catalog";
import { connectToDatabase } from "@/lib/db/mongodb";
import { demoId, demoMode, demoStore, findDemoIndex } from "@/lib/data/demo-store";
import { notFound, assertObjectId } from "@/lib/api/route-helpers";
import { PolicyModel, serializePolicy, type PolicyDocument } from "@/models/policy";
import { ProductModel, serializeProduct, type ProductDocument } from "@/models/product";
import type { Policy, Product } from "@/types";

export async function listProducts(): Promise<Product[]> {
  if (demoMode()) return structuredClone(demoStore.products);
  await connectToDatabase();
  const docs = await ProductModel.find().sort({ createdAt: -1 }).lean<ProductDocument[]>();
  return docs.map(serializeProduct);
}

export async function getProduct(id: string): Promise<Product> {
  if (demoMode()) {
    const product = demoStore.products.find(item => item.id === id);
    if (!product) throw notFound("Product");
    return structuredClone(product);
  }
  await connectToDatabase();
  assertObjectId(id, "Product");
  const doc = await ProductModel.findById(id).lean<ProductDocument>();
  if (!doc) throw notFound("Product");
  return serializeProduct(doc);
}

export async function createProduct(input: unknown): Promise<Product> {
  const fields = deriveProductFields(productInputSchema.parse(input));
  if (demoMode()) {
    const product: Product = { ...fields, id: demoId("product"), status: productStatus(fields.stock) };
    demoStore.products.unshift(product);
    return structuredClone(product);
  }
  await connectToDatabase();
  const doc = await ProductModel.create(fields);
  return serializeProduct(doc.toObject() as ProductDocument);
}

export async function updateProduct(id: string, input: unknown): Promise<Product> {
  const changes = productUpdateSchema.parse(input);
  const current = await getProduct(id);
  const fields = deriveProductFields(productInputSchema.parse({ ...current, ...changes }));
  if (demoMode()) {
    const index = findDemoIndex(demoStore.products, id);
    if (index < 0) throw notFound("Product");
    const product: Product = { ...fields, id, status: productStatus(fields.stock) };
    demoStore.products[index] = product;
    return structuredClone(product);
  }
  const doc = await ProductModel.findByIdAndUpdate(id, fields, { new: true, runValidators: true }).lean<ProductDocument>();
  if (!doc) throw notFound("Product");
  return serializeProduct(doc);
}

export async function removeProduct(id: string): Promise<{ id: string }> {
  if (demoMode()) {
    const index = findDemoIndex(demoStore.products, id);
    if (index < 0) throw notFound("Product");
    demoStore.products.splice(index, 1);
    return { id };
  }
  await connectToDatabase();
  assertObjectId(id, "Product");
  if (!await ProductModel.findByIdAndDelete(id)) throw notFound("Product");
  return { id };
}

export async function listPolicies(): Promise<Policy[]> {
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
