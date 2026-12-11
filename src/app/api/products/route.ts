import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createProduct, listProducts } from "@/lib/data/catalog-repository";

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await listProducts()));
}

export async function POST(request: Request) {
  return withOwner(request, async () => Response.json(await createProduct(await readJson(request)), { status: 201 }));
}
