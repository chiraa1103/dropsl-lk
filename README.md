# DropSL.lk (Supabase + Vercel)

Mobile-first marketplace: anonymous seller IDs, strict in-app chat (contact blocker), escrow + 4-digit delivery PIN,
mandatory dispatch photo, delivery-agent picker + fee calculator, tiered commission, loyalty/birthday bonus, disputes
and fraud strikes. EN | සිං | தமிழ். Static site (React/htm/Tailwind from CDNs) - no bundler needed.

## 1. Database (Supabase SQL editor)
1. Run each query in `supabase/verify.sql`, one at a time. Compare with the ASSUMPTIONS at the top of the migration
   (status/role values, birthday month = 1..12, `city_zone` values). If yours differ, edit the migration AND
   copy `config.overrides.example.json` to `config.overrides.json` with your values.
2. Run `supabase/001_dropsl_additive.sql`. It never drops or recreates your tables; it adds columns, tables, RPCs,
   RLS policies, the private `dispatch-proofs` bucket and realtime. It is idempotent.
3. Review section 8 (HARDENING) of the migration and apply it once you confirm your
   `confirm_delivery_and_settle_order` is SECURITY DEFINER. Also remove any older permissive policies shown by verify.sql #5.
4. Your `confirm_delivery_and_settle_order` should refuse to settle while `orders.dispute_status = 'open'`.

## 2. Supabase Auth
Authentication > Providers: enable Google and Apple (OAuth client IDs), Phone (needs an SMS provider such as Twilio;
default OTP is 6 digits) and Email. Authentication > URL Configuration: add your Vercel URL and `http://localhost:3000`
to Site URL / Redirect URLs.

## 3. Make yourself admin
After you sign in once: `update public.profiles set role = 'admin' where id = '<your auth.users id>';`

## 4. Deploy
Push to GitHub, import the repo in Vercel (no framework preset), and add environment variables
`SUPABASE_URL` and `SUPABASE_ANON_KEY` (anon/public key only; the build refuses a service_role key).
Set `SHOW_ROLE_SWITCHER=false` for production. Local: `export` the two vars, then `npm run dev`.

## How the app talks to Supabase
- Reads: `items`, `public_sellers`, `orders` (never `delivery_pin`), `order_messages`, `app_settings` (RLS-filtered).
- Writes by RPC only: `dropsl_save_profile`, `dropsl_place_order` (server computes price/fee/promo/points),
  `dropsl_dispatch_order`, `dropsl_open_dispute`, `dropsl_resolve_dispute`, `dropsl_admin_strike`,
  `dropsl_set_profit_mode`, and your `confirm_delivery_and_settle_order`. The PIN is read with `dropsl_my_pin` (buyer only).
- Direct writes: `order_messages`, `custom_requests`, `items` (own rows) and Storage uploads, each guarded by RLS.
- Every failure shows the exact Supabase error (`where: message (code) - details Hint: ...`).

## Test checklist
1. Sign in (email link is easiest) -> onboarding. 2. Seller: add an item. 3. Buyer (second account): buy it, reveal PIN.
4. Seller: upload proof photo, (waybill for Koombiyo/Domex), Mark Out for Delivery. 5. Chat both ways; try `0771234567`.
6. Seller/Admin: enter PIN -> toast with payout, commission %, points. 7. Buyer: Report a problem on another order; admin resolves/strikes.

## Known limits
- SQL and the app were written without access to your database or a browser; run the checklist before going live.
- No payment gateway: "escrow" is a ledger state. Connect a PSP before real money moves.
- Tailwind Play CDN is fine for a prototype; switch to a Tailwind build before heavy traffic.
- Seller zone comes from `profiles.city_zone` (metro/colombo, suburb, else outstation).
