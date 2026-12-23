"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, CornerDownRight, Edit3, Flag, MessageSquareText, Phone, Send, Sparkles, ThumbsDown, UserRoundCheck } from "lucide-react";
import type { AiApproval, Conversation, ConversationStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/api/client";

function pickDefaultApproval(conv: Conversation): AiApproval | null {
  const pending = conv.approvals?.filter(item => item.decision === "pending") ?? [];
  if (pending.length) return pending[pending.length - 1]; // Oldest pending first so owner reviews in order.
  return conv.latestApproval ?? conv.approvals?.[0] ?? null;
}

export function ConversationWorkspace({ conversation: initialConversation }: { conversation: Conversation }) {
  const [conversation, setConversation] = useState<Conversation>(initialConversation);
  const initialSelected = pickDefaultApproval(initialConversation);

  const [selectedApprovalId, setSelectedApprovalId] = useState<string | null>(initialSelected?.id ?? null);
  const [draft, setDraft] = useState(initialSelected ? (initialSelected.finalText ?? initialSelected.draftText) : initialConversation.aiDraft);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [manualReply, setManualReply] = useState("");
  const [busy, setBusy] = useState(false);

  const allApprovals = useMemo(() => conversation.approvals ?? [], [conversation.approvals]);
  const pendingApprovals = useMemo(
    () => [...allApprovals].filter(item => item.decision === "pending").reverse(),
    [allApprovals],
  );

  const selectedApproval = useMemo(() => {
    if (selectedApprovalId) {
      const found = allApprovals.find(item => item.id === selectedApprovalId);
      if (found) return found;
    }
    return pickDefaultApproval(conversation);
  }, [allApprovals, selectedApprovalId, conversation]);

  const isSelectedPending = selectedApproval?.decision === "pending";

  const messageById = useMemo(
    () => new Map(conversation.messages.map(msg => [msg.id, msg])),
    [conversation.messages],
  );

  const approvalByMessageId = useMemo(() => {
    const map = new Map<string, AiApproval>();
    for (const approval of allApprovals) {
      if (approval.messageId && !map.has(approval.messageId)) {
        map.set(approval.messageId, approval);
      }
    }
    return map;
  }, [allApprovals]);

  const targetCustomerMessage = selectedApproval?.messageId ? messageById.get(selectedApproval.messageId) ?? null : null;

  const selectApproval = (approval: AiApproval) => {
    setSelectedApprovalId(approval.id);
    setDraft(approval.finalText ?? approval.draftText);
    setEditing(false);
  };

  const showNotice = (text: string, tone: "ok" | "error" = "ok") => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice(current => (current?.text === text ? null : current)), 3500);
  };

  const applyUpdatedConversation = (saved: Conversation, preferredApprovalId?: string | null) => {
    setConversation(saved);
    const savedApprovals = saved.approvals ?? [];
    const preferred = preferredApprovalId ? savedApprovals.find(item => item.id === preferredApprovalId) : null;
    const next = preferred && preferred.decision === "pending" ? preferred : pickDefaultApproval(saved);
    setSelectedApprovalId(next?.id ?? null);
    setDraft(next ? (next.finalText ?? next.draftText) : saved.aiDraft);
  };

  const update = async (message: string, nextStatus: ConversationStatus, changes: Partial<Conversation> = {}) => {
    setBusy(true);
    try {
      const saved = await api.conversations.update(conversation.id, { ...changes, status: nextStatus });
      applyUpdatedConversation(saved, selectedApproval?.id);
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
      if (selectedApproval && selectedApproval.decision === "pending") {
        const edited = trimmed !== selectedApproval.draftText ? trimmed : undefined;
        const result = await api.approvals.approve(selectedApproval.id, edited);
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
      if (selectedApproval && selectedApproval.decision === "pending") {
        const result = await api.approvals.reject(selectedApproval.id);
        applyUpdatedConversation(result.conversation);
        setEditing(false);
        showNotice("Draft rejected and recorded. Write a manual reply below if needed.", "ok");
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
      applyUpdatedConversation(saved, selectedApproval?.id);
      setManualReply("");
      showNotice(conversation.channel === "Messenger" ? "Reply sent through Meta Messenger." : "Manual owner reply saved.", "ok");
    } catch (reason) {
      showNotice(reason instanceof ApiError ? reason.message : "Reply could not be sent.", "error");
    } finally {
      setBusy(false);
    }
  };

  const activeIntent = selectedApproval?.intent ?? conversation.intent;
  const activeSentiment = selectedApproval?.sentiment ?? conversation.sentiment;
  const activeConfidence = selectedApproval?.confidence ?? conversation.confidence;
  const factsUsed = selectedApproval?.factsUsed?.length ? selectedApproval.factsUsed : (conversation.factsUsed ?? []);
  const reviewReasons = selectedApproval?.reasons?.length ? selectedApproval.reasons : (conversation.reviewReasons ?? []);
  const engine = selectedApproval?.engine ?? conversation.engine;

  return (
    <div className="animate-fade-in">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/inbox" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E] hover:text-[#C2410C]">
          <ArrowLeft size={17} />Back to inbox
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={conversation.status === "Complaint" ? "danger" : "orange"}>{conversation.status}</Badge>
          {pendingApprovals.length > 0 ? <Badge tone="dark">{pendingApprovals.length} pending approval{pendingApprovals.length > 1 ? "s" : ""}</Badge> : null}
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
            {conversation.messages.filter(message => message.sender !== "ai" || message.time !== "Draft").map(message => {
              const linkedApproval = message.sender === "customer" ? approvalByMessageId.get(message.id) : undefined;
              const isHighlighted = Boolean(linkedApproval && selectedApproval?.id === linkedApproval.id && linkedApproval.decision === "pending");
              return (
                <div key={message.id} className={cn("flex", message.sender === "customer" ? "justify-start" : "justify-end")}>
                  <div
                    className={cn(
                      "max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[70%]",
                      message.sender === "customer"
                        ? isHighlighted
                          ? "rounded-tl-sm border border-[#F97316] bg-[#FFF7ED] ring-2 ring-[#F97316]/30"
                          : "rounded-tl-sm border border-[#FED7AA] bg-white"
                        : message.sender === "ai"
                          ? "rounded-tr-sm border border-[#FDBA74] bg-[#FFF7ED] text-[#171717]"
                          : "rounded-tr-sm bg-[#171717] text-white",
                    )}
                  >
                    {isHighlighted ? (
                      <p className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-[#F97316] px-2 py-0.5 text-[10px] font-bold text-white">
                        <CornerDownRight size={11} />Replying to this message
                      </p>
                    ) : null}
                    <p>{message.body}</p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <p className={cn("text-[10px]", message.sender === "shop" ? "text-[#D6D3D1]" : "text-[#A8A29E]")}>
                        {message.sender === "ai" ? `AI (${message.engine === "llm" ? "LLM" : "Rules"}) · ` : message.sender === "shop" ? "Owner · " : ""}
                        {message.time}
                      </p>
                      {linkedApproval ? (
                        <button
                          type="button"
                          onClick={() => selectApproval(linkedApproval)}
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold transition",
                            linkedApproval.decision === "pending"
                              ? isHighlighted
                                ? "bg-[#171717] text-white"
                                : "bg-[#FFEDD5] text-[#C2410C] hover:bg-[#FED7AA]"
                              : linkedApproval.decision === "approved"
                                ? "bg-[#F5F5F4] text-[#57534E] hover:bg-[#E7E5E4]"
                                : "bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FECACA]",
                          )}
                        >
                          {linkedApproval.decision === "pending"
                            ? isHighlighted
                              ? "Selected draft"
                              : "Waiting for approval · Select"
                            : linkedApproval.decision === "approved"
                              ? "Draft approved"
                              : "Draft rejected"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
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
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquareText size={17} className="text-[#EA580C]" />
                <h2 className="font-black">AI reply draft</h2>
              </div>
              <div className="flex items-center gap-2">
                {selectedApproval ? (
                  <Badge tone={selectedApproval.decision === "approved" ? "muted" : selectedApproval.decision === "rejected" ? "danger" : "orange"}>
                    {selectedApproval.decision}
                  </Badge>
                ) : null}
                {isSelectedPending ? (
                  <button className="text-xs font-bold text-[#C2410C]" onClick={() => setEditing(!editing)}>
                    <Edit3 size={14} className="mr-1 inline" />{editing ? "Done" : "Edit"}
                  </button>
                ) : null}
              </div>
            </div>

            {pendingApprovals.length > 1 ? (
              <div className="mb-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-2.5">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
                  Pending messages ({pendingApprovals.length}) — click to select
                </p>
                <div className="space-y-1.5">
                  {pendingApprovals.map((item, idx) => {
                    const srcMsg = item.messageId ? messageById.get(item.messageId) : null;
                    const active = selectedApproval?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectApproval(item)}
                        className={cn(
                          "w-full rounded-lg border px-2.5 py-2 text-left text-xs transition",
                          active
                            ? "border-[#F97316] bg-[#171717] text-white"
                            : "border-[#FED7AA] bg-white text-[#44403C] hover:bg-[#FFEDD5]",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">#{idx + 1} · {item.intent ?? "Needs review"}</span>
                          <span className={cn("text-[10px]", active ? "text-[#FDBA74]" : "text-[#78716C]")}>{srcMsg?.time ?? ""}</span>
                        </div>
                        <p className={cn("mt-0.5 truncate", active ? "text-[#E7E5E4]" : "text-[#57534E]")}>
                          {srcMsg?.body ?? item.draftText}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {targetCustomerMessage ? (
              <div className="mb-3 rounded-xl border border-[#FDBA74] bg-white p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#C2410C]">
                  Replying to customer message ({targetCustomerMessage.time})
                </p>
                <p className="mt-1 text-xs font-semibold leading-5 text-[#171717]">
                  “{targetCustomerMessage.body}”
                </p>
              </div>
            ) : null}

            {editing && isSelectedPending ? (
              <Textarea value={draft} onChange={event => setDraft(event.target.value)} />
            ) : (
              <p className="rounded-xl bg-[#FFF7ED] p-4 text-sm leading-6 text-[#44403C]">
                {draft || "No pending AI draft for this conversation."}
              </p>
            )}
            <p className="mt-3 text-[11px] leading-5 text-[#78716C]">
              {isSelectedPending
                ? "Generated only from verified catalog and policy facts. Approve, edit and approve, or reject."
                : selectedApproval?.decision === "approved"
                  ? "This draft was approved and persisted as an owner reply."
                  : selectedApproval?.decision === "rejected"
                    ? "This draft was rejected. Use the manual reply box on the left to respond."
                    : "Safe grounded replies are auto-sent and saved in the thread."}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button disabled={busy || !isSelectedPending || !draft.trim()} onClick={() => void handleApproveDraft()}>
                <Check size={16} />{editing && isSelectedPending && draft.trim() !== selectedApproval?.draftText ? "Edit & approve" : "Approve & send"}
              </Button>
              <Button disabled={busy || !isSelectedPending} variant="secondary" onClick={() => void handleRejectDraft()}>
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

          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[#FFEDD5] bg-[#171717] px-5 py-4 text-white">
              <Sparkles size={18} className="text-[#FDBA74]" />
              <h2 className="font-black">AI analysis</h2>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#FFF7ED] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Intent</p>
                  <p className="mt-1 text-sm font-black">{activeIntent}</p>
                </div>
                <div className="rounded-xl bg-[#FFF7ED] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Sentiment</p>
                  <p className="mt-1 text-sm font-black">{activeSentiment}</p>
                </div>
              </div>
              <div>
                <div className="mb-2 flex justify-between text-xs">
                  <span className="font-bold text-[#57534E]">Confidence</span>
                  <b>{activeConfidence}%</b>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#FFEDD5]">
                  <div className="h-full rounded-full bg-[#F97316]" style={{ width: `${activeConfidence}%` }} />
                </div>
              </div>
              {conversation.status === "Complaint" || activeSentiment === "Angry" || activeSentiment === "Complaint" ? (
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
        </div>
      </div>
    </div>
  );
}
