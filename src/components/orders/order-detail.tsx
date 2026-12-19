"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Check, Copy, ExternalLink, MapPin, MessageSquareText,
  PackageCheck, Phone, Printer, ReceiptText, Truck, X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Order, OrderStatus } from "@/types";
import { statusOptions } from "@/components/orders/order-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

export function OrderDetail({ order }: { order: Order }) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  const progressIndex: Record<OrderStatus, number> = {
    Pending: -1,
    Confirmed: 0,
    Packed: 1,
    Shipped: 2,
    Delivered: 3,
    Cancelled: -1,
    "Return Requested": 3,
  };

  const showNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(""), 2600);
  };

  const update = async () => {
    setError("");
    setSaving(true);
    try {
      const updated = await api.orders.updateStatus(order.id, status);
      setStatus(updated.status);
      showNotice(`Order ${order.id} status saved as ${updated.status}.`);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Could not update order status.");
    } finally {
      setSaving(false);
    }
  };

  const copyPhone = async () => {
    try {
      await navigator.clipboard.writeText(order.phone);
      showNotice("Customer phone number copied.");
    } catch {
      showNotice(order.phone);
    }
  };

  const printInvoice = () => {
    setInvoiceOpen(true);
    window.setTimeout(() => window.print(), 120);
  };

  return (
    <div className="animate-fade-in">
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/orders" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E] hover:text-[#C2410C]">
          <ArrowLeft size={17} />Back to orders
        </Link>
        <Badge tone={status === "Cancelled" || status === "Return Requested" ? "danger" : "orange"}>{status}</Badge>
      </div>

      {notice ? <div role="status" className="no-print mb-4 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#9A3412]"><Check size={16} />{notice}</div> : null}
      {error ? <div role="alert" className="no-print mb-4 rounded-xl border border-[#FECACA] bg-white px-4 py-3 text-sm font-semibold text-[#B91C1C]">{error}</div> : null}

      <div className="no-print mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#EA580C]">Order details</p>
          <h1 className="mt-1 text-3xl font-black">{order.id}</h1>
          <p className="mt-2 text-sm text-[#78716C]">Created {order.createdAt}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setInvoiceOpen(open => !open)}>
            <ReceiptText size={16} />{invoiceOpen ? "Hide invoice" : "Invoice"}
          </Button>
          <Link href={`/track?order=${encodeURIComponent(order.id)}`} className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-[#FED7AA] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:bg-[#FFF1E6]">
            <ExternalLink size={16} />Customer track view
          </Link>
          {order.conversationId ? (
            <Link href={`/inbox/${order.conversationId}`} className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-[#FED7AA] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:bg-[#FFF1E6]">
              <MessageSquareText size={16} />Conversation
            </Link>
          ) : null}
        </div>
      </div>

      {invoiceOpen ? (
        <Card className="invoice-sheet mb-6 overflow-hidden border-2 border-[#171717] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFEDD5] bg-[#171717] px-6 py-4 text-white">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#FDBA74]">Courier Slip &amp; Invoice</p>
              <h2 className="mt-1 text-xl font-black">Thread &amp; Tone · {order.id}</h2>
            </div>
            <div className="no-print flex items-center gap-2">
              <Button size="sm" onClick={printInvoice}><Printer size={15} />Print / Save PDF</Button>
              <button type="button" aria-label="Close invoice" onClick={() => setInvoiceOpen(false)} className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20"><X size={16} /></button>
            </div>
          </div>
          <div className="p-6 text-sm">
            <div className="grid gap-4 border-b border-[#FFEDD5] pb-5 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Deliver To</p>
                <p className="mt-1 font-black text-[#171717]">{order.customer}</p>
                <p className="text-[#57534E]">{order.phone}</p>
                <p className="mt-1 text-[#57534E]">{order.address}</p>
                <p className="mt-1 text-xs font-bold text-[#C2410C]">Zone: {order.zone}</p>
              </div>
              <div className="sm:text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Order Info</p>
                <p className="mt-1 font-black">Order ID: {order.id}</p>
                <p className="text-[#57534E]">Date: {order.createdAt}</p>
                <p className="text-[#57534E]">Payment: {order.paymentMethod}</p>
                <p className="mt-1 font-bold text-[#171717]">Status: {status}</p>
              </div>
            </div>
            <table className="mt-5 w-full text-left text-sm">
              <thead className="border-b border-[#FED7AA] text-[10px] uppercase tracking-wider text-[#78716C]">
                <tr>
                  <th className="pb-2">Item</th>
                  <th className="pb-2">Variant</th>
                  <th className="pb-2 text-right">Qty</th>
                  <th className="pb-2 text-right">Unit</th>
                  <th className="pb-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FFEDD5]">
                {order.items.map((item, idx) => (
                  <tr key={`${item.product}-${idx}`}>
                    <td className="py-3 font-bold">{item.product}</td>
                    <td className="py-3 text-[#57534E]">{item.colour} / {item.size}</td>
                    <td className="py-3 text-right">{item.quantity}</td>
                    <td className="py-3 text-right">{formatCurrency(item.price)}</td>
                    <td className="py-3 text-right font-bold">{formatCurrency(item.price * item.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-auto mt-4 w-full max-w-xs space-y-1.5 border-t border-[#FED7AA] pt-4 text-sm">
              <div className="flex justify-between text-[#57534E]"><span>Subtotal</span><span>{formatCurrency(order.subtotal)}</span></div>
              <div className="flex justify-between text-[#57534E]"><span>Delivery ({order.zone})</span><span>{formatCurrency(order.deliveryCharge)}</span></div>
              <div className="flex justify-between border-t border-[#171717] pt-2 text-base font-black">
                <span>{order.paymentMethod === "Cash on Delivery" ? "Cash to collect" : "Total payable"}</span>
                <span>{formatCurrency(order.total)}</span>
              </div>
            </div>
            <p className="mt-6 border-t border-dashed border-[#FED7AA] pt-3 text-center text-xs text-[#78716C]">
              Thank you for shopping with Thread &amp; Tone · Powered by ReplyMate AI · Track anytime at /track?order={order.id}
            </p>
          </div>
        </Card>
      ) : null}

      <div className="no-print grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="border-b border-[#FFEDD5] px-5 py-4"><h2 className="font-black">Items</h2></div>
            <div className="divide-y divide-[#FFEDD5]">
              {order.items.map((item, index) => (
                <div key={`${item.product}-${index}`} className="flex items-center gap-4 p-5">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#FFEDD5] text-3xl">👕</div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-black">{item.product}</h3>
                    <p className="mt-1 text-xs text-[#78716C]">Size {item.size} · {item.colour} · Quantity {item.quantity}</p>
                  </div>
                  <p className="font-black">{formatCurrency(item.price * item.quantity)}</p>
                </div>
              ))}
            </div>
            <div className="ml-auto w-full max-w-sm space-y-2 border-t border-[#FFEDD5] p-5 text-sm">
              <div className="flex justify-between text-[#57534E]"><span>Subtotal</span><span>{formatCurrency(order.subtotal)}</span></div>
              <div className="flex justify-between text-[#57534E]"><span>Delivery charge</span><span>{formatCurrency(order.deliveryCharge)}</span></div>
              <div className="flex justify-between border-t border-[#FED7AA] pt-3 text-lg font-black"><span>Total</span><span>{formatCurrency(order.total)}</span></div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-black">Fulfilment timeline</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-4">
              {[{ label: "Confirmed", icon: Check }, { label: "Packed", icon: PackageCheck }, { label: "Shipped", icon: Truck }, { label: "Delivered", icon: MapPin }].map((step, index) => (
                <div key={step.label} className="relative">
                  <div className={`grid h-10 w-10 place-items-center rounded-xl ${index <= progressIndex[status] ? "bg-[#F97316] text-white" : "bg-[#FFEDD5] text-[#C2410C]"}`}>
                    <step.icon size={17} />
                  </div>
                  <p className="mt-2 text-sm font-bold">{step.label}</p>
                  <p className="text-[10px] text-[#A8A29E]">{index === 0 && progressIndex[status] >= 0 ? order.createdAt : index <= progressIndex[status] ? "Completed" : status === "Pending" && index === 0 ? "Pending confirmation" : "Awaiting update"}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="font-black">Update status</h2>
            <div className="mt-4">
              <Label htmlFor="order-status">Order status</Label>
              <Select id="order-status" value={status} onChange={event => setStatus(event.target.value as OrderStatus)}>
                {statusOptions.map(item => <option key={item}>{item}</option>)}
              </Select>
            </div>
            <Button className="mt-3 w-full" onClick={update} disabled={saving}>{saving ? "Saving…" : "Save status"}</Button>
          </Card>

          <Card className="p-5">
            <h2 className="font-black">Customer</h2>
            <p className="mt-4 font-bold">{order.customer}</p>
            <div className="mt-2 flex items-center gap-2 text-sm text-[#57534E]">
              <a href={`tel:${order.phone}`} className="flex items-center gap-2 hover:text-[#C2410C]">
                <Phone size={15} className="text-[#EA580C]" />{order.phone}
              </a>
              <button type="button" aria-label="Copy phone number" onClick={copyPhone} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FFF7ED] hover:text-[#C2410C]">
                <Copy size={13} />
              </button>
            </div>
            <p className="mt-3 flex gap-2 text-sm leading-6 text-[#57534E]"><MapPin size={16} className="mt-1 shrink-0 text-[#EA580C]" />{order.address}</p>
            <Badge className="mt-3">{order.zone}</Badge>
          </Card>

          <Card className="p-5">
            <h2 className="font-black">Payment</h2>
            <p className="mt-3 text-sm font-bold">{order.paymentMethod}</p>
            <p className="mt-1 text-xs text-[#78716C]">Total payable: {formatCurrency(order.total)}</p>
            <Badge tone={order.paymentMethod === "Cash on Delivery" ? "dark" : "orange"} className="mt-3">
              {order.paymentMethod === "Cash on Delivery" ? "Collect on delivery" : "Verification recorded"}
            </Badge>
          </Card>
        </div>
      </div>
    </div>
  );
}
