-- Seven delivery regions, a lunch for each region, and up to 5 addresses each.
-- Run after 20261226100000_delivery_push_and_deletion.sql.

-- From the first two digits of the postal code, as given by the owner on 25 December 2026.
-- Together they cover all of Singapore. The app has the same list in src/lib/regions.ts.
create or replace function public.region_for_postal_code(postal_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when left(postal_code, 2) between '01' and '08' then 'Central'
    when left(postal_code, 2) between '09' and '16' then 'South-West'
    when left(postal_code, 2) between '17' and '30' then 'Central'
    when left(postal_code, 2) between '31' and '41' then 'City Fringe'
    when left(postal_code, 2) between '42' and '52' then 'East'
    when left(postal_code, 2) between '53' and '57' then 'North-East'
    when left(postal_code, 2) between '58' and '71' then 'West'
    when left(postal_code, 2) between '72' and '80' then 'North'
    when left(postal_code, 2) = '81' then 'East'
    when left(postal_code, 2) = '82' then 'North-East'
  end
$$;

-- Made again, so that saved addresses get their new region.
alter table public.addresses drop column region;
alter table public.addresses add column region text
  generated always as (public.region_for_postal_code(postal_code)) stored;

-- The CBD is now part of Central. Menus and orders keep their other regions.
alter table public.menus drop constraint menus_region_check;
update public.menus set region = 'Central' where region = 'CBD';
update public.orders set region = 'Central' where region = 'CBD';
alter table public.menus add constraint menus_region_check check (region in
  ('Central', 'South-West', 'City Fringe', 'East', 'North-East', 'West', 'North'));

-- Each region can have its own lunch on the same day. Lamprais has no region.
alter table public.menus drop constraint menus_one_per_day;
create unique index menus_one_per_day_and_region
  on public.menus (delivery_date, coalesce(region, ''));

-- Any mix of home, work and other addresses, up to 5.
alter table public.addresses drop constraint addresses_user_id_kind_key;
alter table public.addresses drop constraint addresses_kind_check;
alter table public.addresses add constraint addresses_kind_check
  check (kind in ('home', 'work', 'other'));
create index addresses_user on public.addresses (user_id);

create function public.limit_addresses()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- One at a time for each customer, so two phones can't both add the fifth.
  perform pg_advisory_xact_lock(hashtextextended('addresses ' || new.user_id, 0));
  if (select count(*) from public.addresses where user_id = new.user_id) >= 5 then
    raise exception 'You can save up to 5 addresses. Delete one first, then add the new one.';
  end if;
  return new;
end
$$;

create trigger limit_addresses before insert on public.addresses
  for each row execute function public.limit_addresses();

revoke all on function public.limit_addresses from public, anon, authenticated;
