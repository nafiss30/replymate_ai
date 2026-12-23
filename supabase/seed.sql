-- Safe demo seed. Run after the 0001_replymate_core migration.
-- Use this UUID as DEMO_SHOP_ID in local/Vercel Preview environments.
insert into public.shops (id, name, slug, phone, timezone)
values (
  '00000000-0000-4000-8000-000000000001',
  'Thread & Tone',
  'thread-tone',
  '+8801700000000',
  'Asia/Dhaka'
)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  phone = excluded.phone,
  timezone = excluded.timezone;

insert into public.shop_policies (shop_id, category, title, content)
values
  ('00000000-0000-4000-8000-000000000001', 'delivery', 'Delivery coverage', 'We deliver across Bangladesh. Inside Dhaka delivery usually takes 1–2 working days; outside Dhaka usually takes 2–4 working days.'),
  ('00000000-0000-4000-8000-000000000001', 'payment', 'Payment methods', 'Customers can choose Cash on Delivery. Prepaid payments are confirmed only after the payment reference is reviewed.'),
  ('00000000-0000-4000-8000-000000000001', 'returns', 'Exchange policy', 'Size exchanges are accepted within 7 days if the item is unworn, unwashed, and has its tags attached.'),
  ('00000000-0000-4000-8000-000000000001', 'sizing', 'Size help', 'Customers can ask for measurements before ordering. The owner should confirm measurements when a requested size is unavailable.')
on conflict (shop_id, category, title) do update set
  content = excluded.content,
  is_active = true;
