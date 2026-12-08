-- =====================================================================================================
-- HeroWorks database  ·  Supabase (PostgreSQL 15+)
-- Run this whole file once in  Supabase → SQL Editor → New query → Run.
-- It is safe to read top to bottom: every table says who may read and who may change it.
--
-- The rules (enforced by the database itself, not by the website):
--   • Visitors (not signed in) can read the published site content, the public settings and free time slots. Nothing else.
--   • A customer can read ONLY their own bookings. They can only create or cancel a booking through the functions below,
--     which check the slot is free, the day is open and force the status to "pending" (the owner must approve).
--   • Staff can read and update all bookings, customers and inquiries.
--   • The owner can also change the site content, the settings and delete things.
--   • Nobody except the payment webhook (service role) can mark an order as paid by card.
-- =====================================================================================================

-- ---------------------------------------------------------------- helpers ----
create sequence if not exists public.job_seq start 1001;

-- ---------------------------------------------------------------- profiles ----
-- One row per signed-in person. `role` is what decides what they may do. It can only be changed from the Supabase dashboard / SQL.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null default '',
  phone      text not null default '',
  role       text not null default 'customer' check (role in ('customer', 'staff', 'owner')),
  cars       jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_phone_key on public.profiles (phone) where phone <> '';

-- Who am I? (security definer so the policies below can ask without being blocked by the policies themselves)
create or replace function public.my_role() returns text
  language sql stable security definer set search_path = public, pg_temp
  as $$ select role from public.profiles where id = auth.uid() $$;
create or replace function public.is_staff() returns boolean
  language sql stable security definer set search_path = public, pg_temp
  as $$ select coalesce((select role in ('staff', 'owner') from public.profiles where id = auth.uid()), false) $$;
create or replace function public.is_owner() returns boolean
  language sql stable security definer set search_path = public, pg_temp
  as $$ select coalesce((select role = 'owner' from public.profiles where id = auth.uid()), false) $$;

-- When someone signs up, create their profile from the details the website sends (name, phone). Always a customer.
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, name, phone)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 80), regexp_replace(coalesce(new.raw_user_meta_data ->> 'phone', ''), '\D', '', 'g'))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- A customer may edit name / phone / saved cars but NEVER their own role (column-level permission, see GRANTs at the end).

-- ---------------------------------------------------------------- site content (what the Home page / catalog show) ----
-- One row, key 'main'. `data` has exactly the same shape as the published file content/site.js:  { hero, cats, products }.
-- With this table the owner's "Publish" is instant: no zip, no GitHub upload.
create table if not exists public.site_content (
  key        text primary key,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.site_content enable row level security;
drop policy if exists site_content_read on public.site_content;
create policy site_content_read on public.site_content for select to anon, authenticated using (true);
drop policy if exists site_content_write on public.site_content;
create policy site_content_write on public.site_content for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------------------------------------------------------------- settings ----
create table if not exists public.settings (
  key       text primary key,
  value     jsonb not null,
  is_public boolean not null default false
);
alter table public.settings enable row level security;
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to anon, authenticated using (is_public or public.is_staff());
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all to authenticated using (public.is_owner()) with check (public.is_owner());
insert into public.settings (key, value, is_public) values
  ('workHours',   '{"start": 9, "end": 20, "fridayStart": 16}', true),
  ('bays',        '4', true),
  ('bookingDays', '30', true),
  ('closedDates', '[]', true),
  ('about',       '{"ar": "", "en": ""}', true)
on conflict (key) do nothing;

create or replace function public.setting(p_key text) returns jsonb
  language sql stable security definer set search_path = public, pg_temp
  as $$ select value from public.settings where key = p_key $$;

-- ---------------------------------------------------------------- working hours (the same calendar maths as js/pricing.js) ----
-- Shop time zone. Kuwait has no daylight saving.
create or replace function public.shop_tz() returns text language sql immutable as $$ select 'Asia/Kuwait' $$;

-- {open hour, close hour} for a day, or null when the shop is closed that day.
create or replace function public.day_hours(p_day date) returns int[]
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare w jsonb := public.setting('workHours'); begin
  if (public.setting('closedDates') ? to_char(p_day, 'YYYY-MM-DD')) then return null; end if;
  return array[ case when extract(dow from p_day) = 5 then (w ->> 'fridayStart')::int else (w ->> 'start')::int end, (w ->> 'end')::int ];
end $$;

-- When will `p_minutes` of work, started at `p_from`, be finished? Hours when the shop is closed do not count.
create or replace function public.add_work(p_from timestamptz, p_minutes int) returns timestamptz
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t timestamp := p_from at time zone public.shop_tz(); left_m numeric := greatest(0, p_minutes); h int[]; o timestamp; c timestamp; avail numeric;
begin
  for i in 1..400 loop
    h := public.day_hours(t::date);
    if h is null then t := (t::date + 1)::timestamp; continue; end if;
    o := t::date + make_interval(hours => h[1]); c := t::date + make_interval(hours => h[2]);
    if t < o then t := o; end if;
    if t >= c then t := (t::date + 1)::timestamp; continue; end if;
    if left_m = 0 then return t at time zone public.shop_tz(); end if;
    avail := extract(epoch from (c - t)) / 60;
    if left_m <= avail then return (t + make_interval(secs => left_m * 60)) at time zone public.shop_tz(); end if;
    left_m := left_m - avail; t := (t::date + 1)::timestamp;
  end loop;
  return t at time zone public.shop_tz();
end $$;

-- ---------------------------------------------------------------- bookings ----
create table if not exists public.jobs (
  id              text primary key default ('J-' || nextval('public.job_seq')),
  user_id         uuid references auth.users (id) on delete set null,
  customer        jsonb not null,                       -- { name, phone }
  car             jsonb not null,
  items           jsonb not null,                       -- [{ pid, qty, sel, price }]
  total           numeric(10, 3) not null check (total >= 0),
  duration_min    int not null check (duration_min between 1 and 6000),
  appt_date       date,                                 -- the appointment (null for a walk-in with no appointment)
  appt_time       text,                                 -- 'HH:MM'
  start_from      timestamptz not null,
  eta_at          timestamptz not null,
  status          text not null check (status in ('pending', 'booked', 'received', 'in_progress', 'qc', 'ready', 'delivered', 'cancelled')),
  payment         text not null default 'cash' check (payment in ('knet', 'apple', 'deema', 'taly', 'cash')),
  paid            boolean not null default false,
  paid_at         timestamptz,
  notes           text not null default '' check (length(notes) <= 1000),
  internal_note   text not null default '',
  lang            text not null default 'ar',
  bay             int,
  updates         jsonb not null default '[]'::jsonb,
  approvals       jsonb not null default '[]'::jsonb,
  created_at      timestamptz not null default now(),
  received_at     timestamptz, started_at timestamptz, ready_at timestamptz, delivered_at timestamptz
);
create index if not exists jobs_user_idx on public.jobs (user_id);
create index if not exists jobs_status_idx on public.jobs (status);
create index if not exists jobs_start_idx on public.jobs (start_from);

alter table public.jobs enable row level security;
drop policy if exists jobs_read on public.jobs;
create policy jobs_read on public.jobs for select to authenticated using (user_id = auth.uid() or public.is_staff());
drop policy if exists jobs_staff_insert on public.jobs;
create policy jobs_staff_insert on public.jobs for insert to authenticated with check (public.is_staff());      -- walk-ins; customers use create_booking()
drop policy if exists jobs_staff_update on public.jobs;
create policy jobs_staff_update on public.jobs for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists jobs_owner_delete on public.jobs;
create policy jobs_owner_delete on public.jobs for delete to authenticated using (public.is_owner());

-- Which hours of a day are how full. Contains no personal data, so visitors may call it.
create or replace function public.slot_usage(p_date date) returns table (hour int, used int, bays int)
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare h int[] := public.day_hours(p_date); b int := coalesce((public.setting('bays'))::int, 4); hr int; at_ts timestamptz;
begin
  if h is null then return; end if;
  for hr in h[1] .. h[2] - 1 loop
    at_ts := (p_date::timestamp + make_interval(hours => hr)) at time zone public.shop_tz();
    hour := hr; bays := b;
    select count(*)::int into used from public.jobs j where j.status in ('pending', 'booked', 'received', 'in_progress', 'qc') and j.start_from <= at_ts and at_ts < j.eta_at;
    return next;
  end loop;
end $$;

-- A customer books. Always lands as "pending" (the owner approves it). Checks: signed in, day open, inside the booking window,
-- a free bay at that hour. The lock stops two people taking the last bay at the same moment.
create or replace function public.create_booking(p_car jsonb, p_items jsonb, p_date date, p_hour int, p_duration int,
                                                 p_notes text default '', p_payment text default 'cash', p_lang text default 'ar')
returns public.jobs language plpgsql security definer set search_path = public, pg_temp as $$
declare me public.profiles; h int[]; start_ts timestamptz; used_n int; b int := coalesce((public.setting('bays'))::int, 4); win int := coalesce((public.setting('bookingDays'))::int, 30);
        total_n numeric := 0; it jsonb; j public.jobs; today date := (now() at time zone public.shop_tz())::date;
begin
  if auth.uid() is null then raise exception 'not_logged_in' using errcode = 'P0001'; end if;
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'not_logged_in' using errcode = 'P0001'; end if;
  if p_car is null or jsonb_typeof(p_car) <> 'object' then raise exception 'no_car' using errcode = 'P0001'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then raise exception 'empty' using errcode = 'P0001'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'pid', '') = '' or (it ->> 'price') !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'bad_items' using errcode = 'P0001'; end if;
    total_n := total_n + (it ->> 'price')::numeric;
  end loop;
  if p_date is null or p_hour is null then raise exception 'no_slot' using errcode = 'P0001'; end if;
  if p_date < today or p_date > today + win then raise exception 'slot_closed' using errcode = 'P0001'; end if;
  h := public.day_hours(p_date);
  if h is null or p_hour < h[1] or p_hour >= h[2] then raise exception 'slot_closed' using errcode = 'P0001'; end if;
  start_ts := (p_date::timestamp + make_interval(hours => p_hour)) at time zone public.shop_tz();
  if start_ts <= now() then raise exception 'slot_closed' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('slot:' || p_date::text));
  select count(*)::int into used_n from public.jobs x where x.status in ('pending', 'booked', 'received', 'in_progress', 'qc') and x.start_from <= start_ts and start_ts < x.eta_at;
  if used_n >= b then raise exception 'slot_full' using errcode = 'P0001'; end if;
  insert into public.jobs (user_id, customer, car, items, total, duration_min, appt_date, appt_time, start_from, eta_at, status, payment, notes, lang, updates)
  values (me.id, jsonb_build_object('name', me.name, 'phone', me.phone), p_car, p_items, total_n, greatest(1, least(6000, coalesce(p_duration, 60))), p_date, to_char(p_hour, 'FM00') || ':00',
          start_ts, public.add_work(start_ts, greatest(1, least(6000, coalesce(p_duration, 60)))), 'pending', case when p_payment in ('knet', 'apple', 'deema', 'taly', 'cash') then p_payment else 'cash' end,
          left(coalesce(p_notes, ''), 1000), case when p_lang = 'en' then 'en' else 'ar' end,
          jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'status', 'status', 'pending')))
  returning * into j;
  return j;
end $$;

-- A customer withdraws their own request / booking (only while it has not started).
create or replace function public.cancel_my_booking(p_id text) returns public.jobs
  language plpgsql security definer set search_path = public, pg_temp as $$
declare j public.jobs; begin
  select * into j from public.jobs where id = p_id and user_id = auth.uid() for update;
  if j.id is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if j.status not in ('pending', 'booked') then raise exception 'too_late' using errcode = 'P0001'; end if;
  update public.jobs set status = 'cancelled', updates = updates || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'status', 'status', 'cancelled')) where id = p_id returning * into j;
  return j;
end $$;

-- ---------------------------------------------------------------- inquiries (the website assistant) ----
create table if not exists public.leads (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  status     text not null default 'new' check (status in ('new', 'done')),
  name       text not null check (length(name) between 1 and 80),
  phone      text not null check (phone ~ '^[0-9]{8,15}$'),
  car_text   text not null default '' check (length(car_text) <= 200),
  services   jsonb not null default '[]'::jsonb,
  wanted     text not null default '' check (length(wanted) <= 200),
  notes      text not null default '' check (length(notes) <= 1000),
  lang       text not null default 'ar'
);
alter table public.leads enable row level security;
drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to anon, authenticated with check (status = 'new');
drop policy if exists leads_staff_read on public.leads;
create policy leads_staff_read on public.leads for select to authenticated using (public.is_staff());
drop policy if exists leads_staff_update on public.leads;
create policy leads_staff_update on public.leads for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists leads_owner_delete on public.leads;
create policy leads_owner_delete on public.leads for delete to authenticated using (public.is_owner());

-- ---------------------------------------------------------------- payments ----
-- Only the payment webhook (service role key, kept secret on the server) writes here. See backend/edge-functions/payment-webhook.
create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  job_id       text not null references public.jobs (id) on delete cascade,
  provider     text not null,
  provider_ref text not null,
  amount       numeric(10, 3) not null check (amount >= 0),
  currency     text not null default 'KWD',
  status       text not null check (status in ('initiated', 'paid', 'failed', 'refunded')),
  raw          jsonb,
  created_at   timestamptz not null default now(),
  unique (provider, provider_ref)
);
alter table public.payments enable row level security;
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (public.is_staff() or exists (select 1 from public.jobs j where j.id = job_id and j.user_id = auth.uid()));

create or replace function public.payment_sync() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'paid' then update public.jobs set paid = true, paid_at = coalesce(paid_at, now()) where id = new.job_id;
  elsif new.status = 'refunded' then update public.jobs set paid = false where id = new.job_id; end if;
  return new;
end $$;
drop trigger if exists payments_sync on public.payments;
create trigger payments_sync after insert or update of status on public.payments for each row execute function public.payment_sync();

-- ---------------------------------------------------------------- audit trail (who changed what) ----
create table if not exists public.audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  uuid,
  action text not null,
  target text,
  detail jsonb
);
alter table public.audit_log enable row level security;
drop policy if exists audit_owner_read on public.audit_log;
create policy audit_owner_read on public.audit_log for select to authenticated using (public.is_owner());

create or replace function public.audit_jobs() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then insert into public.audit_log (actor, action, target, detail) values (auth.uid(), 'job_deleted', old.id, jsonb_build_object('total', old.total, 'status', old.status));
  elsif new.status is distinct from old.status or new.paid is distinct from old.paid then
    insert into public.audit_log (actor, action, target, detail) values (auth.uid(), 'job_changed', new.id, jsonb_build_object('status', jsonb_build_array(old.status, new.status), 'paid', jsonb_build_array(old.paid, new.paid)));
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists jobs_audit on public.jobs;
create trigger jobs_audit after update or delete on public.jobs for each row execute function public.audit_jobs();

create or replace function public.audit_content() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.audit_log (actor, action, target) values (auth.uid(), 'site_content_' || lower(tg_op), coalesce(new.key, old.key));
  return coalesce(new, old);
end $$;
drop trigger if exists content_audit on public.site_content;
create trigger content_audit after insert or update or delete on public.site_content for each row execute function public.audit_content();

-- ---------------------------------------------------------------- file storage (pictures and videos from the owner) ----
-- Supabase Storage bucket "media": everyone can view the files, only the owner can upload / replace / delete.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;
  end if;
end $$;
do $$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists media_read on storage.objects;
    create policy media_read on storage.objects for select to anon, authenticated using (bucket_id = 'media');
    drop policy if exists media_owner_write on storage.objects;
    create policy media_owner_write on storage.objects for all to authenticated using (bucket_id = 'media' and public.is_owner()) with check (bucket_id = 'media' and public.is_owner());
  end if;
end $$;

-- ---------------------------------------------------------------- permissions (second lock behind the row rules) ----
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.site_content, public.settings to anon, authenticated;
grant insert on public.leads to anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.jobs, public.payments, public.leads, public.audit_log to authenticated;
grant update (name, phone, cars) on public.profiles to authenticated;           -- never `role`
grant insert, update, delete on public.site_content, public.settings to authenticated;   -- row rules limit these to the owner
grant insert, update, delete on public.jobs to authenticated;                    -- row rules limit these to staff / owner
grant update, delete on public.leads to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.my_role(), public.is_staff(), public.is_owner() to anon, authenticated;
grant execute on function public.slot_usage(date) to anon, authenticated;
grant execute on function public.create_booking(jsonb, jsonb, date, int, int, text, text, text) to authenticated;
grant execute on function public.cancel_my_booking(text) to authenticated;
-- setting / day_hours / add_work / handle_new_user / audit_* / payment_sync are internal: run by the database, not callable from the website.

-- ---------------------------------------------------------------- live updates for the workshop board ----
-- Lets the staff screen refresh the moment a booking changes (Supabase Realtime). Skipped when Realtime is not present.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.jobs; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.leads; exception when duplicate_object then null; end;
  end if;
end $$;
