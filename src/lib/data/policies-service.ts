import { HttpError } from "@/lib/api/route-helpers";
import type { SupabaseErrorLike, SupabaseTableClient } from "@/lib/data/products-service";
import { validateDemoShopId } from "@/lib/supabase/validation";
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

function mapPolicyCategory(category: ShopPolicyRow["category"]): PolicyType {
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

function mapSupabasePolicyError(error: SupabaseErrorLike, context: string): never {
  console.error("[supabase:policies] query failed", { context, code: error.code || "unknown" });
  throw new HttpError(503, "Shop policies database is temporarily unavailable.");
}

export function serializePolicyRow(row: ShopPolicyRow): Policy {
  return {
    id: row.id,
    type: mapPolicyCategory(row.category),
    title: row.title,
    description: row.content,
    enabled: row.is_active,
    updatedAt: row.updated_at,
  };
}

export function createPolicyRepository(client: SupabaseTableClient, rawShopId: string) {
  const shopId = validateDemoShopId(rawShopId);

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

  return {
    shopId,
    listPolicies,
  };
}
