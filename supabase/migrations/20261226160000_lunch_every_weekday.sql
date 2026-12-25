-- Lunch on any weekday, Monday to Friday. Lamprais stays at weekends.
-- Run after 20261226140000_seven_regions_and_five_addresses.sql.

alter table public.menus drop constraint menus_delivery_day;
alter table public.menus add constraint menus_delivery_day check (
  (kind = 'lunch' and extract(isodow from delivery_date) between 1 and 5)
  or (kind = 'lamprais' and extract(isodow from delivery_date) in (6, 7))
);
