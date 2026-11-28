import { CheckoutForm } from "@/components/checkout/checkout-form";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawCustomer = params.customer;
  const rawItems = params.items;
  const rawTotal = params.total;
  const customer = typeof rawCustomer === "string" && rawCustomer.trim() ? rawCustomer : "Demo customer";
  const itemCount = typeof rawItems === "string" ? Math.max(1, Number.parseInt(rawItems, 10) || 1) : 1;
  const total = typeof rawTotal === "string" ? Math.max(0, Number.parseInt(rawTotal, 10) || 0) : 0;

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#FFF7ED] px-4 py-10 text-[#171717]">
      <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full border-[52px] border-[#F97316]/10" />
      <div className="absolute -bottom-32 -left-28 h-80 w-80 rounded-full border-[58px] border-[#171717]/5" />
      <div className="relative flex w-full justify-center"><CheckoutForm customer={customer} itemCount={itemCount} total={total} /></div>
    </main>
  );
}
