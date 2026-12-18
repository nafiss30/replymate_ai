"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, MapPin, MessageSquareText, PackageCheck, Phone, ReceiptText, Truck } from "lucide-react";
import type { Order, OrderPaymentStatus, OrderStatus } from "@/types";
import { statusOptions } from "@/components/orders/order-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";
import { api, ApiError } from "@/lib/api/client";

const paymentStatusLabels: Record<OrderPaymentStatus, string> = {
  unpaid: "Unpaid",
  manual_review: "Manual review",
  paid: "Paid",
  rejected: "Rejected",
};

export function OrderDetail({ order: initialOrder }: { order: Order }) {
  const [order, setOrder] = useState<Order>(initialOrder);
  const [status, setStatus] = useState<OrderStatus>(initialOrder.status);
  const [paymentStatus, setPaymentStatus] = useState<OrderPaymentStatus>(initialOrder.paymentStatus ?? "unpaid");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [error, setError] = useState("");

  const isCancelled = order.status === "Cancelled";
  const progressIndex: Record<OrderStatus, number> = {
    Pending: 0,
    Confirmed: 0,
    Processing: 1,
    Shipped: 2,
    Delivered: 3,
    Cancelled: -1,
  };

  const showNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(current => (current === text ? "" : current)), 3200);
  };

  const updateStatus = async () => {
    if (status === "Cancelled" && !window.confirm("Cancel this order and restore variant stock in Supabase?")) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.orders.updateStatus(order.id, status);
      setOrder(updated);
      setStatus(updated.status);
      showNotice(updated.status === "Cancelled" ? "Order cancelled and variant stock restored in Supabase." : "Order status saved to Supabase.");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Status could not be updated.");
    } finally {
      setBusy(false);
    }
  };

  const updatePayment = async () => {
    setPaymentBusy(true);
    setError("");
    try {
      const updated = await api.orders.updatePaymentStatus(order.id, { paymentStatus });
      setOrder(updated);
      setPaymentStatus(updated.paymentStatus ?? "unpaid");
      showNotice(`Payment status saved as ${paymentStatusLabels[updated.paymentStatus ?? "unpaid"]}.`);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Payment status could not be updated.");
    } finally {
      setPaymentBusy(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/orders" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E]">
          <ArrowLeft size={17} />Back to orders
        </Link>
        <div className="flex items-center gap-2">
          <Badge tone={isCancelled ? "danger" : "orange"}>{order.status}</Badge>
          <Badge tone={order.paymentStatus === "paid" ? "orange" : order.paymentStatus === "rejected" ? "danger" : "dark"}>
            {paymentStatusLabels[order.paymentStatus ?? "unpaid"]}
          </Badge>
        </div>
      </div>

      {notice ? (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#9A3412]">
          <Check size={16} />{notice}
        </div>
      ) : null}

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#EA580C]">Order details</p>
          <h1 className="mt-1 text-3xl font-black">{order.orderNumber ?? order.id}</h1>
          <p className="mt-2 text-sm text-[#78716C]">Created {order.createdAt}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => window.print()}><ReceiptText size={16} />Invoice</Button>
          {order.conversationId ? (
            <Link href={`/inbox/${order.conversationId}`} className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-[#FED7AA] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:bg-[#FFF1E6]">
              <MessageSquareText size={16} />Conversation
            </Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="border-b border-[#FFEDD5] px-5 py-4"><h2 className="font-black">Items</h2></div>
            <div className="divide-y divide-[#FFEDD5]">
              {order.items.map((item, index) => (
                <div key={`${item.variantId ?? item.product}-${index}`} className="flex items-center gap-4 p-5">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#FFEDD5] text-3xl">👕</div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-black">{item.product}</h3>
                    <p className="mt-1 text-xs text-[#78716C]">
                      {item.colour} · Size {item.size} · Quantity {item.quantity} · {formatCurrency(item.price)} each
                    </p>
                  </div>
                  <p className="font-black">{formatCurrency(item.price * item.quantity)}</p>
                </div>
              ))}
            </div>
            <div className="ml-auto w-full max-w-sm space-y-2 border-t border-[#FFEDD5] p-5 text-sm">
              <div className="flex justify-between text-[#57534E]"><span>Subtotal</span><span>{formatCurrency(order.subtotal)}</span></div>
              <div className="flex justify-between text-[#57534E]"><span>Delivery fee ({order.zone})</span><span>{formatCurrency(order.deliveryCharge)}</span></div>
              <div className="flex justify-between border-t border-[#FED7AA] pt-3 text-lg font-black"><span>Total</span><span>{formatCurrency(order.total)}</span></div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-black">Fulfilment timeline</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-4">
              {[
                { label: "Confirmed", icon: Check },
                { label: "Processing", icon: PackageCheck },
                { label: "Shipped", icon: Truck },
                { label: "Delivered", icon: MapPin },
              ].map((step, index) => (
                <div key={step.label} className="relative">
                  <div className={`grid h-10 w-10 place-items-center rounded-xl ${index <= progressIndex[order.status] ? "bg-[#F97316] text-white" : "bg-[#FFEDD5] text-[#C2410C]"}`}>
                    <step.icon size={17} />
                  </div>
                  <p className="mt-2 text-sm font-bold">{step.label}</p>
                  <p className="text-[10px] text-[#A8A29E]">
                    {isCancelled ? "Order cancelled" : index === 0 ? order.createdAt : index <= progressIndex[order.status] ? "Completed" : "Awaiting update"}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="font-black">Update order status</h2>
            <div className="mt-4">
              <Label htmlFor="order-status">Order status</Label>
              <Select id="order-status" disabled={isCancelled || busy} value={status} onChange={event => setStatus(event.target.value as OrderStatus)}>
                {statusOptions.map(item => <option key={item}>{item}</option>)}
              </Select>
            </div>
            {error ? <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{error}</p> : null}
            <Button className="mt-3 w-full" onClick={updateStatus} disabled={busy || isCancelled || status === order.status}>
              {busy ? "Saving…" : isCancelled ? "Order cancelled" : "Save status"}
            </Button>
          </Card>

          <Card className="p-5">
            <h2 className="font-black">Payment</h2>
            <p className="mt-3 text-sm font-bold">{order.paymentMethod}</p>
            <p className="mt-1 text-xs text-[#78716C]">Total payable: {formatCurrency(order.total)}</p>
            {order.paymentReference ? (
              <p className="mt-2 rounded-lg bg-[#FFF7ED] px-3 py-2 font-mono text-xs text-[#9A3412]">
                Ref: {order.paymentReference}
              </p>
            ) : null}
            <div className="mt-4">
              <Label htmlFor="payment-status">Payment status</Label>
              <Select
                id="payment-status"
                disabled={isCancelled || paymentBusy}
                value={paymentStatus}
                onChange={event => setPaymentStatus(event.target.value as OrderPaymentStatus)}
              >
                <option value="unpaid">Unpaid</option>
                <option value="manual_review">Manual review</option>
                <option value="paid">Paid</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
            <Button className="mt-3 w-full" variant="secondary" onClick={updatePayment} disabled={paymentBusy || isCancelled || paymentStatus === (order.paymentStatus ?? "unpaid")}>
              {paymentBusy ? "Saving…" : "Save payment status"}
            </Button>
          </Card>

          <Card className="p-5">
            <h2 className="font-black">Customer</h2>
            <p className="mt-4 font-bold">{order.customer}</p>
            <a href={`tel:${order.phone}`} className="mt-2 flex items-center gap-2 text-sm text-[#57534E]">
              <Phone size={15} className="text-[#EA580C]" />{order.phone}<Copy size={12} />
            </a>
            <p className="mt-3 flex gap-2 text-sm leading-6 text-[#57534E]">
              <MapPin size={16} className="mt-1 shrink-0 text-[#EA580C]" />{order.address}
            </p>
            <Badge className="mt-3">{order.zone}</Badge>
          </Card>
        </div>
      </div>
    </div>
  );
}
