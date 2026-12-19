import { isValidObjectId } from "mongoose";
import { notFound, withDatabase } from "@/lib/api/route-helpers";
import { OrderModel, serializeOrder, type OrderDocument } from "@/models/order";

type Context = { params: Promise<{ id: string }> };

async function findOrder(id: string): Promise<OrderDocument> {
  const query = isValidObjectId(id) ? { $or: [{ _id: id }, { orderId: id.toUpperCase() }] } : { orderId: id.toUpperCase() };
  const doc = await OrderModel.findOne(query).lean<OrderDocument>();
  if (!doc) throw notFound("Order");
  return doc;
}

export async function GET(_request: Request, { params }: Context) {
  return withDatabase(async () => Response.json(serializeOrder(await findOrder((await params).id))));
}

export async function DELETE(_request: Request, { params }: Context) {
  return withDatabase(async () => {
    const existing = await findOrder((await params).id);
    await OrderModel.deleteOne({ orderId: existing.orderId });
    return Response.json({ id: existing.orderId });
  });
}
