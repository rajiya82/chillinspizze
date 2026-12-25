-- Admins check their bank for each PayNow payment, then accept it or reject it with a reason.
-- Run after 20261226180000_proteins_and_photos.sql.

alter table public.orders
  -- Why the last payment was rejected. Cleared when the customer pays again.
  add column payment_reason text check (char_length(payment_reason) between 1 and 200);

-- The money is not in the bank. The order goes on, and the customer is asked to pay again.
create function public.reject_payment(order_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  why text := nullif(btrim(reject_payment.reason), '');
begin
  perform public.check_admin();
  select * into o from public.orders where id = reject_payment.order_id for update;
  if not found then
    raise exception 'We could not find that order.';
  end if;
  -- Another admin may have decided first.
  if o.payment_status = 'confirmed' then
    raise exception 'This payment has already been accepted.';
  end if;
  if o.payment_status <> 'customer_paid' then
    raise exception 'This payment is no longer waiting for a check.';
  end if;
  if why is null then
    raise exception 'Give the customer a reason.';
  end if;
  if char_length(why) > 200 then
    raise exception 'The reason can be up to 200 characters.';
  end if;
  update public.orders set payment_status = 'unpaid', payment_reported_at = null, payment_reason = why
    where id = o.id;
end
$$;

revoke all on function public.reject_payment from public, anon;
grant execute on function public.reject_payment to authenticated;

-- As before, and tells the customer when a payment is rejected.
create or replace function public.notify_order_change()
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
  elsif new.payment_status = 'unpaid' and old.payment_status = 'customer_paid'
    and new.payment_reason is not null then
    note_title := 'Payment not received';
    note_body := format('Order %s: %s', label, new.payment_reason);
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

-- As before, and paying again clears the old reason.
create or replace function public.report_payment(order_id uuid)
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
  update public.orders set payment_status = 'customer_paid', payment_reported_at = now(),
    payment_reason = null
    where id = o.id;
end
$$;

-- As before, and clears the reason.
create or replace function public.confirm_payment(order_id uuid, confirmed boolean)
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
    update public.orders set payment_status = 'confirmed', payment_confirmed_at = now(),
      payment_reason = null
      where id = o.id and payment_status <> 'confirmed';
  else
    -- Confirmed by mistake, or refunded. A payment that never arrived goes through reject_payment.
    update public.orders set payment_status = 'unpaid', payment_confirmed_at = null,
      payment_reported_at = null, payment_reason = null where id = o.id;
  end if;
end
$$;

-- As before, and counts the payments to check apart from the unpaid orders.
create or replace function public.admin_dashboard()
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
    -- Customers who say they have paid, and rejected orders that need a refund.
    'to_check', (
      select count(*) from public.orders
      where payment_status = 'customer_paid'
        or (payment_status = 'confirmed' and status in ('rejected', 'cancelled'))
    ),
    'unpaid', (
      select count(*) from public.orders
      where status in ('accepted', 'out_for_delivery', 'delivered') and payment_status = 'unpaid'
    )
  );
end
$$;

-- As before, with the reason and the time the customer said they paid.
create or replace function public.order_json(o public.orders)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'payment_status', o.payment_status,
    'payment_reason', o.payment_reason, 'payment_reported_at', o.payment_reported_at,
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
