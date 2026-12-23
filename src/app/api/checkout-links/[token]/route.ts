import { z } from "zod";
import { HttpError, readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { verifyCheckoutToken } from "@/lib/checkout";
import { createOrderForVerifiedCheckout } from "@/lib/data/operations-repository";

type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Context) {
  return withErrorHandling(async () =>
    Response.json(verifyCheckoutToken((await params).token), {
      headers: { "Cache-Control": "no-store" },
    }),
  );
}

const confirmSchema = z.object({
  transactionId: z.string().trim().min(5, "Transaction ID must be at least 5 characters").max(120).optional(),
});

export async function POST(request: Request, { params }: Context) {
  return withErrorHandling(async () => {
    const session = verifyCheckoutToken((await params).token);
    if (!session.shopId) {
      throw new HttpError(400, "This checkout link is outdated. Ask the shop owner to generate a fresh link.");
    }
    const input = confirmSchema.parse(await readJson(request).catch(() => ({})));
    const isManualPayment = session.paymentMethod !== "Cash on Delivery";

    if (isManualPayment && !input.transactionId) {
      throw new HttpError(400, "Transaction ID is required for manual payment.");
    }

    const itemsWithVariants = session.items.map(item => {
      if (!item.variantId) {
        throw new HttpError(400, "This checkout link is missing variant information. Please generate a fresh checkout link.");
      }
      return {
        variantId: item.variantId,
        quantity: item.quantity,
      };
    });

    // Scoped strictly to the HMAC-signed shopId (never browser-supplied shop_id or DEMO_SHOP_ID).
    const { order, reused } = await createOrderForVerifiedCheckout(session.shopId, {
      customer: session.customer,
      phone: session.phone,
      address: session.address,
      zone: session.zone,
      paymentMethod: session.paymentMethod,
      paymentReference: isManualPayment ? input.transactionId : undefined,
      items: itemsWithVariants,
      idempotencyKey: `checkout-${session.checkoutId}`,
    });

    return Response.json(
      { order, reused },
      {
        status: reused ? 200 : 201,
        headers: {
          "Cache-Control": "no-store",
          "X-ReplyMate-Data-Source": "supabase",
        },
      },
    );
  });
}
