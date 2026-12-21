import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import type { OwnerRepoContext } from "@/lib/data/catalog-repository";
import { createManualPayment, listPayments, ordersDataSource, reviewPayment } from "@/lib/data/operations-repository";
import { manualPaymentReviewSchema } from "@/lib/operations";

function responseHeaders(ctx: OwnerRepoContext): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "X-ReplyMate-Data-Source": ordersDataSource(ctx),
  };
}

export async function GET(request: Request) {
  return withOwner(request, async ctx => Response.json(await listPayments(ctx), { headers: responseHeaders(ctx) }));
}

export async function POST(request: Request) {
  return withOwner(request, async ctx =>
    Response.json(await createManualPayment(await readJson(request), ctx), { status: 201, headers: responseHeaders(ctx) }),
  );
}

export async function PATCH(request: Request) {
  return withOwner(request, async ctx => {
    const { id, status } = manualPaymentReviewSchema.parse(await readJson(request));
    return Response.json(await reviewPayment(id, status, ctx), { headers: responseHeaders(ctx) });
  });
}
