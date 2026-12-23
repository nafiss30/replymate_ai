-- Phase 5: Supabase Authentication, owner profiles, explicit authenticated grants,
-- tightened owner-only RLS policies across all business tables, and automatic
-- owner/shop provisioning on signup.
--
-- Run AFTER 0001_replymate_core.sql, 0002_service_role_grants.sql,
-- 0003_conversations_ai_metadata.sql, and 0004_orders_payment_and_atomic_rpc.sql.
-- Safe additive/idempotent migration. Preserves existing Thread & Tone demo data.

-- 1. Owner profiles linked 1:1 with auth.users
create table if not exists public.owner_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  phone text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'owner_profiles_set_updated_at'
      and tgrelid = 'public.owner_profiles'::regclass
  ) then
    create trigger owner_profiles_set_updated_at
      before update on public.owner_profiles
      for each row execute function public.set_updated_at();
  end if;
end;
$$;

-- Enforce at most one shop per owner while preserving unowned legacy demo shop until claimed.
create unique index if not exists shops_owner_id_uidx
  on public.shops (owner_id)
  where owner_id is not null;

-- 2. Revoke any public/anon table & RPC access (defense-in-depth)
revoke all on table
  public.owner_profiles,
  public.shops,
  public.shop_policies,
  public.products,
  public.product_variants,
  public.conversations,
  public.messages,
  public.ai_approvals,
  public.orders,
  public.order_items
from public, anon;

-- 3. Explicit grants for authenticated users (always filtered by RLS) and service_role
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on table
  public.owner_profiles,
  public.shops,
  public.shop_policies,
  public.products,
  public.product_variants,
  public.conversations,
  public.messages,
  public.ai_approvals,
  public.orders,
  public.order_items
to authenticated, service_role;

grant execute on function public.set_updated_at() to authenticated, service_role;
grant execute on function public.owns_shop(uuid) to authenticated, service_role;

-- 4. Enable RLS and tighten policies explicitly to the authenticated role
alter table public.owner_profiles enable row level security;
alter table public.shops enable row level security;
alter table public.shop_policies enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ai_approvals enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists owner_profiles_self_access on public.owner_profiles;
create policy owner_profiles_self_access on public.owner_profiles
  as permissive for all to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists shops_owner_access on public.shops;
create policy shops_owner_access on public.shops
  as permissive for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists shop_policies_owner_access on public.shop_policies;
create policy shop_policies_owner_access on public.shop_policies
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists products_owner_access on public.products;
create policy products_owner_access on public.products
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists product_variants_owner_access on public.product_variants;
create policy product_variants_owner_access on public.product_variants
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists conversations_owner_access on public.conversations;
create policy conversations_owner_access on public.conversations
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists messages_owner_access on public.messages;
create policy messages_owner_access on public.messages
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists ai_approvals_owner_access on public.ai_approvals;
create policy ai_approvals_owner_access on public.ai_approvals
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists orders_owner_access on public.orders;
create policy orders_owner_access on public.orders
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

drop policy if exists order_items_owner_access on public.order_items;
create policy order_items_owner_access on public.order_items
  as permissive for all to authenticated
  using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

-- 5. Tighten atomic order RPCs with explicit shop ownership check for authenticated callers
create or replace function public.create_order_atomic(
  p_shop_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_zone text,
  p_payment_method text,
  p_payment_provider text,
  p_payment_reference text,
  p_delivery_fee numeric,
  p_items jsonb,
  p_conversation_id uuid default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_existing_order record;
  v_item record;
  v_variant record;
  v_unit_price numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_total numeric(12, 2);
  v_payment_status text;
  v_order_id uuid;
  v_order_number text;
  v_resolved_items jsonb := '[]'::jsonb;
  v_variant_label text;
begin
  if p_shop_id is null then
    raise exception 'INVALID_SHOP_ID' using errcode = '22023';
  end if;

  if auth.uid() is not null and not public.owns_shop(p_shop_id) then
    raise exception 'FORBIDDEN_SHOP_ACCESS' using errcode = '42501';
  end if;

  if p_delivery_fee is null or p_delivery_fee < 0 then
    raise exception 'INVALID_DELIVERY_FEE' using errcode = '22023';
  end if;

  if p_payment_method not in ('cod', 'manual') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER_ITEMS' using errcode = '22023';
  end if;

  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    perform pg_advisory_xact_lock(hashtext(p_shop_id::text || ':' || trim(p_idempotency_key)));
    select id, order_number
    into v_existing_order
    from public.orders
    where shop_id = p_shop_id and idempotency_key = trim(p_idempotency_key)
    limit 1;

    if found then
      return jsonb_build_object(
        'order_id', v_existing_order.id,
        'order_number', v_existing_order.order_number,
        'reused', true
      );
    end if;
  end if;

  if p_conversation_id is not null then
    if not exists (
      select 1 from public.conversations
      where id = p_conversation_id and shop_id = p_shop_id
    ) then
      raise exception 'CONVERSATION_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  for v_item in
    select
      (elem->>'variant_id')::uuid as variant_id,
      sum((elem->>'quantity')::integer) as quantity
    from jsonb_array_elements(p_items) as elem
    group by (elem->>'variant_id')::uuid
    order by (elem->>'variant_id')::uuid
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'INVALID_QUANTITY' using errcode = '22023';
    end if;

    select
      v.id,
      v.product_id,
      v.sku,
      v.size,
      v.colour,
      v.stock,
      v.price as variant_price,
      p.name as product_name,
      p.base_price,
      p.status as product_status
    into v_variant
    from public.product_variants v
    join public.products p
      on p.id = v.product_id and p.shop_id = v.shop_id
    where v.id = v_item.variant_id
      and v.shop_id = p_shop_id
    for update of v;

    if not found then
      raise exception 'VARIANT_NOT_FOUND' using errcode = 'P0002';
    end if;

    if v_variant.product_status <> 'active' then
      raise exception 'PRODUCT_INACTIVE' using errcode = 'P0001';
    end if;

    if v_variant.stock < v_item.quantity then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    v_unit_price := coalesce(v_variant.variant_price, v_variant.base_price);
    v_subtotal := v_subtotal + (v_unit_price * v_item.quantity);

    update public.product_variants
    set stock = stock - v_item.quantity
    where id = v_variant.id and shop_id = p_shop_id;

    v_variant_label := nullif(trim(concat_ws(' / ', nullif(trim(coalesce(v_variant.colour, '')), ''), nullif(trim(coalesce(v_variant.size, '')), ''))), '');
    if v_variant_label is null then
      v_variant_label := v_variant.sku;
    end if;

    v_resolved_items := v_resolved_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_variant.product_id,
        'variant_id', v_variant.id,
        'product_name', v_variant.product_name,
        'variant_label', v_variant_label,
        'quantity', v_item.quantity,
        'unit_price', v_unit_price
      )
    );
  end loop;

  v_total := v_subtotal + p_delivery_fee;

  if p_payment_method = 'cod' then
    v_payment_status := 'unpaid';
  elsif p_payment_reference is not null and length(trim(p_payment_reference)) > 0 then
    v_payment_status := 'manual_review';
  else
    v_payment_status := 'unpaid';
  end if;

  v_order_number := 'RM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.orders (
    shop_id,
    conversation_id,
    order_number,
    customer_name,
    customer_phone,
    delivery_address,
    delivery_zone,
    payment_method,
    payment_provider,
    payment_status,
    payment_reference,
    idempotency_key,
    status,
    currency,
    subtotal,
    delivery_fee,
    total
  )
  values (
    p_shop_id,
    p_conversation_id,
    v_order_number,
    trim(p_customer_name),
    trim(p_customer_phone),
    trim(p_delivery_address),
    p_delivery_zone,
    p_payment_method,
    coalesce(nullif(trim(coalesce(p_payment_provider, '')), ''), case when p_payment_method = 'cod' then 'cash' else 'manual' end),
    v_payment_status,
    nullif(trim(coalesce(p_payment_reference, '')), ''),
    nullif(trim(coalesce(p_idempotency_key, '')), ''),
    'pending',
    'BDT',
    v_subtotal,
    p_delivery_fee,
    v_total
  )
  returning id into v_order_id;

  insert into public.order_items (
    shop_id,
    order_id,
    product_id,
    variant_id,
    product_name,
    variant_label,
    quantity,
    unit_price
  )
  select
    p_shop_id,
    v_order_id,
    (elem->>'product_id')::uuid,
    (elem->>'variant_id')::uuid,
    elem->>'product_name',
    elem->>'variant_label',
    (elem->>'quantity')::integer,
    (elem->>'unit_price')::numeric(12, 2)
  from jsonb_array_elements(v_resolved_items) as elem;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'reused', false
  );
end;
$$;

create or replace function public.cancel_order_atomic(
  p_shop_id uuid,
  p_order_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  if auth.uid() is not null and not public.owns_shop(p_shop_id) then
    raise exception 'FORBIDDEN_SHOP_ACCESS' using errcode = '42501';
  end if;

  select id, status, stock_restored
  into v_order
  from public.orders
  where id = p_order_id and shop_id = p_shop_id
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_order.status in ('shipped', 'delivered') then
    raise exception 'ORDER_CANNOT_BE_CANCELLED' using errcode = 'P0001';
  end if;

  if v_order.status = 'cancelled' and v_order.stock_restored then
    return jsonb_build_object(
      'order_id', v_order.id,
      'status', 'cancelled',
      'stock_restored', true
    );
  end if;

  for v_item in
    select variant_id, quantity
    from public.order_items
    where order_id = v_order.id and shop_id = p_shop_id and variant_id is not null
    order by variant_id
  loop
    update public.product_variants
    set stock = stock + v_item.quantity
    where id = v_item.variant_id and shop_id = p_shop_id;
  end loop;

  update public.orders
  set status = 'cancelled',
      stock_restored = true
  where id = v_order.id and shop_id = p_shop_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'status', 'cancelled',
    'stock_restored', true
  );
end;
$$;

revoke all on function public.create_order_atomic(
  uuid, text, text, text, text, text, text, text, numeric, jsonb, uuid, text
) from public, anon;
grant execute on function public.create_order_atomic(
  uuid, text, text, text, text, text, text, text, numeric, jsonb, uuid, text
) to authenticated, service_role;

revoke all on function public.cancel_order_atomic(uuid, uuid) from public, anon;
grant execute on function public.cancel_order_atomic(uuid, uuid) to authenticated, service_role;

-- 6. Safe slug helper + owner workspace provisioning (used by signup trigger and authenticated fallback)
create or replace function public.slugify_shop_name(raw_name text, user_id uuid)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_base text;
  v_suffix text;
begin
  v_base := lower(regexp_replace(coalesce(trim(raw_name), ''), '[^a-z0-9]+', '-', 'g'));
  v_base := trim(both '-' from v_base);
  if v_base = '' or char_length(v_base) < 2 then
    v_base := 'shop';
  end if;
  v_base := left(v_base, 40);
  v_suffix := substr(replace(user_id::text, '-', ''), 1, 6);
  return v_base || '-' || v_suffix;
end;
$$;

create or replace function public.provision_owner_workspace_for_user(
  p_user_id uuid,
  p_full_name text,
  p_shop_name text,
  p_phone text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_shop_name text;
  v_phone text;
  v_shop_id uuid;
  v_slug text;
begin
  if p_user_id is null then
    raise exception 'INVALID_USER_ID' using errcode = '22023';
  end if;

  v_name := left(coalesce(nullif(trim(p_full_name), ''), 'Shop Owner'), 120);
  if char_length(v_name) < 2 then
    v_name := 'Shop Owner';
  end if;

  v_shop_name := left(coalesce(nullif(trim(p_shop_name), ''), v_name || ' Shop'), 120);
  if char_length(v_shop_name) < 2 then
    v_shop_name := 'My Shop';
  end if;

  v_phone := nullif(trim(coalesce(p_phone, '')), '');

  insert into public.owner_profiles (id, full_name, phone)
  values (p_user_id, v_name, v_phone)
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = coalesce(excluded.phone, public.owner_profiles.phone);

  select id into v_shop_id
  from public.shops
  where owner_id = p_user_id
  limit 1;

  if v_shop_id is null then
    v_slug := public.slugify_shop_name(v_shop_name, p_user_id);
    insert into public.shops (owner_id, name, slug, phone, timezone)
    values (p_user_id, v_shop_name, v_slug, v_phone, 'Asia/Dhaka')
    on conflict (owner_id) where owner_id is not null do update set
      name = public.shops.name
    returning id into v_shop_id;

    insert into public.shop_policies (shop_id, category, title, content)
    values
      (v_shop_id, 'delivery', 'Delivery coverage', 'We deliver across Bangladesh. Inside Dhaka delivery usually takes 1–2 working days; outside Dhaka usually takes 2–4 working days.'),
      (v_shop_id, 'payment', 'Payment methods', 'Customers can choose Cash on Delivery or Manual Payment (bKash/Nagad). Manual payments are confirmed after the owner verifies the reference.'),
      (v_shop_id, 'returns', 'Exchange policy', 'Size exchanges are accepted within 7 days if the item is unworn, unwashed, and has its tags attached.')
    on conflict (shop_id, category, title) do nothing;
  end if;

  return v_shop_id;
end;
$$;

revoke all on function public.provision_owner_workspace_for_user(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.provision_owner_workspace_for_user(uuid, text, text, text) to service_role;

create or replace function public.ensure_owner_workspace(
  p_full_name text default null,
  p_shop_name text default null,
  p_phone text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;
  return public.provision_owner_workspace_for_user(v_uid, p_full_name, p_shop_name, p_phone);
end;
$$;

revoke all on function public.ensure_owner_workspace(text, text, text) from public, anon;
grant execute on function public.ensure_owner_workspace(text, text, text) to authenticated, service_role;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb;
  v_full_name text;
  v_shop_name text;
  v_phone text;
begin
  v_meta := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_full_name := coalesce(nullif(trim(v_meta->>'owner_name'), ''), split_part(coalesce(new.email, 'owner'), '@', 1));
  v_shop_name := coalesce(nullif(trim(v_meta->>'shop_name'), ''), v_full_name || ' Shop');
  v_phone := nullif(trim(coalesce(v_meta->>'phone', '')), '');

  perform public.provision_owner_workspace_for_user(new.id, v_full_name, v_shop_name, v_phone);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

notify pgrst, 'reload schema';
