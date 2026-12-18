"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, Edit3, Flag, MessageSquareText, Phone, Send, Sparkles, ThumbsDown, UserRoundCheck } from "lucide-react";
import type { Conversation, ConversationStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/api/client";

export function ConversationWorkspace({ conversation: initialConversation }: { conversation: Conversation }) {
  const [conversation, setConversation] = useState<Conversation>(initialConversation);
  const pendingApproval = conversation.approvals?.find(item => item.decision === "pending") ?? null;
  const latestApproval = pendingApproval ?? conversation.latestApproval ?? null;

  const [draft, setDraft] = useState(latestApproval ? (latestApproval.finalText ?? latestApproval.draftText) : conversation.aiDraft);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [manualReply, setManualReply] = useState("");
  const [busy, setBusy] = useState(false);

  const showNotice = (text: string, tone: "ok" | "error" = "ok") => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice(current => (current?.text === text ? null : current)), 3500);
  };

  const applyUpdatedConversation = (saved: Conversation) => {
    setConversation(saved);
    const nextApproval = saved.approvals?.find(item => item.decision === "pending") ?? saved.latestApproval ?? null;
    if (nextApproval) {
      setDraft(nextApproval.finalText ?? nextApproval.draftText);
    } else if (saved.aiDraft) {
      setDraft(saved.aiDraft);
    }
  };

  const update = async (message: string, nextStatus: ConversationStatus, changes: Partial<Conversation> = {}) => {
    setBusy(true);
    try {
      const saved = await api.conversations.update(conversation.id, { ...changes, status: nextStatus });
      applyUpdatedConversation(saved);
      showNotice(message, "ok");
    } catch (reason) {
      showNotice(reason instanceof ApiError ? reason.message : "Conversation could not be updated.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDraft = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      if (pendingApproval) {
        const edited = trimmed !== pendingApproval.draftText ? trimmed : undefined;
        const result = await api.approvals.approve(pendingApproval.id, edited);
        applyUpdatedConversation(result.conversation);
        setEditing(false);
        showNotice(edited ? "Draft edited, approved, and saved to conversation." : "Draft approved and saved to conversation.", "ok");
      } else {
        const saved = await api.conversations.send(conversation.id, trimmed);
        applyUpdatedConversation(saved);
        setEditing(false);
        showNotice("Reply saved to the conversation.", "ok");
      }
    } catch (reason) {
      showNotice(reason instanceof ApiError ? reason.message : "Draft could not be approved.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRejectDraft = async () => {
    setBusy(true);
    try {
      if (pendingApproval) {
        const result = await api.approvals.reject(pendingApproval.id);
        applyUpdatedConversation(result.conversation);
        setEditing(false);
        showNotice("Draft rejected and recorded. Write a manual reply below.", "ok");
      } else {
        await update("Draft rejected", "Needs Human Reply");
      }
    } catch (reason) {
      showNotice(reason instanceof ApiError ? reason.message : "Draft could not be rejected.", "error");
    } finally {
      setBusy(false);
    }
  };

  const sendManual = async (body: string) => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const saved = await api.conversations.send(conversation.id, body.trim());
      applyUpdatedConversation(saved);
      setManualReply("");
      showNotice(conversation.channel === "Messenger" ? "Reply sent through Meta Messenger." : "Manual owner reply saved.", "ok");
    } catch (reason) {
      showNotice(reason instanceof ApiError ? reason.message : "Reply could not be sent.", "error");
    } finally {
      setBusy(false);
    }
  };

  const factsUsed = latestApproval?.factsUsed?.length ? latestApproval.factsUsed : (conversation.factsUsed ?? []);
  const reviewReasons = latestApproval?.reasons?.length ? latestApproval.reasons : (conversation.reviewReasons ?? []);
  const engine = latestApproval?.engine ?? conversation.engine;

  return (
    <div className="animate-fade-in">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/inbox" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E] hover:text-[#C2410C]">
          <ArrowLeft size={17} />Back to inbox
        </Link>
        <div className="flex items-center gap-2">
          <Badge tone={conversation.status === "Complaint" ? "danger" : "orange"}>{conversation.status}</Badge>
          <Badge>{conversation.channel}</Badge>
          {engine ? <Badge tone="cream">{engine === "llm" ? "Engine: LLM" : "Engine: Rules"}</Badge> : null}
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className={cn(
            "mb-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold",
            notice.tone === "error" ? "border-[#FECACA] bg-white text-[#B91C1C]" : "border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]",
          )}
        >
          <Check size={17} />{notice.text}
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,.75fr)]">
        <Card className="flex min-h-[650px] flex-col overflow-hidden">
          <div className="flex items-center gap-3 border-b border-[#FFEDD5] px-4 py-4 sm:px-6">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#171717] text-sm font-black text-white">{conversation.customer.initials}</div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-black">{conversation.customer.name}</h1>
              <p className="mt-0.5 text-xs text-[#78716C]">{conversation.customer.location || "Thread & Tone"} · {conversation.updatedAt}</p>
            </div>
            {conversation.customer.phone ? (
              <a href={`tel:${conversation.customer.phone}`} aria-label="Call customer" className="focus-ring grid h-10 w-10 place-items-center rounded-xl border border-[#FED7AA] text-[#EA580C]">
                <Phone size={17} />
              </a>
            ) : null}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto bg-[#FFFDF9] p-4 sm:p-6">
            {conversation.messages.filter(message => message.sender !== "ai" || message.time !== "Draft").map(message => (
              <div key={message.id} className={cn("flex", message.sender === "customer" ? "justify-start" : "justify-end")}>
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[70%]",
                    message.sender === "customer"
                      ? "rounded-tl-sm border border-[#FED7AA] bg-white"
                      : message.sender === "ai"
                        ? "rounded-tr-sm border border-[#FDBA74] bg-[#FFF7ED] text-[#171717]"
                        : "rounded-tr-sm bg-[#171717] text-white",
                  )}
                >
                  <p>{message.body}</p>
                  <p className={cn("mt-1 text-[10px]", message.sender === "shop" ? "text-[#D6D3D1]" : "text-[#A8A29E]")}>
                    {message.sender === "ai" ? `AI (${message.engine === "llm" ? "LLM" : "Rules"}) · ` : message.sender === "shop" ? "Owner · " : ""}
                    {message.time}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-[#FFEDD5] bg-white p-4 sm:p-5">
            <div className="flex gap-2">
              <input
                aria-label="Manual reply"
                value={manualReply}
                onChange={event => setManualReply(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendManual(manualReply);
                  }
                }}
                placeholder="Write a manual owner reply…"
                className="focus-ring h-11 flex-1 rounded-xl border border-[#FED7AA] px-4 text-sm"
              />
              <Button aria-label="Send manual reply" disabled={busy || !manualReply.trim()} onClick={() => void sendManual(manualReply)}>
                <Send size={16} /><span className="hidden sm:inline">Send</span>
              </Button>
            </div>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[#FFEDD5] bg-[#171717] px-5 py-4 text-white">
              <Sparkles size={18} className="text-[#FDBA74]" />
              <h2 className="font-black">AI analysis</h2>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#FFF7ED] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Intent</p>
                  <p className="mt-1 text-sm font-black">{conversation.intent}</p>
                </div>
                <div className="rounded-xl bg-[#FFF7ED] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Sentiment</p>
                  <p className="mt-1 text-sm font-black">{conversation.sentiment}</p>
                </div>
              </div>
              <div>
                <div className="mb-2 flex justify-between text-xs">
                  <span className="font-bold text-[#57534E]">Confidence</span>
                  <b>{conversation.confidence}%</b>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#FFEDD5]">
                  <div className="h-full rounded-full bg-[#F97316]" style={{ width: `${conversation.confidence}%` }} />
                </div>
              </div>
              {conversation.status === "Complaint" || conversation.sentiment === "Angry" || conversation.sentiment === "Complaint" ? (
                <div className="flex gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] p-3 text-xs leading-5 text-[#9A3412]">
                  <CircleAlert size={17} className="mt-0.5 shrink-0" />
                  <p><b>Owner approval required.</b> Complaint or damaged/wrong item detected.</p>
                </div>
              ) : null}
              {reviewReasons.length ? (
                <div className="rounded-xl border border-[#FED7AA] bg-white p-3 text-xs leading-5 text-[#57534E]">
                  <p className="font-bold text-[#9A3412]">Held for approval because</p>
                  <ul className="mt-1 list-disc pl-4">
                    {reviewReasons.map(reason => <li key={reason}>{reason}</li>)}
                  </ul>
                </div>
              ) : null}
              {factsUsed.length ? (
                <div className="rounded-xl border border-[#FED7AA] bg-white p-3 text-xs leading-5 text-[#57534E]">
                  <p className="font-bold text-[#57534E]">Facts used ({factsUsed.length})</p>
                  <ul className="mt-1 max-h-36 space-y-1 overflow-y-auto">
                    {factsUsed.map(fact => <li key={fact.id} className="text-[11px] leading-4">• {fact.text}</li>)}
                  </ul>
                </div>
              ) : null}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquareText size={17} className="text-[#EA580C]" />
                <h2 className="font-black">AI reply draft</h2>
              </div>
              <div className="flex items-center gap-2">
                {latestApproval ? (
                  <Badge tone={latestApproval.decision === "approved" ? "muted" : latestApproval.decision === "rejected" ? "danger" : "orange"}>
                    {latestApproval.decision}
                  </Badge>
                ) : null}
                {pendingApproval ? (
                  <button className="text-xs font-bold text-[#C2410C]" onClick={() => setEditing(!editing)}>
                    <Edit3 size={14} className="mr-1 inline" />{editing ? "Done" : "Edit"}
                  </button>
                ) : null}
              </div>
            </div>
            {editing && pendingApproval ? (
              <Textarea value={draft} onChange={event => setDraft(event.target.value)} />
            ) : (
              <p className="rounded-xl bg-[#FFF7ED] p-4 text-sm leading-6 text-[#44403C]">
                {draft || "No pending AI draft for this conversation."}
              </p>
            )}
            <p className="mt-3 text-[11px] leading-5 text-[#78716C]">
              {pendingApproval
                ? "Generated only from verified catalog and policy facts. Approve, edit and approve, or reject."
                : latestApproval?.decision === "approved"
                  ? "This draft was approved and persisted as an owner reply."
                  : latestApproval?.decision === "rejected"
                    ? "This draft was rejected. Use the manual reply box on the left to respond."
                    : "Safe grounded replies are auto-sent and saved in the thread."}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button disabled={busy || !pendingApproval || !draft.trim()} onClick={() => void handleApproveDraft()}>
                <Check size={16} />{editing && pendingApproval && draft.trim() !== pendingApproval.draftText ? "Edit & approve" : "Approve & send"}
              </Button>
              <Button disabled={busy || !pendingApproval} variant="secondary" onClick={() => void handleRejectDraft()}>
                <ThumbsDown size={16} />Reject
              </Button>
              <Button disabled={busy} variant="secondary" className="col-span-2" onClick={() => void update("Conversation marked resolved", "Resolved")}>
                <UserRoundCheck size={16} />Mark resolved
              </Button>
              <Button disabled={busy} variant="danger" className="col-span-2" onClick={() => void update("Complaint marked high priority", "Complaint", { priority: "high" })}>
                <Flag size={16} />Mark high priority
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
