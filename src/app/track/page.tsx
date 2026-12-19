import { OrderTracker } from "@/components/orders/order-tracker";

export default async function TrackOrderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params.order;
  const initialQuery = Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
  return <OrderTracker initialQuery={initialQuery} />;
}
