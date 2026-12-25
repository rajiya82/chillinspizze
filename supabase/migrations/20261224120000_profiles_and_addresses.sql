-- Customer profiles and delivery addresses.
-- Logins live in Clerk. Rows are owned by the Clerk user ID in the token's "sub".

create function public.current_user_id()
returns text
language sql
stable
set search_path = ''
as $$ select nullif(auth.jwt() ->> 'sub', '') $$;

-- Weekday lunch regions, from the first two digits of the postal code.
-- Null means outside every lunch region: weekend lamprais only.
-- Areas confirmed by the owner on 25 December 2026.
create function public.region_for_postal_code(postal_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when left(postal_code, 2) between '01' and '08' then 'CBD'
    when left(postal_code, 2) between '38' and '52' then 'East'
    when left(postal_code, 2) = '81' then 'East'
    when left(postal_code, 2) between '11' and '13' then 'West'
    when left(postal_code, 2) between '60' and '68' then 'West'
  end
$$;

create table public.profiles (
  user_id text primary key default public.current_user_id(),
  first_name text not null check (char_length(btrim(first_name)) between 1 and 60),
  last_name text not null check (char_length(btrim(last_name)) between 1 and 60),
  phone text not null check (phone ~ '^\+65[3689][0-9]{7}$'),
  created_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default public.current_user_id(),
  kind text not null check (kind in ('home', 'work')),
  street text not null check (char_length(btrim(street)) between 3 and 120),
  unit text check (char_length(unit) <= 20),
  -- Singapore postal sectors run from 01 to 82.
  postal_code text not null check (postal_code ~ '^(0[1-9]|[1-7][0-9]|8[0-2])[0-9]{4}$'),
  -- Worked out by the database, so the app can never choose its own region.
  region text generated always as (public.region_for_postal_code(postal_code)) stored,
  created_at timestamptz not null default now(),
  unique (user_id, kind)
);

alter table public.profiles enable row level security;
alter table public.addresses enable row level security;

-- Start from no access, then grant only what the app uses.
revoke all on public.profiles, public.addresses from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.addresses to authenticated;

create policy "Customers read their own profile" on public.profiles
  for select to authenticated using (user_id = (select public.current_user_id()));
create policy "Customers create their own profile" on public.profiles
  for insert to authenticated with check (user_id = (select public.current_user_id()));
create policy "Customers update their own profile" on public.profiles
  for update to authenticated
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));

create policy "Customers read their own addresses" on public.addresses
  for select to authenticated using (user_id = (select public.current_user_id()));
create policy "Customers create their own addresses" on public.addresses
  for insert to authenticated with check (user_id = (select public.current_user_id()));
create policy "Customers update their own addresses" on public.addresses
  for update to authenticated
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
create policy "Customers delete their own addresses" on public.addresses
  for delete to authenticated using (user_id = (select public.current_user_id()));
