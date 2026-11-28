"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Conversation } from "@/types";
import { EmptyState } from "@/components/empty-state";
import { ConversationWorkspace } from "./conversation-workspace";

// Loads through the API client so conversations created at runtime (e.g. simulator escalations) can be opened.
export function ConversationLoader({ id }: { id: string }) {
  const [state, setState] = useState<{ conversation?: Conversation; error?: string; loading: boolean }>({ loading: true });

  useEffect(() => {
    let active = true;
    api.conversations.get(id)
      .then(conversation => active && setState({ conversation, loading: false }))
      .catch((error: unknown) => active && setState({ loading: false, error: error instanceof ApiError && error.status === 404 ? "This conversation doesn't exist or was removed." : "Couldn't load this conversation." }));
    return () => { active = false; };
  }, [id]);

  if (state.loading) return <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,.75fr)]"><div className="h-[650px] animate-pulse rounded-2xl bg-[#FFEDD5]" /><div className="h-96 animate-pulse rounded-2xl bg-[#FFEDD5]" /></div>;
  if (!state.conversation) return <div><Link href="/inbox" className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-[#57534E] hover:text-[#C2410C]"><ArrowLeft size={17} />Back to inbox</Link><EmptyState title="Conversation not found" description={state.error} /></div>;
  return <ConversationWorkspace conversation={state.conversation} />;
}
