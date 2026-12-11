import { notFound } from "next/navigation";
import { OrderDetail } from "@/components/orders/order-detail";
import { getOrder } from "@/lib/data/operations-repository";
import { HttpError } from "@/lib/api/route-helpers";

export default async function OrderDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let order;
  try { order = await getOrder(id); } catch (error) { if (error instanceof HttpError && error.status === 404) notFound(); throw error; }
  return <OrderDetail order={order} />;
}
