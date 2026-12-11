import { requireOwner } from "@/lib/auth";
import { withErrorHandling } from "@/lib/api/route-helpers";

/** Defense-in-depth for owner APIs. Page proxy redirects are UX, this check is authorization. */
export function withOwner(request: Request, handler: () => Promise<Response>): Promise<Response> {
  return withErrorHandling(async () => {
    requireOwner(request);
    return handler();
  });
}
