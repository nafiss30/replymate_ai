import { withOwner } from "@/lib/api/owner-route";
import { productsDataSource, restoreProduct } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  return withOwner(request, async () => {
    const restored = await restoreProduct((await params).id);
    return Response.json(restored, {
      headers: {
        "Cache-Control": "no-store",
        "X-ReplyMate-Data-Source": productsDataSource(),
      },
    });
  });
}
