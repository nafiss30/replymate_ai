-- Phase 6: Shop-scoped semantic Product Search with Supabase pgvector.
--
-- Run AFTER 0001_replymate_core.sql through 0005_supabase_auth_rls_and_grants.sql.
-- Safe, additive, idempotent migration. Does not modify existing product facts.

-- 1. Enable pgvector extension
create extension if not exists vector;

-- 2. Add product embedding columns (768 dimensions for gemini-embedding-001 MRL)
alter table public.products
  add column if not exists embedding vector(768),
  add column if not exists embedding_model text,
  add column if not exists embedding_updated_at timestamptz;

-- 3. Add HNSW cosine index scoped to active products with embeddings
-- HNSW performs well from small catalogs up to large catalogs without training minimums.
create index if not exists products_embedding_hnsw_idx
  on public.products
  using hnsw (embedding vector_cosine_ops)
  where status = 'active' and embedding is not null;

-- 4. Shop-scoped semantic search RPC
-- Returns ONLY candidate product IDs and cosine similarity scores.
-- Callers MUST load exact current price, stock, SKU, and variant rows via normal DB queries.
create or replace function public.search_products_semantic(
  p_shop_id uuid,
  p_query_embedding vector(768),
  p_match_count integer default 5,
  p_match_threshold double precision default 0.55
)
returns table (
  product_id uuid,
  similarity double precision
)
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_limit integer;
  v_threshold double precision;
begin
  if p_shop_id is null then
    raise exception 'INVALID_SHOP_ID' using errcode = '22023';
  end if;

  if p_query_embedding is null then
    return;
  end if;

  -- Defense-in-depth: authenticated callers can only search their own shop.
  if auth.uid() is not null and not public.owns_shop(p_shop_id) then
    raise exception 'FORBIDDEN_SHOP_ACCESS' using errcode = '42501';
  end if;

  v_limit := greatest(1, least(coalesce(p_match_count, 5), 20));
  v_threshold := greatest(-1.0, least(coalesce(p_match_threshold, 0.55), 1.0));

  return query
  select
    p.id as product_id,
    (1 - (p.embedding <=> p_query_embedding))::double precision as similarity
  from public.products p
  where p.shop_id = p_shop_id
    and p.status = 'active'
    and p.embedding is not null
    and (1 - (p.embedding <=> p_query_embedding)) >= v_threshold
  order by p.embedding <=> p_query_embedding asc
  limit v_limit;
end;
$$;

revoke all on function public.search_products_semantic(uuid, vector, integer, double precision) from public, anon;
grant execute on function public.search_products_semantic(uuid, vector, integer, double precision) to authenticated, service_role;

notify pgrst, 'reload schema';
