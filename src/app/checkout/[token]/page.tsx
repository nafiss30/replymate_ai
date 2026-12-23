import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { verifyCheckoutToken } from "@/lib/checkout";

export default async function SignedCheckoutPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let session;
  try { session = verifyCheckoutToken(token); } catch { notFound(); }
  return <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#FFF7ED] px-4 py-10 text-[#171717]"><div className="relative flex w-full justify-center"><CheckoutForm session={session} token={token} /></div></main>;
}
