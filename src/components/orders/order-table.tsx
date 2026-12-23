"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Package, RefreshCw, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Order, OrderPaymentStatus, OrderStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

export const statusOptions: OrderStatus[] = ["Pending", "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"];

const tone = (status: OrderStatus) =>
  status === "Cancelled" ? "danger" : status === "Pending" ? "orange" : status === "Delivered" ? "muted" : "cream";

const paymentStatusLabel = (status?: OrderPaymentStatus) => {
  if (status === "paid") return "Paid";
  if (status === "manual_review") return "Manual review";
  if (status === "rejected") return "Rejected";
  return "Unpaid";
};

const paymentTone = (status?: OrderPaymentStatus) =>
  status === "paid" ? "orange" : status === "rejected" ? "danger" : status === "manual_review" ? "cream" : "dark";

export function OrderTable() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoadError(null);
    return api.orders
      .list()
      .then(setOrders)
      .catch((reason: unknown) => setLoadError(reason instanceof ApiError ? reason.message : "Orders could not be loaded."));
  }, []);

  useEffect(() => {
    let active = true;
    api.orders
      .list()
      .then(items => active && setOrders(items))
      .catch((reason: unknown) => active && setLoadError(reason instanceof ApiError ? reason.message : "Orders could not be loaded."));
    return () => { active = false; };
  }, []);

  const filtered = useMemo(
    () =>
      (orders ?? []).filter(
        order =>
          (status === "All" || order.status === status)
          && `${order.orderNumber ?? order.id} ${order.customer} ${order.phone} ${order.items[0]?.product || ""}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [orders, query, status],
  );

  return (
    <>
      <Card className="mb-5 p-3 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
            <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order number, customer, phone, or product…" className="pl-10" />
          </div>
          <Select aria-label="Filter order status" value={status} onChange={event => setStatus(event.target.value)} className="sm:w-52">
            <option>All</option>
            {statusOptions.map(item => <option key={item}>{item}</option>)}
          </Select>
          <Button variant="secondary" onClick={() => void load()}><RefreshCw size={15} />Refresh</Button>
        </div>
      </Card>

      {loadError ? (
        <Card className="grid min-h-56 place-items-center p-8 text-center">
          <div>
            <AlertTriangle size={28} className="mx-auto text-[#EA580C]" />
            <h3 className="mt-3 font-black">Couldn&apos;t load orders</h3>
            <p className="mt-1 text-sm text-[#78716C]">{loadError}</p>
            <Button variant="secondary" className="mt-4" onClick={() => void load()}><RefreshCw size={15} />Try again</Button>
          </div>
        </Card>
      ) : orders === null ? (
        <div className="h-72 animate-pulse rounded-2xl bg-[#FFEDD5]" />
      ) : filtered.length === 0 ? (
        <Card className="grid min-h-56 place-items-center p-8 text-center">
          <div>
            <Package size={28} className="mx-auto text-[#EA580C]" />
            <h3 className="mt-3 font-black">{orders.length ? "No matching orders" : "No orders yet"}</h3>
            <p className="mt-1 text-sm text-[#78716C]">
              {orders.length ? "Try a different search or status filter." : "Create your first COD or Manual Payment order from the Cart page."}
            </p>
            {!orders.length ? (
              <Link href="/cart" className="mt-4 inline-flex h-10 items-center rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white">
                Open Cart
              </Link>
            ) : null}
          </div>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead className="bg-[#FFF7ED] text-[10px] uppercase tracking-wider text-[#78716C]">
              <tr>
                <th className="px-6 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Product / variant</th>
                <th className="px-4 py-3">Delivery</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FFEDD5]">
              {filtered.map(order => {
                const first = order.items[0];
                const extraCount = order.items.length - 1;
                return (
                  <tr key={order.id} className="group text-sm hover:bg-[#FFF7ED]">
                    <td className="px-6 py-4">
                      <Link href={`/orders/${order.id}`} className="font-black group-hover:text-[#C2410C]">
                        {order.orderNumber ?? order.id}
                      </Link>
                      <p className="mt-1 text-[10px] text-[#A8A29E]">{order.createdAt}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-bold">{order.customer}</p>
                      <p className="mt-1 text-xs text-[#78716C]">{order.phone}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="max-w-48 truncate font-semibold">{first?.product ?? "—"}</p>
                      <p className="mt-1 text-xs text-[#78716C]">
                        {first ? `${first.colour} · ${first.size} · ×${first.quantity}` : "—"}
                        {extraCount > 0 ? ` (+${extraCount} more)` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-semibold">{order.zone}</p>
                      <p className="mt-1 max-w-44 truncate text-xs text-[#78716C]">{order.address}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="text-xs font-semibold">{order.paymentMethod}</p>
                      <div className="mt-1">
                        <Badge tone={paymentTone(order.paymentStatus)}>{paymentStatusLabel(order.paymentStatus)}</Badge>
                      </div>
                    </td>
                    <td className="px-4 py-4 font-black">{formatCurrency(order.total)}</td>
                    <td className="px-4 py-4"><Badge tone={tone(order.status)}>{order.status}</Badge></td>
                    <td className="px-6 py-4 text-right">
                      <Link href={`/orders/${order.id}`} aria-label={`View ${order.orderNumber ?? order.id}`} className="inline-grid h-9 w-9 place-items-center rounded-xl border border-[#FED7AA] bg-white text-[#C2410C]">
                        <ChevronRight size={16} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
