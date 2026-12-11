import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createCheckoutToken } from "@/lib/checkout";

export async function POST(request: Request) {
  return withOwner(request, async () => {
    const { token, session } = createCheckoutToken(await readJson(request));
    const url = new URL(`/checkout/${token}`, request.url).toString();
    return Response.json({ token, url, expiresAt: session.expiresAt }, { status: 201 });
  });
}
