import { z } from "zod";
import { readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { getOrder } from "@/lib/data/operations-repository";
import { initiateSslCommerz } from "@/lib/integrations/sslcommerz";
import { verifyCheckoutToken } from "@/lib/checkout";
import { HttpError } from "@/lib/api/route-helpers";

const inputSchema = z.object({ orderId: z.string().trim().min(1), customerEmail: z.email(), checkoutToken: z.string().min(20) });

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const { orderId, customerEmail, checkoutToken } = inputSchema.parse(await readJson(request));
    const session = verifyCheckoutToken(checkoutToken);
    const order = await getOrder(orderId);
    if (order.conversationId !== `checkout-${session.checkoutId}` || order.total !== session.total || order.paymentMethod !== "SSLCommerz Sandbox") {
      throw new HttpError(403, "Checkout token does not match this order");
    }
    return Response.json(await initiateSslCommerz(order, customerEmail, request.url));
  });
}
