import { requireAuthenticatedOwner, type AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import { withErrorHandling } from "@/lib/api/route-helpers";

/**
 * Defense-in-depth for owner APIs.
 * Validates the Supabase Auth JWT via cookies and resolves the owner's shop under RLS.
 */
export function withOwner(
  _request: Request,
  handler: (context: AuthenticatedOwnerContext) => Promise<Response>,
): Promise<Response> {
  return withErrorHandling(async () => {
    const context = await requireAuthenticatedOwner();
    return handler(context);
  });
}
