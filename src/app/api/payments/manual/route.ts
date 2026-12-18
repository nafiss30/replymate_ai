import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createManualPayment, listPayments, ordersDataSource, reviewPayment } from "@/lib/data/operations-repository";
import { manualPaymentReviewSchema } from "@/lib/operations";

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": ordersDataSource(),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async () => Response.json(await listPayments(), { headers: responseHeaders() }));
}

export async function POST(request: Request) {
  return withOwner(request, async () =>
    Response.json(await createManualPayment(await readJson(request)), { status: 201, headers: responseHeaders() }),
  );
}

export async function PATCH(request: Request) {
  return withOwner(request, async () => {
    const { id, status } = manualPaymentReviewSchema.parse(await readJson(request));
    return Response.json(await reviewPayment(id, status), { headers: responseHeaders() });
  });
}
