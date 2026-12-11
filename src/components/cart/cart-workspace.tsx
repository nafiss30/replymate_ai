"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Link2, Minus, Plus, Send, ShoppingBag, Sparkles, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Order, Product } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

type CartItem = { productId: string; name: string; emoji: string; size: string; colour: string; price: number; quantity: number };

function toCartItem(product: Product): CartItem {
  const variant = product.variants[0];
  return { productId: product.id, name: product.name, emoji: product.emoji, size: variant?.size || product.sizes[0] || "Free size", colour: variant?.colour || product.colours[0] || "Default", price: product.price, quantity: 1 };
}

export function CartWorkspace() {
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<CartItem[]>([]);
  const [customer, setCustomer] = useState("Nusrat Jahan");
  const [phone, setPhone] = useState("01700123456");
  const [address, setAddress] = useState("Dhanmondi, Dhaka");
  const [zone, setZone] = useState<Order["zone"]>("Inside Dhaka");
  const [paymentMethod, setPaymentMethod] = useState<Order["paymentMethod"]>("Cash on Delivery");
  const [paymentLink, setPaymentLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.products.list().then(catalog => {
      if (!active) return;
      setProducts(catalog);
      setItems(catalog.filter(item => item.status !== "Out of stock").slice(0, 2).map(toCartItem));
    }).catch(reason => active && setError(reason instanceof ApiError ? reason.message : "Catalog could not be loaded."));
    return () => { active = false; };
  }, []);

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * item.quantity, 0), [items]);
  const delivery = items.length ? (zone === "Inside Dhaka" ? 80 : zone === "Same-day Dhaka" ? 150 : 130) : 0;
  const resetLink = () => { setPaymentLink(""); setError(""); };

  const changeQuantity = (productId: string, direction: 1 | -1) => {
    resetLink();
    setItems(current => current.map(item => item.productId === productId ? { ...item, quantity: item.quantity + direction } : item).filter(item => item.quantity > 0));
  };

  const addProduct = (product: Product) => {
    resetLink();
    setItems(current => current.some(item => item.productId === product.id)
      ? current.map(item => item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item)
      : [...current, toCartItem(product)]);
  };

  const generateLink = async () => {
    if (!items.length || !customer.trim() || !phone.trim() || !address.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.checkoutLinks.create({
        customer: customer.trim(), phone: phone.trim(), address: address.trim(), zone, paymentMethod, deliveryCharge: delivery,
        items: items.map(item => ({ productId: item.productId, product: item.name, size: item.size, colour: item.colour, quantity: item.quantity, price: item.price })),
      });
      setPaymentLink(result.url);
      setCopied(false);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Checkout link could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(paymentLink);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#FFEDD5] px-5 py-4 sm:px-6"><div><h2 className="font-black">Cart items</h2><p className="mt-1 text-xs text-[#78716C]">Adjust the order before creating a signed checkout link.</p></div><Badge tone="cream">{items.reduce((sum, item) => sum + item.quantity, 0)} items</Badge></div>
          {items.length ? <div className="divide-y divide-[#FFEDD5]">{items.map(item => <div key={item.productId} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:px-6"><div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#FFEDD5] text-3xl">{item.emoji}</div><div className="min-w-0 flex-1"><p className="font-black">{item.name}</p><p className="mt-1 text-xs text-[#78716C]">{item.colour} · {item.size}</p></div><div className="flex items-center justify-between gap-4 sm:justify-end"><div className="flex items-center rounded-xl border border-[#FED7AA] bg-white p-1"><button aria-label={`Decrease ${item.name}`} onClick={() => changeQuantity(item.productId, -1)} className="grid h-8 w-8 place-items-center"><Minus size={14} /></button><span className="w-8 text-center text-sm font-black">{item.quantity}</span><button aria-label={`Increase ${item.name}`} onClick={() => changeQuantity(item.productId, 1)} className="grid h-8 w-8 place-items-center"><Plus size={14} /></button></div><p className="w-24 text-right text-sm font-black">{formatCurrency(item.price * item.quantity)}</p><button aria-label={`Remove ${item.name}`} onClick={() => { resetLink(); setItems(current => current.filter(row => row.productId !== item.productId)); }} className="grid h-9 w-9 place-items-center text-[#C2410C]"><Trash2 size={16} /></button></div></div>)}</div> : <div className="grid min-h-48 place-items-center p-8 text-center"><div><ShoppingBag size={28} className="mx-auto text-[#EA580C]" /><h3 className="mt-3 font-black">Your cart is empty</h3></div></div>}
        </Card>
        <Card className="p-5 sm:p-6"><h2 className="font-black">Add products</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{products.filter(product => product.status !== "Out of stock").map(product => <button key={product.id} onClick={() => addProduct(product)} className="flex items-center gap-3 rounded-2xl border border-[#FED7AA] p-3 text-left"><span className="text-2xl">{product.emoji}</span><span className="min-w-0 flex-1"><b className="block truncate text-sm">{product.name}</b><span className="text-xs text-[#78716C]">{formatCurrency(product.price)}</span></span><Plus size={15} /></button>)}</div></Card>
      </div>
      <div className="space-y-5"><Card className="p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#171717] text-[#FDBA74]"><Sparkles size={18} /></span><div><h2 className="font-black">Signed checkout link</h2><p className="text-xs text-[#78716C]">Tamper-resistant customer checkout</p></div></div>
        <div className="mt-5 space-y-4"><div><Label htmlFor="cart-customer">Customer name</Label><Input id="cart-customer" value={customer} onChange={event => { setCustomer(event.target.value); resetLink(); }} /></div><div><Label htmlFor="cart-phone">Phone number</Label><Input id="cart-phone" value={phone} onChange={event => { setPhone(event.target.value); resetLink(); }} /></div><div><Label htmlFor="cart-address">Delivery address</Label><Input id="cart-address" value={address} onChange={event => { setAddress(event.target.value); resetLink(); }} /></div><div><Label htmlFor="cart-zone">Delivery zone</Label><Select id="cart-zone" value={zone} onChange={event => { setZone(event.target.value as Order["zone"]); resetLink(); }}><option>Inside Dhaka</option><option>Outside Dhaka</option><option>Same-day Dhaka</option></Select></div><div><Label htmlFor="cart-method">Payment method</Label><Select id="cart-method" value={paymentMethod} onChange={event => { setPaymentMethod(event.target.value as Order["paymentMethod"]); resetLink(); }}><option>Cash on Delivery</option><option>bKash</option><option>Nagad</option><option>SSLCommerz Sandbox</option></Select></div></div>
        <div className="my-5 space-y-2 border-y border-[#FFEDD5] py-5 text-sm"><div className="flex justify-between"><span>Subtotal</span><b>{formatCurrency(subtotal)}</b></div><div className="flex justify-between"><span>Delivery</span><b>{formatCurrency(delivery)}</b></div><div className="flex justify-between text-base font-black"><span>Total</span><span>{formatCurrency(subtotal + delivery)}</span></div></div>{error ? <p role="alert" className="mb-3 text-sm font-semibold text-red-700">{error}</p> : null}<Button className="w-full" size="lg" onClick={generateLink} disabled={busy || !items.length}>{busy ? "Creating…" : "Generate checkout link"}</Button>
        {paymentLink ? <div className="mt-4 rounded-2xl border border-[#FDBA74] bg-[#FFEDD5]/70 p-4"><div className="flex items-center gap-2 text-sm font-black text-[#9A3412]"><Link2 size={15} />Link ready</div><p className="mt-2 break-all rounded-lg bg-white p-3 font-mono text-[11px]">{paymentLink}</p><div className="mt-3 grid grid-cols-2 gap-2"><Button size="sm" variant="secondary" onClick={copyLink}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</Button><a href={paymentLink} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-[#171717] px-3 text-sm font-semibold text-white">Open <ExternalLink size={14} /></a></div><p className="mt-3 flex gap-2 text-xs text-[#9A3412]"><Send size={14} />Send this link to the customer.</p></div> : null}
      </Card></div>
    </div>
  );
}
