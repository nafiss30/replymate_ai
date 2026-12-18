-- Explicit grants for the temporary server-only demo workflow.
-- RLS remains enabled; no anon/authenticated grants are added here.
-- Do not replace this with Supabase automatic Data API grants.

grant usage on schema public to service_role;

grant select, insert, update, delete on table
  public.shops,
  public.shop_policies,
  public.products,
  public.product_variants,
  public.conversations,
  public.messages,
  public.ai_approvals,
  public.orders,
  public.order_items
to service_role;

grant execute on function public.set_updated_at() to service_role;
grant execute on function public.owns_shop(uuid) to service_role;
