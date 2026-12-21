import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { recommendForCity } from "@/lib/weather";

export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    const body = await readJson(request) as { city?: unknown };
    return Response.json(await recommendForCity(body.city, ctx), { headers: { "Cache-Control": "no-store" } });
  });
}
