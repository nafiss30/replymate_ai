import { isValidUuid, policyInputSchema, policyUpdateSchema } from "@/lib/catalog";
import { HttpError, notFound } from "@/lib/api/route-helpers";
import type { SupabaseErrorLike, SupabaseTableClient } from "@/lib/data/products-service";
import type { Policy, PolicyType } from "@/types";

export interface ShopPolicyRow {
  id: string;
  shop_id: string;
  category: "delivery" | "payment" | "returns" | "sizing" | "general";
  title: string;
  content: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const POLICY_COLUMNS = "id, shop_id, category, title, content, is_active, created_at, updated_at";

function mapPolicyCategoryToUi(category: ShopPolicyRow["category"]): PolicyType {
  switch (category) {
    case "delivery":
      return "delivery";
    case "payment":
      return "payment";
    case "returns":
      return "return";
    default:
      return "custom";
  }
}

function mapPolicyTypeToDb(type: PolicyType): ShopPolicyRow["category"] {
  switch (type) {
    case "delivery":
      return "delivery";
    case "payment":
      return "payment";
    case "return":
    case "exchange":
      return "returns";
    default:
      return "general";
  }
}

function assertPolicyUuid(id: string): string {
  const trimmed = id.trim();
  if (!isValidUuid(trimmed)) throw new HttpError(400, "Invalid policy ID format");
  return trimmed;
}

function assertShopUuid(shopId: string): string {
  const trimmed = shopId.trim();
  if (!isValidUuid(trimmed)) throw new HttpError(400, "Invalid shop ID format");
  return trimmed;
}

function stripUntrustedFields(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const copy = { ...(raw as Record<string, unknown>) };
  delete copy.shop_id;
  delete copy.shopId;
  return copy;
}

function mapSupabasePolicyError(error: SupabaseErrorLike, context: string): never {
  if (error.code === "23505") {
    throw new HttpError(409, "A policy with this category and title already exists in your shop.");
  }
  if (error.code === "23514" || error.code === "22P02") {
    throw new HttpError(400, "Invalid policy title or content.");
  }
  if (error.code === "42501") {
    throw new HttpError(403, "You do not have permission to access this shop's policies.");
  }
  console.error("[supabase:policies] query failed", { context, code: error.code || "unknown" });
  throw new HttpError(503, "Shop policies database is temporarily unavailable.");
}

export function serializePolicyRow(row: ShopPolicyRow): Policy {
  return {
    id: row.id,
    type: mapPolicyCategoryToUi(row.category),
    title: row.title,
    description: row.content,
    enabled: row.is_active,
    updatedAt: row.updated_at,
  };
}

export function createPolicyRepository(client: SupabaseTableClient, rawShopId: string) {
  const shopId = assertShopUuid(rawShopId);

  async function listPolicies(): Promise<Policy[]> {
    const { data, error } = await client
      .from("shop_policies")
      .select(POLICY_COLUMNS)
      .eq("shop_id", shopId)
      .order("created_at", { ascending: true });

    if (error) mapSupabasePolicyError(error, "listPolicies");
    const rows = (data as ShopPolicyRow[] | null) ?? [];
    return rows.map(serializePolicyRow);
  }

  async function getPolicy(id: string): Promise<Policy> {
    const policyId = assertPolicyUuid(id);
    const { data, error } = await client
      .from("shop_policies")
      .select(POLICY_COLUMNS)
      .eq("id", policyId)
      .eq("shop_id", shopId)
      .maybeSingle<ShopPolicyRow>();
    if (error) mapSupabasePolicyError(error, "getPolicy");
    if (!data) throw notFound("Policy");
    return serializePolicyRow(data);
  }

  async function createPolicy(rawInput: unknown): Promise<Policy> {
    const parsed = policyInputSchema.parse(stripUntrustedFields(rawInput));
    const contentParts = [
      parsed.zone ? `Zone: ${parsed.zone}.` : "",
      parsed.deliveryCharge !== undefined ? `Delivery charge: ৳${parsed.deliveryCharge}.` : "",
      parsed.deliveryTime ? `Delivery time: ${parsed.deliveryTime}.` : "",
      parsed.description,
    ].filter(Boolean);
    const content = contentParts.join(" ").trim() || parsed.title;

    const { data, error } = await client
      .from("shop_policies")
      .insert({
        shop_id: shopId,
        category: mapPolicyTypeToDb(parsed.type),
        title: parsed.title,
        content,
        is_active: parsed.enabled,
      })
      .select(POLICY_COLUMNS)
      .single<ShopPolicyRow>();

    if (error) mapSupabasePolicyError(error, "createPolicy");
    if (!data) throw new HttpError(500, "Policy could not be created.");
    return serializePolicyRow(data);
  }

  async function updatePolicy(id: string, rawInput: unknown): Promise<Policy> {
    const policyId = assertPolicyUuid(id);
    const current = await getPolicy(policyId);
    const parsed = policyUpdateSchema.parse(stripUntrustedFields(rawInput));

    const patch: Record<string, unknown> = {};
    if (parsed.type !== undefined) patch.category = mapPolicyTypeToDb(parsed.type);
    if (parsed.title !== undefined) patch.title = parsed.title;
    if (parsed.enabled !== undefined) patch.is_active = parsed.enabled;
    if (parsed.description !== undefined || parsed.zone !== undefined || parsed.deliveryCharge !== undefined || parsed.deliveryTime !== undefined) {
      const contentParts = [
        parsed.zone ? `Zone: ${parsed.zone}.` : "",
        parsed.deliveryCharge !== undefined ? `Delivery charge: ৳${parsed.deliveryCharge}.` : "",
        parsed.deliveryTime ? `Delivery time: ${parsed.deliveryTime}.` : "",
        parsed.description ?? current.description,
      ].filter(Boolean);
      patch.content = contentParts.join(" ").trim() || current.title;
    }

    const { data, error } = await client
      .from("shop_policies")
      .update(patch)
      .eq("id", policyId)
      .eq("shop_id", shopId)
      .select(POLICY_COLUMNS)
      .maybeSingle<ShopPolicyRow>();

    if (error) mapSupabasePolicyError(error, "updatePolicy");
    if (!data) throw notFound("Policy");
    return serializePolicyRow(data);
  }

  async function removePolicy(id: string): Promise<{ id: string }> {
    const policyId = assertPolicyUuid(id);
    const { data, error } = await client
      .from("shop_policies")
      .delete()
      .eq("id", policyId)
      .eq("shop_id", shopId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) mapSupabasePolicyError(error, "removePolicy");
    if (!data) throw notFound("Policy");
    return { id: data.id };
  }

  return {
    shopId,
    listPolicies,
    getPolicy,
    createPolicy,
    updatePolicy,
    removePolicy,
  };
}
