-- Published menus can't be changed any more. Instead, admins can delete one until its
-- deadline, together with its orders, as long as nobody has paid.
-- Run after 20261227100000_edit_menus_and_all_orders.sql.

drop function public.update_menu(uuid, integer, integer, timestamptz, text[], text, jsonb, integer, text);

create or replace function public.delete_menu(menu_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  menu public.menus;
begin
  perform public.check_admin();
  -- The same lock place_order takes, so an order can't arrive in between.
  select * into menu from public.menus where id = delete_menu.menu_id for update;
  if not found then
    return;
  end if;
  -- And the one report_payment takes, so a payment can't either.
  perform 1 from public.orders o where o.menu_id = menu.id for update;

  if exists (select 1 from public.orders o where o.menu_id = menu.id) then
    if menu.deadline <= now() then
      raise exception 'Orders for this menu have closed, so it can''t be deleted.';
    end if;
    -- Includes customers who say they paid, and refunds that are not finished.
    if exists (select 1 from public.orders o where o.menu_id = menu.id and o.payment_status <> 'unpaid') then
      raise exception 'A customer has paid for this menu, so it can''t be deleted.';
    end if;
  end if;

  -- One message for each customer who was still expecting a meal. It is not linked to the
  -- menu or the order, so it stays when they are gone.
  insert into public.notifications (user_id, title, body)
  select o.user_id, 'Menu cancelled',
    format('Sorry, we cancelled the %s for %s. Your %s %s removed, so there is nothing to pay. If you already paid, please contact us.',
      menu.kind, to_char(menu.delivery_date, 'Dy FMDD Mon'),
      case when count(*) = 1 then 'order' else 'orders' end
        || ' ' || string_agg('#OMM' || o.number, ', ' order by o.number),
      case when count(*) = 1 then 'was' else 'were' end)
  from public.orders o
  where o.menu_id = menu.id and o.status not in ('rejected', 'cancelled')
  group by o.user_id;

  delete from public.orders o where o.menu_id = menu.id;
  delete from public.menus where id = menu.id;
end
$$;

-- As before, and counts the orders with a payment, which stop a menu from being deleted.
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
