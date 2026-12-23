create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(trim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  phone text,
  timezone text not null default 'Asia/Dhaka',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.shop_policies (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  category text not null check (category in ('delivery', 'payment', 'returns', 'sizing', 'general')),
  title text not null check (char_length(trim(title)) between 2 and 160),
  content text not null check (char_length(trim(content)) between 2 and 5000),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (shop_id, category, title)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 160),
  description text not null default '',
  category text not null default 'uncategorized',
  image_url text,
  base_price numeric(12, 2) not null check (base_price >= 0),
  status text not null default 'active' check (status in ('active', 'inactive', 'archived')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (id, shop_id)
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null,
  sku text not null check (char_length(trim(sku)) between 1 and 120),
  size text,
  colour text,
  stock integer not null default 0 check (stock >= 0),
  price numeric(12, 2) check (price is null or price >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (shop_id, sku),
  unique (id, shop_id),
  foreign key (product_id, shop_id) references public.products(id, shop_id) on delete cascade
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  channel text not null check (channel in ('messenger', 'manual', 'other')),
  external_customer_id text,
  customer_name text,
  status text not null default 'open' check (status in ('open', 'pending_review', 'resolved', 'closed')),
  last_message_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (id, shop_id),
  unique (shop_id, channel, external_customer_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  conversation_id uuid not null,
  sender_type text not null check (sender_type in ('customer', 'owner', 'ai', 'system')),
  body text not null check (char_length(trim(body)) between 1 and 20000),
  external_message_id text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (id, shop_id),
  unique (shop_id, external_message_id),
  foreign key (conversation_id, shop_id) references public.conversations(id, shop_id) on delete cascade
);

create table public.ai_approvals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  conversation_id uuid not null,
  message_id uuid,
  draft_text text not null check (char_length(trim(draft_text)) between 1 and 20000),
  decision text not null default 'pending' check (decision in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  foreign key (conversation_id, shop_id) references public.conversations(id, shop_id) on delete cascade,
  foreign key (message_id, shop_id) references public.messages(id, shop_id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  conversation_id uuid,
  order_number text not null,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 160),
  customer_phone text not null check (char_length(trim(customer_phone)) between 7 and 40),
  delivery_address text not null check (char_length(trim(delivery_address)) between 5 and 1000),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  currency text not null default 'BDT' check (currency = 'BDT'),
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  delivery_fee numeric(12, 2) not null default 0 check (delivery_fee >= 0),
  total numeric(12, 2) not null check (total = subtotal + delivery_fee),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (shop_id, order_number),
  unique (id, shop_id),
  foreign key (conversation_id, shop_id) references public.conversations(id, shop_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null,
  product_id uuid,
  variant_id uuid,
  product_name text not null,
  variant_label text,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) generated always as (quantity * unit_price) stored,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  foreign key (order_id, shop_id) references public.orders(id, shop_id) on delete cascade,
  foreign key (product_id, shop_id) references public.products(id, shop_id),
  foreign key (variant_id, shop_id) references public.product_variants(id, shop_id)
);

create index shop_policies_shop_id_idx on public.shop_policies(shop_id);
create index products_shop_id_status_idx on public.products(shop_id, status);
create index product_variants_shop_id_product_id_idx on public.product_variants(shop_id, product_id);
create index conversations_shop_id_updated_at_idx on public.conversations(shop_id, updated_at desc);
create index messages_shop_id_conversation_id_created_at_idx on public.messages(shop_id, conversation_id, created_at);
create index ai_approvals_shop_id_decision_idx on public.ai_approvals(shop_id, decision);
create index orders_shop_id_status_created_at_idx on public.orders(shop_id, status, created_at desc);
create index order_items_shop_id_order_id_idx on public.order_items(shop_id, order_id);

do $$
declare
  table_name text;
begin
  foreach table_name in array array['shops', 'shop_policies', 'products', 'product_variants', 'conversations', 'messages', 'ai_approvals', 'orders', 'order_items'] loop
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name, table_name);
  end loop;
end;
$$;

create or replace function public.owns_shop(target_shop_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1 from public.shops
    where id = target_shop_id and owner_id = (select auth.uid())
  );
$$;

alter table public.shops enable row level security;
alter table public.shop_policies enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ai_approvals enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy shops_owner_access on public.shops
  for all using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy shop_policies_owner_access on public.shop_policies
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy products_owner_access on public.products
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy product_variants_owner_access on public.product_variants
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy conversations_owner_access on public.conversations
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy messages_owner_access on public.messages
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy ai_approvals_owner_access on public.ai_approvals
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy orders_owner_access on public.orders
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));

create policy order_items_owner_access on public.order_items
  for all using (public.owns_shop(shop_id))
  with check (public.owns_shop(shop_id));
