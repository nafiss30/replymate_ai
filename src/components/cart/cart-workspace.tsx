"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Minus,
  Plus,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
} from "lucide-react";
import { products } from "@/data/mock-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

type CartItem = {
  productId: string;
  name: string;
  emoji: string;
  variant: string;
  price: number;
  quantity: number;
};

const toCartItem = (product: (typeof products)[number]): CartItem => ({
  productId: product.id,
  name: product.name,
  emoji: product.emoji,
  variant: `${product.variants[0].colour} · ${product.variants[0].size}`,
  price: product.price,
  quantity: 1,
});

export function CartWorkspace() {
  const [items, setItems] = useState<CartItem[]>([toCartItem(products[0]), toCartItem(products[4])]);
  const [customer, setCustomer] = useState("Nusrat Jahan");
  const [phone, setPhone] = useState("01700-123456");
  const [paymentLink, setPaymentLink] = useState("");
  const [copied, setCopied] = useState(false);

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * item.quantity, 0), [items]);
  const delivery = items.length ? 80 : 0;
  const total = subtotal + delivery;

  const changeQuantity = (productId: string, direction: 1 | -1) => {
    setPaymentLink("");
    setItems((current) => current
      .map((item) => item.productId === productId ? { ...item, quantity: item.quantity + direction } : item)
      .filter((item) => item.quantity > 0));
  };

  const removeItem = (productId: string) => {
    setPaymentLink("");
    setItems((current) => current.filter((item) => item.productId !== productId));
  };

  const addProduct = (product: (typeof products)[number]) => {
    setPaymentLink("");
    setItems((current) => {
      const existing = current.find((item) => item.productId === product.id);
      return existing
        ? current.map((item) => item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item)
        : [...current, toCartItem(product)];
    });
  };

  const generateLink = () => {
    if (!items.length || !customer.trim() || !phone.trim()) return;
    const checkoutUrl = new URL("/checkout/demo", window.location.origin);
    checkoutUrl.searchParams.set("customer", customer.trim());
    checkoutUrl.searchParams.set("items", String(items.reduce((sum, item) => sum + item.quantity, 0)));
    checkoutUrl.searchParams.set("total", String(total));
    setPaymentLink(checkoutUrl.toString());
    setCopied(false);
  };

  const copyLink = async () => {
    if (!paymentLink) return;
    await navigator.clipboard.writeText(paymentLink);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#FFEDD5] px-5 py-4 sm:px-6">
            <div><h2 className="font-black">Cart items</h2><p className="mt-1 text-xs text-[#78716C]">Adjust the order before creating a payment link.</p></div>
            <Badge tone="cream">{items.reduce((sum, item) => sum + item.quantity, 0)} items</Badge>
          </div>

          {items.length ? (
            <div className="divide-y divide-[#FFEDD5]">
              {items.map((item) => (
                <div key={item.productId} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#FFEDD5] text-3xl">{item.emoji}</div>
                  <div className="min-w-0 flex-1">
                    <p className="font-black">{item.name}</p>
                    <p className="mt-1 text-xs text-[#78716C]">{item.variant}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="flex items-center rounded-xl border border-[#FED7AA] bg-white p-1">
                      <button aria-label={`Decrease ${item.name} quantity`} onClick={() => changeQuantity(item.productId, -1)} className="focus-ring grid h-8 w-8 place-items-center rounded-lg hover:bg-[#FFEDD5]"><Minus size={14} /></button>
                      <span className="w-8 text-center text-sm font-black">{item.quantity}</span>
                      <button aria-label={`Increase ${item.name} quantity`} onClick={() => changeQuantity(item.productId, 1)} className="focus-ring grid h-8 w-8 place-items-center rounded-lg hover:bg-[#FFEDD5]"><Plus size={14} /></button>
                    </div>
                    <p className="w-24 text-right text-sm font-black">{formatCurrency(item.price * item.quantity)}</p>
                    <button aria-label={`Remove ${item.name}`} onClick={() => removeItem(item.productId)} className="focus-ring grid h-9 w-9 place-items-center rounded-xl text-[#C2410C] hover:bg-[#FFEDD5]"><Trash2 size={16} /></button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid min-h-48 place-items-center p-8 text-center">
              <div><ShoppingBag size={28} className="mx-auto text-[#EA580C]" /><h3 className="mt-3 font-black">Your cart is empty</h3><p className="mt-1 text-sm text-[#78716C]">Add a product below to start a new order.</p></div>
            </div>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="mb-4"><h2 className="font-black">Add products</h2><p className="mt-1 text-xs text-[#78716C]">Choose an item from your active catalog.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {products.filter((product) => product.status !== "Out of stock").map((product) => (
              <button key={product.id} onClick={() => addProduct(product)} className="focus-ring flex items-center gap-3 rounded-2xl border border-[#FED7AA] bg-[#FFFDF9] p-3 text-left transition hover:border-[#FDBA74] hover:bg-[#FFF7ED]">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#FFEDD5] text-2xl">{product.emoji}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black">{product.name}</span><span className="mt-1 block text-xs text-[#78716C]">{formatCurrency(product.price)}</span></span>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#171717] text-white"><Plus size={15} /></span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#171717] text-[#FDBA74]"><Sparkles size={18} /></span>
            <div><h2 className="font-black">AI payment link</h2><p className="mt-0.5 text-xs text-[#78716C]">Secure customer checkout</p></div>
          </div>

          <div className="mt-5 space-y-4">
            <div><Label htmlFor="cart-customer">Customer name</Label><Input id="cart-customer" value={customer} onChange={(event) => { setCustomer(event.target.value); setPaymentLink(""); }} /></div>
            <div><Label htmlFor="cart-phone">Phone number</Label><Input id="cart-phone" type="tel" value={phone} onChange={(event) => { setPhone(event.target.value); setPaymentLink(""); }} /></div>
          </div>

          <div className="my-5 space-y-3 border-y border-[#FFEDD5] py-5 text-sm">
            <div className="flex justify-between text-[#57534E]"><span>Subtotal</span><span className="font-semibold">{formatCurrency(subtotal)}</span></div>
            <div className="flex justify-between text-[#57534E]"><span>Delivery</span><span className="font-semibold">{formatCurrency(delivery)}</span></div>
            <div className="flex justify-between text-base font-black"><span>Total</span><span>{formatCurrency(total)}</span></div>
          </div>

          <Button className="w-full" size="lg" onClick={generateLink} disabled={!items.length || !customer.trim() || !phone.trim()}>
            <Sparkles size={17} /> Generate payment link
          </Button>

          {paymentLink ? (
            <div className="mt-4 rounded-2xl border border-[#FDBA74] bg-[#FFEDD5]/70 p-4">
              <div className="flex items-center gap-2 text-sm font-black text-[#9A3412]"><Link2 size={15} />Link ready to share</div>
              <p className="mt-2 break-all rounded-lg bg-white px-3 py-2 font-mono text-[11px] text-[#57534E]">{paymentLink}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button size="sm" variant="secondary" onClick={copyLink}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy link"}</Button>
                <a href={paymentLink} target="_blank" rel="noreferrer" className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-[#171717] px-3 text-sm font-semibold text-white transition hover:bg-[#292524]">Open checkout <ExternalLink size={14} /></a>
              </div>
              <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#9A3412]"><Send size={14} className="mt-0.5 shrink-0" />Send this link to the customer. Payment happens on the checkout page, not in the owner dashboard.</p>
            </div>
          ) : null}
        </Card>

        <Card className="border-[#171717] bg-[#171717] p-5 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#FDBA74]">How it works</p>
          <ol className="mt-4 space-y-3 text-sm text-[#D6D3D1]">
            {["Build the customer cart", "Let AI create the checkout link", "Share the link and track the order"].map((step, index) => (
              <li key={step} className="flex items-center gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-black text-white">{index + 1}</span>{step}</li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}
