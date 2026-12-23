import { NextResponse } from "next/server";
import { EmbeddingError, embeddingsConfigured } from "@/lib/ai/embeddings";
import { withOwner } from "@/lib/api/owner-route";
import { HttpError } from "@/lib/api/route-helpers";
import { searchCatalogProducts } from "@/lib/data/catalog-repository";

export async function GET(request: Request) {
  return withOwner(request, async ctx => {
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    if (!q) {
      return NextResponse.json({ query: "", matches: [], mode: "empty" });
    }
    if (q.length > 300) {
      throw new HttpError(400, "Search query is too long (maximum 300 characters).");
    }

    const rawLimit = url.searchParams.get("limit");
    const limit = rawLimit ? Number(rawLimit) : 5;
    if (!Number.isFinite(limit) || limit < 1 || limit > 20) {
      throw new HttpError(400, "Limit must be a number between 1 and 20.");
    }

    if (!embeddingsConfigured()) {
      return NextResponse.json({ query: q, matches: [], mode: "unconfigured" });
    }

    try {
      const result = await searchCatalogProducts(q, { limit }, ctx);
      return NextResponse.json({
        query: result.query,
        matches: result.matches,
        model: result.model,
        mode: "semantic",
      });
    } catch (error) {
      if (error instanceof EmbeddingError) {
        throw new HttpError(503, error.message);
      }
      throw error;
    }
  });
}
