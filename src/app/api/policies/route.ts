import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createPolicy, listPolicies, productsDataSource } from "@/lib/data/catalog-repository";

export async function GET(request: Request) {
  return withOwner(request, async ctx =>
    Response.json(await listPolicies(ctx), {
      headers: { "Cache-Control": "no-store", "X-ReplyMate-Data-Source": productsDataSource(ctx) },
    }),
  );
}

export async function POST(request: Request) {
  return withOwner(request, async ctx =>
    Response.json(await createPolicy(await readJson(request), ctx), {
      status: 201,
      headers: { "Cache-Control": "no-store", "X-ReplyMate-Data-Source": productsDataSource(ctx) },
    }),
  );
}
