-- Closed menus are hidden from customers, admins can change a menu until its
-- deadline, and admins can look through every order.
-- Run after 20261226220000_testing_mode.sql.

-- ---------------------------------------------------------------------------
-- Customers only see menus they can still order. Admins see all of them.
-- ---------------------------------------------------------------------------

drop policy "Signed-in users read menus" on public.menus;
create policy "Customers read open menus, admins read all" on public.menus
  for select to authenticated
  using (deadline > now() or (select public.is_admin()));

-- The menu itself is only found here if the policy above allows it.
drop policy "Signed-in users read menu proteins" on public.menu_proteins;
create policy "Proteins follow their menu" on public.menu_proteins
  for select to authenticated
  using (exists (select 1 from public.menus m where m.id = menu_proteins.menu_id));

-- ---------------------------------------------------------------------------
-- Changing a published menu
-- ---------------------------------------------------------------------------

-- Changes a whole menu, or nothing at all. The day, region and kind stay the same,
-- because customers chose the menu for them. Orders keep the protein and price they
-- were placed with.
create function public.update_menu(
  menu_id uuid,
  price_cents integer,
  delivery_fee_cents integer,
  deadline timestamptz,
  curries text[] default null,
  salad text default null,
  proteins jsonb default null,
  meal_limit integer default null,
  photo_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
-- Settings have the same names as columns, so they are always written update_menu.name.
#variable_conflict use_column
declare
  menu public.menus;
  clean_curries text[];
begin
  perform public.check_admin();
  -- The same lock place_order takes, so an order never gets half of a change.
  select * into menu from public.menus where id = update_menu.menu_id for update;
  if not found then
    raise exception 'This menu is no longer available.';
  end if;
  if menu.deadline <= now() then
    raise exception 'Orders for this menu have closed, so it can''t be changed.';
  end if;
  if update_menu.deadline is null or update_menu.deadline <= now() then
    raise exception 'The order deadline has already passed.';
  end if;

  if menu.kind = 'lunch' then
    select array_agg(btrim(c) order by n) into clean_curries
      from unnest(update_menu.curries) with ordinality as t (c, n)
      where char_length(btrim(c)) between 1 and 60;
    if coalesce(cardinality(clean_curries), 0) <> 3 or cardinality(update_menu.curries) <> 3 then
      raise exception 'A lunch menu needs 3 curries.';
    end if;
    if jsonb_typeof(update_menu.proteins) is distinct from 'array'
      or jsonb_array_length(update_menu.proteins) not between 2 and 3 then
      raise exception 'A lunch menu needs 2 or 3 proteins.';
    end if;
    if (select count(distinct lower(btrim(p ->> 'name'))) from jsonb_array_elements(update_menu.proteins) p)
      <> jsonb_array_length(update_menu.proteins) then
      raise exception 'Choose different proteins.';
    end if;
  elsif update_menu.proteins is not null then
    raise exception 'Lamprais always comes with chicken.';
  end if;

  update public.menus m set
    price_cents = update_menu.price_cents,
    delivery_fee_cents = update_menu.delivery_fee_cents,
    deadline = update_menu.deadline,
    curries = clean_curries,
    salad = btrim(update_menu.salad),
    meal_limit = update_menu.meal_limit,
    photo_path = update_menu.photo_path
  where m.id = menu.id;

  if menu.kind = 'lunch' then
    delete from public.menu_proteins mp
      where mp.menu_id = menu.id and not exists (
        select 1 from jsonb_array_elements(update_menu.proteins) p
        where lower(btrim(p ->> 'name')) = lower(mp.name)
      );
    -- A protein that stays keeps its ID, so it also stays in customers' carts.
    insert into public.menu_proteins (menu_id, name, price_cents, photo_path, position)
    select menu.id, btrim(p ->> 'name'), (p ->> 'price_cents')::integer, p ->> 'photo_path', n
    from jsonb_array_elements(update_menu.proteins) with ordinality as t (p, n)
    on conflict (menu_id, lower(name)) do update set name = excluded.name,
      price_cents = excluded.price_cents, photo_path = excluded.photo_path, position = excluded.position;
  end if;
end
$$;

revoke all on function public.update_menu from public, anon;
grant execute on function public.update_menu to authenticated;

-- ---------------------------------------------------------------------------
-- Every order, for admins
-- ---------------------------------------------------------------------------

-- Leave a filter out, or null, to include everything.
--   period:   'upcoming' (delivery today or later) or 'past'
--   delivery: an order status
--   payment:  'unpaid', 'check' (says paid), 'paid' or 'refund' (paid, then not accepted)
--   search:   part of a name or phone number, or a whole order number
-- Returns how many orders match, and the first max_rows of them: the next delivery
-- first for upcoming orders, and the latest first otherwise.
create function public.admin_orders(
  period text default null,
  delivery text default null,
  payment text default null,
  area text default null,
  search text default null,
  max_rows integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date := public.singapore_today();
  wanted text := lower(btrim(coalesce(admin_orders.search, '')));
  digits text := regexp_replace(wanted, '\D', '', 'g');
begin
  perform public.check_admin();
  return (
    with matching as (
      select o.id, row_number() over (
        order by
          case when admin_orders.period = 'upcoming' then m.delivery_date end,
          case when admin_orders.period = 'upcoming' then o.number end,
          m.delivery_date desc, o.number desc
      ) as place
      from public.orders o
      join public.menus m on m.id = o.menu_id
      join public.profiles p on p.user_id = o.user_id
      where (admin_orders.period is null
          or (admin_orders.period = 'upcoming') = (m.delivery_date >= today))
        and (admin_orders.delivery is null or o.status = admin_orders.delivery)
        and (admin_orders.payment is null or admin_orders.payment = case
          when o.status in ('rejected', 'cancelled') then
            case when o.payment_status <> 'unpaid' then 'refund' else 'none' end
          when o.payment_status = 'unpaid' then 'unpaid'
          when o.payment_status = 'customer_paid' then 'check'
          else 'paid' end)
        and (admin_orders.area is null or o.region = admin_orders.area)
        and (wanted = ''
          or position(wanted in lower(p.first_name || ' ' || p.last_name)) > 0
          or (wanted ~ '^#?(omm)?\s*\d+$' and o.number::text = digits)
          or (wanted ~ '^\+?[\d\s-]+$' and digits <> '' and position(digits in p.phone) > 0))
    )
    select jsonb_build_object(
      'total', (select count(*) from matching),
      'orders', (
        select coalesce(jsonb_agg(public.order_json(o) order by x.place), '[]')
        from matching x join public.orders o on o.id = x.id
        where x.place <= least(greatest(admin_orders.max_rows, 1), 500)
      )
    )
  );
end
$$;

revoke all on function public.admin_orders from public, anon;
grant execute on function public.admin_orders to authenticated;

-- ---------------------------------------------------------------------------
-- Every menu, for admins
-- ---------------------------------------------------------------------------

-- Leave a filter out, or null, to include everything.
--   state: 'active' (can still be ordered) or 'closed'
-- Returns how many menus match, and the first max_rows of them: the next delivery first
-- for active menus, and the latest first otherwise. days are the delivery days to
-- choose from, whichever day is chosen now.
create function public.admin_menu_list(
  state text default null,
  menu_kind text default null,
  area text default null,
  delivery_day date default null,
  max_rows integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    with found as (
      select m.id, m.delivery_date, row_number() over (
        partition by admin_menu_list.delivery_day is null or m.delivery_date = admin_menu_list.delivery_day
        order by case when admin_menu_list.state = 'active' then m.delivery_date end,
          m.delivery_date desc, m.region
      ) as place
      from public.menus m
      where (admin_menu_list.state is null or (admin_menu_list.state = 'active') = (m.deadline > now()))
        and (admin_menu_list.menu_kind is null or m.kind = admin_menu_list.menu_kind)
        and (admin_menu_list.area is null or m.region = admin_menu_list.area)
    ),
    matching as (
      select * from found
      where admin_menu_list.delivery_day is null or delivery_date = admin_menu_list.delivery_day
    )
    select jsonb_build_object(
      'total', (select count(*) from matching),
      'days', (
        select coalesce(jsonb_agg(d.delivery_date order by d.delivery_date desc), '[]')
        from (select distinct delivery_date from found order by delivery_date desc limit 200) d
      ),
      'menus', (
        select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind,
          'delivery_date', m.delivery_date, 'region', m.region, 'deadline', m.deadline,
          'meal_limit', m.meal_limit,
          'orders', (select count(*) from public.orders o where o.menu_id = m.id),
          'meals', (
            select coalesce(sum(om.quantity), 0)
            from public.orders o join public.order_meals om on om.order_id = o.id
            where o.menu_id = m.id and o.status not in ('rejected', 'cancelled')
          )) order by x.place), '[]')
        from matching x join public.menus m on m.id = x.id
        where x.place <= least(greatest(admin_menu_list.max_rows, 1), 500)
      )
    )
  );
end
$$;

revoke all on function public.admin_menu_list from public, anon;
grant execute on function public.admin_menu_list to authenticated;
