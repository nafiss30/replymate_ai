import { readJson, withErrorHandling } from "@/lib/api/route-helpers";
import { verifyCheckoutToken } from "@/lib/checkout";
import { createManualPayment, createOrder, listOrders, recordCodPayment } from "@/lib/data/operations-repository";
import { z } from "zod";

type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Context) {
  return withErrorHandling(async () => Response.json(verifyCheckoutToken((await params).token)));
}

const confirmSchema = z.object({ transactionId: z.string().trim().min(5).optional() });

export async function POST(request: Request, { params }: Context) {
  return withErrorHandling(async () => {
    const session = verifyCheckoutToken((await params).token);
    const input = confirmSchema.parse(await readJson(request));
    const linkReference = `checkout-${session.checkoutId}`;
    const existing = (await listOrders()).find(order => order.conversationId === linkReference);
    if (existing) return Response.json({ order: existing, reused: true });
    if ((session.paymentMethod === "bKash" || session.paymentMethod === "Nagad") && !input.transactionId) {
      return Response.json({ message: "Transaction ID is required" }, { status: 400 });
    }
    const order = await createOrder({
      customer: session.customer,
      phone: session.phone,
      address: session.address,
      zone: session.zone,
      paymentMethod: session.paymentMethod,
      items: session.items.map(item => ({ product: item.product, size: item.size, colour: item.colour, quantity: item.quantity, price: item.price })),
      deliveryCharge: session.deliveryCharge,
      conversationId: linkReference,
    });
    if (session.paymentMethod === "Cash on Delivery") await recordCodPayment(order);
    if (session.paymentMethod === "bKash" || session.paymentMethod === "Nagad") {
      await createManualPayment({ orderId: order.id, customer: order.customer, method: session.paymentMethod, transactionId: input.transactionId, amount: order.total });
    }
    return Response.json({ order, reused: false }, { status: 201 });
  });
}
