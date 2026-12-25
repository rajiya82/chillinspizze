-- A list of proteins that admins can add to, and photos for proteins and menus.
-- Run after 20261226160000_lunch_every_weekday.sql.

-- A photo is saved as its file name in the "menu-photos" bucket, never as a link to
-- somewhere else. Null means the photo that comes with the app.
create function public.is_photo_path(path text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$' $$;

revoke all on function public.is_photo_path from public, anon;
grant execute on function public.is_photo_path to authenticated;

create table public.proteins (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  photo_path text check (public.is_photo_path(photo_path)),
  created_at timestamptz not null default now()
);

create unique index proteins_unique_name on public.proteins (lower(btrim(name)));

-- The app has a photo for each of these.
insert into public.proteins (name) values
  ('Chicken Curry'), ('Devilled Chicken'), ('Fish Curry'), ('Fish Ambul Thiyal'), ('Prawn Curry'),
  ('Prawn Tempered'), ('Egg Curry'), ('Boiled Egg'), ('Egg Fry'), ('Omelet');

-- Only admins use this list. Customers see the copies on each published menu, so
-- changing or deleting a protein here never changes a menu.
alter table public.proteins enable row level security;
revoke all on public.proteins from anon, authenticated;
grant select, delete, insert (name, photo_path), update (name, photo_path)
  on public.proteins to authenticated;
create policy "Admins manage proteins" on public.proteins
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.menus add column photo_path text check (public.is_photo_path(photo_path));
alter table public.menu_proteins add column photo_path text check (public.is_photo_path(photo_path));
grant select (photo_path) on public.menus to authenticated;

-- As before, and saves the photos.
drop function public.publish_menu(text, date, integer, integer, timestamptz, text, text[], text, jsonb, integer);

create function public.publish_menu(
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
  if publish_menu.deadline is null or publish_menu.deadline <= now() then
    raise exception 'The order deadline has already passed.';
  end if;

  if publish_menu.kind = 'lunch' then
    select array_agg(btrim(c) order by n) into clean_curries
      from unnest(publish_menu.curries) with ordinality as t (c, n)
      where char_length(btrim(c)) between 1 and 60;
    if coalesce(cardinality(clean_curries), 0) <> 3 or cardinality(publish_menu.curries) <> 3 then
      raise exception 'A lunch menu needs 3 curries.';
    end if;
    if jsonb_typeof(publish_menu.proteins) is distinct from 'array'
      or jsonb_array_length(publish_menu.proteins) not between 2 and 3 then
      raise exception 'A lunch menu needs 2 or 3 proteins.';
    end if;
  elsif publish_menu.proteins is not null then
    raise exception 'Lamprais always comes with chicken.';
  end if;

  insert into public.menus (kind, delivery_date, region, curries, salad, price_cents,
    delivery_fee_cents, deadline, meal_limit, photo_path, published_by)
  values (publish_menu.kind, publish_menu.delivery_date, publish_menu.region,
    coalesce(clean_curries, publish_menu.curries), btrim(publish_menu.salad),
    publish_menu.price_cents, publish_menu.delivery_fee_cents, publish_menu.deadline,
    publish_menu.meal_limit, publish_menu.photo_path, public.current_user_id())
  returning id into new_id;

  insert into public.menu_proteins (menu_id, name, price_cents, photo_path, position)
  select new_id, btrim(p ->> 'name'), (p ->> 'price_cents')::integer, p ->> 'photo_path', n
  from jsonb_array_elements(
    coalesce(publish_menu.proteins, '[{"name": "Chicken", "price_cents": 0}]')
  ) with ordinality as t (p, n);

  return new_id;
end
$$;

revoke all on function public.publish_menu from public, anon;
grant execute on function public.publish_menu to authenticated;

-- As before, and includes the menu's photo.
create or replace function public.order_json(o public.orders)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'payment_status', o.payment_status,
    'address_kind', o.address_kind, 'street', o.street, 'unit', o.unit,
    'postal_code', o.postal_code, 'region', o.region,
    'meals_cents', o.meals_cents, 'delivery_fee_cents', o.delivery_fee_cents,
    'total_cents', o.total_cents, 'reason', o.decision_reason, 'created_at', o.created_at,
    'accepted_at', o.accepted_at, 'out_for_delivery_at', o.out_for_delivery_at,
    'delivered_at', o.delivered_at,
    'menu', (
      select jsonb_build_object('id', m.id, 'kind', m.kind, 'delivery_date', m.delivery_date,
        'region', m.region, 'deadline', m.deadline, 'photo_path', m.photo_path)
      from public.menus m where m.id = o.menu_id
    ),
    'customer', (
      select jsonb_build_object('user_id', p.user_id,
        'name', p.first_name || ' ' || p.last_name, 'phone', p.phone)
      from public.profiles p where p.user_id = o.user_id
    ),
    'meals', (
      select jsonb_agg(jsonb_build_object('protein', om.protein_name, 'quantity', om.quantity,
        'unit_price_cents', om.unit_price_cents, 'note', om.note) order by om.position)
      from public.order_meals om where om.order_id = o.id
    )
  )
$$;

-- Anyone can see the photos. Only admins can add them, as JPEGs up to 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('menu-photos', 'menu-photos', true, 5242880, array['image/jpeg']);
create policy "Admins add menu photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-photos' and (select public.is_admin()));
