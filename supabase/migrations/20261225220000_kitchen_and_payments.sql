-- Order tracking, payments, notifications, and the kitchen's screens.
-- Run after 20261225180000_orders.sql.

alter table public.orders
  add column decision_reason text check (char_length(decision_reason) between 1 and 200),
  add column accepted_at timestamptz,
  add column out_for_delivery_at timestamptz,
  add column delivered_at timestamptz,
  -- When it was rejected or cancelled.
  add column closed_at timestamptz,
  add column payment_reported_at timestamptz,
  add column payment_confirmed_at timestamptz;

update public.orders set accepted_at = created_at where status = 'accepted';

-- Customers who may not order. They are never told directly: they see "Please contact us".
create table public.blocked_customers (
  user_id text primary key references public.profiles (user_id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 200),
  blocked_by text not null,
  blocked_at timestamptz not null default now()
);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id text not null references public.profiles (user_id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  menu_id uuid references public.menus (id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_user on public.notifications (user_id, id desc);

-- Both tables are only reached through the functions below.
alter table public.blocked_customers enable row level security;
alter table public.notifications enable row level security;
revoke all on public.blocked_customers, public.notifications from anon, authenticated;

create function public.singapore_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Singapore')::date $$;

create function public.check_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Automatic steps
-- ---------------------------------------------------------------------------

-- Runs inside place_order, so a blocked customer's order is never saved.
create function public.before_order_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.blocked_customers where user_id = new.user_id) then
    raise exception 'Please contact us to place an order.';
  end if;
  if new.status = 'accepted' then
    new.accepted_at := now();
  end if;
  return new;
end
$$;

create trigger before_order_insert before insert on public.orders
  for each row execute function public.before_order_insert();

create function public.notify_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  label text := '#OMM' || new.number;
  day text;
  note_title text;
  note_body text;
begin
  if new.payment_status = 'confirmed' and old.payment_status <> 'confirmed' then
    note_title := 'Payment received';
    note_body := format('Thank you. Order %s is paid.', label);
  elsif new.status = 'accepted' and old.status = 'pending' then
    select to_char(delivery_date, 'Dy FMDD Mon') into day from public.menus where id = new.menu_id;
    note_title := 'Order accepted';
    note_body := format('Order %s is confirmed for %s.', label, day);
  elsif new.status = 'rejected' and old.status <> 'rejected' then
    note_title := 'Order not accepted';
    note_body := format('Order %s: %s', label, new.decision_reason);
  elsif new.status = 'out_for_delivery' and old.status = 'accepted' then
    note_title := 'Out for delivery';
    note_body := format('Order %s is on its way.', label);
  elsif new.status = 'delivered' and old.status = 'out_for_delivery' then
    note_title := 'Delivered';
    note_body := format('Order %s has arrived. Enjoy your meal!', label);
  else
    return null;
  end if;

  -- An admin can undo and repeat a step. Keep only the latest message for it.
  delete from public.notifications where order_id = new.id and title = note_title;
  insert into public.notifications (user_id, order_id, title, body)
    values (new.user_id, new.id, note_title, note_body);
  return null;
end
$$;

create trigger notify_order_change after update on public.orders
  for each row execute function public.notify_order_change();

-- Lunch is only announced to customers with an address in its region.
create function public.notify_new_menu()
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
        to_char(new.delivery_date, 'Dy FMDD Mon'), new.region)
      else format('Lamprais for %s is open for orders.', to_char(new.delivery_date, 'Dy FMDD Mon'))
    end
  from public.profiles p
  where not exists (select 1 from public.blocked_customers b where b.user_id = p.user_id)
    and (new.kind = 'lamprais' or exists (
      select 1 from public.addresses a where a.user_id = p.user_id and a.region = new.region
    ));
  return null;
end
$$;

create trigger notify_new_menu after insert on public.menus
  for each row execute function public.notify_new_menu();

-- ---------------------------------------------------------------------------
-- Shared shape of an order, for the functions below only
-- ---------------------------------------------------------------------------

create function public.order_json(o public.orders)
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
        'region', m.region, 'deadline', m.deadline)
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

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------

create function public.my_orders()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.order_json(o) order by o.number desc), '[]')
  from (
    select * from public.orders where user_id = public.current_user_id()
    order by number desc limit 100
  ) as recent
  join public.orders o on o.id = recent.id
$$;

create function public.cancel_order(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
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
end
$$;

-- The customer says they have paid. An admin still has to confirm it.
create function public.report_payment(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  select * into o from public.orders
    where id = report_payment.order_id and user_id = public.current_user_id() for update;
  if not found then
    raise exception 'We could not find that order.';
  end if;
  if o.payment_status <> 'unpaid' then
    return;
  end if;
  if o.status = 'pending' then
    raise exception 'Please wait until the kitchen accepts your order before paying.';
  end if;
  if o.status not in ('accepted', 'out_for_delivery', 'delivered') then
    raise exception 'This order was not accepted, so there is nothing to pay.';
  end if;
  update public.orders set payment_status = 'customer_paid', payment_reported_at = now()
    where id = o.id;
end
$$;

create function public.my_notifications()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body,
    'created_at', n.created_at, 'read', n.read_at is not null, 'menu_id', n.menu_id,
    'order_number', (select number from public.orders where id = n.order_id)) order by n.id desc), '[]')
  from (
    select * from public.notifications where user_id = public.current_user_id()
    order by id desc limit 50
  ) as n
$$;

-- Only up to the newest one shown, so a message that arrives meanwhile stays unread.
create function public.mark_notifications_read(up_to bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = public.current_user_id() and read_at is null and id <= up_to
$$;

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------

create function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return jsonb_build_object(
    'next', (
      select jsonb_build_object('id', m.id, 'kind', m.kind, 'delivery_date', m.delivery_date,
        'region', m.region, 'meals', (
          select coalesce(sum(om.quantity), 0)
          from public.orders o join public.order_meals om on om.order_id = o.id
          where o.menu_id = m.id and o.status in ('accepted', 'out_for_delivery', 'delivered')
        ))
      from public.menus m where m.delivery_date >= public.singapore_today()
      order by m.delivery_date limit 1
    ),
    'waiting', (select count(*) from public.orders where status = 'pending'),
    'unpaid', (
      select count(*) from public.orders
      where status in ('accepted', 'out_for_delivery', 'delivered') and payment_status <> 'confirmed'
    )
  );
end
$$;

-- Everything still to come, and the last two weeks.
create function public.admin_menus()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind,
      'delivery_date', m.delivery_date, 'region', m.region, 'deadline', m.deadline,
      'meal_limit', m.meal_limit,
      'orders', (select count(*) from public.orders o where o.menu_id = m.id),
      'meals', (
        select coalesce(sum(om.quantity), 0)
        from public.orders o join public.order_meals om on om.order_id = o.id
        where o.menu_id = m.id and o.status not in ('rejected', 'cancelled')
      )) order by m.delivery_date), '[]')
    from public.menus m where m.delivery_date >= public.singapore_today() - 14
  );
end
$$;

create function public.delete_menu(menu_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  -- The same lock place_order takes, so an order can't arrive in between.
  perform 1 from public.menus where id = delete_menu.menu_id for update;
  if exists (select 1 from public.orders o where o.menu_id = delete_menu.menu_id) then
    raise exception 'This menu already has orders, so it can''t be removed.';
  end if;
  delete from public.menus where id = delete_menu.menu_id;
end
$$;

-- Orders waiting for a decision, and accepted ones that can still be rejected.
create function public.admin_open_orders()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    select coalesce(jsonb_agg(public.order_json(o) order by m.delivery_date, o.number), '[]')
    from public.orders o join public.menus m on m.id = o.menu_id
    where o.status in ('pending', 'accepted')
  );
end
$$;

create function public.admin_menu_orders(menu_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    select coalesce(jsonb_agg(public.order_json(o) order by o.postal_code, o.number), '[]')
    from public.orders o
    where o.menu_id = admin_menu_orders.menu_id and o.status not in ('rejected', 'cancelled')
  );
end
$$;

create function public.decide_order(order_id uuid, accept boolean, reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  why text := nullif(btrim(decide_order.reason), '');
begin
  perform public.check_admin();
  select * into o from public.orders where id = decide_order.order_id for update;
  if not found then
    raise exception 'We could not find that order.';
  end if;
  if accept is null then
    raise exception 'Choose accept or reject.';
  end if;

  if accept then
    if o.status <> 'pending' then
      raise exception 'This order is no longer waiting. It is now %.', replace(o.status, '_', ' ');
    end if;
    update public.orders set status = 'accepted', accepted_at = now() where id = o.id;
    return;
  end if;

  if o.status not in ('pending', 'accepted') then
    raise exception 'This order can no longer be rejected. It is now %.', replace(o.status, '_', ' ');
  end if;
  if why is null then
    raise exception 'Give the customer a reason.';
  end if;
  if char_length(why) > 200 then
    raise exception 'The reason can be up to 200 characters.';
  end if;
  update public.orders set status = 'rejected', decision_reason = why, closed_at = now()
    where id = o.id;
end
$$;

-- Moves an order one step along the delivery, or one step back to fix a mistake.
create function public.set_delivery_status(order_id uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  steps constant text[] := array['accepted', 'out_for_delivery', 'delivered'];
  o public.orders;
  move integer;
begin
  perform public.check_admin();
  select * into o from public.orders where id = set_delivery_status.order_id for update;
  if not found then
    raise exception 'We could not find that order.';
  end if;
  if o.status = new_status then
    return;
  end if;
  move := array_position(steps, new_status) - array_position(steps, o.status);
  if move is null or abs(move) <> 1 then
    raise exception 'This order can''t be changed like that. It is now %.', replace(o.status, '_', ' ');
  end if;
  if move = 1 and (select delivery_date from public.menus where id = o.menu_id) > public.singapore_today() then
    raise exception 'This order is not due for delivery yet.';
  end if;

  update public.orders set status = new_status,
    out_for_delivery_at = case new_status
      when 'accepted' then null
      when 'out_for_delivery' then coalesce(out_for_delivery_at, now())
      else out_for_delivery_at end,
    delivered_at = case when new_status = 'delivered' then now() end
  where id = o.id;
end
$$;

-- Sends out every accepted order on a menu at once. Returns how many.
create function public.send_out_menu(menu_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent integer;
begin
  perform public.check_admin();
  if (select delivery_date from public.menus where id = send_out_menu.menu_id) > public.singapore_today() then
    raise exception 'These orders are not due for delivery yet.';
  end if;
  update public.orders o set status = 'out_for_delivery', out_for_delivery_at = now()
    where o.menu_id = send_out_menu.menu_id and o.status = 'accepted';
  get diagnostics sent = row_count;
  return sent;
end
$$;

-- Live orders, plus rejected ones the customer had paid for, which need a refund.
create function public.admin_payments()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    select coalesce(jsonb_agg(public.order_json(o) order by o.number desc), '[]')
    from (
      select id from public.orders
      where status in ('accepted', 'out_for_delivery', 'delivered') or payment_status <> 'unpaid'
      -- Unconfirmed first, so an old unpaid order is never cut off.
      order by payment_status = 'confirmed', number desc limit 300
    ) as recent
    join public.orders o on o.id = recent.id
  );
end
$$;

create function public.confirm_payment(order_id uuid, confirmed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  perform public.check_admin();
  select * into o from public.orders where id = confirm_payment.order_id for update;
  if not found then
    raise exception 'We could not find that order.';
  end if;
  if confirmed is null then
    raise exception 'Choose paid or not paid.';
  end if;
  if confirmed then
    if o.status not in ('accepted', 'out_for_delivery', 'delivered') then
      raise exception 'This order is %, so its payment can''t be confirmed.', o.status;
    end if;
    update public.orders set payment_status = 'confirmed', payment_confirmed_at = now()
      where id = o.id and payment_status <> 'confirmed';
  else
    -- Not received, confirmed by mistake, or refunded.
    update public.orders set payment_status = 'unpaid', payment_confirmed_at = null,
      payment_reported_at = null where id = o.id;
  end if;
end
$$;

create function public.admin_customers()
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
  );
end
$$;

create function public.admin_customer_orders(customer_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_admin();
  return (
    select coalesce(jsonb_agg(public.order_json(o) order by o.number desc), '[]')
    from public.orders o where o.user_id = customer_id
  );
end
$$;

-- A reason blocks the customer. No reason unblocks them. Existing orders are not changed.
create function public.set_customer_blocked(customer_id text, reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  why text := nullif(btrim(set_customer_blocked.reason), '');
begin
  perform public.check_admin();
  if not exists (select 1 from public.profiles where user_id = customer_id) then
    raise exception 'We could not find that customer.';
  end if;
  if why is null then
    delete from public.blocked_customers where user_id = customer_id;
    return;
  end if;
  if char_length(why) > 200 then
    raise exception 'The reason can be up to 200 characters.';
  end if;
  if exists (select 1 from public.admins where user_id = customer_id) then
    raise exception 'An admin can''t be blocked.';
  end if;
  insert into public.blocked_customers (user_id, reason, blocked_by)
    values (customer_id, why, public.current_user_id())
    on conflict (user_id) do update set reason = excluded.reason;
end
$$;

-- ---------------------------------------------------------------------------
-- Who may call what. Helpers and triggers are for the database only.
-- ---------------------------------------------------------------------------

revoke all on function public.singapore_today, public.check_admin, public.before_order_insert,
  public.notify_order_change, public.notify_new_menu, public.order_json,
  public.my_orders, public.cancel_order, public.report_payment, public.my_notifications,
  public.mark_notifications_read, public.admin_dashboard, public.admin_menus, public.delete_menu,
  public.admin_open_orders, public.admin_menu_orders, public.decide_order,
  public.set_delivery_status, public.send_out_menu, public.admin_payments, public.confirm_payment,
  public.admin_customers, public.admin_customer_orders, public.set_customer_blocked
  from public, anon, authenticated;

grant execute on function public.my_orders, public.cancel_order, public.report_payment,
  public.my_notifications, public.mark_notifications_read, public.admin_dashboard,
  public.admin_menus, public.delete_menu, public.admin_open_orders, public.admin_menu_orders,
  public.decide_order, public.set_delivery_status, public.send_out_menu, public.admin_payments,
  public.confirm_payment, public.admin_customers, public.admin_customer_orders,
  public.set_customer_blocked
  to authenticated;
