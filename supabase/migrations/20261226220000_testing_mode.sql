-- Testing mode: admins can mark deliveries before the delivery day.
-- It is off unless the owner turns it on in the SQL Editor:
--   update public.settings set testing = true where id;
-- Turn it off before launch:
--   update public.settings set testing = false where id;
-- Run after 20261226200000_payment_checks.sql.

create table public.settings (
  -- Only one row can exist.
  id boolean primary key default true check (id),
  testing boolean not null default false
);
insert into public.settings default values;

-- Nobody can read or change it through the app.
alter table public.settings enable row level security;
revoke all on public.settings from anon, authenticated;

create function public.can_deliver(menu_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select m.delivery_date <= public.singapore_today() or (select testing from public.settings)
  from public.menus m where m.id = can_deliver.menu_id
$$;

revoke all on function public.can_deliver from public, anon, authenticated;

-- As before, and allows any day in testing mode.
create or replace function public.set_delivery_status(order_id uuid, new_status text)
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
  if move = 1 and not public.can_deliver(o.menu_id) then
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

-- As before, and allows any day in testing mode.
create or replace function public.send_out_menu(menu_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent integer;
begin
  perform public.check_admin();
  if not public.can_deliver(send_out_menu.menu_id) then
    raise exception 'These orders are not due for delivery yet.';
  end if;
  update public.orders o set status = 'out_for_delivery', out_for_delivery_at = now()
    where o.menu_id = send_out_menu.menu_id and o.status = 'accepted';
  get diagnostics sent = row_count;
  return sent;
end
$$;
