import { notFound, redirect } from "next/navigation";
import { OrderDetail } from "@/components/orders/order-detail";
import { HttpError } from "@/lib/api/route-helpers";
import { requireAuthenticatedOwner } from "@/lib/auth/owner-context";
import { getOrder } from "@/lib/data/operations-repository";

export const dynamic = "force-dynamic";

export default async function OrderDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  let ctx;
  try {
    ctx = await requireAuthenticatedOwner();
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    throw error;
  }

  const { id } = await params;
  let order;
  try {
    order = await getOrder(id, ctx);
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  return <OrderDetail order={order} />;
}
