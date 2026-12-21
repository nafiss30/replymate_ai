"use client";

import { useEffect, useState } from "react";
import { Bot, Check, CloudSun, Database, KeyRound, MessageCircleMore, RefreshCw, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { IntegrationCheck, IntegrationStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatBdDateTime } from "@/lib/utils";

const icons: Record<IntegrationCheck["key"], typeof Bot> = { database: Database, gemini: Bot, messenger: MessageCircleMore, weather: CloudSun, auth: ShieldCheck };

export function SettingsPanel() {
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = () => {
    setLoading(true);
    setError("");
    api.integrations.status().then(setStatus).catch(reason => setError(reason instanceof ApiError ? reason.message : "Integration status could not be loaded.")).finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    api.integrations.status()
      .then(result => { if (active) setStatus(result); })
      .catch(reason => { if (active) setError(reason instanceof ApiError ? reason.message : "Integration status could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <div className="space-y-5"><Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFEDD5] px-5 py-4 sm:px-6"><div><h2 className="font-black">Integration status</h2><p className="mt-1 text-xs text-[#78716C]">Read live from server-side environment checks.</p></div><div className="flex items-center gap-2"><Badge tone="cream"><KeyRound size={13} className="mr-1" />Secrets stay server-side</Badge><Button size="sm" variant="secondary" onClick={load} disabled={loading}><RefreshCw size={14} />Refresh</Button></div></div>
    {error ? <p className="p-6 text-sm font-semibold text-red-700">{error}</p> : loading && !status ? <div className="h-48 animate-pulse bg-[#FFF7ED]" /> : <div className="grid lg:grid-cols-2">{status?.checks.map((item, index) => { const Icon = icons[item.key]; return <div key={item.key} className={`flex items-center gap-4 border-b border-[#FFEDD5] p-5 sm:px-6 ${index % 2 === 0 ? "lg:border-r" : ""}`}><div className="grid h-11 w-11 place-items-center rounded-xl bg-[#FFEDD5] text-[#EA580C]"><Icon size={19} /></div><div className="min-w-0 flex-1"><p className="font-black">{item.label}</p><p className="mt-1 text-xs text-[#78716C]">{item.detail}</p></div><Badge tone={item.configured ? "orange" : "muted"}>{item.configured ? "Configured" : "Pending"}</Badge></div>; })}</div>}
  </Card>
  <div className="grid gap-5 md:grid-cols-3"><Card className="p-5"><p className="text-xs text-[#78716C]">Authentication &amp; DB</p><p className="mt-2 font-black">{status?.demoMode ? "Local fallback" : "Supabase Auth + RLS"}</p></Card><Card className="p-5"><p className="text-xs text-[#78716C]">Core readiness</p><p className="mt-2 font-black">{status?.ready ? "Ready" : "Needs credentials"}</p></Card><Card className="p-5"><p className="text-xs text-[#78716C]">Last checked</p><p className="mt-2 font-black">{status ? `${formatBdDateTime(status.checkedAt)} (BST)` : "—"}</p></Card></div>
  <Card className="p-5"><div className="flex items-start gap-3"><Check size={18} className="mt-0.5 text-[#EA580C]" /><div><h2 className="font-black">Security architecture</h2><p className="mt-1 text-sm leading-6 text-[#78716C]">Owner sessions use Supabase Auth SSR cookies and user-scoped Postgres RLS clients. Server-only admin credentials stay strictly on the server for signed public checkout links and future webhook ingestion.</p></div></div></Card></div>;
}
