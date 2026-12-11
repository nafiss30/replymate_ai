import { withOwner } from "@/lib/api/owner-route";
import { getConversation } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json((await getConversation((await params).id)).messages));
}
