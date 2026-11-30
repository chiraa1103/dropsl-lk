-- =====================================================================================
-- DropSL.lk  |  ADDITIVE migration for your EXISTING Supabase schema
-- Existing tables are NOT dropped or recreated. Everything here is idempotent (safe to re-run).
--
-- RUN supabase/verify.sql FIRST and compare with these ASSUMPTIONS (edit this file if they differ):
--   orders.order_status  : 'placed' -> 'out_for_delivery' -> 'delivered'
--   orders.escrow_status : 'held' -> 'released'
--   profiles.role        : 'buyer' | 'seller' | 'admin'
--   profiles.birthday_month : 1..12      profiles.city_zone : contains metro/colombo | suburb | else = outstation
--   your RPC confirm_delivery_and_settle_order(p_order_id uuid, p_entered_pin text, p_birthday_bonus_points int) exists
--
-- NOTE: this enables Row Level Security on the app tables. If RLS was OFF, any other client that relied
-- on open access will lose it. All writes from this app go through SECURITY DEFINER functions below.
-- =====================================================================================

-- ---------- 1. Columns (spec'd ones already exist -> no-ops; the rest are new) ----------
alter table public.profiles add column if not exists fraud_strikes int not null default 0;
alter table public.profiles add column if not exists is_banned boolean not null default false;
alter table public.profiles add column if not exists birthday_locked_at timestamptz;
alter table public.orders   add column if not exists dispute_status text;
alter table public.orders   add column if not exists dispute_reason text;
alter table public.orders   add column if not exists unboxing_proof_url text;
alter table public.orders   add column if not exists waybill text;
alter table public.orders   add column if not exists promo_discount_lkr numeric not null default 0;
alter table public.orders   add column if not exists promo_code text;

-- ---------- 2. New tables ----------
create table if not exists public.app_settings (key text primary key, value text not null);
insert into public.app_settings(key, value) values ('profit_mode', 'standard') on conflict (key) do nothing;

create table if not exists public.custom_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id),
  title text not null check (length(title) between 2 and 200),
  category text,
  budget_lkr numeric,
  details text check (length(details) <= 1000),
  created_at timestamptz not null default now()
);
-- Sellers see requests WITHOUT the buyer's identity:
create or replace view public.custom_requests_public as
  select id, title, category, budget_lkr, details, created_at from public.custom_requests;
grant select on public.custom_requests_public to authenticated;

-- ---------- 3. Helper functions ----------
create or replace function public.dropsl_is_admin() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

-- Server-side twin of the browser contact blocker (returns reason or NULL). lenient = tracking/waybill fields.
create or replace function public.dropsl_contact_reason(t text, lenient boolean default false) returns text
language plpgsql immutable as $$
declare s text := lower(coalesce(t, ''));
        d text := regexp_replace(lower(coalesce(t, '')), '[^0-9]', '', 'g');
        l text := regexp_replace(lower(coalesce(t, '')), '[^a-z]', '', 'g');
begin
  if s ~ '@|\(at\)|\[at\]' then return 'email'; end if;
  if not lenient and s ~ '(https?:|www\.|[a-z0-9-]+\s?\.\s?(com|lk|net|org|io|me|co|app|ly|link)([^a-z0-9]|$))' then return 'url'; end if;
  if s ~ '(whats\s*app|insta|face\s*book|(^|[^a-z0-9])fb([^a-z0-9]|$)|tik\s*tok|telegram|(^|[^a-z0-9])tg([^a-z0-9]|$)|viber|snap\s*chat|wa\.me)'
     or l ~ '(whatsapp|instagram|facebook|tiktok|telegram|viber|snapchat)' then return 'social'; end if;
  if lenient then
    if s ~ '(^|[^0-9])(\+?94|0)7[0-9]{8}([^0-9]|$)' then return 'phone'; end if;
  else
    if s ~ '\+\s*9\s*4' or d ~ '(94|0)?7[0-9]{8}' or s ~ '(^|[^0-9])07[0-9x]' or length(d) >= 9 then return 'phone'; end if;
  end if;
  return null;
end $$;

-- Chat + custom request safety net (the browser blocks first; this catches API-level bypasses).
-- Placeholders the app logs for blocked attempts look like '[blocked:phone]' and are stored with was_flagged = true.
create or replace function public.dropsl_block_contact_msg() returns trigger language plpgsql as $$
declare r text;
begin
  if tg_table_name = 'order_messages' and new.was_flagged is true then return new; end if;
  if tg_table_name = 'order_messages' then r := public.dropsl_contact_reason(new.message_text, false);
  else r := public.dropsl_contact_reason(coalesce(new.title,'') || ' ' || coalesce(new.details,''), false); end if;
  if r is not null then raise exception 'Blocked: % detected. Keep everything inside DropSL.lk.', r; end if;
  return new;
end $$;
drop trigger if exists trg_dropsl_block_contact on public.order_messages;
create trigger trg_dropsl_block_contact before insert on public.order_messages
  for each row execute function public.dropsl_block_contact_msg();
drop trigger if exists trg_dropsl_block_contact on public.custom_requests;
create trigger trg_dropsl_block_contact before insert on public.custom_requests
  for each row execute function public.dropsl_block_contact_msg();

create or replace function public.dropsl_zone(z text) returns text language sql immutable as
$$ select case when z ilike '%metro%' or z ilike '%colombo%' or z ilike '%same%' then 'metro'
                when z ilike '%suburb%' or z ilike '%nearby%' then 'suburb' else 'out' end $$;

-- ---------- 4. RPCs (every write the app makes) ----------
-- 4a. onboarding / profile (role can only become buyer|seller; birthday month locks 12 months)
create or replace function public.dropsl_save_profile(p_role text default null, p_zone text default null, p_birthday_month int default null)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare me public.profiles; code text; tries int := 0;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into profiles(id) values (auth.uid()) on conflict (id) do nothing;
  select * into me from profiles where id = auth.uid();
  if me.is_banned then raise exception 'Account is suspended'; end if;
  if p_role is not null then
    if p_role not in ('buyer','seller') then raise exception 'Invalid role'; end if;
    if me.role is distinct from 'admin' then update profiles set role = p_role where id = auth.uid(); end if;
  end if;
  if p_zone is not null then
    if p_zone not in ('metro','suburb','out') then raise exception 'Invalid zone'; end if;
    update profiles set city_zone = p_zone where id = auth.uid();
  end if;
  if p_birthday_month is not null then
    if p_birthday_month not between 1 and 12 then raise exception 'Invalid month'; end if;
    if me.birthday_month is distinct from p_birthday_month then
      if coalesce(me.birthday_locked, false) and (me.birthday_locked_at is null or me.birthday_locked_at > now() - interval '12 months') then
        raise exception 'Birthday month is locked%', case when me.birthday_locked_at is null then '' else ' until ' || (me.birthday_locked_at + interval '12 months')::date end;
      end if;
      update profiles set birthday_month = p_birthday_month, birthday_locked = true, birthday_locked_at = now() where id = auth.uid();
    end if;
  end if;
  select * into me from profiles where id = auth.uid();
  if me.role = 'seller' and me.seller_code is null then
    loop
      code := '#DSL-' || (1000 + floor(random() * 9000))::int; tries := tries + 1;
      begin update profiles set seller_code = code where id = auth.uid(); exit;
      exception when unique_violation then if tries > 10 then raise; end if; end;
    end loop;
  end if;
  select * into me from profiles where id = auth.uid();
  return me;
end $$;

-- 4b. place order: prices, delivery fee, promo and points are computed HERE (client numbers are never trusted)
create or replace function public.dropsl_place_order(
  p_item_id uuid, p_agent text, p_zone text, p_size text, p_redeem boolean default false, p_promo text default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare it public.items; sp public.profiles; me public.profiles; szone text; base int; dfee int;
        pct int := 0; pdisc numeric := 0; ptsdisc numeric := 0; mode text; o public.orders; code text := upper(trim(coalesce(p_promo, '')));
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into me from profiles where id = auth.uid();
  if not found then raise exception 'Complete your profile first'; end if;
  if me.is_banned then raise exception 'Account is suspended'; end if;
  select * into it from items where id = p_item_id and is_active;
  if not found then raise exception 'Item is not available'; end if;
  if it.seller_id = auth.uid() then raise exception 'You cannot buy your own item'; end if;
  select * into sp from profiles where id = it.seller_id;
  szone := dropsl_zone(sp.city_zone);
  if p_zone not in ('metro','suburb','out') or p_size not in ('light','medium','fragile') then raise exception 'Invalid zone or size'; end if;
  if p_agent not in ('pickme','uber','koombiyo','domex','local') then raise exception 'Unknown delivery agent'; end if;
  if p_agent in ('pickme','uber') and (p_zone = 'out' or szone = 'out') then raise exception 'Express agent is not available for this route. Try Koombiyo or Domex.'; end if;
  if p_agent = 'local' and (p_zone = 'out' or szone <> p_zone) then raise exception 'Seller Local Drop only works when seller and buyer are in the same zone'; end if;
  base := case p_agent
    when 'pickme'   then case p_zone when 'metro' then 450 else 650 end
    when 'uber'     then case p_zone when 'metro' then 500 else 700 end
    when 'koombiyo' then case p_zone when 'metro' then 350 when 'suburb' then 400 else 450 end
    when 'domex'    then case p_zone when 'metro' then 380 when 'suburb' then 420 else 480 end
    when 'local'    then case p_zone when 'metro' then 250 else 300 end end;
  dfee := base + case p_size when 'light' then 0 when 'medium' then 100 else 200 end;
  select value into mode from app_settings where key = 'profit_mode';
  if code <> '' then
    if code = 'DROPSL5' then pct := 5;
    elsif code = 'BOOST10' and mode = 'high' then pct := 10;
    else raise exception 'Invalid or inactive promo code'; end if;
  end if;
  pdisc := round(it.price_lkr * pct / 100);
  if p_redeem then
    if me.loyalty_points < 200 then raise exception 'You need 200 points to redeem'; end if;
    ptsdisc := case when me.birthday_month = extract(month from now())::int and me.completed_orders >= 1 then 150 else 100 end;
  end if;
  insert into orders (buyer_id, seller_id, item_id, delivery_agent, delivery_zone, item_price_lkr, delivery_fee_lkr,
                      points_discount_lkr, promo_discount_lkr, promo_code, total_payable_lkr, delivery_pin, escrow_status, order_status)
  values (auth.uid(), it.seller_id, it.id, p_agent, p_zone, it.price_lkr, dfee, ptsdisc, pdisc, nullif(code, ''),
          greatest(0, it.price_lkr - pdisc - ptsdisc) + dfee,
          lpad((floor(random() * 9000) + 1000)::int::text, 4, '0'), 'held', 'placed')
  returning * into o;
  if p_redeem then update profiles set loyalty_points = loyalty_points - 200 where id = auth.uid(); end if;
  return o;
end $$;

-- 4c. the buyer's PIN (only the buyer can read it)
create or replace function public.dropsl_my_pin(p_order_id uuid) returns text
language sql security definer stable set search_path = public as
$$ select delivery_pin from public.orders where id = p_order_id and buyer_id = auth.uid() $$;

-- 4d. seller dispatch: proof photo is mandatory; courier agents need a waybill; no contact info in tracking fields
create or replace function public.dropsl_dispatch_order(p_order_id uuid, p_photo text, p_tracking text default null, p_waybill text default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare o public.orders; r text;
begin
  select * into o from orders where id = p_order_id and seller_id = auth.uid() for update;
  if not found then raise exception 'Order not found'; end if;
  if o.order_status <> 'placed' then raise exception 'Order is not awaiting dispatch'; end if;
  if o.dispute_status = 'open' then raise exception 'Order has an open dispute'; end if;
  if coalesce(trim(p_photo), '') = '' or p_photo not like p_order_id::text || '/dispatch/%' then raise exception 'A dispatch proof photo is required'; end if;
  if o.delivery_agent in ('koombiyo','domex') and coalesce(trim(p_waybill), '') = '' then raise exception 'A waybill number is required for courier agents'; end if;
  r := dropsl_contact_reason(coalesce(p_tracking, '') || ' ' || coalesce(p_waybill, ''), true);
  if r is not null then raise exception 'Blocked: % detected in tracking/waybill', r; end if;
  update orders set order_status = 'out_for_delivery', dispatch_photo_url = p_photo,
         tracking_link = nullif(trim(p_tracking), ''), waybill = nullif(trim(p_waybill), '')
   where id = p_order_id returning * into o;
  return o;
end $$;

-- 4e. buyer opens a dispute (escrow must still be held). Your confirm_delivery_and_settle_order SHOULD also refuse
--     to settle while dispute_status = 'open' (add: if o.dispute_status = 'open' then raise exception ...).
create or replace function public.dropsl_open_dispute(p_order_id uuid, p_reason text, p_unboxing text default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare o public.orders; r text;
begin
  select * into o from orders where id = p_order_id and buyer_id = auth.uid() for update;
  if not found then raise exception 'Order not found'; end if;
  if o.escrow_status = 'released' then raise exception 'Escrow was already released for this order'; end if;
  if coalesce(o.dispute_status, 'none') <> 'none' then raise exception 'A dispute already exists for this order'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Please describe the problem (min 5 characters)'; end if;
  r := dropsl_contact_reason(p_reason, false);
  if r is not null then raise exception 'Blocked: % detected in the description', r; end if;
  if p_unboxing is not null and p_unboxing not like p_order_id::text || '/unboxing/%' then raise exception 'Invalid unboxing proof path'; end if;
  update orders set dispute_status = 'open', dispute_reason = trim(p_reason), unboxing_proof_url = p_unboxing
   where id = p_order_id returning * into o;
  return o;
end $$;

-- 4f. admin tools
create or replace function public.dropsl_resolve_dispute(p_order_id uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not dropsl_is_admin() then raise exception 'Admin only'; end if;
  update orders set dispute_status = 'resolved' where id = p_order_id and dispute_status = 'open' returning * into o;
  if not found then raise exception 'No open dispute for this order'; end if;
  return o;
end $$;

create or replace function public.dropsl_admin_strike(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s int; b boolean;
begin
  if not dropsl_is_admin() then raise exception 'Admin only'; end if;
  update profiles set fraud_strikes = fraud_strikes + 1, is_banned = (fraud_strikes + 1 >= 3) or is_banned
   where id = p_user returning fraud_strikes, is_banned into s, b;
  if not found then raise exception 'User not found'; end if;
  return jsonb_build_object('fraud_strikes', s, 'is_banned', b);
end $$;

create or replace function public.dropsl_set_profit_mode(p_mode text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not dropsl_is_admin() then raise exception 'Admin only'; end if;
  if p_mode not in ('standard','high') then raise exception 'Invalid mode'; end if;
  insert into app_settings(key, value) values ('profit_mode', p_mode) on conflict (key) do update set value = excluded.value;
  return p_mode;
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'dropsl_save_profile(text,text,int)','dropsl_place_order(uuid,text,text,text,boolean,text)','dropsl_my_pin(uuid)',
    'dropsl_dispatch_order(uuid,text,text,text)','dropsl_open_dispute(uuid,text,text)','dropsl_resolve_dispute(uuid)',
    'dropsl_admin_strike(uuid)','dropsl_set_profit_mode(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- 5. Row Level Security (policies are OR-ed with any you already have; review pg_policies) ----------
alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.orders enable row level security;
alter table public.order_messages enable row level security;
alter table public.app_settings enable row level security;
alter table public.custom_requests enable row level security;

drop policy if exists dropsl_profiles_read on public.profiles;
create policy dropsl_profiles_read on public.profiles for select using (id = auth.uid() or public.dropsl_is_admin());

drop policy if exists dropsl_items_read on public.items;
create policy dropsl_items_read on public.items for select using (
  is_active or seller_id = auth.uid() or public.dropsl_is_admin()
  or exists (select 1 from public.orders o where o.item_id = items.id and auth.uid() in (o.buyer_id, o.seller_id)));
drop policy if exists dropsl_items_write on public.items;
create policy dropsl_items_write on public.items for all using (seller_id = auth.uid()) with check (seller_id = auth.uid());

drop policy if exists dropsl_orders_read on public.orders;
create policy dropsl_orders_read on public.orders for select using (buyer_id = auth.uid() or seller_id = auth.uid() or public.dropsl_is_admin());
-- (no insert/update policies on orders: all writes go through the RPCs above)

drop policy if exists dropsl_msgs_read on public.order_messages;
create policy dropsl_msgs_read on public.order_messages for select using (
  public.dropsl_is_admin() or exists (select 1 from public.orders o where o.id = order_id and auth.uid() in (o.buyer_id, o.seller_id)));
drop policy if exists dropsl_msgs_send on public.order_messages;
create policy dropsl_msgs_send on public.order_messages for insert with check (
  sender_id = auth.uid() and exists (select 1 from public.orders o where o.id = order_id and auth.uid() in (o.buyer_id, o.seller_id)));

drop policy if exists dropsl_settings_read on public.app_settings;
create policy dropsl_settings_read on public.app_settings for select using (true);

drop policy if exists dropsl_creq_insert on public.custom_requests;
create policy dropsl_creq_insert on public.custom_requests for insert with check (buyer_id = auth.uid());
drop policy if exists dropsl_creq_read on public.custom_requests;
create policy dropsl_creq_read on public.custom_requests for select using (buyer_id = auth.uid() or public.dropsl_is_admin());

grant select on public.public_sellers to anon, authenticated;

-- ---------- 6. Storage: private bucket 'dispatch-proofs' ----------
-- Paths:  <order_id>/dispatch/<file>   (seller uploads)    <order_id>/unboxing/<file>   (buyer uploads)
insert into storage.buckets (id, name, public) values ('dispatch-proofs', 'dispatch-proofs', false) on conflict (id) do nothing;
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'dispatch-proofs';

drop policy if exists dropsl_proofs_read on storage.objects;
create policy dropsl_proofs_read on storage.objects for select to authenticated using (
  bucket_id = 'dispatch-proofs' and (public.dropsl_is_admin() or exists (
    select 1 from public.orders o where o.id::text = (storage.foldername(name))[1] and auth.uid() in (o.buyer_id, o.seller_id))));
drop policy if exists dropsl_proofs_insert on storage.objects;
create policy dropsl_proofs_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'dispatch-proofs' and exists (
    select 1 from public.orders o where o.id::text = (storage.foldername(name))[1] and (
      (o.seller_id = auth.uid() and (storage.foldername(name))[2] = 'dispatch') or
      (o.buyer_id  = auth.uid() and (storage.foldername(name))[2] = 'unboxing'))));

-- ---------- 7. Realtime ----------
do $$ begin
  begin alter publication supabase_realtime add table public.order_messages; exception when duplicate_object or undefined_object then null; end;
  begin alter publication supabase_realtime add table public.orders; exception when duplicate_object or undefined_object then null; end;
end $$;

-- ---------- 8. HARDENING (recommended; OPTIONAL because it depends on how YOUR RPC is written) ----------
-- Browsers should never be able to edit points/strikes/bans or read other people's PINs directly.
-- Only run this if confirm_delivery_and_settle_order is SECURITY DEFINER (see verify.sql, query 4):
--
-- revoke update, insert, delete on public.profiles from anon, authenticated;
-- revoke update, insert, delete on public.orders   from anon, authenticated;
-- revoke select on public.orders from anon, authenticated;
-- grant  select (id,buyer_id,seller_id,item_id,delivery_agent,delivery_zone,item_price_lkr,delivery_fee_lkr,points_discount_lkr,
--                promo_discount_lkr,promo_code,total_payable_lkr,commission_rate,dispatch_photo_url,tracking_link,waybill,
--                escrow_status,order_status,created_at,dispute_status,dispute_reason,unboxing_proof_url)
--        on public.orders to authenticated;       -- note: delivery_pin is deliberately NOT granted
-- Also drop any older permissive policies you find in verify.sql query 5 (e.g. "anyone can update orders").
