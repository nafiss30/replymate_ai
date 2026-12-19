"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Download, Plus, Search, Truck, X } from "lucide-react";
import { api, ApiError, demoMode } from "@/lib/api/client";
import {
  computeOrderTotals, orderStatuses, orderZones, ordersToCsv, paymentMethods,
  type OrderPaymentMethod, type OrderZone,
} from "@/lib/orders";
import type { Order, OrderStatus, Product } from "@/types";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

export const statusOptions: OrderStatus[] = [...orderStatuses];
const tone = (status: OrderStatus) => status === "Cancelled" || status === "Return Requested" ? "danger" : status === "Pending" ? "orange" : status === "Delivered" ? "muted" : "cream";

export function OrderTable() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState<{
    productId: string;
    colour: string;
    size: string;
    quantity: number;
    customer: string;
    phone: string;
    address: string;
    zone: OrderZone;
    paymentMethod: OrderPaymentMethod;
  }>({
    productId: "",
    colour: "Black",
    size: "L",
    quantity: 1,
    customer: "",
    phone: "",
    address: "",
    zone: "Inside Dhaka",
    paymentMethod: "Cash on Delivery",
  });

  useEffect(() => {
    let active = true;
    Promise.all([api.orders.list(), api.products.list()])
      .then(([orderList, productList]) => {
        if (!active) return;
        setOrders(orderList);
        setProducts(productList);
        if (productList[0]) {
          setForm(current => ({
            ...current,
            productId: current.productId || productList[0].id,
            colour: productList[0].colours[0] || "Black",
            size: productList[0].sizes[0] || "M",
          }));
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof ApiError ? reason.message : "Could not load orders.");
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const filtered = useMemo(
    () => orders.filter(order =>
      (status === "All" || order.status === status) &&
      `${order.id} ${order.customer} ${order.phone} ${order.items.map(i => i.product).join(" ")}`.toLowerCase().includes(query.toLowerCase()),
    ),
    [orders, query, status],
  );

  const selectedProduct = useMemo(
    () => products.find(item => item.id === form.productId) ?? products[0] ?? null,
    [products, form.productId],
  );

  const previewTotals = useMemo(() => {
    if (!selectedProduct) return null;
    return computeOrderTotals(
      [{ product: selectedProduct.name, size: form.size, colour: form.colour, quantity: form.quantity, price: selectedProduct.price }],
      form.zone,
    );
  }, [selectedProduct, form]);

  const exportCsv = () => {
    if (!filtered.length) return;
    const csv = ordersToCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `replymate-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${filtered.length} orders to CSV.`);
    window.setTimeout(() => setNotice(""), 2600);
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedProduct || saving) return;
    setFormError("");
    setSaving(true);
    try {
      const created = await api.orders.create({
        customer: form.customer,
        phone: form.phone,
        address: form.address,
        zone: form.zone,
        paymentMethod: form.paymentMethod,
        status: "Pending",
        items: [{
          product: selectedProduct.name,
          colour: form.colour,
          size: form.size,
          quantity: Number(form.quantity) || 1,
          price: selectedProduct.price,
        }],
      });
      setOrders(current => [created, ...current]);
      setCreatingOpen(false);
      setForm(current => ({ ...current, customer: "", phone: "", address: "", quantity: 1 }));
      setNotice(`Order ${created.id} created${demoMode ? " (demo store)" : ""}.`);
      window.setTimeout(() => setNotice(""), 3200);
    } catch (reason) {
      setFormError(reason instanceof ApiError ? reason.message : "Could not create order.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Fulfilment desk"
        title="Orders"
        description="Review conversation-generated draft orders and track each order from pending to delivery."
        actions={
          <>
            <Link href="/track" className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-[#FED7AA] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:bg-[#FFF1E6]">
              <Truck size={16} />Track page
            </Link>
            <Button variant="secondary" onClick={exportCsv} disabled={!filtered.length}>
              <Download size={16} />Export CSV
            </Button>
            <Button onClick={() => { setFormError(""); setCreatingOpen(open => !open); }}>
              <Plus size={16} />New draft order
            </Button>
          </>
        }
      />

      {notice ? <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#9A3412]"><Check size={16} />{notice}</div> : null}
      {error ? <div role="alert" className="mb-4 rounded-xl border border-[#FECACA] bg-white px-4 py-3 text-sm font-semibold text-[#B91C1C]">{error}</div> : null}

      {creatingOpen ? (
        <Card className="mb-5 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-[#FFEDD5] pb-4">
            <div>
              <h2 className="font-black">Create new draft order</h2>
              <p className="mt-1 text-xs text-[#78716C]">Totals and delivery charge are calculated automatically from the selected zone.</p>
            </div>
            <button type="button" aria-label="Close new order form" onClick={() => setCreatingOpen(false)} className="focus-ring grid h-9 w-9 place-items-center rounded-xl text-[#78716C] hover:bg-[#FFF7ED]"><X size={17} /></button>
          </div>
          {formError ? <p className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">{formError}</p> : null}
          <form onSubmit={handleCreate} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <Label htmlFor="new-order-product">Product</Label>
              <Select id="new-order-product" value={form.productId} onChange={event => {
                const next = products.find(item => item.id === event.target.value);
                setForm(current => ({
                  ...current,
                  productId: event.target.value,
                  colour: next?.colours[0] || current.colour,
                  size: next?.sizes[0] || current.size,
                }));
              }}>
                {products.map(item => <option key={item.id} value={item.id}>{item.name} ({formatCurrency(item.price)})</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><Label htmlFor="new-order-colour">Colour</Label><Input id="new-order-colour" value={form.colour} onChange={event => setForm(c => ({ ...c, colour: event.target.value }))} required /></div>
              <div><Label htmlFor="new-order-size">Size</Label><Input id="new-order-size" value={form.size} onChange={event => setForm(c => ({ ...c, size: event.target.value }))} required /></div>
              <div><Label htmlFor="new-order-qty">Qty</Label><Input id="new-order-qty" type="number" min={1} max={99} value={form.quantity} onChange={event => setForm(c => ({ ...c, quantity: Math.max(1, Number(event.target.value) || 1) }))} required /></div>
            </div>
            <div><Label htmlFor="new-order-name">Customer name</Label><Input id="new-order-name" placeholder="e.g. Farhan Ahmed" value={form.customer} onChange={event => setForm(c => ({ ...c, customer: event.target.value }))} required /></div>
            <div><Label htmlFor="new-order-phone">Phone number</Label><Input id="new-order-phone" placeholder="017XX-XXXXXX" value={form.phone} onChange={event => setForm(c => ({ ...c, phone: event.target.value }))} required /></div>
            <div className="sm:col-span-2"><Label htmlFor="new-order-address">Delivery address</Label><Input id="new-order-address" placeholder="House, road, area, city" value={form.address} onChange={event => setForm(c => ({ ...c, address: event.target.value }))} required /></div>
            <div>
              <Label htmlFor="new-order-zone">Delivery zone</Label>
              <Select id="new-order-zone" value={form.zone} onChange={event => setForm(c => ({ ...c, zone: event.target.value as OrderZone }))}>
                {orderZones.map(item => <option key={item} value={item}>{item}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="new-order-payment">Payment method</Label>
              <Select id="new-order-payment" value={form.paymentMethod} onChange={event => setForm(c => ({ ...c, paymentMethod: event.target.value as OrderPaymentMethod }))}>
                {paymentMethods.map(item => <option key={item} value={item}>{item}</option>)}
              </Select>
            </div>
            <div className="flex items-end justify-between gap-3 sm:col-span-2 lg:col-span-1">
              {previewTotals ? (
                <div className="text-xs text-[#57534E]">
                  <p>Delivery: {formatCurrency(previewTotals.deliveryCharge)}</p>
                  <p className="text-base font-black text-[#171717]">Total: {formatCurrency(previewTotals.total)}</p>
                </div>
              ) : null}
              <Button type="submit" disabled={saving || !selectedProduct}>{saving ? "Saving…" : "Save order"}</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card className="mb-5 p-3 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
            <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order, customer, phone, or product…" className="pl-10" />
          </div>
          <Select aria-label="Filter order status" value={status} onChange={event => setStatus(event.target.value)} className="sm:w-52">
            <option>All</option>
            {statusOptions.map(item => <option key={item}>{item}</option>)}
          </Select>
        </div>
      </Card>

      {loading ? (
        <div className="space-y-3">{[1, 2, 3, 4].map(item => <div key={item} className="h-16 animate-pulse rounded-2xl bg-[#FFEDD5]" />)}</div>
      ) : filtered.length ? (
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
              {filtered.map(order => (
                <tr key={order.id} className="group text-sm hover:bg-[#FFF7ED]">
                  <td className="px-6 py-4">
                    <Link href={`/orders/${order.id}`} className="font-black group-hover:text-[#C2410C]">{order.id}</Link>
                    <p className="mt-1 text-[10px] text-[#A8A29E]">{order.createdAt}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-bold">{order.customer}</p>
                    <p className="mt-1 text-xs text-[#78716C]">{order.phone}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="max-w-48 truncate font-semibold">{order.items[0]?.product ?? "—"}</p>
                    <p className="mt-1 text-xs text-[#78716C]">
                      {order.items[0] ? `${order.items[0].colour} · ${order.items[0].size} · ×${order.items[0].quantity}` : ""}
                      {order.items.length > 1 ? ` (+${order.items.length - 1} more)` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-semibold">{order.zone}</p>
                    <p className="mt-1 max-w-44 truncate text-xs text-[#78716C]">{order.address}</p>
                  </td>
                  <td className="px-4 py-4 text-xs font-semibold">{order.paymentMethod}</td>
                  <td className="px-4 py-4 font-black">{formatCurrency(order.total)}</td>
                  <td className="px-4 py-4"><Badge tone={tone(order.status)}>{order.status}</Badge></td>
                  <td className="px-6 py-4 text-right">
                    <Link href={`/orders/${order.id}`} aria-label={`View ${order.id}`} className="inline-grid h-9 w-9 place-items-center rounded-xl border border-[#FED7AA] bg-white text-[#C2410C]">
                      <ChevronRight size={16} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <EmptyState title="No matching orders" description="Try clearing your search filter or create a new draft order." />
      )}
    </div>
  );
}
