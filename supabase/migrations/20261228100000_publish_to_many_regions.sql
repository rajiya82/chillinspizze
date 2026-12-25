-- Publishes the same lunch to several regions at once: one menu for each region, or
-- none at all if any of them can't be published.
-- Run after 20261227140000_delete_menus.sql.

-- It runs as the person who calls it, and publish_menu checks that they are an admin.
create function public.publish_lunches(
  regions text[],
  delivery_date date,
  price_cents integer,
  delivery_fee_cents integer,
  deadline timestamptz,
  curries text[],
  salad text,
  proteins jsonb,
  meal_limit integer default null,
  photo_path text default null
)
returns uuid[]
language plpgsql
set search_path = ''
as $$
declare
  one_region text;
  ids uuid[] := '{}';
begin
  if coalesce(cardinality(publish_lunches.regions), 0) = 0 then
    raise exception 'Choose a region first.';
  end if;
  foreach one_region in array publish_lunches.regions loop
    ids := ids || public.publish_menu(
      kind => 'lunch',
      delivery_date => publish_lunches.delivery_date,
      price_cents => publish_lunches.price_cents,
      delivery_fee_cents => publish_lunches.delivery_fee_cents,
      deadline => publish_lunches.deadline,
      region => one_region,
      curries => publish_lunches.curries,
      salad => publish_lunches.salad,
      proteins => publish_lunches.proteins,
      meal_limit => publish_lunches.meal_limit,
      photo_path => publish_lunches.photo_path
    );
  end loop;
  return ids;
end
$$;

revoke all on function public.publish_lunches from public, anon;
grant execute on function public.publish_lunches to authenticated;
