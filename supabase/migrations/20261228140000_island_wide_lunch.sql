-- A lunch without a region is island-wide, like lamprais: any address can order it.
-- There can be one a day, beside the lunches for single regions.
-- Run after 20261228100000_publish_to_many_regions.sql.

alter table public.menus drop constraint menus_contents;
alter table public.menus add constraint menus_contents check (
  case kind
    when 'lunch' then salad is not null and curries is not null and cardinality(curries) = 3
    else region is null and salad is null and curries is null
  end
);

-- As before, except that only a menu with a region checks the address.
create or replace function public.place_order(
  menu_id uuid,
  address_id uuid,
  meals jsonb,
  expected_total_cents integer,
  request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer text := public.current_user_id();
  menu public.menus;
  address public.addresses;
  placed public.orders;
  meal_count integer;
  meals_total integer;
  has_note boolean;
  already_ordered integer;
  delivery integer;
begin
  if customer is null then
    raise exception 'Sign in to place an order.' using errcode = '42501';
  end if;

  -- Locked until the order is saved, so two orders can't take the same last meal.
  select * into menu from public.menus where id = place_order.menu_id for update;
  if not found then
    raise exception 'This menu is no longer available.';
  end if;

  -- A retry of an order that already went through gets the same answer again.
  select * into placed from public.orders o
    where o.user_id = customer and o.request_id = place_order.request_id;
  if found then
    return jsonb_build_object('number', placed.number, 'status', placed.status,
      'total_cents', placed.total_cents);
  end if;

  if menu.deadline <= now() then
    raise exception 'Orders for this menu have closed.';
  end if;

  if not exists (select 1 from public.profiles where user_id = customer) then
    raise exception 'We need your name and phone number before you can order. Please contact us.';
  end if;

  select * into address from public.addresses
    where id = place_order.address_id and user_id = customer;
  if not found then
    raise exception 'Choose a delivery address.';
  end if;
  if menu.region is not null and address.region is distinct from menu.region then
    raise exception 'This lunch is for the % region only. Choose another address.', menu.region;
  end if;

  delivery := public.delivery_fee_for(customer, menu, address);

  if jsonb_typeof(place_order.meals) is distinct from 'array'
    or jsonb_array_length(place_order.meals) = 0 then
    raise exception 'Your cart is empty.';
  end if;

  if exists (
    select 1 from jsonb_array_elements(place_order.meals) as m
    where coalesce((m ->> 'quantity')::integer, 0) not between 1 and 20
  ) then
    raise exception 'Each meal needs a quantity from 1 to 20.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(place_order.meals) as m
    where char_length(btrim(m ->> 'note')) > 200
  ) then
    raise exception 'Notes can be up to 200 characters.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(place_order.meals) as m
    where not exists (
      select 1 from public.menu_proteins p
      where p.id = (m ->> 'protein_id')::uuid and p.menu_id = menu.id
    )
  ) then
    raise exception 'Choose a protein from this menu.';
  end if;

  select sum((m ->> 'quantity')::integer),
      sum((m ->> 'quantity')::integer * (menu.price_cents + p.price_cents)),
      bool_or(btrim(coalesce(m ->> 'note', '')) <> '')
    into meal_count, meals_total, has_note
    from jsonb_array_elements(place_order.meals) as m
    join public.menu_proteins p on p.id = (m ->> 'protein_id')::uuid;

  if meal_count > 20 then
    raise exception 'One order can have up to 20 meals. Please contact us for a larger order.';
  end if;
  if meals_total + delivery is distinct from place_order.expected_total_cents then
    raise exception 'The total has changed. Check it and tap Place Order again.';
  end if;

  if menu.meal_limit is not null then
    select coalesce(sum(om.quantity), 0) into already_ordered
      from public.order_meals om join public.orders o on o.id = om.order_id
      where o.menu_id = menu.id and o.status not in ('rejected', 'cancelled');
    if already_ordered >= menu.meal_limit then
      raise exception 'This menu is sold out.';
    elsif already_ordered + meal_count > menu.meal_limit then
      raise exception 'Only % left for this menu.',
        case menu.meal_limit - already_ordered when 1 then '1 meal is'
          else (menu.meal_limit - already_ordered) || ' meals are' end;
    end if;
  end if;

  -- An order with a note waits for an admin. Any other is accepted at once.
  insert into public.orders (user_id, menu_id, request_id, status, address_kind, street, unit,
    postal_code, region, meals_cents, delivery_fee_cents)
  values (customer, menu.id, place_order.request_id,
    case when has_note then 'pending' else 'accepted' end,
    address.kind, address.street, address.unit, address.postal_code, address.region,
    meals_total, delivery)
  returning * into placed;

  insert into public.order_meals (order_id, position, protein_name, quantity, unit_price_cents, note)
  select placed.id, n, p.name, (m ->> 'quantity')::integer, menu.price_cents + p.price_cents,
    nullif(btrim(m ->> 'note'), '')
  from jsonb_array_elements(place_order.meals) with ordinality as t (m, n)
  join public.menu_proteins p on p.id = (m ->> 'protein_id')::uuid;

  return jsonb_build_object('number', placed.number, 'status', placed.status,
    'total_cents', placed.total_cents);
end
$$;

-- As before, and tells every customer about an island-wide lunch.
create or replace function public.notify_new_menu()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, menu_id, title, body)
  select p.user_id, new.id, 'New menu',
    case new.kind
      when 'lunch' then format('Lunch for %s (%s) is open for orders.',
        to_char(new.delivery_date, 'Dy FMDD Mon'), coalesce(new.region, 'island-wide'))
      else format('Lamprais for %s is open for orders.', to_char(new.delivery_date, 'Dy FMDD Mon'))
    end
  from public.profiles p
  where not exists (select 1 from public.blocked_customers b where b.user_id = p.user_id)
    and (new.region is null or exists (
      select 1 from public.addresses a where a.user_id = p.user_id and a.region = new.region
    ));
  return null;
end
$$;

-- As before, and the area can be 'Island-wide'.
create or replace function public.admin_menu_list(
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
        and (admin_menu_list.area is null or coalesce(m.region, 'Island-wide') = admin_menu_list.area)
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
          'paid', (
            select count(*) from public.orders o
            where o.menu_id = m.id and o.payment_status <> 'unpaid'
          ),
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

-- As before, and refuses an empty region, which would now mean island-wide.
create or replace function public.publish_lunches(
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
  -- An island-wide lunch is published on its own, with publish_menu.
  if array_position(publish_lunches.regions, null) is not null then
    raise exception 'Choose either regions or island-wide.';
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
