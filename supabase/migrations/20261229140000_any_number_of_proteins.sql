-- A lunch can have one protein or as many as the admin likes, instead of 2 or 3.
-- Run after 20261229100000_tell_everyone_about_menus.sql.

do $$
begin
  if to_regprocedure('public.announce_menus(uuid[])') is null then
    raise exception 'Run 20261229100000_tell_everyone_about_menus.sql first.';
  end if;
end
$$;

-- As before, except for the number of proteins.
create or replace function public.save_menu(
  kind text,
  delivery_date date,
  price_cents integer,
  delivery_fee_cents integer,
  deadline timestamptz,
  region text default null,
  curries text[] default null,
  salad text default null,
  proteins jsonb default null,
  meal_limit integer default null,
  photo_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  clean_curries text[];
begin
  if not public.is_admin() then
    raise exception 'Only admins can publish a menu.' using errcode = '42501';
  end if;
  if save_menu.deadline is null or save_menu.deadline <= now() then
    raise exception 'The order deadline has already passed.';
  end if;

  if save_menu.kind = 'lunch' then
    select array_agg(btrim(c) order by n) into clean_curries
      from unnest(save_menu.curries) with ordinality as t (c, n)
      where char_length(btrim(c)) between 1 and 60;
    if coalesce(cardinality(clean_curries), 0) <> 3 or cardinality(save_menu.curries) <> 3 then
      raise exception 'A lunch menu needs 3 curries.';
    end if;
    if jsonb_typeof(save_menu.proteins) is distinct from 'array'
      or jsonb_array_length(save_menu.proteins) < 1 then
      raise exception 'A lunch menu needs at least one protein.';
    end if;
  elsif save_menu.proteins is not null then
    raise exception 'Lamprais always comes with chicken.';
  end if;

  insert into public.menus (kind, delivery_date, region, curries, salad, price_cents,
    delivery_fee_cents, deadline, meal_limit, photo_path, published_by)
  values (save_menu.kind, save_menu.delivery_date, save_menu.region,
    coalesce(clean_curries, save_menu.curries), btrim(save_menu.salad),
    save_menu.price_cents, save_menu.delivery_fee_cents, save_menu.deadline,
    save_menu.meal_limit, save_menu.photo_path, public.current_user_id())
  returning id into new_id;

  insert into public.menu_proteins (menu_id, name, price_cents, photo_path, position)
  select new_id, btrim(p ->> 'name'), (p ->> 'price_cents')::integer, p ->> 'photo_path', n
  from jsonb_array_elements(
    coalesce(save_menu.proteins, '[{"name": "Chicken", "price_cents": 0}]')
  ) with ordinality as t (p, n);

  return new_id;
end
$$;
