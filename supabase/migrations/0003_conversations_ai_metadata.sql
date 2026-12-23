-- Phase 3: Persist AI analysis metadata, engine, confidence, facts used,
-- edited approval text, and idempotency keys on conversations, messages, and ai_approvals.
-- Safe, additive migration. RLS and existing service_role table grants remain intact.

alter table public.conversations
  add column if not exists latest_intent text,
  add column if not exists latest_sentiment text,
  add column if not exists latest_confidence numeric(4, 3)
    check (latest_confidence is null or (latest_confidence >= 0 and latest_confidence <= 1)),
  add column if not exists latest_engine text
    check (latest_engine is null or latest_engine in ('llm', 'rules')),
  add column if not exists priority text not null default 'normal'
    check (priority in ('normal', 'high')),
  add column if not exists unread_count integer not null default 0
    check (unread_count >= 0);

alter table public.messages
  add column if not exists engine text
    check (engine is null or engine in ('llm', 'rules')),
  add column if not exists confidence numeric(4, 3)
    check (confidence is null or (confidence >= 0 and confidence <= 1)),
  add column if not exists analysis_metadata jsonb,
  add column if not exists client_request_id text;

create unique index if not exists messages_shop_conv_client_request_uidx
  on public.messages (shop_id, conversation_id, client_request_id)
  where client_request_id is not null;

alter table public.ai_approvals
  add column if not exists final_text text,
  add column if not exists engine text not null default 'rules'
    check (engine in ('llm', 'rules')),
  add column if not exists confidence numeric(4, 3)
    check (confidence is null or (confidence >= 0 and confidence <= 1)),
  add column if not exists intent text,
  add column if not exists sentiment text,
  add column if not exists reasons jsonb not null default '[]'::jsonb,
  add column if not exists facts_used jsonb not null default '[]'::jsonb,
  add column if not exists analysis_metadata jsonb,
  add column if not exists sent_message_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ai_approvals_sent_message_fkey'
      and conrelid = 'public.ai_approvals'::regclass
  ) then
    alter table public.ai_approvals
      add constraint ai_approvals_sent_message_fkey
      foreign key (sent_message_id, shop_id)
      references public.messages(id, shop_id);
  end if;
end;
$$;
