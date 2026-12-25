-- One delivery fee per address, phone notifications, and deleting an account.
-- Run after 20261225220000_kitchen_and_payments.sql.

-- ---------------------------------------------------------------------------
-- One delivery fee for each customer, menu and address
-- ---------------------------------------------------------------------------

create function public.address_key(street text, unit text, postal_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select postal_code || '|' || lower(regexp_replace(coalesce(unit, ''), '[\s#]', '', 'g'))
    || '|' || lower(regexp_replace(btrim(street), '\s+', ' ', 'g'))
$$;

create function public.delivery_fee_for(customer text, menu public.menus, address public.addresses)
returns integer
language sql
stable
set search_path = ''
as $$
  select case when exists (
    select 1 from public.orders o
    where o.user_id = customer and o.menu_id = menu.id and o.status not in ('rejected', 'cancelled')
      and public.address_key(o.street, o.unit, o.postal_code)
        = public.address_key(address.street, address.unit, address.postal_code)
  ) then 0 else menu.delivery_fee_cents end
$$;

-- What the cart shows. Null if the menu or address isn't there.
create function public.delivery_fee(menu_id uuid, address_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select public.delivery_fee_for(a.user_id, m, a)
  from public.menus m, public.addresses a
  where m.id = delivery_fee.menu_id and a.id = delivery_fee.address_id
    and a.user_id = public.current_user_id()
$$;

-- As before, except for the delivery fee.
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
  if menu.kind = 'lunch' and address.region is distinct from menu.region then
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

-- As before, and moves the delivery fee when another order still needs it.
create or replace function public.cancel_order(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  other public.orders;
begin
  -- The same lock place_order takes, so the delivery fee is never lost or charged twice.
  perform 1 from public.menus where id = (
    select menu_id from public.orders
    where id = cancel_order.order_id and user_id = public.current_user_id()
  ) for update;
  select * into o from public.orders
    where id = cancel_order.order_id and user_id = public.current_user_id() for update;
  if not found then
    raise exception 'We could not find that order.';
  end if;
  if o.status = 'cancelled' then
    return;
  end if;
  if o.status not in ('pending', 'accepted') then
    raise exception 'This order can no longer be cancelled.';
  end if;
  if (select deadline from public.menus where id = o.menu_id) <= now() then
    raise exception 'The deadline has passed, so this order can no longer be cancelled. Please contact us.';
  end if;
  if o.payment_status <> 'unpaid' then
    raise exception 'You have already paid for this order. Please contact us to cancel it.';
  end if;
  update public.orders set status = 'cancelled', closed_at = now() where id = o.id;

  -- If this order paid for a delivery that another one shares, the other one pays now.
  if o.delivery_fee_cents > 0 then
    update public.orders set delivery_fee_cents = o.delivery_fee_cents
      where id = (
        select s.id from public.orders s
        where s.user_id = o.user_id and s.menu_id = o.menu_id and s.delivery_fee_cents = 0
          and s.status in ('pending', 'accepted') and s.payment_status = 'unpaid'
          and public.address_key(s.street, s.unit, s.postal_code)
            = public.address_key(o.street, o.unit, o.postal_code)
        order by s.number limit 1
      )
      returning * into other;
    if found then
      insert into public.notifications (user_id, order_id, title, body)
      values (other.user_id, other.id, 'Delivery fee moved', format(
        'You cancelled #OMM%s, so its S$%s delivery fee is now on #OMM%s.', o.number,
        to_char(o.delivery_fee_cents / 100.0, 'FM990.00'), other.number));
    end if;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Phone notifications
-- ---------------------------------------------------------------------------

-- Lets the database send web requests. Supabase has it, the tests do not.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end
$$;

-- One row for each phone. A phone belongs to whoever signed in on it last.
create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$'),
  user_id text not null,
  updated_at timestamptz not null default now()
);

create index push_tokens_user on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

create function public.save_push_token(token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_user_id() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  insert into public.push_tokens (token, user_id)
    values (save_push_token.token, public.current_user_id())
    on conflict on constraint push_tokens_pkey
      do update set user_id = excluded.user_id, updated_at = now();
end
$$;

create function public.remove_push_token(token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens t
  where t.token = remove_push_token.token and t.user_id = public.current_user_id()
$$;

-- Sends every new notification to its customer's phones, through Expo's push service.
-- Requests leave only after the change is saved, and a failure never undoes that change.
create function public.push_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch jsonb;
begin
  for batch in
    -- Expo takes up to 100 messages at a time.
    select jsonb_agg(m.message) from (
      select (row_number() over () - 1) / 100 as part, jsonb_build_object(
        'to', t.token, 'title', n.title, 'body', n.body, 'sound', 'default', 'channelId', 'default',
        'data', jsonb_build_object('url', case
          when n.order_id is not null then
            '/order?number=' || (select o.number from public.orders o where o.id = n.order_id)
          else '/meal?id=' || n.menu_id end)
      ) as message
      from added n join public.push_tokens t on t.user_id = n.user_id
      -- The app renews its token each time it opens. Older ones are probably gone.
      where t.updated_at > now() - interval '180 days'
    ) as m group by m.part
  loop
    perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := batch);
  end loop;
  return null;
exception when others then
  raise warning 'Could not send phone notifications: %', sqlerrm;
  return null;
end
$$;

create trigger push_notifications after insert on public.notifications
  referencing new table as added
  for each statement execute function public.push_notifications();

-- ---------------------------------------------------------------------------
-- Deleting an account
-- ---------------------------------------------------------------------------

-- Orders are kept for the kitchen's accounts, without anything that names the customer.
alter table public.profiles
  alter column phone drop not null,
  add constraint profiles_phone_required check (phone is not null or user_id like 'deleted\_%');

-- The app deletes the login itself through Clerk, straight after this.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer text := public.current_user_id();
  former text := 'deleted_' || gen_random_uuid();
  problem integer;
begin
  if customer is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if exists (select 1 from public.admins where user_id = customer) then
    raise exception 'Admin accounts can''t be deleted in the app.';
  end if;

  select o.number into problem
    from public.orders o join public.menus m on m.id = o.menu_id
    where o.user_id = customer and o.status in ('pending', 'accepted', 'out_for_delivery')
      and m.delivery_date >= public.singapore_today()
    order by o.number limit 1;
  if found then
    raise exception 'Order #OMM% has not been delivered yet. Cancel it, or wait until it arrives.', problem;
  end if;
  select number into problem from public.orders
    where user_id = customer and status in ('accepted', 'out_for_delivery', 'delivered')
      and payment_status = 'unpaid'
    order by number limit 1;
  if found then
    raise exception 'Order #OMM% is not paid yet. Pay for it first, or contact us.', problem;
  end if;
  select number into problem from public.orders
    where user_id = customer and status in ('rejected', 'cancelled') and payment_status <> 'unpaid'
    order by number limit 1;
  if found then
    raise exception 'We may owe you a refund for order #OMM%. Please contact us first.', problem;
  end if;

  if exists (select 1 from public.orders where user_id = customer) then
    insert into public.profiles (user_id, first_name, last_name, phone)
      values (former, 'Deleted', 'customer', null);
    update public.order_meals set note = null
      where note is not null and order_id in (select id from public.orders where user_id = customer);
    update public.orders set user_id = former, street = 'Deleted', unit = null, postal_code = ''
      where user_id = customer;
  end if;
  delete from public.addresses where user_id = customer;
  delete from public.push_tokens where user_id = customer;
  -- Takes the customer's notifications and any block with it.
  delete from public.profiles where user_id = customer;
end
$$;

-- As before, without deleted accounts.
create or replace function public.admin_customers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id,
      'name', p.first_name || ' ' || p.last_name, 'phone', p.phone,
      'orders', coalesce(t.orders, 0), 'total_cents', coalesce(t.total, 0),
      'blocked_reason', b.reason) order by lower(p.first_name), lower(p.last_name)), '[]')
    from public.profiles p
    left join (
      select user_id, count(*) as orders, sum(total_cents) as total from public.orders
      where status in ('accepted', 'out_for_delivery', 'delivered') group by user_id
    ) as t on t.user_id = p.user_id
    left join public.blocked_customers b on b.user_id = p.user_id
    -- Deleted accounts have no phone number.
    where p.phone is not null
  );
end
$$;

revoke all on function public.address_key, public.delivery_fee_for, public.delivery_fee,
  public.save_push_token, public.remove_push_token, public.push_notifications,
  public.delete_my_account
  from public, anon, authenticated;

grant execute on function public.delivery_fee, public.save_push_token, public.remove_push_token,
  public.delete_my_account
  to authenticated;
