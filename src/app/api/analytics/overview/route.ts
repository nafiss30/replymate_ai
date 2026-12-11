import { withOwner } from "@/lib/api/owner-route";
import { analyticsOverview } from "@/lib/data/operations-repository";

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await analyticsOverview()));
}
