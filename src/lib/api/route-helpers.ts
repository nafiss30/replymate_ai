import { ZodError } from "zod";
import { SupabaseConfigError } from "@/lib/supabase/validation";

// Server-only helpers for Route Handlers. Error bodies use `{ message }`, which ApiError in client.ts reads.

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
}

/** Runs the handler and maps known errors to JSON responses. */
export async function withErrorHandling(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ message: error.message, details: error.details }, { status: error.status });
    if (error instanceof ZodError) return Response.json({ message: error.issues[0]?.message ?? "Invalid request", details: error.issues }, { status: 400 });
    if (error instanceof SupabaseConfigError) return Response.json({ message: error.message, code: error.kind }, { status: 503 });
    const errorType = error instanceof Error && /^[A-Za-z][A-Za-z0-9]*$/.test(error.name) ? error.name : "UnknownError";
    console.error("[api] unexpected error", { errorType });
    return Response.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
