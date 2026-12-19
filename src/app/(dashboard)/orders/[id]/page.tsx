import { OrderLoader } from "@/components/orders/order-loader";

export default async function OrderDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderLoader id={id} />;
}
