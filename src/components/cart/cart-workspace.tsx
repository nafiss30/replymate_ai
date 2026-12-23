"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Link2, Minus, PackageCheck, Plus, Send, ShoppingBag, Sparkles, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import { deliveryFeeForZone } from "@/lib/operations";
import type { Order, OrderPaymentMethod, Product, ProductVariant } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

type CartItem = {
  productId: string;
  variantId: string;
  sku: string;
  name: string;
  emoji: string;
  size: string;
  colour: string;
  price: number;
  stock: number;
  quantity: number;
};

function toCartItem(product: Product, variant: ProductVariant): CartItem {
  return {
    productId: product.id,
    variantId: variant.id,
    sku: variant.sku,
    name: product.name,
    emoji: product.emoji,
    size: variant.size || "Standard",
    colour: variant.colour || "Default",
    price: variant.price ?? product.price,
    stock: variant.stock,
    quantity: 1,
  };
}

export function CartWorkspace() {
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<CartItem[]>([]);
  const [customer, setCustomer] = useState("Nusrat Jahan");
  const [phone, setPhone] = useState("01700123456");
  const [address, setAddress] = useState("Dhanmondi, Dhaka");
  const [zone, setZone] = useState<Order["zone"]>("Inside Dhaka");
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>("Cash on Delivery");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentLink, setPaymentLink] = useState("");
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.products
      .list({ status: "active" })
      .then(catalog => {
        if (!active) return;
        setProducts(catalog);
        const defaultItems: CartItem[] = [];
        for (const product of catalog) {
          const inStockVariant = product.variants.find(v => v.stock > 0);
          if (inStockVariant) defaultItems.push(toCartItem(product, inStockVariant));
          if (defaultItems.length >= 1) break;
        }
        setItems(defaultItems);
      })
      .catch(reason => active && setError(reason instanceof ApiError ? reason.message : "Catalog could not be loaded."));
    return () => { active = false; };
  }, []);

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * item.quantity, 0), [items]);
  const delivery = items.length ? deliveryFeeForZone(zone) : 0;
  const isManualPayment = paymentMethod !== "Cash on Delivery";

  const resetOutputs = () => {
    setPaymentLink("");
    setCreatedOrder(null);
    setError("");
  };

  const changeQuantity = (variantId: string, direction: 1 | -1) => {
    resetOutputs();
    setItems(current =>
      current
        .map(item => (item.variantId === variantId ? { ...item, quantity: Math.min(item.stock, item.quantity + direction) } : item))
        .filter(item => item.quantity > 0),
    );
  };

  const addVariant = (product: Product, variant: ProductVariant) => {
    if (variant.stock <= 0) return;
    resetOutputs();
    setItems(current =>
      current.some(item => item.variantId === variant.id)
        ? current.map(item =>
            item.variantId === variant.id ? { ...item, quantity: Math.min(item.stock, item.quantity + 1) } : item,
          )
        : [...current, toCartItem(product, variant)],
    );
  };

  const generateLink = async () => {
    if (!items.length || !customer.trim() || !phone.trim() || !address.trim()) return;
    setBusy(true);
    setError("");
    setCreatedOrder(null);
    try {
      const result = await api.checkoutLinks.create({
        customer: customer.trim(),
        phone: phone.trim(),
        address: address.trim(),
        zone,
        paymentMethod,
        items: items.map(item => ({ productId: item.productId, variantId: item.variantId, quantity: item.quantity })),
      });
      setPaymentLink(result.url);
      setCopied(false);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Checkout link could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const placeDirectOrder = async () => {
    if (!items.length || !customer.trim() || !phone.trim() || !address.trim()) return;
    setBusy(true);
    setError("");
    setPaymentLink("");
    try {
      const order = await api.orders.create({
        customer: customer.trim(),
        phone: phone.trim(),
        address: address.trim(),
        zone,
        paymentMethod,
        paymentReference: isManualPayment && paymentReference.trim() ? paymentReference.trim() : undefined,
        items: items.map(item => ({ variantId: item.variantId, quantity: item.quantity })),
        idempotencyKey: crypto.randomUUID(),
      });
      setCreatedOrder(order);
      // Reload catalog so stock counts reflect the atomic deduction immediately.
      const freshCatalog = await api.products.list({ status: "active" });
      setProducts(freshCatalog);
      setItems([]);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Order could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(paymentLink);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const orderableVariants = useMemo(
    () =>
      products.flatMap(product =>
        product.variants
          .filter(variant => variant.stock > 0)
          .map(variant => ({ product, variant })),
      ),
    [products],
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#FFEDD5] px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-black">Cart items</h2>
              <p className="mt-1 text-xs text-[#78716C]">Prices and stock are always verified on the server from Supabase.</p>
            </div>
            <Badge tone="cream">{items.reduce((sum, item) => sum + item.quantity, 0)} items</Badge>
          </div>
          {items.length ? (
            <div className="divide-y divide-[#FFEDD5]">
              {items.map(item => (
                <div key={item.variantId} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#FFEDD5] text-3xl">{item.emoji}</div>
                  <div className="min-w-0 flex-1">
                    <p className="font-black">{item.name}</p>
                    <p className="mt-1 text-xs text-[#78716C]">
                      {item.colour} · {item.size} · SKU {item.sku} · {item.stock} available
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="flex items-center rounded-xl border border-[#FED7AA] bg-white p-1">
                      <button aria-label={`Decrease ${item.name}`} onClick={() => changeQuantity(item.variantId, -1)} className="grid h-8 w-8 place-items-center"><Minus size={14} /></button>
                      <span className="w-8 text-center text-sm font-black">{item.quantity}</span>
                      <button aria-label={`Increase ${item.name}`} disabled={item.quantity >= item.stock} onClick={() => changeQuantity(item.variantId, 1)} className="grid h-8 w-8 place-items-center disabled:opacity-40"><Plus size={14} /></button>
                    </div>
                    <p className="w-24 text-right text-sm font-black">{formatCurrency(item.price * item.quantity)}</p>
                    <button
                      aria-label={`Remove ${item.name}`}
                      onClick={() => {
                        resetOutputs();
                        setItems(current => current.filter(row => row.variantId !== item.variantId));
                      }}
                      className="grid h-9 w-9 place-items-center text-[#C2410C]"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid min-h-48 place-items-center p-8 text-center">
              <div>
                <ShoppingBag size={28} className="mx-auto text-[#EA580C]" />
                <h3 className="mt-3 font-black">Your cart is empty</h3>
                <p className="mt-1 text-xs text-[#78716C]">Pick an active in-stock variant below to create a COD or Manual Payment order.</p>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="font-black">Add in-stock variants</h2>
          {orderableVariants.length ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {orderableVariants.map(({ product, variant }) => {
                const effectivePrice = variant.price ?? product.price;
                return (
                  <button
                    key={variant.id}
                    onClick={() => addVariant(product, variant)}
                    className="flex items-center gap-3 rounded-2xl border border-[#FED7AA] p-3 text-left transition hover:bg-[#FFF7ED]"
                  >
                    <span className="text-2xl">{product.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-sm">{product.name}</b>
                      <span className="block text-xs text-[#78716C]">
                        {[variant.colour, variant.size].filter(Boolean).join(" · ") || variant.sku} · {variant.stock} in stock
                      </span>
                      <span className="text-xs font-bold text-[#EA580C]">{formatCurrency(effectivePrice)}</span>
                    </span>
                    <Plus size={15} />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#78716C]">No active in-stock variants found. Add stock in the Products page first.</p>
          )}
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#171717] text-[#FDBA74]"><Sparkles size={18} /></span>
            <div>
              <h2 className="font-black">Checkout &amp; Order</h2>
              <p className="text-xs text-[#78716C]">COD or Manual Payment (bKash / Nagad)</p>
            </div>
          </div>
          <div className="mt-5 space-y-4">
            <div><Label htmlFor="cart-customer">Customer name</Label><Input id="cart-customer" value={customer} onChange={event => { setCustomer(event.target.value); resetOutputs(); }} /></div>
            <div><Label htmlFor="cart-phone">Phone number</Label><Input id="cart-phone" value={phone} onChange={event => { setPhone(event.target.value); resetOutputs(); }} /></div>
            <div><Label htmlFor="cart-address">Delivery address</Label><Input id="cart-address" value={address} onChange={event => { setAddress(event.target.value); resetOutputs(); }} /></div>
            <div>
              <Label htmlFor="cart-zone">Delivery zone</Label>
              <Select id="cart-zone" value={zone} onChange={event => { setZone(event.target.value as Order["zone"]); resetOutputs(); }}>
                <option value="Inside Dhaka">Inside Dhaka (৳80)</option>
                <option value="Outside Dhaka">Outside Dhaka (৳130)</option>
                <option value="Same-day Dhaka">Same-day Dhaka (৳150)</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="cart-method">Payment method</Label>
              <Select id="cart-method" value={paymentMethod} onChange={event => { setPaymentMethod(event.target.value as OrderPaymentMethod); resetOutputs(); }}>
                <option value="Cash on Delivery">Cash on Delivery</option>
                <option value="bKash">bKash (Manual Payment)</option>
                <option value="Nagad">Nagad (Manual Payment)</option>
                <option value="Manual Payment">Manual Payment</option>
              </Select>
            </div>
            {isManualPayment ? (
              <div>
                <Label htmlFor="cart-payment-ref">Payment reference / TrxID (optional for link, needed for direct manual order)</Label>
                <Input id="cart-payment-ref" placeholder="e.g. BK7F9P2LQ1" value={paymentReference} onChange={event => setPaymentReference(event.target.value)} />
              </div>
            ) : null}
          </div>

          <div className="my-5 space-y-2 border-y border-[#FFEDD5] py-5 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><b>{formatCurrency(subtotal)}</b></div>
            <div className="flex justify-between"><span>Delivery</span><b>{formatCurrency(delivery)}</b></div>
            <div className="flex justify-between text-base font-black"><span>Total</span><span>{formatCurrency(subtotal + delivery)}</span></div>
          </div>

          {error ? <p role="alert" className="mb-3 text-sm font-semibold text-red-700">{error}</p> : null}

          <div className="space-y-2">
            <Button className="w-full" size="lg" onClick={placeDirectOrder} disabled={busy || !items.length}>
              <PackageCheck size={16} />{busy ? "Processing…" : "Create order now"}
            </Button>
            <Button className="w-full" variant="secondary" onClick={generateLink} disabled={busy || !items.length}>
              <Link2 size={15} />Generate signed checkout link
            </Button>
          </div>

          {createdOrder ? (
            <div className="mt-4 rounded-2xl border border-[#FDBA74] bg-[#FFEDD5]/70 p-4 text-xs text-[#9A3412]">
              <p className="font-black">Order {createdOrder.orderNumber ?? createdOrder.id} created!</p>
              <p className="mt-1">Total {formatCurrency(createdOrder.total)} · Stock deducted atomically in Supabase.</p>
              <Link href={`/orders/${createdOrder.id}`} className="mt-2 inline-flex items-center gap-1 font-bold underline">
                Open order details <ExternalLink size={12} />
              </Link>
            </div>
          ) : null}

          {paymentLink ? (
            <div className="mt-4 rounded-2xl border border-[#FDBA74] bg-[#FFEDD5]/70 p-4">
              <div className="flex items-center gap-2 text-sm font-black text-[#9A3412]"><Link2 size={15} />Signed link ready</div>
              <p className="mt-2 break-all rounded-lg bg-white p-3 font-mono text-[11px]">{paymentLink}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button size="sm" variant="secondary" onClick={copyLink}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</Button>
                <a href={paymentLink} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-[#171717] px-3 text-sm font-semibold text-white">Open <ExternalLink size={14} /></a>
              </div>
              <p className="mt-3 flex gap-2 text-xs text-[#9A3412]"><Send size={14} />Send this signed link to the customer.</p>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
