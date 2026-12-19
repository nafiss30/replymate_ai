"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import {
  AlertCircle, ArrowLeft, Check, Clock, MapPin, PackageCheck, Printer,
  Search, Sparkles, Truck,
} from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Order, OrderStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

const DELIVERY_ETA: Record<Order["zone"], string> = {
  "Inside Dhaka": "1–2 business days",
  "Outside Dhaka": "3–5 business days",
  "Same-day Dhaka": "Same day (before 12 PM)",
};

const TIMELINE_STEPS = [
  { label: "Order placed", icon: Clock },
  { label: "Confirmed", icon: Check },
  { label: "Packed", icon: PackageCheck },
  { label: "Shipped", icon: Truck },
  { label: "Delivered", icon: MapPin },
];

const STEP_INDEX: Record<OrderStatus, number> = {
  Pending: 0,
  Confirmed: 1,
  Packed: 2,
  Shipped: 3,
  Delivered: 4,
  Cancelled: 0,
  "Return Requested": 4,
};

const sampleQueries = ["RM-2041", "RM-2038", "RM-2037", "01922-445566"];

export function OrderTracker({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Order[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(() => Boolean(initialQuery.trim()));
  const [error, setError] = useState("");

  const runSearch = async (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    setLoading(true);
    setError("");
    try {
      const found = await api.orders.track(cleaned);
      setResults(found);
      setSearched(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Could not check order status right now.");
      setResults([]);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const cleaned = initialQuery.trim();
    if (!cleaned) return;
    let active = true;
    api.orders.track(cleaned)
      .then(found => {
        if (!active) return;
        setResults(found);
        setError("");
        setSearched(true);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof ApiError ? reason.message : "Could not check order status right now.");
        setResults([]);
        setSearched(true);
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [initialQuery]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSearch(query);
  };

  return (
    <div className="min-h-screen bg-[#FFF7ED] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E] hover:text-[#C2410C]">
            <ArrowLeft size={16} />Back to home
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/orders" className="focus-ring rounded-xl border border-[#FED7AA] bg-white px-3.5 py-2 text-xs font-bold text-[#171717] hover:bg-[#FFEDD5]">
              Owner orders desk
            </Link>
          </div>
        </div>

        <Card className="no-print overflow-hidden bg-[#171717] text-white">
          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#FDBA74]">
              <Sparkles size={15} />Thread &amp; Tone · Customer Tracking
            </div>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">Track your order status</h1>
            <p className="mt-2 max-w-xl text-sm text-[#D6D3D1]">
              Enter your Order ID (like <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#FDBA74]">RM-2041</code>) or phone number to check live fulfilment progress and delivery details.
            </p>
            <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor="track-query" className="sr-only">Order ID or phone number</Label>
                <div className="relative">
                  <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                  <Input
                    id="track-query"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    placeholder="Enter Order ID (RM-2041) or phone number…"
                    className="h-12 border-white/15 bg-white pl-10 text-[#171717]"
                  />
                </div>
              </div>
              <Button type="submit" className="h-12 px-6" disabled={loading || !query.trim()}>
                {loading ? "Checking…" : "Track order"}
              </Button>
            </form>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#A8A29E]">
              <span>Try:</span>
              {sampleQueries.map(sample => (
                <button
                  type="button"
                  key={sample}
                  onClick={() => { setQuery(sample); void runSearch(sample); }}
                  className="rounded-full bg-white/10 px-3 py-1 font-bold text-[#FDBA74] transition hover:bg-white/20"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </Card>

        {error ? (
          <Card className="mt-5 border-[#FECACA] p-5 text-sm font-semibold text-[#B91C1C]">
            {error}
          </Card>
        ) : null}

        {loading ? (
          <div className="mt-5 space-y-4">
            <div className="h-44 animate-pulse rounded-2xl bg-[#FFEDD5]" />
            <div className="h-56 animate-pulse rounded-2xl bg-[#FFEDD5]" />
          </div>
        ) : null}

        {!loading && searched && !results.length && !error ? (
          <Card className="mt-5 p-8 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#FFEDD5] text-[#EA580C]">
              <AlertCircle size={22} />
            </div>
            <h2 className="mt-4 text-lg font-black">No order found for &ldquo;{query}&rdquo;</h2>
            <p className="mt-2 text-sm text-[#78716C]">
              Double-check your Order ID (format <code className="font-bold text-[#171717]">RM-2041</code>) or the phone number used when placing the order.
            </p>
          </Card>
        ) : null}

        {!loading && results.length > 0 ? (
          <div className="mt-6 space-y-6">
            {results.map(order => {
              const currentStep = STEP_INDEX[order.status];
              const isAlert = order.status === "Cancelled" || order.status === "Return Requested";
              return (
                <Card key={order.id} className="invoice-sheet overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFEDD5] bg-white px-6 py-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#EA580C]">Order summary</p>
                      <h2 className="mt-1 text-2xl font-black">{order.id}</h2>
                      <p className="text-xs text-[#78716C]">Placed {order.createdAt} · Estimated delivery: {DELIVERY_ETA[order.zone]}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={isAlert ? "danger" : order.status === "Delivered" ? "muted" : "orange"}>{order.status}</Badge>
                      <Button variant="secondary" size="sm" className="no-print" onClick={() => window.print()}>
                        <Printer size={15} />Print receipt
                      </Button>
                    </div>
                  </div>

                  <div className="p-6">
                    {isAlert ? (
                      <div className="mb-5 flex items-start gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] p-3.5 text-xs font-semibold text-[#9A3412]">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" />
                        <p>
                          {order.status === "Cancelled"
                            ? "This order was cancelled. Message Thread & Tone on Messenger if you want to place it again."
                            : "A return or exchange request has been logged for this order. Our team will contact you shortly."}
                        </p>
                      </div>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-5">
                      {TIMELINE_STEPS.map((step, index) => {
                        const completed = !isAlert ? index <= currentStep : index === 0;
                        return (
                          <div key={step.label} className="rounded-xl border border-[#FFEDD5] bg-[#FFFDF9] p-3.5">
                            <div className={`grid h-9 w-9 place-items-center rounded-xl ${completed ? "bg-[#F97316] text-white" : "bg-[#FFEDD5] text-[#C2410C]"}`}>
                              <step.icon size={16} />
                            </div>
                            <p className="mt-2.5 text-xs font-black">{step.label}</p>
                            <p className="mt-0.5 text-[10px] text-[#78716C]">{completed ? "Completed" : "Upcoming"}</p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-6 grid gap-5 md:grid-cols-[1.2fr_.8fr]">
                      <div className="rounded-xl border border-[#FFEDD5] bg-white p-4">
                        <p className="text-xs font-black uppercase tracking-wider text-[#78716C]">Items</p>
                        <div className="mt-3 divide-y divide-[#FFEDD5]">
                          {order.items.map((item, index) => (
                            <div key={`${item.product}-${index}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                              <div>
                                <p className="font-bold">{item.product}</p>
                                <p className="text-xs text-[#78716C]">{item.colour} · Size {item.size} · Qty {item.quantity}</p>
                              </div>
                              <p className="font-black">{formatCurrency(item.price * item.quantity)}</p>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 space-y-1 border-t border-[#FED7AA] pt-3 text-xs text-[#57534E]">
                          <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(order.subtotal)}</span></div>
                          <div className="flex justify-between"><span>Delivery ({order.zone})</span><span>{formatCurrency(order.deliveryCharge)}</span></div>
                          <div className="flex justify-between pt-1 text-sm font-black text-[#171717]"><span>Total</span><span>{formatCurrency(order.total)}</span></div>
                        </div>
                      </div>

                      <div className="space-y-3 rounded-xl border border-[#FFEDD5] bg-[#FFF7ED] p-4 text-sm">
                        <p className="text-xs font-black uppercase tracking-wider text-[#78716C]">Delivery details</p>
                        <div>
                          <p className="font-black">{order.customer}</p>
                          <p className="text-xs text-[#57534E]">{order.phone}</p>
                        </div>
                        <p className="flex items-start gap-2 text-xs leading-5 text-[#57534E]">
                          <MapPin size={15} className="mt-0.5 shrink-0 text-[#EA580C]" />
                          {order.address}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Badge>{order.zone}</Badge>
                          <Badge tone={order.paymentMethod === "Cash on Delivery" ? "dark" : "orange"}>{order.paymentMethod}</Badge>
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
