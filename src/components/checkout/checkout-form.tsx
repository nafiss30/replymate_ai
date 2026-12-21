"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, CreditCard, LockKeyhole, PackageCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { CheckoutSession, Order } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { formatBdDateTime, formatCurrency } from "@/lib/utils";

export function CheckoutForm({ session, token }: { session: CheckoutSession; token: string }) {
  const [transactionId, setTransactionId] = useState("");
  const [processing, setProcessing] = useState(false);
  const [completed, setCompleted] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const manual = session.paymentMethod !== "Cash on Delivery";

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    setProcessing(true);
    setError("");
    try {
      const { order } = await api.checkoutLinks.confirm(token, manual ? transactionId.trim() : undefined);
      setCompleted(order);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Order could not be confirmed.");
    } finally {
      setProcessing(false);
    }
  };

  if (completed) {
    return (
      <Card className="w-full max-w-md p-8 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#FFEDD5] text-[#EA580C]"><CheckCircle2 size={32} /></span>
        <p className="mt-5 text-xs font-black uppercase tracking-[.18em] text-[#EA580C]">Order received</p>
        <h1 className="mt-2 text-2xl font-black">Thank you, {session.customer}</h1>
        <p className="mt-3 text-sm text-[#78716C]">
          Order <b>{completed.orderNumber ?? completed.id}</b> is saved in the shop dashboard.
          {manual ? " Your manual payment reference is pending owner verification." : " Pay cash when your delivery arrives."}
        </p>
        <div className="mt-6 rounded-2xl bg-[#FFF7ED] p-4">
          <p className="text-xs text-[#78716C]">Verified order total</p>
          <p className="mt-1 text-2xl font-black">{formatCurrency(completed.total)}</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-lg overflow-hidden">
      <div className="border-b border-[#FFEDD5] px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F97316] text-white"><PackageCheck size={19} /></span>
          <div>
            <p className="font-black">ReplyMate Checkout</p>
            <p className="text-xs text-[#78716C]">Signed link expires {formatBdDateTime(session.expiresAt)} (BST)</p>
          </div>
        </div>
      </div>

      <div className="bg-[#FFFDF9] px-6 py-5">
        <div className="flex justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase text-[#78716C]">Order for</p>
            <p className="mt-1 font-black">{session.customer}</p>
            <p className="mt-1 text-xs text-[#78716C]">{session.items.length} item line(s) · {session.zone}</p>
          </div>
          <p className="text-xl font-black">{formatCurrency(session.total)}</p>
        </div>
        <div className="mt-4 space-y-2">
          {session.items.map((item, index) => (
            <div key={`${item.variantId ?? item.product}-${index}`} className="flex justify-between text-sm">
              <span>{item.product} · {item.colour} · {item.size} × {item.quantity}</span>
              <b>{formatCurrency(item.price * item.quantity)}</b>
            </div>
          ))}
          <div className="flex justify-between border-t border-[#FFEDD5] pt-2 text-xs text-[#78716C]">
            <span>Delivery ({session.zone})</span>
            <b>{formatCurrency(session.deliveryCharge)}</b>
          </div>
        </div>
      </div>

      <form onSubmit={confirm} className="p-6">
        <div className="flex items-center gap-2 rounded-xl bg-[#FFF7ED] p-4">
          <CreditCard size={18} className="text-[#EA580C]" />
          <div>
            <p className="text-sm font-black">{session.paymentMethod}</p>
            <p className="text-xs text-[#78716C]">
              {manual ? "Manual payment — owner will verify your transaction reference" : "Cash on Delivery — pay on arrival"}
            </p>
          </div>
        </div>

        {manual ? (
          <div className="mt-4">
            <Label htmlFor="transaction-id">{session.paymentMethod} transaction ID / reference</Label>
            <Input
              id="transaction-id"
              value={transactionId}
              onChange={event => setTransactionId(event.target.value)}
              minLength={5}
              required
              placeholder="Enter your transaction ID (min 5 chars)"
            />
          </div>
        ) : null}

        {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-700">{error}</p> : null}

        <Button type="submit" size="lg" className="mt-5 w-full" disabled={processing || (manual && transactionId.trim().length < 5)}>
          {processing ? "Confirming…" : `Confirm order · ${formatCurrency(session.total)}`}
        </Button>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#78716C]">
          <LockKeyhole size={12} />The server verifies live stock, price, expiry, and signature before creating the order.
        </p>
      </form>
    </Card>
  );
}
