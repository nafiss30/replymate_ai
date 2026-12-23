"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, Edit3, Loader2, Plus, RefreshCw, Save, Trash2, Truck, X } from "lucide-react";
import { api, ApiError, demoMode } from "@/lib/api/client";
import { policyTypes, type PolicyInput } from "@/lib/catalog";
import type { Policy, PolicyType } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { formatCurrency, formatRelativeDate } from "@/lib/utils";

type Draft = { type: PolicyType; title: string; description: string; zone: string; deliveryCharge: string; deliveryTime: string };

const typeLabels: Record<PolicyType, string> = { delivery: "Delivery zone", return: "Return", exchange: "Exchange", payment: "Payment", custom: "Custom" };
const emptyDraft: Draft = { type: "custom", title: "", description: "", zone: "", deliveryCharge: "", deliveryTime: "" };
const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : "Something went wrong. Please try again.";

const toDraft = (policy: Policy): Draft => ({ type: policy.type, title: policy.title, description: policy.description, zone: policy.zone ?? "", deliveryCharge: policy.deliveryCharge === undefined ? "" : String(policy.deliveryCharge), deliveryTime: policy.deliveryTime ?? "" });

function toInput(draft: Draft): PolicyInput {
  const base = { type: draft.type, title: draft.title, description: draft.description };
  if (draft.type !== "delivery") return base;
  return { ...base, zone: draft.zone, deliveryTime: draft.deliveryTime, deliveryCharge: draft.deliveryCharge === "" ? undefined : Number(draft.deliveryCharge) };
}

function PolicyFields({ draft, setDraft, idPrefix, allowTypeChange }: { draft: Draft; setDraft: (draft: Draft) => void; idPrefix: string; allowTypeChange: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {allowTypeChange ? <div><Label htmlFor={`${idPrefix}-type`}>Type</Label><Select id={`${idPrefix}-type`} value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as PolicyType })}>{policyTypes.map(type => <option key={type} value={type}>{typeLabels[type]}</option>)}</Select></div> : null}
      <div className={allowTypeChange ? "" : "sm:col-span-2"}><Label htmlFor={`${idPrefix}-title`}>Title</Label><Input id={`${idPrefix}-title`} required value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></div>
      {draft.type === "delivery" ? <>
        <div><Label htmlFor={`${idPrefix}-zone`}>Zone</Label><Input id={`${idPrefix}-zone`} required placeholder="Inside Dhaka" value={draft.zone} onChange={event => setDraft({ ...draft, zone: event.target.value })} /></div>
        <div><Label htmlFor={`${idPrefix}-charge`}>Delivery charge (BDT)</Label><Input id={`${idPrefix}-charge`} required type="number" min="0" value={draft.deliveryCharge} onChange={event => setDraft({ ...draft, deliveryCharge: event.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor={`${idPrefix}-time`}>Delivery time</Label><Input id={`${idPrefix}-time`} placeholder="1–2 business days" value={draft.deliveryTime} onChange={event => setDraft({ ...draft, deliveryTime: event.target.value })} /></div>
      </> : null}
      <div className="sm:col-span-2"><Label htmlFor={`${idPrefix}-description`}>{draft.type === "delivery" ? "Notes" : "Policy text"}</Label><Textarea id={`${idPrefix}-description`} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></div>
    </div>
  );
}

export function PolicyManager() {
  const [items, setItems] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [adding, setAdding] = useState(false);
  const [newDraft, setNewDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // State is only set after the request settles, so the initial load can run from an effect.
  const fetchItems = useCallback(() => api.policies.list()
    .then(data => { setItems(data); setLoadError(null); })
    .catch((err: unknown) => setLoadError(errorMessage(err)))
    .finally(() => setLoading(false)), []);

  useEffect(() => { void fetchItems(); }, [fetchItems]);
  const load = () => { setLoading(true); setLoadError(null); void fetchItems(); };

  const flash = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(null), 2200); };
  const replace = (policy: Policy) => setItems(current => current.map(item => item.id === policy.id ? policy : item));

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const start = (policy: Policy) => { setEditing(policy.id); setDraft(toDraft(policy)); setError(null); };
  const save = (event: FormEvent, id: string) => {
    event.preventDefault();
    void run(async () => { replace(await api.policies.update(id, toInput(draft))); setEditing(null); flash("Policy saved."); });
  };
  const toggle = (policy: Policy) => void run(async () => {
    replace({ ...policy, enabled: !policy.enabled });
    try {
      replace(await api.policies.update(policy.id, { enabled: !policy.enabled }));
    } catch (err) {
      replace(policy);
      throw err;
    }
  });
  const remove = (policy: Policy) => {
    if (!window.confirm(`Delete "${policy.title}"? The AI will stop using this policy.`)) return;
    void run(async () => { await api.policies.remove(policy.id); setItems(current => current.filter(item => item.id !== policy.id)); setEditing(null); flash("Policy deleted."); });
  };
  const create = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { const created = await api.policies.create(toInput(newDraft)); setItems(current => [...current, created]); setAdding(false); setNewDraft(emptyDraft); flash("Policy added."); });
  };

  if (loading) return <div className="grid gap-4 lg:grid-cols-2">{[1, 2, 3, 4].map(item => <div key={item} className="h-48 animate-pulse rounded-2xl bg-[#FFEDD5]" />)}</div>;
  if (loadError) return <Card className="grid min-h-56 place-items-center p-8 text-center"><div><AlertTriangle size={28} className="mx-auto text-[#EA580C]" /><h3 className="mt-3 font-black">Couldn&apos;t load policies</h3><p className="mt-1 text-sm text-[#78716C]">{loadError}</p><Button variant="secondary" className="mt-4" onClick={load}><RefreshCw size={15} />Try again</Button></div></Card>;

  return (
    <>
      {notice ? <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#9A3412]"><Check size={16} />{notice}{demoMode ? " (saved until the server restarts)" : null}</div> : null}
      {error ? <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-white px-4 py-3 text-sm font-semibold text-[#C2410C]"><AlertTriangle size={16} />{error}</div> : null}
      {items.length === 0 ? <Card className="mb-4 p-8 text-center"><h3 className="font-black">No policies yet</h3><p className="mt-1 text-sm text-[#78716C]">Add delivery zones and return/exchange rules so AI replies stay accurate.</p></Card> : null}
      <div className="grid gap-4 lg:grid-cols-2">{items.map(policy => <Card key={policy.id} className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h2 className="font-black">{policy.title}</h2><Badge tone={policy.enabled ? "orange" : "muted"}>{policy.enabled ? "Active" : "Disabled"}</Badge><Badge>{typeLabels[policy.type]}</Badge></div><p className="mt-1 text-xs text-[#A8A29E]">Updated {formatRelativeDate(policy.updatedAt)}</p></div><label className="relative inline-flex cursor-pointer items-center"><input type="checkbox" aria-label={`${policy.enabled ? "Disable" : "Enable"} ${policy.title}`} className="peer sr-only" checked={policy.enabled} disabled={busy} onChange={() => toggle(policy)} /><span className="h-6 w-11 rounded-full bg-[#D6D3D1] transition after:absolute after:left-1 after:top-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:bg-[#F97316] peer-checked:after:translate-x-5" /></label></div>
        {editing === policy.id ? <form className="mt-5" onSubmit={event => save(event, policy.id)}><PolicyFields draft={draft} setDraft={setDraft} idPrefix={`edit-${policy.id}`} allowTypeChange={false} /><div className="mt-3 flex flex-wrap justify-between gap-2"><div className="flex gap-2"><Button size="sm" type="submit" disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}Save</Button><Button size="sm" variant="secondary" onClick={() => setEditing(null)} disabled={busy}><X size={14} />Cancel</Button></div><Button size="sm" variant="danger" onClick={() => remove(policy)} disabled={busy}><Trash2 size={14} />Delete</Button></div></form> : <>
          {policy.type === "delivery" ? <div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-[#FFF7ED] p-3"><p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#EA580C]"><Truck size={13} />{policy.zone}</p><p className="mt-1 text-lg font-black">{policy.deliveryCharge === undefined ? "—" : formatCurrency(policy.deliveryCharge)}</p></div><div className="rounded-xl bg-[#FFF7ED] p-3"><p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#EA580C]"><Clock size={13} />Delivery time</p><p className="mt-1 text-sm font-bold leading-5">{policy.deliveryTime || "Not set"}</p></div></div> : null}
          <p className={`${policy.type === "delivery" ? "mt-3" : "mt-5 min-h-16"} text-sm leading-6 text-[#57534E]`}>{policy.description}</p>
          <Button size="sm" variant="secondary" className="mt-4" onClick={() => start(policy)}><Edit3 size={14} />Edit policy</Button>
        </>}
      </Card>)}</div>
      {adding ? <Card className="mt-5 p-5 sm:p-6"><form onSubmit={create}><h2 className="mb-4 font-black">New policy</h2><PolicyFields draft={newDraft} setDraft={setNewDraft} idPrefix="new-policy" allowTypeChange /><div className="mt-4 flex gap-2"><Button type="submit" disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}Add policy</Button><Button variant="secondary" onClick={() => { setAdding(false); setNewDraft(emptyDraft); }} disabled={busy}>Cancel</Button></div></form></Card>
      : <Button variant="secondary" className="mt-5" onClick={() => { setAdding(true); setError(null); }}><Plus size={16} />Add policy</Button>}
    </>
  );
}
