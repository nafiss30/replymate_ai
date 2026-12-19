import { isValidObjectId } from "mongoose";
import { orderStatusUpdateSchema } from "@/lib/orders";
import { notFound, readJson, withDatabase } from "@/lib/api/route-helpers";
import { OrderModel, serializeOrder, type OrderDocument } from "@/models/order";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return withDatabase(async () => {
    const { id } = await params;
    const { status } = orderStatusUpdateSchema.parse(await readJson(request));
    const query = isValidObjectId(id) ? { $or: [{ _id: id }, { orderId: id.toUpperCase() }] } : { orderId: id.toUpperCase() };
    const doc = await OrderModel.findOneAndUpdate(query, { status }, { new: true, runValidators: true }).lean<OrderDocument>();
    if (!doc) throw notFound("Order");
    return Response.json(serializeOrder(doc));
  });
}
