import Link from "next/link";
import { CheckCircle2, CircleX } from "lucide-react";
import { Card } from "@/components/ui/card";

export default async function CheckoutResultPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : "fail";
  const transaction = typeof query.transaction === "string" ? query.transaction : "";
  const success = status === "success";
  return <main className="grid min-h-screen place-items-center bg-[#FFF7ED] p-5"><Card className="w-full max-w-md p-8 text-center">{success ? <CheckCircle2 size={48} className="mx-auto text-[#EA580C]" /> : <CircleX size={48} className="mx-auto text-red-600" />}<h1 className="mt-4 text-2xl font-black">{success ? "Payment submitted" : status === "cancel" ? "Payment cancelled" : "Payment failed"}</h1><p className="mt-3 text-sm text-[#78716C]">{success ? "The gateway response was received. The IPN verification decides the final payment status." : "No confirmed payment was recorded. You may return to the checkout link and try again."}</p>{transaction ? <p className="mt-4 rounded-xl bg-[#FFF7ED] p-3 font-mono text-xs">{transaction}</p> : null}<Link href="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#171717] px-5 text-sm font-bold text-white">Return home</Link></Card></main>;
}
