-- Run each query separately in the Supabase SQL editor BEFORE the migration, and send me / compare the results.

-- 1. Values the app must match (statuses)
select order_status, escrow_status, dispute_status, count(*) from public.orders group by 1, 2, 3;
-- 2. Roles and zones in use
select role, count(*) from public.profiles group by 1;
select city_zone, count(*) from public.profiles group by 1;
-- 3. Birthday month convention (expect 1..12)
select min(birthday_month), max(birthday_month) from public.profiles;
-- 4. Your settlement function: its source and whether it is SECURITY DEFINER
select pg_get_functiondef(p.oid) as definition, p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'confirm_delivery_and_settle_order';
-- 5. Existing RLS state and policies
select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in ('profiles','items','orders','order_messages');
select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' order by tablename, policyname;
-- 6. Triggers that might already create profiles / touch orders
select event_object_table, trigger_name, action_statement from information_schema.triggers where trigger_schema in ('public','auth') order by 1, 2;
-- 7. Foreign keys + constraints (to confirm nothing here conflicts)
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace and contype in ('f','c','u') order by 1, 2;
