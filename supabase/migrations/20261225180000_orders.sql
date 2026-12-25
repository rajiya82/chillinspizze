-- Customer orders.

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  -- Shown to people as OMM1001, OMM1002 and so on.
  number integer generated always as identity (start with 1001) unique,
  user_id text not null references public.profiles (user_id),
  menu_id uuid not null references public.menus (id),
  -- Made by the app once per cart, so a retry can never place the order twice.
  request_id uuid not null,
  status text not null check (
    status in ('pending', 'accepted', 'rejected', 'cancelled', 'out_for_delivery', 'delivered')
  ),
  payment_status text not null default 'unpaid' check (
    payment_status in ('unpaid', 'customer_paid', 'confirmed')
  ),
  -- Copied from the address, so later edits never change a past order.
  address_kind text not null,
  street text not null,
  unit text,
  postal_code text not null,
  region text,
  meals_cents integer not null check (meals_cents > 0),
  delivery_fee_cents integer not null check (delivery_fee_cents >= 0),
  total_cents integer generated always as (meals_cents + delivery_fee_cents) stored,
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);

create index orders_menu on public.orders (menu_id);

create table public.order_meals (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  position smallint not null,
  -- Copied from the menu, like the prices.
  protein_name text not null,
  quantity integer not null check (quantity between 1 and 20),
  unit_price_cents integer not null check (unit_price_cents > 0),
  note text check (char_length(note) between 1 and 200)
);

create index order_meals_order on public.order_meals (order_id);

alter table public.orders enable row level security;
alter table public.order_meals enable row level security;

-- Customers read their own orders. Nobody writes directly: place_order does it.
revoke all on public.orders, public.order_meals from anon, authenticated;
grant select on public.orders, public.order_meals to authenticated;

create policy "Customers read their own orders" on public.orders
  for select to authenticated using (user_id = (select public.current_user_id()));
create policy "Customers read their own order meals" on public.order_meals
  for select to authenticated using (
    exists (
      select 1 from public.orders
      where orders.id = order_meals.order_id
        and orders.user_id = (select public.current_user_id())
    )
  );

-- Checks and saves a whole order, or nothing at all.
-- meals is a list like [{"protein_id": "...", "quantity": 1, "note": "Less spicy"}].
-- expected_total_cents is what the customer saw, and is only compared, never trusted.
create function public.place_order(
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
  if menu.kind = 'lunch' and address.region is distinct from menu.region then
    raise exception 'This lunch is delivered to the % only. Choose another address.', menu.region;
  end if;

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
  if meals_total + menu.delivery_fee_cents is distinct from place_order.expected_total_cents then
    raise exception 'The price has changed. Remove the meals and add them again.';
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
    meals_total, menu.delivery_fee_cents)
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

revoke all on function public.place_order from public, anon;
grant execute on function public.place_order to authenticated;
