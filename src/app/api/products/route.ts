import { HttpError, readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { productCatalogStatuses } from "@/lib/catalog";
import { createProduct, listProducts, productsDataSource, type OwnerRepoContext } from "@/lib/data/catalog-repository";
import type { ProductCatalogStatus } from "@/types";

function parseListOptions(request: Request): { includeArchived?: boolean; status?: ProductCatalogStatus } {
  const { searchParams } = new URL(request.url);
  const includeArchived = searchParams.get("includeArchived") === "true";
  const rawStatus = searchParams.get("status");
  if (!rawStatus || rawStatus === "all") {
    return { includeArchived: includeArchived || rawStatus === "all" };
  }
  if ((productCatalogStatuses as readonly string[]).includes(rawStatus)) {
    return { status: rawStatus as ProductCatalogStatus };
  }
  throw new HttpError(400, "Invalid status filter. Use active, inactive, archived, or all.");
}

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": productsDataSource(ctx),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async ctx => {
    const options = parseListOptions(request);
    return Response.json(await listProducts(options, ctx), { headers: responseHeaders(ctx) });
  });
}

export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    const created = await createProduct(await readJson(request), ctx);
    return Response.json(created, { status: 201, headers: responseHeaders(ctx) });
  });
}
