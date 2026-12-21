import { requireAuthenticatedOwner } from "@/lib/auth/owner-context";
import { withErrorHandling } from "@/lib/api/route-helpers";

export async function GET() {
  return withErrorHandling(async () => {
    const { owner, shop } = await requireAuthenticatedOwner();
    return Response.json(
      { owner, shop },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
