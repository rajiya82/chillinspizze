-- Every customer hears about every new menu, in one message for everything that was
-- published together. Someone in another region can add an address there and order.
-- Run after 20261228140000_island_wide_lunch.sql.

drop trigger notify_new_menu on public.menus;
drop function public.notify_new_menu();

-- Tells every customer about menus of one kind and day. Only used by the functions below.
create function public.announce_menus(menu_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  menu public.menus;
  regions text[];
  message text;
begin
  select * into menu from public.menus where id = menu_ids[1];
  select array_agg(m.region order by array_position(menu_ids, m.id)) into regions
    from public.menus m where m.id = any (menu_ids) and m.region is not null;

  message := initcap(menu.kind) || ' for ' || to_char(menu.delivery_date, 'Dy FMDD Mon') || case
    when menu.kind = 'lamprais' then ' is open for orders.'
    when regions is null then ' (island-wide) is open for orders.'
    when cardinality(regions) = 1 then format(' (%s) is open for orders.', regions[1])
    when cardinality(regions) = 7 then ' is open for orders in all regions.'
    else format(' is open for orders in %s and %s.',
      array_to_string(regions[:cardinality(regions) - 1], ', '), regions[cardinality(regions)])
  end;

  insert into public.notifications (user_id, menu_id, title, body)
  select p.user_id,
    -- Opens the menu for the customer's own region. With several others to choose from,
    -- it opens the list of menus instead.
    coalesce(mine.id, case when cardinality(menu_ids) = 1 then menu.id end),
    'New menu',
    message || case
      when regions is null or mine.id is not null then ''
      when cardinality(regions) = 7 then ' Add an address to order.'
      else ' Add an address there to order.'
    end
  from public.profiles p
  left join lateral (
    select m.id from public.addresses a join public.menus m on m.region = a.region
    where a.user_id = p.user_id and m.id = any (menu_ids)
    order by a.created_at, a.id limit 1
  ) mine on true
  where p.phone is not null -- Not the ones that stand in for deleted accounts.
    and not exists (select 1 from public.blocked_customers b where b.user_id = p.user_id);
end
$$;

revoke all on function public.announce_menus from public, anon, authenticated;

-- What publish_menu did before: checks and saves one menu, without telling anyone.
create function public.save_menu(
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
  if save_menu.deadline is null or save_menu.deadline <= now() then
    raise exception 'The order deadline has already passed.';
  end if;

  if save_menu.kind = 'lunch' then
    select array_agg(btrim(c) order by n) into clean_curries
      from unnest(save_menu.curries) with ordinality as t (c, n)
      where char_length(btrim(c)) between 1 and 60;
    if coalesce(cardinality(clean_curries), 0) <> 3 or cardinality(save_menu.curries) <> 3 then
      raise exception 'A lunch menu needs 3 curries.';
    end if;
    if jsonb_typeof(save_menu.proteins) is distinct from 'array'
      or jsonb_array_length(save_menu.proteins) not between 2 and 3 then
      raise exception 'A lunch menu needs 2 or 3 proteins.';
    end if;
  elsif save_menu.proteins is not null then
    raise exception 'Lamprais always comes with chicken.';
  end if;

  insert into public.menus (kind, delivery_date, region, curries, salad, price_cents,
    delivery_fee_cents, deadline, meal_limit, photo_path, published_by)
  values (save_menu.kind, save_menu.delivery_date, save_menu.region,
    coalesce(clean_curries, save_menu.curries), btrim(save_menu.salad),
    save_menu.price_cents, save_menu.delivery_fee_cents, save_menu.deadline,
    save_menu.meal_limit, save_menu.photo_path, public.current_user_id())
  returning id into new_id;

  insert into public.menu_proteins (menu_id, name, price_cents, photo_path, position)
  select new_id, btrim(p ->> 'name'), (p ->> 'price_cents')::integer, p ->> 'photo_path', n
  from jsonb_array_elements(
    coalesce(save_menu.proteins, '[{"name": "Chicken", "price_cents": 0}]')
  ) with ordinality as t (p, n);

  return new_id;
end
$$;

revoke all on function public.save_menu from public, anon, authenticated;

create or replace function public.publish_menu(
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
begin
  new_id := public.save_menu(
    kind => publish_menu.kind,
    delivery_date => publish_menu.delivery_date,
    price_cents => publish_menu.price_cents,
    delivery_fee_cents => publish_menu.delivery_fee_cents,
    deadline => publish_menu.deadline,
    region => publish_menu.region,
    curries => publish_menu.curries,
    salad => publish_menu.salad,
    proteins => publish_menu.proteins,
    meal_limit => publish_menu.meal_limit,
    photo_path => publish_menu.photo_path
  );
  perform public.announce_menus(array[new_id]);
  return new_id;
end
$$;

-- As before, and sends one message for all of its menus.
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
security definer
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
    ids := ids || public.save_menu(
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
  perform public.announce_menus(ids);
  return ids;
end
$$;

-- As before, and a message about several menus opens the list of menus.
create or replace function public.push_notifications()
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
          when n.menu_id is not null then '/meal?id=' || n.menu_id
          when n.title = 'New menu' then '/menus' end)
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
