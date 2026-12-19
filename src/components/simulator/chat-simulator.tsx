"use client";

import Link from "next/link";
import Image from "next/image";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot, CheckCircle2, ClipboardList, ImagePlus, Inbox, PackageCheck, RotateCcw,
  Send, ShieldAlert, Sparkles, TriangleAlert, User, X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import {
  computeOrderTotals, extractDraftOrderFromChat, orderZones, paymentMethods,
  type OrderPaymentMethod, type OrderZone,
} from "@/lib/orders";
import { toInboxConversation, type TranscriptMessage } from "@/lib/support/conversation";
import { intentLabels, type SupportReplyResult } from "@/lib/support/types";
import type { Order, Product } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/field";
import { cn, formatCurrency } from "@/lib/utils";

type SimulatorMessage =
  | { id: string; sender: "customer"; body: string; at: Date; imageUrl?: string; imageName?: string }
  | { id: string; sender: "ai"; body: string; at: Date; meta: string }
  | { id: string; sender: "system"; body: string; tone: "held" | "error"; inboxId?: string };

const greeting: SimulatorMessage = { id: "greeting", sender: "ai", body: "Assalamu alaikum! Thread & Tone-এ স্বাগতম। কীভাবে সাহায্য করতে পারি?", at: new Date(0), meta: "Greeting" };
const languageLabels = { bn: "Bangla", en: "English", mixed: "Bangla-English" } as const;
const newSessionId = () => `sim-${crypto.randomUUID().slice(0, 8)}`;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface DraftFormState {
  productId: string;
  size: string;
  colour: string;
  quantity: number;
  customer: string;
  phone: string;
  address: string;
  zone: OrderZone;
  paymentMethod: OrderPaymentMethod;
}

export function ChatSimulator() {
  const [messages, setMessages] = useState<SimulatorMessage[]>([greeting]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [last, setLast] = useState<SupportReplyResult | null>(null);
  const [sessionId, setSessionId] = useState(newSessionId);
  const [attachment, setAttachment] = useState<{ name: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; dataUrl: string } | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftForm, setDraftForm] = useState<DraftFormState | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api.products.list().then(list => active && setCatalog(list)).catch(() => {});
    return () => { active = false; };
  }, []);

  const customerTexts = useMemo(
    () => messages.filter(message => message.sender === "customer").map(message => message.body),
    [messages],
  );

  const extracted = useMemo(
    () => extractDraftOrderFromChat(customerTexts, catalog, last?.analysis),
    [customerTexts, catalog, last],
  );

  const attachImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      setMessages(current => [...current, { id: crypto.randomUUID(), sender: "system", tone: "error", body: "Choose a JPG, PNG, or WebP image up to 2 MB." }]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAttachment({ name: file.name, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp", dataUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };

  // Keep the newest message (or the typing indicator) in view inside the scrollable list.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const value = input.trim();
    if ((!value && !attachment) || typing) return;
    const requestMessage = value || "Which catalog product is this? Please share its price and availability.";
    const customerMessage: SimulatorMessage = { id: crypto.randomUUID(), sender: "customer", body: value || "Product image", at: new Date(), imageUrl: attachment?.dataUrl, imageName: attachment?.name };
    // Only what the customer actually saw counts as history: their messages and auto-sent replies, not held drafts.
    const transcript: TranscriptMessage[] = [...messages, customerMessage].flatMap(message =>
      message.sender === "system" || message.id === greeting.id ? [] : [{ id: message.id, sender: message.sender === "ai" ? "shop" as const : "customer" as const, body: message.body, at: message.at }]);
    setMessages(current => [...current, customerMessage]);
    setInput("");
    const sentAttachment = attachment;
    setAttachment(null);
    setCreatedOrder(null);
    setTyping(true);
    try {
      const result = await api.support.reply({
        message: requestMessage,
        history: transcript.slice(0, -1).slice(-6).map(({ sender, body }) => ({ sender, body })),
        image: sentAttachment ? { name: sentAttachment.name, mimeType: sentAttachment.mimeType, data: sentAttachment.dataUrl.split(",", 2)[1] } : undefined,
      });
      setLast(result);
      const meta = `${intentLabels[result.analysis.intent]} · ${Math.round(result.analysis.confidence * 100)}% confidence`;
      if (result.decision === "auto_reply") {
        setMessages(current => [...current, { id: crypto.randomUUID(), sender: "ai", body: result.reply, at: new Date(), meta: `${meta} · Auto-sent` }]);
      } else {
        await api.conversations.upsert(toInboxConversation({ id: sessionId, customer: { name: extracted.customer || "Simulator customer", initials: (extracted.customer || "SC").slice(0, 2).toUpperCase(), phone: extracted.phone || undefined }, transcript, result }));
        setMessages(current => [...current, { id: crypto.randomUUID(), sender: "system", tone: "held", inboxId: sessionId, body: `${meta}. Draft held for owner approval: ${result.reasons[0] ?? "needs review"}.` }]);
      }
    } catch (error) {
      setMessages(current => [...current, { id: crypto.randomUUID(), sender: "system", tone: "error", body: error instanceof ApiError ? error.message : "Couldn't reach the reply service. Please try again." }]);
    } finally {
      setTyping(false);
    }
  };

  const openDraftEditor = () => {
    const product = extracted.product ?? catalog[0];
    if (!product) return;
    setOrderError("");
    setDraftForm({
      productId: product.id,
      size: extracted.size || product.sizes[0] || "M",
      colour: extracted.colour || product.colours[0] || "Black",
      quantity: extracted.quantity ?? 1,
      customer: extracted.customer || "",
      phone: extracted.phone || "",
      address: extracted.address || "",
      zone: extracted.zone,
      paymentMethod: extracted.paymentMethod ?? "Cash on Delivery",
    });
    setDraftOpen(true);
  };

  const selectedProduct = useMemo(
    () => catalog.find(item => item.id === draftForm?.productId) ?? extracted.product ?? catalog[0] ?? null,
    [catalog, draftForm, extracted.product],
  );

  const previewTotals = useMemo(() => {
    if (!selectedProduct || !draftForm) return null;
    return computeOrderTotals(
      [{ product: selectedProduct.name, size: draftForm.size, colour: draftForm.colour, quantity: draftForm.quantity, price: selectedProduct.price }],
      draftForm.zone,
    );
  }, [selectedProduct, draftForm]);

  const submitDraftOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (!draftForm || !selectedProduct || creatingOrder) return;
    setOrderError("");
    setCreatingOrder(true);
    try {
      const order = await api.orders.create({
        customer: draftForm.customer,
        phone: draftForm.phone,
        address: draftForm.address,
        zone: draftForm.zone,
        paymentMethod: draftForm.paymentMethod,
        status: "Pending",
        conversationId: sessionId,
        items: [{
          product: selectedProduct.name,
          size: draftForm.size,
          colour: draftForm.colour,
          quantity: Number(draftForm.quantity) || 1,
          price: selectedProduct.price,
        }],
      });
      setCreatedOrder(order);
      setDraftOpen(false);
      setMessages(current => [
        ...current,
        {
          id: crypto.randomUUID(),
          sender: "ai",
          body: `Draft order ${order.id} created for ${order.customer} (${order.items[0].quantity} × ${order.items[0].product}, ${order.items[0].colour}/${order.items[0].size}). Total: ${formatCurrency(order.total)} (${order.paymentMethod}).`,
          at: new Date(),
          meta: "Order created · Pending confirmation",
        },
      ]);
    } catch (error) {
      setOrderError(error instanceof ApiError ? error.message : "Could not create draft order. Check customer details.");
    } finally {
      setCreatingOrder(false);
    }
  };

  const reset = () => {
    setMessages([greeting]);
    setInput("");
    setAttachment(null);
    setLast(null);
    setDraftOpen(false);
    setDraftForm(null);
    setOrderError("");
    setCreatedOrder(null);
    setSessionId(newSessionId());
  };

  const progressSteps = [
    {
      label: "Product & variant",
      done: extracted.steps.productAndVariant,
      detail: extracted.product ? `${extracted.product.name} · ${extracted.colour} / ${extracted.size}` : "Waiting for customer",
    },
    {
      label: "Quantity",
      done: extracted.steps.quantity,
      detail: extracted.quantity ? `${extracted.quantity} ${extracted.quantity > 1 ? "pieces" : "piece"}` : "Waiting for customer",
    },
    {
      label: "Customer details",
      done: extracted.steps.customerDetails,
      detail: [extracted.customer, extracted.phone].filter(Boolean).join(" · ") || "Waiting for customer",
    },
    {
      label: "Delivery address",
      done: extracted.steps.deliveryAddress,
      detail: extracted.address ? `${extracted.address} (${extracted.zone})` : "Waiting for customer",
    },
    {
      label: "Payment choice",
      done: extracted.steps.paymentChoice,
      detail: extracted.paymentMethod ?? "Waiting for customer",
    },
  ];

  return (
    <div className="grid gap-5 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,.65fr)]">
      {/* xl: fills the grid row (the rest of the viewport). Smaller screens: one full screen below the top bar (h-16/h-20 + main padding). Only the message list scrolls. */}
      <Card className="flex h-[calc(100dvh-6rem)] min-h-[26rem] flex-col overflow-hidden sm:h-[calc(100dvh-7rem)] lg:h-[calc(100dvh-9rem)] xl:h-full xl:min-h-0">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#FFEDD5] bg-white p-4 sm:px-6"><div className="relative grid h-11 w-11 place-items-center rounded-full bg-[#171717] text-white"><Sparkles size={19} /><span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#F97316]" /></div><div className="flex-1"><h2 className="font-black">Thread &amp; Tone</h2><p className="text-xs text-[#78716C]">Replies only from catalog and policy facts · Simulator</p></div><Badge tone="orange">{last?.engine === "rules" ? "Keyword fallback" : "AI active"}</Badge></div>
        <div ref={listRef} aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-[#FFFDF9] p-4 sm:p-6">{messages.map(message => message.sender === "system"
          ? <div key={message.id} role="status" className={cn("mx-auto flex max-w-[90%] items-start gap-2 rounded-xl border px-4 py-3 text-xs leading-5", message.tone === "held" ? "border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]" : "border-[#FECACA] bg-white text-[#B91C1C]")}>{message.tone === "held" ? <ShieldAlert size={15} className="mt-0.5 shrink-0" /> : <TriangleAlert size={15} className="mt-0.5 shrink-0" />}<p>{message.body}{message.inboxId ? <> <Link href={`/inbox/${message.inboxId}`} className="font-bold underline">Open in inbox</Link></> : null}</p></div>
          : <div key={message.id} className={cn("flex gap-2", message.sender === "customer" ? "justify-end" : "justify-start")}>
          {message.sender === "ai" ? <div className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F97316] text-white"><Bot size={14} /></div> : null}
          <div className={cn("max-w-[82%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[72%]", message.sender === "customer" ? "rounded-tr-sm bg-[#171717] text-white" : "rounded-tl-sm border border-[#FED7AA] bg-white")}>{message.sender === "customer" && message.imageUrl ? <Image unoptimized src={message.imageUrl} alt={message.imageName || "Customer product"} width={320} height={224} className="mb-2 max-h-56 w-full rounded-xl object-cover" /> : null}<p>{message.body}</p>{message.sender === "ai" ? <p className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-[#C2410C]"><Sparkles size={11} />{message.meta}</p> : null}</div>
          {message.sender === "customer" ? <div className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#FFEDD5] text-[#C2410C]"><User size={14} /></div> : null}
        </div>)}{typing ? <div className="flex items-center gap-2 text-xs text-[#78716C]"><div className="grid h-7 w-7 place-items-center rounded-lg bg-[#F97316] text-white"><Bot size={14} /></div><span className="rounded-xl border border-[#FED7AA] bg-white px-3 py-2">Checking catalog and drafting a reply…</span></div> : null}</div>
        <form onSubmit={send} className="shrink-0 border-t border-[#FFEDD5] bg-white p-4">
          {attachment ? <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-2"><Image unoptimized src={attachment.dataUrl} alt="Selected product" width={56} height={56} className="h-14 w-14 rounded-lg object-cover" /><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{attachment.name}</p><p className="text-[10px] text-[#78716C]">Ready to send</p></div><button type="button" aria-label="Remove image" onClick={() => setAttachment(null)} className="rounded-lg p-2 text-[#9A3412] hover:bg-[#FFEDD5]"><X size={16} /></button></div> : null}
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={attachImage} />
          <div className="flex gap-2"><Button type="button" variant="secondary" aria-label="Attach product image" onClick={() => fileInputRef.current?.click()} disabled={typing}><ImagePlus size={17} /></Button><Input aria-label="Customer message" value={input} maxLength={1000} onChange={event => setInput(event.target.value)} placeholder="Type a message or attach a product photo…" /><Button type="submit" aria-label="Send message" disabled={typing || (!input.trim() && !attachment)}><Send size={17} /><span className="hidden sm:inline">Send</span></Button></div>
          <div className="mt-2 flex flex-wrap gap-2">{["Hoodie-এর দাম কত?", "Black hoodie L আছে?", "Return policy কী?"].map(sample => <button type="button" key={sample} onClick={() => setInput(sample)} className="rounded-full bg-[#FFF7ED] px-3 py-1 text-[11px] font-semibold text-[#9A3412] hover:bg-[#FFEDD5]">{sample}</button>)}</div>
        </form>
      </Card>
      <div className="flex flex-col gap-5 xl:min-h-0 xl:overflow-y-auto">
        <Card className="shrink-0 p-5"><div className="flex items-center gap-2"><Sparkles size={18} className="text-[#EA580C]" /><h3 className="font-black">Last analysis</h3></div>{last ? <div className="mt-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">{[["Intent", intentLabels[last.analysis.intent] + (last.analysis.alsoAsks.length ? ` + ${last.analysis.alsoAsks.map(intent => intentLabels[intent]).join(", ")}` : "")], ["Language", languageLabels[last.analysis.language]], ["Product", last.analysis.product ?? "—"], ["Size / colour", [last.analysis.size, last.analysis.colour].filter(Boolean).join(" / ") || "—"], ["Confidence", `${Math.round(last.analysis.confidence * 100)}%`], ["Engine", last.engine === "llm" ? "LLM" : "Keyword fallback"]].map(([label, value]) => <div key={label} className="rounded-xl bg-[#FFF7ED] p-2.5"><p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">{label}</p><p className="mt-0.5 font-bold leading-4">{value}</p></div>)}</div>
          <div className={cn("flex items-center gap-2 rounded-xl px-3 py-2 font-bold", last.decision === "auto_reply" ? "bg-[#FFEDD5] text-[#9A3412]" : "bg-[#171717] text-white")}>{last.decision === "auto_reply" ? <><CheckCircle2 size={14} />Auto-replied</> : <><Inbox size={14} />Sent to approval inbox</>}</div>
          {last.reasons.length ? <ul className="list-disc space-y-1 pl-4 text-[#57534E]">{last.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul> : null}
          <div><p className="mb-1.5 font-bold text-[#57534E]">Facts used ({last.facts.length})</p>{last.facts.length ? <ul className="max-h-48 space-y-1.5 overflow-y-auto">{last.facts.map(fact => <li key={fact.id} className="rounded-lg border border-[#FFEDD5] bg-white p-2 leading-4 text-[#57534E]">{fact.text}</li>)}</ul> : <p className="text-[#78716C]">No matching catalog or policy facts.</p>}</div>
          {last.decision === "needs_approval" ? <p className="rounded-xl bg-[#FFF7ED] p-2.5 leading-5 text-[#57534E]"><b>Held draft:</b> {last.reply}</p> : null}
        </div> : <p className="mt-3 text-xs leading-5 text-[#78716C]">Send a message to see the detected intent, extracted product details, matched facts, and routing decision.</p>}</Card>

        <Card className="shrink-0 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2"><ClipboardList size={18} className="text-[#EA580C]" /><h3 className="font-black">Draft order progress</h3></div>
            <Badge tone={extracted.readyCount === 5 ? "orange" : "cream"}>{extracted.readyCount}/5</Badge>
          </div>
          <div className="mt-4 space-y-3">
            {progressSteps.map((step, index) => (
              <div key={step.label} className="flex items-start gap-3">
                <div className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black", step.done ? "bg-[#F97316] text-white" : "bg-[#FFEDD5] text-[#C2410C]")}>
                  {step.done ? <CheckCircle2 size={14} /> : index + 1}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-5">{step.label}</p>
                  <p className={cn("truncate text-[11px]", step.done ? "font-semibold text-[#9A3412]" : "text-[#78716C]")}>{step.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {createdOrder ? (
            <div role="status" className="mt-4 rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-3 text-xs">
              <p className="flex items-center gap-1.5 font-black text-[#9A3412]"><PackageCheck size={15} />Order {createdOrder.id} saved!</p>
              <p className="mt-1 text-[#57534E]">{createdOrder.customer} · {formatCurrency(createdOrder.total)} · {createdOrder.status}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Link href={`/orders/${createdOrder.id}`} className="rounded-lg bg-[#171717] px-2.5 py-1.5 font-bold text-white hover:bg-[#292524]">View order</Link>
                <Link href={`/track?order=${encodeURIComponent(createdOrder.id)}`} className="rounded-lg border border-[#FED7AA] bg-white px-2.5 py-1.5 font-bold text-[#C2410C] hover:bg-[#FFEDD5]">Track status</Link>
              </div>
            </div>
          ) : null}

          {draftOpen && draftForm ? (
            <form onSubmit={submitDraftOrder} className="mt-4 space-y-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-black text-[#171717]">Review &amp; confirm draft order</p>
                <button type="button" aria-label="Close draft order form" onClick={() => setDraftOpen(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FFEDD5]"><X size={14} /></button>
              </div>
              {orderError ? <p className="rounded-lg bg-white px-2.5 py-2 font-semibold text-[#B91C1C]">{orderError}</p> : null}
              <div>
                <Label htmlFor="sim-order-product">Product</Label>
                <Select id="sim-order-product" value={draftForm.productId} onChange={event => {
                  const next = catalog.find(item => item.id === event.target.value);
                  setDraftForm(current => current ? {
                    ...current,
                    productId: event.target.value,
                    size: next?.sizes[0] || current.size,
                    colour: next?.colours[0] || current.colour,
                  } : current);
                }}>
                  {catalog.map(item => <option key={item.id} value={item.id}>{item.name} ({formatCurrency(item.price)})</option>)}
                </Select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label htmlFor="sim-order-colour">Colour</Label>
                  <Input id="sim-order-colour" value={draftForm.colour} onChange={event => setDraftForm(current => current ? { ...current, colour: event.target.value } : current)} required />
                </div>
                <div>
                  <Label htmlFor="sim-order-size">Size</Label>
                  <Input id="sim-order-size" value={draftForm.size} onChange={event => setDraftForm(current => current ? { ...current, size: event.target.value } : current)} required />
                </div>
                <div>
                  <Label htmlFor="sim-order-qty">Qty</Label>
                  <Input id="sim-order-qty" type="number" min={1} max={99} value={draftForm.quantity} onChange={event => setDraftForm(current => current ? { ...current, quantity: Math.max(1, Number(event.target.value) || 1) } : current)} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="sim-order-name">Customer name</Label>
                  <Input id="sim-order-name" placeholder="e.g. Farhan Ahmed" value={draftForm.customer} onChange={event => setDraftForm(current => current ? { ...current, customer: event.target.value } : current)} required />
                </div>
                <div>
                  <Label htmlFor="sim-order-phone">Phone</Label>
                  <Input id="sim-order-phone" placeholder="017XX-XXXXXX" value={draftForm.phone} onChange={event => setDraftForm(current => current ? { ...current, phone: event.target.value } : current)} required />
                </div>
              </div>
              <div>
                <Label htmlFor="sim-order-address">Delivery address</Label>
                <Input id="sim-order-address" placeholder="House, road, area, city" value={draftForm.address} onChange={event => setDraftForm(current => current ? { ...current, address: event.target.value } : current)} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="sim-order-zone">Delivery zone</Label>
                  <Select id="sim-order-zone" value={draftForm.zone} onChange={event => setDraftForm(current => current ? { ...current, zone: event.target.value as OrderZone } : current)}>
                    {orderZones.map(item => <option key={item} value={item}>{item}</option>)}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="sim-order-payment">Payment</Label>
                  <Select id="sim-order-payment" value={draftForm.paymentMethod} onChange={event => setDraftForm(current => current ? { ...current, paymentMethod: event.target.value as OrderPaymentMethod } : current)}>
                    {paymentMethods.map(item => <option key={item} value={item}>{item}</option>)}
                  </Select>
                </div>
              </div>
              {previewTotals ? (
                <div className="rounded-lg bg-white px-3 py-2 text-[11px] text-[#57534E]">
                  <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(previewTotals.subtotal)}</span></div>
                  <div className="flex justify-between"><span>Delivery ({draftForm.zone})</span><span>{formatCurrency(previewTotals.deliveryCharge)}</span></div>
                  <div className="mt-1 flex justify-between border-t border-[#FFEDD5] pt-1 font-black text-[#171717]"><span>Total</span><span>{formatCurrency(previewTotals.total)}</span></div>
                </div>
              ) : null}
              <Button type="submit" className="w-full" disabled={creatingOrder}>
                {creatingOrder ? "Saving order…" : "Confirm & save order"}
              </Button>
            </form>
          ) : (
            <Button
              type="button"
              variant={extracted.readyCount >= 3 ? "primary" : "secondary"}
              className="mt-5 w-full"
              disabled={!catalog.length}
              onClick={openDraftEditor}
            >
              Create draft order
            </Button>
          )}
        </Card>

        <Card className="shrink-0 p-5"><h3 className="font-black">Try realistic questions</h3><div className="mt-3 space-y-2">{["Black hoodie L 2ta nibo. Name: Farhan, 01712-345678, Dhanmondi 8A Dhaka, COD", "Comilla delivery charge কত?", "Do you have the Breeze shirt in olive XL?", "ভাই RM-2038 orderটা কবে পাব?", "bKash trx id কোথায় দিব?", "তিন দিন হয়ে গেল order পাইনি!"].map(text => <button key={text} onClick={() => setInput(text)} className="focus-ring w-full rounded-xl border border-[#FED7AA] bg-white p-3 text-left text-xs font-semibold leading-5 hover:bg-[#FFF7ED]">{text}</button>)}</div></Card>
        <Button variant="ghost" className="w-full shrink-0" onClick={reset}><RotateCcw size={16} />Reset simulator</Button>
      </div>
    </div>
  );
}
