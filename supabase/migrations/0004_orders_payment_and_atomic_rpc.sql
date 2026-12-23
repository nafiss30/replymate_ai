-- Phase 4: Persistent COD / Manual Payment orders, idempotency protection,
-- and atomic PostgreSQL RPC functions for order creation, stock deduction,
-- and cancellation stock restoration.
-- Safe additive migration. RLS stays enabled; execute grants are service_role only.

alter table public.orders
  add column if not exists delivery_zone text not null default 'Inside Dhaka'
    check (delivery_zone in ('Inside Dhaka', 'Outside Dhaka', 'Same-day Dhaka')),
  add column if not exists payment_method text not null default 'cod'
    check (payment_method in ('cod', 'manual')),
  add column if not exists payment_provider text
    check (payment_provider is null or payment_provider in ('cash', 'bkash', 'nagad', 'manual')),
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'manual_review', 'paid', 'rejected')),
  add column if not exists payment_reference text,
  add column if not exists idempotency_key text,
  add column if not exists stock_restored boolean not null default false;

create unique index if not exists orders_shop_idempotency_uidx
  on public.orders (shop_id, idempotency_key)
  where idempotency_key is not null;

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

  if p_delivery_fee is null or p_delivery_fee < 0 then
    raise exception 'INVALID_DELIVERY_FEE' using errcode = '22023';
  end if;

  if p_payment_method not in ('cod', 'manual') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER_ITEMS' using errcode = '22023';
  end if;

  -- Idempotency check: serialize duplicate submissions for the same shop + key.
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

  -- Validate optional conversation belongs to the same shop.
  if p_conversation_id is not null then
    if not exists (
      select 1 from public.conversations
      where id = p_conversation_id and shop_id = p_shop_id
    ) then
      raise exception 'CONVERSATION_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  -- Aggregate duplicate variant rows and lock variants in deterministic order to avoid deadlocks.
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

grant execute on function public.create_order_atomic(
  uuid, text, text, text, text, text, text, text, numeric, jsonb, uuid, text
) to service_role;

grant execute on function public.cancel_order_atomic(uuid, uuid) to service_role;
