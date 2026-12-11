"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, CreditCard, LockKeyhole, PackageCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { CheckoutSession, Order } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

export function CheckoutForm({ session, token }: { session: CheckoutSession; token: string }) {
  const [transactionId, setTransactionId] = useState("");
  const [email, setEmail] = useState(session.email || "customer@example.com");
  const [processing, setProcessing] = useState(false);
  const [completed, setCompleted] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const manual = session.paymentMethod === "bKash" || session.paymentMethod === "Nagad";

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    setProcessing(true);
    setError("");
    try {
      const { order } = await api.checkoutLinks.confirm(token, manual ? transactionId : undefined);
      if (session.paymentMethod === "SSLCommerz Sandbox") {
        const gateway = await api.payments.initiateSslCommerz(order.id, email, token);
        window.location.assign(gateway.gatewayUrl);
        return;
      }
      setCompleted(order);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Order could not be confirmed.");
    } finally {
      setProcessing(false);
    }
  };

  if (completed) return <Card className="w-full max-w-md p-8 text-center"><span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#FFEDD5] text-[#EA580C]"><CheckCircle2 size={32} /></span><p className="mt-5 text-xs font-black uppercase tracking-[.18em] text-[#EA580C]">Order confirmed</p><h1 className="mt-2 text-2xl font-black">Thank you, {session.customer}</h1><p className="mt-3 text-sm text-[#78716C]">Order <b>{completed.id}</b> is now visible in the owner dashboard.</p><div className="mt-6 rounded-2xl bg-[#FFF7ED] p-4"><p className="text-xs text-[#78716C]">Order total</p><p className="mt-1 text-2xl font-black">{formatCurrency(completed.total)}</p></div></Card>;

  return <Card className="w-full max-w-lg overflow-hidden"><div className="border-b border-[#FFEDD5] px-6 py-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F97316] text-white"><PackageCheck size={19} /></span><div><p className="font-black">ReplyMate Checkout</p><p className="text-xs text-[#78716C]">Signed link expires {new Date(session.expiresAt).toLocaleString("en-BD")}</p></div></div></div>
    <div className="bg-[#FFFDF9] px-6 py-5"><div className="flex justify-between gap-4"><div><p className="text-xs font-bold uppercase text-[#78716C]">Order for</p><p className="mt-1 font-black">{session.customer}</p><p className="mt-1 text-xs text-[#78716C]">{session.items.length} item types · {session.zone}</p></div><p className="text-xl font-black">{formatCurrency(session.total)}</p></div><div className="mt-4 space-y-2">{session.items.map((item, index) => <div key={`${item.product}-${index}`} className="flex justify-between text-sm"><span>{item.product} · {item.colour} · {item.size} × {item.quantity}</span><b>{formatCurrency(item.price * item.quantity)}</b></div>)}</div></div>
    <form onSubmit={confirm} className="p-6"><div className="flex items-center gap-2 rounded-xl bg-[#FFF7ED] p-4"><CreditCard size={18} className="text-[#EA580C]" /><div><p className="text-sm font-black">{session.paymentMethod}</p><p className="text-xs text-[#78716C]">Selected by the shop for this checkout link</p></div></div>
      {manual ? <div className="mt-4"><Label htmlFor="transaction-id">{session.paymentMethod} transaction ID</Label><Input id="transaction-id" value={transactionId} onChange={event => setTransactionId(event.target.value)} minLength={5} required placeholder="Enter the payment transaction ID" /></div> : null}
      {session.paymentMethod === "SSLCommerz Sandbox" ? <div className="mt-4"><Label htmlFor="checkout-email">Email for gateway receipt</Label><Input id="checkout-email" type="email" value={email} onChange={event => setEmail(event.target.value)} required /></div> : null}
      {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-700">{error}</p> : null}
      <Button type="submit" size="lg" className="mt-5 w-full" disabled={processing || (manual && transactionId.trim().length < 5)}>{processing ? "Confirming…" : session.paymentMethod === "SSLCommerz Sandbox" ? `Continue to gateway · ${formatCurrency(session.total)}` : `Confirm order · ${formatCurrency(session.total)}`}</Button>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#78716C]"><LockKeyhole size={12} />The server verifies price, expiry, and signature before creating the order.</p>
    </form>
  </Card>;
}
