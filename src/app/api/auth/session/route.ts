import { requireOwner } from "@/lib/auth";
import { withErrorHandling } from "@/lib/api/route-helpers";

export async function GET(request: Request) {
  return withErrorHandling(async () => Response.json({ owner: requireOwner(request) }));
}
