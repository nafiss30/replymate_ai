"use client";

import { FormEvent, useState } from "react";
import { ArrowLeft, CheckCircle2, CreditCard, LockKeyhole, Smartphone, Sparkles } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

type CheckoutFormProps = {
  customer: string;
  itemCount: number;
  total: number;
};

const methods = [
  { id: "bkash", label: "bKash", detail: "Pay with your bKash account", icon: Smartphone },
  { id: "nagad", label: "Nagad", detail: "Pay with your Nagad account", icon: Smartphone },
  { id: "card", label: "Card", detail: "Visa or Mastercard", icon: CreditCard },
];

export function CheckoutForm({ customer, itemCount, total }: CheckoutFormProps) {
  const [method, setMethod] = useState("bkash");
  const [processing, setProcessing] = useState(false);
  const [completed, setCompleted] = useState(false);

  const pay = async (event: FormEvent) => {
    event.preventDefault();
    setProcessing(true);
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    setProcessing(false);
    setCompleted(true);
  };

  if (completed) {
    return (
      <Card className="w-full max-w-md p-7 text-center sm:p-9">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#FFEDD5] text-[#EA580C]"><CheckCircle2 size={32} /></span>
        <p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-[#EA580C]">Demo payment complete</p>
        <h1 className="mt-2 text-2xl font-black">Payment received</h1>
        <p className="mt-3 text-sm leading-6 text-[#78716C]">The owner can now continue processing {customer}&apos;s order.</p>
        <div className="mt-6 rounded-2xl bg-[#FFF7ED] p-4"><p className="text-xs text-[#78716C]">Paid amount</p><p className="mt-1 text-2xl font-black">{formatCurrency(total)}</p></div>
        <Link href="/dashboard" className="focus-ring mt-6 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#171717] text-sm font-bold text-white transition hover:bg-[#292524]">Back to dashboard</Link>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md overflow-hidden">
      <div className="border-b border-[#FFEDD5] px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F97316] text-white"><Sparkles size={19} /></span>
          <div><p className="font-black">ReplyMate Checkout</p><p className="mt-0.5 text-xs text-[#78716C]">Secure demo payment</p></div>
        </div>
      </div>

      <div className="bg-[#FFFDF9] px-6 py-5">
        <p className="text-xs font-bold uppercase tracking-wider text-[#78716C]">Order for</p>
        <div className="mt-2 flex items-end justify-between gap-4"><div><p className="font-black">{customer}</p><p className="mt-1 text-xs text-[#78716C]">{itemCount} {itemCount === 1 ? "item" : "items"} · Delivery included</p></div><p className="text-xl font-black">{formatCurrency(total)}</p></div>
      </div>

      <form onSubmit={pay} className="p-6">
        <fieldset>
          <legend className="text-sm font-black">Choose a payment method</legend>
          <div className="mt-3 space-y-2">
            {methods.map((item) => (
              <label key={item.id} className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 transition ${method === item.id ? "border-[#F97316] bg-[#FFF7ED]" : "border-[#FED7AA] hover:bg-[#FFFDF9]"}`}>
                <input type="radio" name="payment-method" value={item.id} checked={method === item.id} onChange={() => setMethod(item.id)} className="h-4 w-4 accent-[#F97316]" />
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${method === item.id ? "bg-[#F97316] text-white" : "bg-[#FFEDD5] text-[#C2410C]"}`}><item.icon size={17} /></span>
                <span className="flex-1"><span className="block text-sm font-black">{item.label}</span><span className="mt-0.5 block text-xs text-[#78716C]">{item.detail}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <Button type="submit" size="lg" className="mt-5 w-full" disabled={processing}>
          {processing ? "Processing demo payment…" : `Pay ${formatCurrency(total)}`}
        </Button>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#78716C]"><LockKeyhole size={12} />Demo only · No real money is charged</p>
      </form>

      <Link href="/dashboard" className="focus-ring mx-6 mb-5 inline-flex items-center gap-1.5 rounded-lg text-xs font-bold text-[#57534E] hover:text-[#C2410C]"><ArrowLeft size={13} />Return to dashboard</Link>
    </Card>
  );
}
