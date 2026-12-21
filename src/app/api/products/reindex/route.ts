import { NextResponse } from "next/server";
import { embeddingsConfigured } from "@/lib/ai/embeddings";
import { withOwner } from "@/lib/api/owner-route";
import { HttpError } from "@/lib/api/route-helpers";
import { reindexCatalogProducts } from "@/lib/data/catalog-repository";

export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    if (!embeddingsConfigured()) {
      throw new HttpError(503, "GEMINI_API_KEY is required to generate product embeddings.");
    }
    const summary = await reindexCatalogProducts(ctx);
    return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
  });
}
