import { computeOrderTotals, formatOrderTimestamp, generateNextOrderId, orderInputSchema } from "@/lib/orders";
import { readJson, withDatabase } from "@/lib/api/route-helpers";
import { OrderModel, serializeOrder, type OrderDocument } from "@/models/order";

export async function GET(request: Request) {
  return withDatabase(async () => {
    const { searchParams } = new URL(request.url);
    const track = searchParams.get("track")?.trim();
    if (track) {
      const normalized = track.replace(/\s+/g, "");
      const digits = track.replace(/\D/g, "");
      const docs = await OrderModel.find({
        $or: [
          { orderId: new RegExp(`^${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
          ...(digits.length >= 6 ? [{ phone: new RegExp(digits.slice(-8)) }] : []),
        ],
      }).sort({ createdAt: -1 }).lean<OrderDocument[]>();
      return Response.json(docs.map(serializeOrder));
    }
    const docs = await OrderModel.find().sort({ createdAt: -1 }).lean<OrderDocument[]>();
    return Response.json(docs.map(serializeOrder));
  });
}

export async function POST(request: Request) {
  return withDatabase(async () => {
    const parsed = orderInputSchema.parse(await readJson(request));
    const existing = await OrderModel.find({}, { orderId: 1 }).lean<Array<{ orderId: string }>>();
    const orderId = (parsed.id ?? generateNextOrderId(existing.map(item => item.orderId))).toUpperCase();
    const totals = computeOrderTotals(parsed.items, parsed.zone);
    const doc = await OrderModel.create({
      orderId,
      customer: parsed.customer,
      phone: parsed.phone,
      address: parsed.address,
      zone: parsed.zone,
      paymentMethod: parsed.paymentMethod,
      status: parsed.status,
      items: parsed.items,
      ...totals,
      createdAtLabel: parsed.createdAt || formatOrderTimestamp(),
      conversationId: parsed.conversationId,
    });
    return Response.json(serializeOrder(doc.toObject() as OrderDocument), { status: 201 });
  });
}
