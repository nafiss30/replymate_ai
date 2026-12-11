import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createPolicy, listPolicies } from "@/lib/data/catalog-repository";

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await listPolicies()));
}

export async function POST(request: Request) {
  return withOwner(request, async () => Response.json(await createPolicy(await readJson(request)), { status: 201 }));
}
