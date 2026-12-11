import { HttpError, withErrorHandling } from "@/lib/api/route-helpers";
import { getOrder, recordGatewayPayment, updateOrderStatus } from "@/lib/data/operations-repository";
import { orderIdFromTransaction, validateSslCommerz } from "@/lib/integrations/sslcommerz";

export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const form = await request.formData();
    const validationId = String(form.get("val_id") || "");
    if (!validationId) throw new HttpError(400, "Missing SSLCommerz validation ID");
    const validation = await validateSslCommerz(validationId);
    const orderId = orderIdFromTransaction(validation.tran_id);
    if (!orderId) throw new HttpError(400, "Invalid transaction ID");
    const order = await getOrder(orderId);
    const validStatus = validation.status === "VALID" || validation.status === "VALIDATED";
    const amountMatches = Math.abs(validation.amount - order.total) < 0.01;
    const currencyMatches = validation.currency === "BDT";
    const safe = validStatus && amountMatches && currencyMatches && validation.risk_level === 0;
    const status = safe ? "Verified" : validStatus ? "Pending" : "Rejected";
    await recordGatewayPayment({ order, transactionId: validation.tran_id, amount: validation.amount, status, gatewayPayload: validation });
    if (safe) await updateOrderStatus(order.id, "Confirmed");
    return Response.json({ received: true, verified: safe, status });
  });
}
