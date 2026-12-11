import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { handleCustomerMessage } from "@/lib/support/pipeline";
import { supportRequestSchema } from "@/lib/support/types";

// POST { message, history? } → SupportReplyResult. GEMINI_API_KEY is read only on the server (src/lib/support/llm.ts).
export async function POST(request: Request) {
  return withOwner(request, async () => {
    const input = supportRequestSchema.parse(await readJson(request));
    return Response.json(await handleCustomerMessage(input));
  });
}
