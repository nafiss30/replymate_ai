"use client";

import Link from "next/link";
import Image from "next/image";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, ClipboardList, ImagePlus, Inbox, RotateCcw, Send, ShieldAlert, Sparkles, TriangleAlert, User, X } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import { intentLabels, MAX_IMAGE_BYTES, type SupportReplyResult } from "@/lib/support/types";
import type { Conversation } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";

type SimulatorMessage =
  | { id: string; sender: "customer"; body: string; at: Date; imageUrl?: string; imageName?: string }
  | { id: string; sender: "ai"; body: string; at: Date; meta: string }
  | { id: string; sender: "system"; body: string; tone: "held" | "error"; inboxId?: string };

const STORAGE_KEY = "replymate.simulator.conversationId";

const greeting: SimulatorMessage = {
  id: "greeting",
  sender: "ai",
  body: "Assalamu alaikum! Thread & Tone-এ স্বাগতম। কীভাবে সাহায্য করতে পারি?",
  at: new Date(0),
  meta: "Greeting",
};

const languageLabels = { bn: "Bangla", en: "English", mixed: "Bangla-English" } as const;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

function messagesFromConversation(conversation: Conversation): SimulatorMessage[] {
  const items: SimulatorMessage[] = [greeting];
  for (const msg of conversation.messages) {
    if (msg.sender === "customer") {
      items.push({ id: msg.id, sender: "customer", body: msg.body, at: new Date(msg.createdAt ?? Date.now()) });
    } else {
      const engineLabel = msg.engine === "llm" ? "LLM" : msg.engine === "rules" ? "Keyword fallback" : "Owner";
      const confidenceLabel = msg.confidence !== undefined ? ` · ${msg.confidence}% confidence` : "";
      const roleLabel = msg.sender === "shop" ? "Owner reply" : `${engineLabel}${confidenceLabel} · Auto-sent`;
      items.push({ id: msg.id, sender: "ai", body: msg.body, at: new Date(msg.createdAt ?? Date.now()), meta: roleLabel });
    }
  }
  const pendingApproval = conversation.approvals?.find(item => item.decision === "pending");
  if (pendingApproval) {
    items.push({
      id: `held-${pendingApproval.id}`,
      sender: "system",
      tone: "held",
      inboxId: conversation.id,
      body: `${pendingApproval.intent ?? conversation.intent} · ${pendingApproval.confidence ?? conversation.confidence}% confidence. Draft held for owner approval: ${pendingApproval.reasons[0] ?? "needs review"}.`,
    });
  }
  return items;
}

export function ChatSimulator() {
  const [messages, setMessages] = useState<SimulatorMessage[]>([greeting]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [last, setLast] = useState<SupportReplyResult | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<"supabase" | "mock-fallback">("supabase");
  const [attachment, setAttachment] = useState<{ name: string; mimeType: (typeof ACCEPTED_IMAGE_TYPES)[number]; dataUrl: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const attachImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      setMessages(current => [...current, { id: crypto.randomUUID(), sender: "system", tone: "error", body: "Choose a JPG, PNG, or WebP image up to 2 MB." }]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAttachment({ name: file.name, mimeType: file.type as (typeof ACCEPTED_IMAGE_TYPES)[number], dataUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };

  // Reload the persisted simulator conversation on page refresh so messages and approvals remain visible.
  useEffect(() => {
    let active = true;
    const savedId = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (!savedId) {
      setRestoring(false);
      return;
    }
    api.conversations
      .get(savedId)
      .then(conv => {
        if (!active) return;
        setConversationId(conv.id);
        setMessages(messagesFromConversation(conv));
      })
      .catch(() => {
        if (!active) return;
        window.localStorage.removeItem(STORAGE_KEY);
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => { active = false; };
  }, []);

  // Keep the newest message (or the typing indicator) in view inside the scrollable list.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const value = input.trim();
    if ((!value && !attachment) || typing) return;
    const clientRequestId = crypto.randomUUID();
    const optimisticId = `temp-${clientRequestId}`;
    const requestMessage = value || "Which catalog product is this? Please share its price and availability.";
    const customerMessage: SimulatorMessage = { id: optimisticId, sender: "customer", body: value || "Product image", at: new Date(), imageUrl: attachment?.dataUrl, imageName: attachment?.name };
    setMessages(current => [...current, customerMessage]);
    setInput("");
    const sentAttachment = attachment;
    setAttachment(null);
    setTyping(true);
    try {
      const result = await api.support.reply({
        message: requestMessage,
        image: sentAttachment ? { name: sentAttachment.name, mimeType: sentAttachment.mimeType, data: sentAttachment.dataUrl.split(",", 2)[1] ?? "" } : undefined,
        conversationId: conversationId ?? undefined,
        persist: true,
        channel: "Simulator",
        customerName: "Simulator customer",
        clientRequestId,
      });
      setLast(result);
      if (result.dataSource) setDataSource(result.dataSource);
      if (result.conversationId) {
        setConversationId(result.conversationId);
        window.localStorage.setItem(STORAGE_KEY, result.conversationId);
      }
      const engineLabel = result.engine === "llm" ? "LLM" : "Keyword fallback";
      const meta = `${intentLabels[result.analysis.intent]} · ${Math.round(result.analysis.confidence * 100)}% confidence · ${engineLabel}`;
      if (result.decision === "auto_reply") {
        setMessages(current => [
          ...current,
          { id: result.aiMessageId ?? crypto.randomUUID(), sender: "ai", body: result.reply, at: new Date(), meta: `${meta} · Auto-sent` },
        ]);
      } else {
        setMessages(current => [
          ...current,
          {
            id: result.approvalId ?? crypto.randomUUID(),
            sender: "system",
            tone: "held",
            inboxId: result.conversationId,
            body: `${meta}. Draft held for owner approval: ${result.reasons[0] ?? "needs review"}.`,
          },
        ]);
      }
    } catch (error) {
      setMessages(current => [
        ...current,
        {
          id: crypto.randomUUID(),
          sender: "system",
          tone: "error",
          body: error instanceof ApiError ? error.message : "Couldn't reach the reply service. Please try again.",
        },
      ]);
    } finally {
      setTyping(false);
    }
  };

  const reset = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setConversationId(null);
    setMessages([greeting]);
    setInput("");
    setAttachment(null);
    setLast(null);
  };

  return (
    <div className="grid gap-5 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,.6fr)]">
      <Card className="flex h-[calc(100dvh-6rem)] min-h-[26rem] flex-col overflow-hidden sm:h-[calc(100dvh-7rem)] lg:h-[calc(100dvh-9rem)] xl:h-full xl:min-h-0">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#FFEDD5] bg-white p-4 sm:px-6">
          <div className="relative grid h-11 w-11 place-items-center rounded-full bg-[#171717] text-white">
            <Sparkles size={19} />
            <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#F97316]" />
          </div>
          <div className="flex-1">
            <h2 className="font-black">Thread &amp; Tone</h2>
            <p className="text-xs text-[#78716C]">
              {dataSource === "mock-fallback"
                ? "Mock fallback active · Supabase credentials missing"
                : "Replies grounded in live Supabase catalog & policy facts"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {conversationId ? (
              <Link href={`/inbox/${conversationId}`} className="text-xs font-bold text-[#C2410C] underline hover:text-[#9A3412]">
                View in Inbox
              </Link>
            ) : null}
            <Badge tone="orange">{last?.engine === "rules" ? "Keyword fallback" : "AI active"}</Badge>
          </div>
        </div>
        <div ref={listRef} aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-[#FFFDF9] p-4 sm:p-6">
          {restoring ? (
            <div className="h-24 animate-pulse rounded-2xl bg-[#FFEDD5]" />
          ) : (
            messages.map(message =>
              message.sender === "system" ? (
                <div
                  key={message.id}
                  role="status"
                  className={cn(
                    "mx-auto flex max-w-[90%] items-start gap-2 rounded-xl border px-4 py-3 text-xs leading-5",
                    message.tone === "held" ? "border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]" : "border-[#FECACA] bg-white text-[#B91C1C]",
                  )}
                >
                  {message.tone === "held" ? <ShieldAlert size={15} className="mt-0.5 shrink-0" /> : <TriangleAlert size={15} className="mt-0.5 shrink-0" />}
                  <p>
                    {message.body}
                    {message.inboxId ? (
                      <>
                        {" "}
                        <Link href={`/inbox/${message.inboxId}`} className="font-bold underline">
                          Open in inbox
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
              ) : (
                <div key={message.id} className={cn("flex gap-2", message.sender === "customer" ? "justify-end" : "justify-start")}>
                  {message.sender === "ai" ? (
                    <div className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F97316] text-white">
                      <Bot size={14} />
                    </div>
                  ) : null}
                  <div
                    className={cn(
                      "max-w-[82%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[72%]",
                      message.sender === "customer" ? "rounded-tr-sm bg-[#171717] text-white" : "rounded-tl-sm border border-[#FED7AA] bg-white",
                    )}
                  >
                    {message.sender === "customer" && message.imageUrl ? (
                      <Image unoptimized src={message.imageUrl} alt={message.imageName || "Customer product"} width={320} height={224} className="mb-2 h-auto max-h-56 w-full rounded-xl object-cover" />
                    ) : null}
                    <p>{message.body}</p>
                    {message.sender === "ai" ? (
                      <p className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-[#C2410C]">
                        <Sparkles size={11} />
                        {message.meta}
                      </p>
                    ) : null}
                  </div>
                  {message.sender === "customer" ? (
                    <div className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#FFEDD5] text-[#C2410C]">
                      <User size={14} />
                    </div>
                  ) : null}
                </div>
              ),
            )
          )}
          {typing ? (
            <div className="flex items-center gap-2 text-xs text-[#78716C]">
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-[#F97316] text-white">
                <Bot size={14} />
              </div>
              <span className="rounded-xl border border-[#FED7AA] bg-white px-3 py-2">Checking Supabase catalog and drafting a reply…</span>
            </div>
          ) : null}
        </div>
        <form onSubmit={send} className="shrink-0 border-t border-[#FFEDD5] bg-white p-4">
          {attachment ? (
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-2">
              <Image unoptimized src={attachment.dataUrl} alt="Selected product" width={56} height={56} className="h-14 w-14 rounded-lg object-cover" />
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{attachment.name}</p><p className="text-[10px] text-[#78716C]">Ready to send</p></div>
              <button type="button" aria-label="Remove image" onClick={() => setAttachment(null)} className="rounded-lg p-2 text-[#9A3412] hover:bg-[#FFEDD5]"><X size={16} /></button>
            </div>
          ) : null}
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={attachImage} />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" aria-label="Attach product image" onClick={() => fileInputRef.current?.click()} disabled={typing}><ImagePlus size={17} /></Button>
            <Input
              aria-label="Customer message"
              value={input}
              maxLength={1000}
              onChange={event => setInput(event.target.value)}
              placeholder="Type a message or attach a product photo…"
            />
            <Button type="submit" aria-label="Send message" disabled={typing || (!input.trim() && !attachment)}>
              <Send size={17} />
              <span className="hidden sm:inline">Send</span>
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {["black hoodie er dam koto?", "Black hoodie কি L size-এ আছে?", "Return policy কী?"].map(sample => (
              <button
                type="button"
                key={sample}
                onClick={() => setInput(sample)}
                className="rounded-full bg-[#FFF7ED] px-3 py-1 text-[11px] font-semibold text-[#9A3412] hover:bg-[#FFEDD5]"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>
      </Card>
      <div className="flex flex-col gap-5 xl:min-h-0 xl:overflow-y-auto">
        <Card className="shrink-0 p-5 xl:flex-1">
          <div className="flex items-center gap-2">
            <Sparkles size={18} className="text-[#EA580C]" />
            <h3 className="font-black">Last analysis</h3>
          </div>
          {last ? (
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ["Intent", intentLabels[last.analysis.intent] + (last.analysis.alsoAsks.length ? ` + ${last.analysis.alsoAsks.map(intent => intentLabels[intent]).join(", ")}` : "")],
                  ["Language", languageLabels[last.analysis.language]],
                  ["Product", last.analysis.product ?? "—"],
                  ["Size / colour", [last.analysis.size, last.analysis.colour].filter(Boolean).join(" / ") || "—"],
                  ["Confidence", `${Math.round(last.analysis.confidence * 100)}%`],
                  ["Engine", last.engine === "llm" ? "LLM" : "Keyword fallback"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-[#FFF7ED] p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">{label}</p>
                    <p className="mt-0.5 font-bold leading-4">{value}</p>
                  </div>
                ))}
              </div>
              <div
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2 font-bold",
                  last.decision === "auto_reply" ? "bg-[#FFEDD5] text-[#9A3412]" : "bg-[#171717] text-white",
                )}
              >
                {last.decision === "auto_reply" ? (
                  <>
                    <CheckCircle2 size={14} />
                    Auto-replied &amp; saved
                  </>
                ) : (
                  <>
                    <Inbox size={14} />
                    Sent to approval inbox
                  </>
                )}
              </div>
              {last.reasons.length ? (
                <ul className="list-disc space-y-1 pl-4 text-[#57534E]">
                  {last.reasons.map(reason => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              ) : null}
              <div>
                <p className="mb-1.5 font-bold text-[#57534E]">Facts used ({last.facts.length})</p>
                {last.facts.length ? (
                  <ul className="max-h-48 space-y-1.5 overflow-y-auto">
                    {last.facts.map(fact => (
                      <li key={fact.id} className="rounded-lg border border-[#FFEDD5] bg-white p-2 leading-4 text-[#57534E]">
                        {fact.text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#78716C]">No matching catalog or policy facts.</p>
                )}
              </div>
              {last.decision === "needs_approval" ? (
                <p className="rounded-xl bg-[#FFF7ED] p-2.5 leading-5 text-[#57534E]">
                  <b>Held draft:</b> {last.reply}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-xs leading-5 text-[#78716C]">
              Send a message to see the detected intent, extracted product details, matched Supabase facts, and routing decision.
            </p>
          )}
        </Card>
        <Card className="shrink-0 p-5">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-[#EA580C]" />
            <h3 className="font-black">Draft order progress</h3>
          </div>
          <div className="mt-5 space-y-4">
            {["Product & variant", "Quantity", "Customer details", "Delivery address", "Payment choice"].map((label, index) => (
              <div key={label} className="flex items-center gap-3">
                <div className={cn("grid h-7 w-7 place-items-center rounded-full text-xs font-black", index < 2 ? "bg-[#F97316] text-white" : "bg-[#FFEDD5] text-[#C2410C]")}>
                  {index < 2 ? <CheckCircle2 size={14} /> : index + 1}
                </div>
                <div>
                  <p className="text-sm font-bold">{label}</p>
                  <p className="text-[11px] text-[#78716C]">{index < 2 ? "Collected from chat" : "Waiting for customer"}</p>
                </div>
              </div>
            ))}
          </div>
          <Button variant="secondary" className="mt-5 w-full" disabled>
            Create draft order
          </Button>
        </Card>
        <Card className="shrink-0 p-5">
          <h3 className="font-black">Try realistic questions</h3>
          <div className="mt-3 space-y-2">
            {[
              "ঢাকার বাইরে delivery charge কত?",
              "আমি bKash দিয়ে payment করেছি।",
              "আমাকে নষ্ট hoodie পাঠানো হয়েছে।",
              "I received the wrong product.",
              "Do you sell laptops?",
            ].map(text => (
              <button
                key={text}
                onClick={() => setInput(text)}
                className="focus-ring w-full rounded-xl border border-[#FED7AA] bg-white p-3 text-left text-xs font-semibold leading-5 hover:bg-[#FFF7ED]"
              >
                {text}
              </button>
            ))}
          </div>
        </Card>
        <Button variant="ghost" className="w-full shrink-0" onClick={reset}>
          <RotateCcw size={16} />
          Start new conversation
        </Button>
      </div>
    </div>
  );
}
