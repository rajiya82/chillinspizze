-- Admins, and the menus they publish.

-- Who is an admin. The app can never read or change this table: the owner adds
-- a row in the Supabase dashboard, using the Clerk user ID.
create table public.admins (
  user_id text primary key check (user_id ~ '^user_[A-Za-z0-9]+$'),
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- Tells the signed-in user whether they are an admin, and nothing about others.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = public.current_user_id())
$$;

create table public.menus (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lunch', 'lamprais')),
  -- One menu per day.
  delivery_date date not null constraint menus_one_per_day unique,
  region text check (region in ('CBD', 'East', 'West')),
  curries text[],
  salad text check (char_length(btrim(salad)) between 1 and 60),
  -- Money is in cents, so totals are always exact.
  price_cents integer not null check (price_cents between 1 and 50000),
  delivery_fee_cents integer not null check (delivery_fee_cents between 0 and 50000),
  deadline timestamptz not null,
  -- Null means unlimited.
  meal_limit integer check (meal_limit between 1 and 10000),
  published_by text not null,
  published_at timestamptz not null default now(),
  -- isodow: Monday is 1, Sunday is 7.
  constraint menus_delivery_day check (
    (kind = 'lunch' and extract(isodow from delivery_date) in (1, 3, 5))
    or (kind = 'lamprais' and extract(isodow from delivery_date) in (6, 7))
  ),
  constraint menus_contents check (
    case kind
      when 'lunch' then
        region is not null and salad is not null and curries is not null and cardinality(curries) = 3
      else region is null and salad is null and curries is null
    end
  ),
  -- Deliveries start at 10:30 am.
  constraint menus_deadline_before_delivery check (
    deadline < (delivery_date + time '10:30') at time zone 'Asia/Singapore'
  )
);

-- Lamprais is sold on Saturday or Sunday, not both.
create unique index menus_one_lamprais_per_weekend
  on public.menus ((delivery_date - extract(isodow from delivery_date)::integer))
  where kind = 'lamprais';

create table public.menu_proteins (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references public.menus (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  -- Added to the menu price.
  price_cents integer not null check (price_cents between 0 and 50000),
  position smallint not null
);

create unique index menu_proteins_unique_name on public.menu_proteins (menu_id, lower(name));

alter table public.menus enable row level security;
alter table public.menu_proteins enable row level security;

-- Signed-in customers read menus. Nobody writes directly: publish_menu does it.
revoke all on public.menus, public.menu_proteins from anon, authenticated;
grant select (id, kind, delivery_date, region, curries, salad, price_cents,
  delivery_fee_cents, deadline, meal_limit, published_at) on public.menus to authenticated;
grant select on public.menu_proteins to authenticated;

create policy "Signed-in users read menus" on public.menus
  for select to authenticated using (true);
create policy "Signed-in users read menu proteins" on public.menu_proteins
  for select to authenticated using (true);

-- Checks and saves a whole menu, or nothing at all.
-- proteins is a list like [{"name": "Chicken", "price_cents": 300}], for lunch only.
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
  meal_limit integer default null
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
    delivery_fee_cents, deadline, meal_limit, published_by)
  values (publish_menu.kind, publish_menu.delivery_date, publish_menu.region,
    coalesce(clean_curries, publish_menu.curries), btrim(publish_menu.salad),
    publish_menu.price_cents, publish_menu.delivery_fee_cents, publish_menu.deadline,
    publish_menu.meal_limit, public.current_user_id())
  returning id into new_id;

  insert into public.menu_proteins (menu_id, name, price_cents, position)
  select new_id, btrim(p ->> 'name'), (p ->> 'price_cents')::integer, n
  from jsonb_array_elements(
    coalesce(publish_menu.proteins, '[{"name": "Chicken", "price_cents": 0}]')
  ) with ordinality as t (p, n);

  return new_id;
end
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.publish_menu from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.publish_menu to authenticated;
