// Runs the real migrations in an in-memory Postgres and checks the access rules.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { before, test } from 'node:test';

import { readAddress } from '../scripts/backup.mjs';
import { dumpDatabase } from '../scripts/dump.mjs';
import { paymentView } from '../src/lib/orderView.ts';
import { regionForPostalCode } from '../src/lib/regions.ts';

const migrations = new URL('../supabase/migrations/', import.meta.url);
let db;

// The parts of Supabase the migrations rely on, including its broad default grants.
const SUPABASE = `
  create role anon; create role authenticated;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  -- Stands in for Supabase's pg_net, and only writes down what would be sent.
  create schema net;
  create table net.sent (url text, body jsonb);
  create function net.http_post(url text, body jsonb) returns bigint language sql as
    $$ insert into net.sent values (url, body) returning 1::bigint $$;
  -- The parts of Supabase Storage that decide who can add files.
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant all on storage.objects to anon, authenticated;
`;

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
});

/** Runs one query the way the Supabase API would, as the given Clerk user. */
function as(userId, sql, params) {
  return db.transaction(async (tx) => {
    const claims = userId ? JSON.stringify({ sub: userId, role: 'authenticated' }) : '';
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    return tx.query(sql, params);
  });
}

/** Changes the customer's address of this kind, or adds it. */
const saveAddress = async (userId, kind, street, postalCode) => {
  const changed = await as(
    userId,
    'update addresses set street = $2, postal_code = $3 where user_id = current_user_id() and kind = $1 returning *',
    [kind, street, postalCode],
  );
  return changed.rows.length ? changed : addAddress(userId, kind, street, postalCode);
};
const addAddress = (userId, kind, street, postalCode) =>
  as(userId, 'insert into addresses (kind, street, postal_code) values ($1, $2, $3) returning *', [kind, street, postalCode]);

test('a customer saves an address and the database sets owner and region', async () => {
  const { rows } = await saveAddress('user_a', 'work', '1 Raffles Place', '048616');
  assert.equal(rows[0].user_id, 'user_a');
  assert.equal(rows[0].region, 'Central');
});

test('changing an address works out its region again', async () => {
  await saveAddress('user_a', 'work', '10 Tampines Ave', '529536');
  const { rows } = await as('user_a', 'select street, region from addresses');
  assert.deepEqual(rows, [{ street: '10 Tampines Ave', region: 'East' }]);
});

test("customers cannot see, change, delete or create another customer's data", async () => {
  await saveAddress('user_b', 'home', '5 Jurong West', '640005');
  const seen = await as('user_a', `select * from addresses where user_id = 'user_b'`);
  assert.equal(seen.rows.length, 0);
  const changed = await as('user_a', `update addresses set street = 'hacked' where user_id = 'user_b'`);
  assert.equal(changed.affectedRows, 0);
  const deleted = await as('user_a', `delete from addresses where user_id = 'user_b'`);
  assert.equal(deleted.affectedRows, 0);
  await assert.rejects(
    as('user_a', `insert into addresses (user_id, kind, street, postal_code)
                  values ('user_b', 'work', 'Somewhere', '048616')`),
    /row-level security/,
  );
  await assert.rejects(
    as('user_a', `update addresses set user_id = 'user_c'`),
    /row-level security/,
  );
});

test('profiles are private to their owner', async () => {
  const insert = `insert into profiles (first_name, last_name, phone) values ('Nimal', 'Perera', '+6591234567')`;
  await as('user_a', insert);
  assert.equal((await as('user_a', 'select * from profiles')).rows.length, 1);
  assert.equal((await as('user_b', 'select * from profiles')).rows.length, 0);
});

test('signed-out visitors have no access at all', async () => {
  await assert.rejects(as(null, 'select * from addresses'), /permission denied/);
  await assert.rejects(as(null, 'select * from profiles'), /permission denied/);
});

test('a token without a user cannot save anything', async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated`);
      await tx.query(`insert into addresses (kind, street, postal_code) values ('home', 'Somewhere', '048616')`);
    }),
    /row-level security|null value/,
  );
});

test('the app cannot choose its own region', async () => {
  await assert.rejects(
    as('user_a', `insert into addresses (kind, street, postal_code, region)
                  values ('home', '1 Woodlands', '730001', 'Central')`),
    /non-DEFAULT|generated/,
  );
});

test('bad input is refused', async () => {
  for (const code of ['12345', '830001', '000001', 'abcdef']) {
    await assert.rejects(saveAddress('user_a', 'home', 'Somewhere', code), /postal_code/);
  }
  await assert.rejects(saveAddress('user_a', 'office', 'Somewhere', '048616'), /kind/);
  await assert.rejects(saveAddress('user_a', 'home', '  ', '048616'), /street/);
  await assert.rejects(
    as('user_c', `insert into profiles (first_name, last_name, phone) values ('A', 'B', '12345')`),
    /phone/,
  );
});

test('every postal area has a region, and the app and database agree', async () => {
  for (let sector = 1; sector <= 82; sector++) {
    const code = `${String(sector).padStart(2, '0')}0001`;
    const { rows } = await db.query('select region_for_postal_code($1) as region', [code]);
    assert.ok(rows[0].region, code);
    assert.equal(regionForPostalCode(code), rows[0].region, code);
  }
});

test('a customer can save 5 addresses, then must delete one', async () => {
  const kinds = ['home', 'home', 'work', 'other', 'other'];
  for (const [i, kind] of kinds.entries()) await addAddress('user_five', kind, `${i} Orchard Road`, '238801');
  await assert.rejects(addAddress('user_five', 'home', '6 Orchard Road', '238801'), /up to 5 addresses/);
  // Changing one is still allowed, and so is anyone else adding theirs.
  await as('user_five', `update addresses set street = '9 Orchard Road' where street = '0 Orchard Road'`);
  await addAddress('user_six', 'home', '1 Orchard Road', '238801');
  await as('user_five', `delete from addresses where street = '9 Orchard Road'`);
  await addAddress('user_five', 'home', '6 Orchard Road', '238801');
  assert.equal((await as('user_five', 'select * from addresses')).rows.length, 5);
  await db.query(`delete from addresses where user_id in ('user_five', 'user_six')`);
});

test('the update keeps old menus, orders and addresses', async () => {
  const old = new PGlite();
  const files = readdirSync(migrations).sort();
  const last = files.findIndex((file) => file.includes('seven_regions'));
  await old.exec(SUPABASE);
  for (const file of files.slice(0, last)) await old.exec(readFileSync(new URL(file, migrations), 'utf8'));
  await old.exec(`
    insert into profiles values ('user_x', 'A', 'B', '+6591234567');
    insert into addresses (user_id, kind, street, postal_code) values
      ('user_x', 'home', '1 Woodlands', '730001'), ('user_x', 'work', '1 Raffles Place', '048616');
    insert into menus (kind, delivery_date, region, curries, salad, price_cents, delivery_fee_cents, deadline, published_by)
      values ('lunch', '2100-03-01', 'CBD', array['a', 'b', 'c'], 'd', 800, 0, '2100-02-28T12:00:00Z', 'x'),
        ('lunch', '2100-03-03', 'East', array['a', 'b', 'c'], 'd', 800, 0, '2100-03-02T12:00:00Z', 'x');
    insert into orders (user_id, menu_id, request_id, status, address_kind, street, postal_code, region, meals_cents, delivery_fee_cents)
      select 'user_x', id, gen_random_uuid(), 'accepted', 'work', '1 Raffles Place', '048616', 'CBD', 900, 0 from menus where region = 'CBD';
  `);
  await old.exec(readFileSync(new URL(files[last], migrations), 'utf8'));
  const list = async (sql) => (await old.query(sql)).rows.map((row) => row.region);
  assert.deepEqual(await list('select region from addresses order by kind'), ['North', 'Central']);
  assert.deepEqual(await list('select region from menus order by delivery_date'), ['Central', 'East']);
  assert.deepEqual(await list('select region from orders'), ['Central']);
  await old.close();
});

// Menus. The dates are far ahead so their deadlines never pass: 1 Mar 2100 is a Monday.
const lunch = {
  kind: 'lunch',
  delivery_date: '2100-03-01',
  region: 'Central',
  curries: ['Dhal', ' Pumpkin ', 'Beans'],
  salad: 'Gotukola sambol',
  price_cents: 800,
  proteins: [
    { name: 'Chicken', price_cents: 300 },
    { name: 'Egg', price_cents: 100 },
  ],
  delivery_fee_cents: 400,
  deadline: '2100-02-28T20:00:00+08:00',
};
const lamprais = {
  kind: 'lamprais',
  delivery_date: '2100-03-06',
  price_cents: 1500,
  delivery_fee_cents: 0,
  deadline: '2100-03-05T20:00:00+08:00',
};

const PHOTO = '0b0e7c1a-1111-4222-8333-444455556666.jpg';

function publish(userId, menu) {
  const names = Object.keys(menu);
  const values = names.map((name) => (name === 'proteins' ? JSON.stringify(menu[name]) : menu[name]));
  const args = names.map((name, i) => `${name} => $${i + 1}`).join(', ');
  return as(userId, `select publish_menu(${args}) as id`, values);
}

test('only the owner can make an admin, and users only learn about themselves', async () => {
  await db.query(`insert into admins (user_id) values ('user_admin')`);
  assert.equal((await as('user_admin', 'select is_admin()')).rows[0].is_admin, true);
  assert.equal((await as('user_a', 'select is_admin()')).rows[0].is_admin, false);
  for (const user of ['user_a', 'user_admin']) {
    await assert.rejects(as(user, 'select * from admins'), /permission denied/);
    await assert.rejects(as(user, `insert into admins (user_id) values ('user_a')`), /permission denied/);
  }
  await assert.rejects(as(null, 'select is_admin()'), /permission denied/);
});

test('customers and visitors cannot publish or change menus', async () => {
  await assert.rejects(publish('user_a', lunch), /Only admins/);
  await assert.rejects(publish(null, lunch), /permission denied/);
  await assert.rejects(as('user_admin', `delete from menus`), /permission denied/);
  await assert.rejects(as('user_a', `update menu_proteins set price_cents = 0`), /permission denied/);
  await assert.rejects(as('user_a', `select published_by from menus`), /permission denied/);
  await assert.rejects(as(null, `select id from menus`), /permission denied/);
});

test('bad menus are refused and nothing is half saved', async () => {
  const bad = [
    [{ ...lunch, delivery_date: '2100-03-06' }, /menus_delivery_day/],
    [{ ...lamprais, delivery_date: '2100-03-08' }, /menus_delivery_day/],
    [{ ...lunch, salad: null }, /menus_contents/],
    [{ ...lamprais, region: 'Central' }, /menus_contents/],
    [{ ...lunch, curries: ['Dhal', 'Beans'] }, /3 curries/],
    [{ ...lunch, curries: ['Dhal', 'Beans', ' '] }, /3 curries/],
    [{ ...lunch, curries: null }, /3 curries/],
    [{ ...lunch, proteins: [] }, /at least one protein/],
    [{ ...lunch, proteins: null }, /at least one protein/],
    [{ ...lunch, proteins: [{ name: 'Egg', price_cents: 1 }, { name: 'egg', price_cents: 2 }] }, /unique_name/],
    [{ ...lunch, proteins: [{ name: 'Egg', price_cents: 1 }, { name: 'Fish' }] }, /price_cents/],
    [{ ...lunch, price_cents: 0 }, /price_cents/],
    [{ ...lunch, delivery_fee_cents: -1 }, /delivery_fee_cents/],
    [{ ...lunch, deadline: '2100-03-01T10:30:00+08:00' }, /deadline_before_delivery/],
    [{ ...lunch, deadline: '2020-01-01T20:00:00+08:00' }, /already passed/],
    [{ ...lunch, deadline: null }, /already passed/],
  ];
  for (const [menu, message] of bad) {
    await assert.rejects(publish('user_admin', menu), message, JSON.stringify(menu));
  }
  assert.equal((await db.query('select id from menus')).rows.length, 0);
});

test('an admin publishes lunch and customers can read it', async () => {
  await publish('user_admin', lunch);
  const { rows } = await as('user_a', `select region, curries, price_cents from menus`);
  assert.deepEqual(rows, [{ region: 'Central', curries: ['Dhal', 'Pumpkin', 'Beans'], price_cents: 800 }]);
  const proteins = await as('user_a', `select name, price_cents from menu_proteins order by position`);
  assert.deepEqual(proteins.rows, lunch.proteins);
});

test('only admins manage the protein list, and names are different', async () => {
  const add = (user, name) => as(user, 'insert into proteins (name, photo_path) values ($1, $2)', [name, PHOTO]);
  await assert.rejects(add('user_a', 'Prawn'), /row-level security/);
  await assert.rejects(add(null, 'Prawn'), /permission denied/);
  assert.equal((await as('user_a', 'select * from proteins')).rows.length, 0);
  await add('user_admin', 'Prawn');
  await assert.rejects(add('user_admin', ' prawn '), /proteins_unique_name/);
  await assert.rejects(add('user_admin', ' '), /name/);
  await assert.rejects(as('user_admin', `update proteins set photo_path = 'https://example.com/a.jpg'`), /photo_path/);
  const { rows } = await as('user_admin', 'select name, photo_path from proteins order by name');
  assert.equal(rows.length, 11);
  assert.ok(rows.some((row) => row.name === 'Prawn' && row.photo_path === PHOTO));
  assert.equal((await as('user_a', 'delete from proteins')).affectedRows, 0);
});

test('only admins add photos, and only to the menu bucket', async () => {
  const add = (user, bucket) => as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, PHOTO]);
  await add('user_admin', 'menu-photos');
  await assert.rejects(add('user_admin', 'other'), /row-level security/);
  await assert.rejects(add('user_a', 'menu-photos'), /row-level security/);
  await assert.rejects(add(null, 'menu-photos'), /row-level security/);
});

test('a menu keeps its photos when the protein list changes', async () => {
  const menu = { ...lunch, region: 'South-West', photo_path: PHOTO, proteins: [{ name: 'Prawn', price_cents: 500, photo_path: PHOTO }, { name: 'Egg', price_cents: 100 }] };
  await assert.rejects(publish('user_admin', { ...menu, photo_path: 'https://example.com/a.jpg' }), /photo_path/);
  await publish('user_admin', menu);
  await as('user_admin', `delete from proteins where name = 'Prawn'`);
  const saved = await as('user_a', `select m.photo_path as menu, p.photo_path as protein from menus m join menu_proteins p on p.menu_id = m.id where region = 'South-West' order by position`);
  assert.deepEqual(saved.rows, [{ menu: PHOTO, protein: PHOTO }, { menu: PHOTO, protein: null }]);
  await db.query(`delete from menus where region = 'South-West'`);
});

test('lunch can be on any weekday', async () => {
  for (const day of [2, 3, 4, 5]) {
    await publish('user_admin', { ...lunch, delivery_date: `2100-03-0${day}`, region: 'North' });
  }
  await db.query(`delete from menus where region = 'North'`);
});

test('there is one lunch a day for each region, and one lamprais day a weekend', async () => {
  await assert.rejects(publish('user_admin', lunch), /menus_one_per_day_and_region/);
  await publish('user_admin', { ...lunch, region: 'North' });
  await db.query(`delete from menus where region = 'North'`);
  await assert.rejects(publish('user_admin', { ...lunch, region: 'CBD' }), /menus_region_check/);
  await publish('user_admin', lamprais);
  await assert.rejects(
    publish('user_admin', { ...lamprais, delivery_date: '2100-03-07' }),
    /menus_one_lamprais_per_weekend/,
  );
  await publish('user_admin', { ...lamprais, delivery_date: '2100-03-14', deadline: '2100-03-13T20:00:00+08:00' });
  const { rows } = await as('user_a', `select distinct name from menu_proteins join menus on menus.id = menu_id where kind = 'lamprais'`);
  assert.deepEqual(rows, [{ name: 'Chicken' }]);
});

// Orders. The menus are the ones published above: lunch is Central at 800 + protein, delivery 400.
const newId = () => crypto.randomUUID();

async function setUpOrders() {
  await as('user_a', `insert into profiles (first_name, last_name, phone) values ('A', 'B', '+6591234567') on conflict do nothing`);
  await saveAddress('user_a', 'work', '1 Raffles Place', '048616');
  await saveAddress('user_a', 'home', '5 Jurong West', '640005');
  const menus = await db.query(`select id, kind from menus where delivery_date in ('2100-03-01', '2100-03-06')`);
  const proteins = await db.query(`select id, name, menu_id from menu_proteins`);
  const addresses = await db.query(`select id, kind, user_id from addresses`);
  const menu = (kind) => menus.rows.find((row) => row.kind === kind).id;
  return {
    lunch: menu('lunch'),
    lamprais: menu('lamprais'),
    protein: (kind, name) => proteins.rows.find((p) => p.menu_id === menu(kind) && p.name === name).id,
    address: (user, kind) => addresses.rows.find((a) => a.user_id === user && a.kind === kind)?.id,
  };
}

/** Moves the address to a new unit first, so each order pays for delivery, unless told not to. */
let unit = 0;
const place = async (user, { menu, address, meals, total, request = newId(), sameAddress }) => {
  if (!sameAddress && address) await db.query('update addresses set unit = $2 where id = $1', [address, `#${++unit}`]);
  return as(user, 'select place_order($1, $2, $3, $4, $5) as placed', [
    menu, address, JSON.stringify(meals), total, request,
  ]).then(({ rows }) => rows[0].placed);
};

test('an order is priced by the server and accepted, or waits when it has a note', async () => {
  const s = await setUpOrders();
  const base = { menu: s.lunch, address: s.address('user_a', 'work') };
  const chicken = { protein_id: s.protein('lunch', 'Chicken'), quantity: 1 };
  const egg = { protein_id: s.protein('lunch', 'Egg'), quantity: 1 };

  const plain = await place('user_a', { ...base, meals: [chicken, { ...egg, note: '  ' }], total: 2400 });
  assert.deepEqual([plain.status, plain.total_cents], ['accepted', 2400]);
  const noted = await place('user_a', { ...base, meals: [chicken, { ...egg, note: ' Less spicy ' }], total: 2400 });
  assert.equal(noted.status, 'pending');
  assert.ok(noted.number > plain.number && plain.number >= 1001);

  const { rows } = await as('user_a', `select protein_name, unit_price_cents, note from order_meals join orders on orders.id = order_id where number = $1 order by position`, [noted.number]);
  assert.deepEqual(rows, [
    { protein_name: 'Chicken', unit_price_cents: 1100, note: null },
    { protein_name: 'Egg', unit_price_cents: 900, note: 'Less spicy' },
  ]);
  // Editing the address later leaves the order alone.
  await saveAddress('user_a', 'work', '99 Moved Road', '018956');
  const kept = await as('user_a', `select street from orders where number = $1`, [plain.number]);
  assert.equal(kept.rows[0].street, '1 Raffles Place');
});

test('lunch needs an address in its region, and lamprais goes anywhere', async () => {
  const s = await setUpOrders();
  const home = s.address('user_a', 'home');
  await assert.rejects(
    place('user_a', { menu: s.lunch, address: home, meals: [{ protein_id: s.protein('lunch', 'Egg'), quantity: 1 }], total: 1300 }),
    /for the Central region only/,
  );
  const placed = await place('user_a', { menu: s.lamprais, address: home, meals: [{ protein_id: s.protein('lamprais', 'Chicken'), quantity: 3 }], total: 4500 });
  assert.equal(placed.total_cents, 4500);
});

test('bad orders are refused and nothing is saved', async () => {
  const s = await setUpOrders();
  const egg = { protein_id: s.protein('lunch', 'Egg'), quantity: 1 };
  const good = { menu: s.lunch, address: s.address('user_a', 'work'), meals: [egg], total: 1300 };
  const count = async () => (await db.query('select count(*)::int as n from orders')).rows[0].n;
  const before = await count();
  const bad = [
    [{ ...good, menu: newId() }, /no longer available/],
    [{ ...good, address: newId() }, /Choose a delivery address/],
    [{ ...good, address: s.address('user_b', 'home') }, /Choose a delivery address/],
    [{ ...good, meals: [] }, /cart is empty/],
    [{ ...good, meals: {} }, /cart is empty/],
    [{ ...good, meals: [{ ...egg, quantity: 0 }] }, /quantity/],
    [{ ...good, meals: [{ ...egg, quantity: -1 }, { ...egg, quantity: 2 }] }, /quantity/],
    [{ ...good, meals: [{ protein_id: egg.protein_id }] }, /quantity/],
    [{ ...good, meals: [{ ...egg, quantity: 20 }, egg] }, /up to 20 meals/],
    [{ ...good, meals: [{ ...egg, note: 'x'.repeat(201) }] }, /200 characters/],
    [{ ...good, meals: [{ quantity: 1 }] }, /Choose a protein/],
    [{ ...good, meals: [{ protein_id: s.protein('lamprais', 'Chicken'), quantity: 1 }] }, /Choose a protein/],
    [{ ...good, total: 1 }, /total has changed/],
    [{ ...good, total: null }, /total has changed/],
  ];
  for (const [order, message] of bad) {
    await assert.rejects(place('user_a', order), message, JSON.stringify(order));
  }
  await assert.rejects(place('user_noprofile', good), /name and phone/);
  await assert.rejects(place(null, good), /permission denied/);
  await db.query(`update menus set deadline = '2020-01-01' where id = $1`, [s.lunch]);
  await assert.rejects(place('user_a', good), /have closed/);
  await db.query(`update menus set deadline = $2 where id = $1`, [s.lunch, lunch.deadline]);
  assert.equal(await count(), before);
});

test('a retry never places the same order twice', async () => {
  const s = await setUpOrders();
  const order = { menu: s.lunch, address: s.address('user_a', 'work'), meals: [{ protein_id: s.protein('lunch', 'Egg'), quantity: 1 }], total: 1300, request: newId() };
  const first = await place('user_a', order);
  assert.deepEqual(await place('user_a', order), first);
});

test('the meal limit counts live orders only', async () => {
  const s = await setUpOrders();
  const order = (quantity) => ({ menu: s.lamprais, address: s.address('user_a', 'home'), meals: [{ protein_id: s.protein('lamprais', 'Chicken'), quantity }], total: 1500 * quantity });
  // 3 were ordered in an earlier test.
  await db.query('update menus set meal_limit = 5 where id = $1', [s.lamprais]);
  await assert.rejects(place('user_a', order(3)), /Only 2 meals are left/);
  const last = await place('user_a', order(2));
  await assert.rejects(place('user_a', order(1)), /sold out/);
  await db.query(`update orders set status = 'cancelled' where number = $1`, [last.number]);
  await place('user_a', order(1));
  await assert.rejects(place('user_a', order(2)), /Only 1 meal is left/);
});

test('orders are private and can only be made through place_order', async () => {
  assert.equal((await as('user_b', 'select * from orders')).rows.length, 0);
  assert.equal((await as('user_b', 'select * from order_meals')).rows.length, 0);
  assert.ok((await as('user_a', 'select * from orders')).rows.length > 0);
  await assert.rejects(as('user_a', `update orders set status = 'accepted'`), /permission denied/);
  await assert.rejects(as('user_a', `update orders set payment_status = 'confirmed'`), /permission denied/);
  await assert.rejects(as('user_a', 'delete from orders'), /permission denied/);
  await assert.rejects(as(null, 'select * from orders'), /permission denied/);
});

// Kitchen, payments and notifications.
const rpc = (user, name, args = {}) => {
  const names = Object.keys(args);
  const list = names.map((n, i) => `${n} => $${i + 1}`).join(', ');
  return as(user, `select ${name}(${list}) as result`, Object.values(args)).then(({ rows }) => rows[0].result);
};
const byNumber = async (user, number) => (await rpc(user, 'my_orders')).find((o) => o.number === number);

async function newOrder(note) {
  const s = await setUpOrders();
  await saveAddress('user_a', 'work', '1 Raffles Place', '048616');
  const placed = await place('user_a', { menu: s.lunch, address: s.address('user_a', 'work'), meals: [{ protein_id: s.protein('lunch', 'Egg'), quantity: 1, note }], total: 1300 });
  return byNumber('user_a', placed.number);
}
/** Runs steps on a day when the lunch is due, then puts the date back. */
async function onDeliveryDay(steps) {
  const { rows } = await db.query(`select singapore_today() + ((8 - extract(isodow from singapore_today())::int) % 7) - 7 as day`);
  await db.query(`update menus set delivery_date = $1, deadline = $1::date - 1 where delivery_date = '2100-03-01'`, [rows[0].day]);
  try {
    return await steps();
  } finally {
    await db.query(`update menus set delivery_date = '2100-03-01', deadline = $2 where delivery_date = $1`, [rows[0].day, lunch.deadline]);
  }
}

test('every admin function refuses customers and visitors', async () => {
  const id = newId();
  const calls = [
    ['admin_dashboard'], ['admin_menus'], ['admin_open_orders'], ['admin_payments'], ['admin_customers'],
    ['admin_menu_orders', { menu_id: id }], ['delete_menu', { menu_id: id }], ['send_out_menu', { menu_id: id }],
    ['decide_order', { order_id: id, accept: true }], ['set_delivery_status', { order_id: id, new_status: 'delivered' }],
    ['confirm_payment', { order_id: id, confirmed: true }], ['admin_customer_orders', { customer_id: 'user_a' }],
    ['reject_payment', { order_id: id, reason: 'x' }], ['admin_orders'], ['admin_menu_list'],
    ['set_customer_blocked', { customer_id: 'user_b', reason: 'x' }],
  ];
  for (const [name, args] of calls) {
    await assert.rejects(rpc('user_a', name, args), /Only admins/, name);
    await assert.rejects(rpc(null, name, args), /permission denied/, name);
  }
  for (const name of ['my_orders', 'my_notifications']) {
    await assert.rejects(rpc(null, name), /permission denied/);
  }
  // Helpers can't be called by anyone signed in, admins included.
  await assert.rejects(rpc('user_admin', 'announce_menus', { menu_ids: [id] }), /permission denied/);
  await assert.rejects(rpc('user_admin', 'save_menu', { kind: 'lunch', delivery_date: '2100-03-01', price_cents: 1, delivery_fee_cents: 0, deadline: '2100-02-01' }), /permission denied/);
  await assert.rejects(rpc('user_admin', 'singapore_today'), /permission denied/);
  await assert.rejects(as('user_admin', 'select order_json(o) from orders o'), /permission denied/);
  await assert.rejects(as('user_admin', 'select * from notifications'), /permission denied/);
  await assert.rejects(as('user_admin', 'select * from blocked_customers'), /permission denied/);
});

test('every function in the database is locked down on purpose', async () => {
  const { rows } = await db.query(`
    select proname, has_function_privilege('anon', oid, 'execute') as anon,
      prosecdef and not coalesce(proconfig::text like '%search_path=%', false) as unsafe
    from pg_proc where pronamespace = 'public'::regnamespace`);
  // These two only work out a value from what they are given, and RLS policies need them.
  const open = ['current_user_id', 'region_for_postal_code'];
  assert.deepEqual(rows.filter((r) => r.anon && !open.includes(r.proname)).map((r) => r.proname), []);
  assert.deepEqual(rows.filter((r) => r.unsafe), []);
});

test('an admin accepts or rejects with a reason, and the customer is told', async () => {
  const waiting = await newOrder('Less spicy');
  assert.equal(waiting.status, 'pending');
  assert.equal(waiting.accepted_at, null);
  assert.ok((await rpc('user_admin', 'admin_open_orders')).some((o) => o.id === waiting.id && o.customer.name === 'Nimal Perera'));
  await rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: true });
  const accepted = await byNumber('user_a', waiting.number);
  assert.equal(accepted.status, 'accepted');
  assert.ok(accepted.accepted_at);
  await assert.rejects(rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: true }), /no longer waiting/);
  await assert.rejects(rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: false, reason: '  ' }), /reason/);
  await assert.rejects(rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: false, reason: 'x'.repeat(201) }), /200/);
  await assert.rejects(rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: null }), /accept or reject/);
  await rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: false, reason: ' Sold out ' });
  const rejected = await byNumber('user_a', waiting.number);
  assert.deepEqual([rejected.status, rejected.reason], ['rejected', 'Sold out']);
  await assert.rejects(rpc('user_admin', 'decide_order', { order_id: waiting.id, accept: false, reason: 'again' }), /no longer be rejected/);
  const [latest, before] = await rpc('user_a', 'my_notifications');
  assert.deepEqual([latest.title, latest.order_number, latest.read], ['Order not accepted', waiting.number, false]);
  assert.equal(before.title, 'Order accepted');
  assert.match(before.body, /Mon 1 Mar/);
});

test('an order without a note has its accepted time from the start', async () => {
  assert.ok((await newOrder()).accepted_at);
});

test('customers cancel only their own unpaid orders before the deadline', async () => {
  const order = await newOrder();
  await assert.rejects(rpc('user_b', 'cancel_order', { order_id: order.id }), /could not find/);
  await db.query(`update menus set deadline = '2020-01-01' where id = $1`, [order.menu.id]);
  await assert.rejects(rpc('user_a', 'cancel_order', { order_id: order.id }), /deadline has passed/);
  await db.query(`update menus set deadline = $2 where id = $1`, [order.menu.id, lunch.deadline]);
  await rpc('user_a', 'cancel_order', { order_id: order.id });
  await rpc('user_a', 'cancel_order', { order_id: order.id });
  assert.equal((await byNumber('user_a', order.number)).status, 'cancelled');
  const paid = await newOrder();
  await rpc('user_a', 'report_payment', { order_id: paid.id });
  await assert.rejects(rpc('user_a', 'cancel_order', { order_id: paid.id }), /already paid/);
});

test('payments go from unpaid, to reported, to confirmed, and can be corrected', async () => {
  const waiting = await newOrder('Less spicy');
  await assert.rejects(rpc('user_a', 'report_payment', { order_id: waiting.id }), /wait until the kitchen/);
  await assert.rejects(rpc('user_admin', 'confirm_payment', { order_id: waiting.id, confirmed: true }), /can't be confirmed/);
  const order = await newOrder();
  await assert.rejects(rpc('user_b', 'report_payment', { order_id: order.id }), /could not find/);
  await rpc('user_a', 'report_payment', { order_id: order.id });
  assert.equal((await byNumber('user_a', order.number)).payment_status, 'customer_paid');
  await rpc('user_admin', 'confirm_payment', { order_id: order.id, confirmed: true });
  assert.equal((await byNumber('user_a', order.number)).payment_status, 'confirmed');
  assert.equal((await rpc('user_a', 'my_notifications'))[0].title, 'Payment received');
  // Reporting again can't undo the confirmation.
  await rpc('user_a', 'report_payment', { order_id: order.id });
  assert.equal((await byNumber('user_a', order.number)).payment_status, 'confirmed');
  // A paid order that is rejected stays on the list until it is refunded.
  await rpc('user_admin', 'decide_order', { order_id: order.id, accept: false, reason: 'Sold out' });
  const listed = async () => (await rpc('user_admin', 'admin_payments')).some((o) => o.id === order.id);
  assert.equal(await listed(), true);
  await rpc('user_admin', 'confirm_payment', { order_id: order.id, confirmed: false });
  assert.equal(await listed(), false);
});

test('an admin rejects a payment that never arrived, and the customer can pay again', async () => {
  const order = await newOrder();
  const reject = (reason) => rpc('user_admin', 'reject_payment', { order_id: order.id, reason });
  await assert.rejects(reject('Not in our bank'), /no longer waiting/);
  await rpc('user_a', 'report_payment', { order_id: order.id });
  assert.ok((await byNumber('user_a', order.number)).payment_reported_at);
  await assert.rejects(reject('  '), /reason/);
  await assert.rejects(reject('x'.repeat(201)), /200/);
  await reject(' Not in our bank ');
  const rejected = await byNumber('user_a', order.number);
  assert.deepEqual([rejected.status, rejected.payment_status, rejected.payment_reason, rejected.payment_reported_at],
    ['accepted', 'unpaid', 'Not in our bank', null]);
  const [told] = await rpc('user_a', 'my_notifications');
  assert.deepEqual([told.title, told.body], ['Payment not received', `Order #OMM${order.number}: Not in our bank`]);
  await assert.rejects(reject('Again'), /no longer waiting/);
  // Paying again clears the reason, and an accepted payment can't be rejected from an old screen.
  await rpc('user_a', 'report_payment', { order_id: order.id });
  assert.equal((await byNumber('user_a', order.number)).payment_reason, null);
  await rpc('user_admin', 'confirm_payment', { order_id: order.id, confirmed: true });
  await assert.rejects(reject('Too late'), /already been accepted/);
  assert.equal((await byNumber('user_a', order.number)).payment_status, 'confirmed');
});

test('deliveries move one step at a time, from the delivery day', async () => {
  const order = await newOrder();
  const set = (new_status) => rpc('user_admin', 'set_delivery_status', { order_id: order.id, new_status });
  await assert.rejects(set('out_for_delivery'), /not due/);
  await assert.rejects(rpc('user_admin', 'send_out_menu', { menu_id: order.menu.id }), /not due/);
  await onDeliveryDay(async () => {
    await assert.rejects(set('delivered'), /can't be changed/);
    await assert.rejects(set('rejected'), /can't be changed/);
    await assert.rejects(set(null), /can't be changed/);
    await set('out_for_delivery');
    await assert.rejects(rpc('user_a', 'cancel_order', { order_id: order.id }), /no longer be cancelled/);
    await set('delivered');
    let now = await byNumber('user_a', order.number);
    assert.ok(now.out_for_delivery_at && now.delivered_at);
    await set('out_for_delivery');
    now = await byNumber('user_a', order.number);
    assert.ok(now.out_for_delivery_at && !now.delivered_at);
    await set('delivered');
    const told = (await rpc('user_a', 'my_notifications')).filter((n) => n.order_number === order.number);
    assert.deepEqual(told.map((n) => n.title), ['Delivered', 'Out for delivery']);
    const waiting = (await rpc('user_admin', 'admin_menu_orders', { menu_id: order.menu.id })).filter((o) => o.status === 'accepted');
    assert.equal(await rpc('user_admin', 'send_out_menu', { menu_id: order.menu.id }), waiting.length);
  });
});

test('testing mode allows deliveries early, and is off and locked unless the owner turns it on', async () => {
  const order = await newOrder();
  const move = (status) => rpc('user_admin', 'set_delivery_status', { order_id: order.id, new_status: status });
  await assert.rejects(move('out_for_delivery'), /not due/);
  await assert.rejects(rpc('user_admin', 'send_out_menu', { menu_id: order.menu.id }), /not due/);
  await assert.rejects(as('user_admin', 'update settings set testing = true'), /permission denied/);
  await assert.rejects(as('user_admin', 'select * from settings'), /permission denied/);
  await db.query('update settings set testing = true');
  try {
    await move('out_for_delivery');
    await move('delivered');
    assert.equal((await byNumber('user_a', order.number)).status, 'delivered');
    await assert.rejects(rpc('user_a', 'set_delivery_status', { order_id: order.id, new_status: 'accepted' }), /Only admins/);
  } finally {
    await db.query('update settings set testing = false');
  }
  await db.query(`update orders set status = 'accepted', out_for_delivery_at = null, delivered_at = null where id = $1`, [order.id]);
  await assert.rejects(move('out_for_delivery'), /not due/);
});

test('blocked customers cannot order until they are unblocked', async () => {
  await newOrder();
  const block = (reason) => rpc('user_admin', 'set_customer_blocked', { customer_id: 'user_a', reason });
  await block('Did not pay');
  await assert.rejects(newOrder(), /Please contact us to place an order/);
  assert.equal((await rpc('user_admin', 'admin_customers')).find((c) => c.user_id === 'user_a').blocked_reason, 'Did not pay');
  await block(null);
  await newOrder();
  await assert.rejects(rpc('user_admin', 'set_customer_blocked', { customer_id: 'user_none', reason: 'x' }), /could not find/);
  await as('user_admin', `insert into profiles (first_name, last_name, phone) values ('Ad', 'Min', '+6591234568')`);
  await assert.rejects(rpc('user_admin', 'set_customer_blocked', { customer_id: 'user_admin', reason: 'x' }), /admin can't be blocked/);
});

test('the dashboard, menus and customers count the right orders', async () => {
  const live = (await db.query(`select count(*)::int as n from orders where status in ('accepted', 'out_for_delivery', 'delivered') and payment_status = 'unpaid'`)).rows[0].n;
  const board = await rpc('user_admin', 'admin_dashboard');
  assert.equal(board.unpaid, live);
  const listed = await rpc('user_admin', 'admin_payments');
  assert.equal(board.to_check, listed.filter((o) => paymentView(o) === 'check').length);
  assert.equal(board.waiting, (await rpc('user_admin', 'admin_open_orders')).filter((o) => o.status === 'pending').length);
  assert.equal(board.next.delivery_date, '2100-03-01');
  const cooking = (await rpc('user_admin', 'admin_menu_orders', { menu_id: board.next.id }))
    .filter((o) => o.status !== 'pending').flatMap((o) => o.meals).reduce((sum, m) => sum + m.quantity, 0);
  assert.equal(board.next.meals, cooking);
  const customer = (await rpc('user_admin', 'admin_customers')).find((c) => c.user_id === 'user_a');
  const theirs = (await rpc('user_admin', 'admin_customer_orders', { customer_id: 'user_a' }))
    .filter((o) => ['accepted', 'out_for_delivery', 'delivered'].includes(o.status));
  assert.equal(customer.orders, theirs.length);
  assert.equal(customer.total_cents, theirs.reduce((sum, o) => sum + o.total_cents, 0));
});

test('new menus are announced to every customer and a paid one stays', async () => {
  await as('user_b', `insert into profiles (first_name, last_name, phone) values ('B', 'C', '+6581234567') on conflict do nothing`);
  // user_a has addresses in Central and the West. user_b only has one in the West.
  const west = await publish('user_admin', { ...lunch, delivery_date: '2100-03-05', region: 'West', deadline: '2100-03-04T20:00:00+08:00' });
  const cbd = await publish('user_admin', { ...lunch, delivery_date: '2100-03-08', deadline: '2100-03-07T20:00:00+08:00' });
  const seen = async (user) => (await rpc(user, 'my_notifications')).filter((n) => n.title === 'New menu').map((n) => n.menu_id);
  // Both hear about both. Only user_b has no address for one of them.
  for (const [user, hints] of [['user_a', []], ['user_b', [cbd.rows[0].id]]]) {
    const told = (await rpc(user, 'my_notifications')).filter((n) => [west, cbd].some((m) => m.rows[0].id === n.menu_id));
    assert.equal(told.length, 2, user);
    assert.deepEqual(told.filter((n) => n.body.endsWith(' Add an address there to order.')).map((n) => n.menu_id), hints);
  }
  await rpc('user_admin', 'delete_menu', { menu_id: west.rows[0].id });
  assert.ok(!(await seen('user_b')).includes(west.rows[0].id));
  const [withOrders] = (await rpc('user_admin', 'admin_menus')).filter((m) => m.orders > 0);
  await assert.rejects(rpc('user_admin', 'delete_menu', { menu_id: withOrders.id }), /has paid for this menu/);
});

test('marking notifications read leaves newer ones and other customers alone', async () => {
  const [newest, second] = await rpc('user_a', 'my_notifications');
  await rpc('user_b', 'mark_notifications_read', { up_to: newest.id });
  assert.equal((await rpc('user_a', 'my_notifications'))[0].read, false);
  await rpc('user_a', 'mark_notifications_read', { up_to: second.id });
  const after = await rpc('user_a', 'my_notifications');
  assert.deepEqual(after.slice(0, 2).map((n) => n.read), [false, true]);
});

// One delivery fee, phone notifications and account deletion.
const TOKEN = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const sent = async () => (await db.query('select body from net.sent')).rows.flatMap((row) => row.body);

test('a second order for the same menu and address has no delivery fee', async () => {
  const s = await setUpOrders();
  const work = s.address('user_a', 'work');
  const meals = [{ protein_id: s.protein('lunch', 'Egg'), quantity: 1 }];
  const fee = (user = 'user_a') => rpc(user, 'delivery_fee', { menu_id: s.lunch, address_id: work });
  const first = await place('user_a', { menu: s.lunch, address: work, meals, total: 1300 });
  assert.equal(await fee(), 0);
  assert.equal(await fee('user_b'), null);
  await assert.rejects(place('user_a', { menu: s.lunch, address: work, meals, total: 1300, sameAddress: true }), /total has changed/);
  // Typed a little differently, but the same place.
  await db.query(`update addresses set street = '1  raffles place ', unit = replace(unit, '#', '# ') where id = $1`, [work]);
  const second = await place('user_a', { menu: s.lunch, address: work, meals, total: 900, sameAddress: true });
  assert.equal(second.total_cents, 900);

  // Cancelling the order that paid moves the fee, and says so.
  await rpc('user_a', 'cancel_order', { order_id: (await byNumber('user_a', first.number)).id });
  assert.equal((await byNumber('user_a', second.number)).total_cents, 1300);
  const [told] = await rpc('user_a', 'my_notifications');
  assert.equal(told.title, 'Delivery fee moved');
  assert.match(told.body, new RegExp(`#OMM${first.number}, so its S\\$4.00 .* #OMM${second.number}`));
  assert.equal(await fee(), 0);
  // With no live order left, the next one pays again. Another unit always pays.
  await rpc('user_a', 'cancel_order', { order_id: (await byNumber('user_a', second.number)).id });
  assert.equal(await fee(), 400);
});

test('phone notifications go to the right phone, and never stop an order', async () => {
  await assert.rejects(rpc(null, 'save_push_token', { token: TOKEN }), /permission denied/);
  await assert.rejects(rpc('user_a', 'save_push_token', { token: 'nonsense' }), /check constraint/);
  await rpc('user_a', 'save_push_token', { token: TOKEN });
  await db.query('delete from net.sent');
  const order = await newOrder('Less spicy');
  await rpc('user_admin', 'decide_order', { order_id: order.id, accept: true });
  const [message, ...more] = await sent();
  assert.deepEqual(more, []);
  assert.equal(message.to, TOKEN);
  assert.equal(message.title, 'Order accepted');
  assert.equal(message.data.url, `/order?number=${order.number}`);

  // The phone changes hands: the new person gets nothing about the old one's orders.
  await rpc('user_b', 'save_push_token', { token: TOKEN });
  await db.query('delete from net.sent');
  await rpc('user_admin', 'confirm_payment', { order_id: order.id, confirmed: true });
  assert.deepEqual(await sent(), []);
  await rpc('user_a', 'remove_push_token', { token: TOKEN });
  const menu = await publish('user_admin', { ...lunch, delivery_date: '2100-03-10', region: 'West', deadline: '2100-03-09T20:00:00+08:00' });
  assert.deepEqual((await sent()).map((m) => m.data.url), [`/meal?id=${menu.rows[0].id}`]);
  await rpc('user_b', 'remove_push_token', { token: TOKEN });

  // If sending breaks, the order still goes through.
  await rpc('user_a', 'save_push_token', { token: TOKEN });
  await db.exec('alter table net.sent rename to broken');
  const next = await newOrder('Mild');
  await rpc('user_admin', 'decide_order', { order_id: next.id, accept: true });
  assert.equal((await byNumber('user_a', next.number)).status, 'accepted');
  await db.exec('alter table net.broken rename to sent');
});

test('many phone notifications are sent 100 at a time', async () => {
  await db.query('delete from net.sent');
  await db.exec(`insert into push_tokens select 'ExponentPushToken[many_phones_' || n || ']', 'user_a' from generate_series(1, 204) n`);
  await db.exec(`insert into notifications (user_id, title, body) values ('user_a', 'Hi', 'x')`);
  const { rows } = await db.query('select jsonb_array_length(body) as n from net.sent order by 1');
  assert.deepEqual(rows.map((r) => r.n), [5, 100, 100]);
  await db.exec(`delete from push_tokens where token like '%many%'`);
});

test('deleting an account removes the person and keeps anonymous orders', async () => {
  const del = (user) => rpc(user, 'delete_my_account');
  await assert.rejects(del(null), /permission denied/);
  await assert.rejects(del('user_admin'), /Admin accounts/);
  await assert.rejects(as('user_c', `insert into profiles (first_name, last_name) values ('No', 'Phone')`), /profiles_phone_required/);

  await as('user_c', `insert into profiles (first_name, last_name, phone) values ('Cara', 'Silva', '+6581112222')`);
  await saveAddress('user_c', 'work', '9 Raffles Place', '048619');
  await rpc('user_c', 'save_push_token', { token: 'ExponentPushToken[cccccccccccccccccccccc]' });
  const s = await setUpOrders();
  const { number } = await place('user_c', { menu: s.lunch, address: s.address('user_c', 'work'), meals: [{ protein_id: s.protein('lunch', 'Egg'), quantity: 1, note: 'I am Cara' }], total: 1300 });
  await assert.rejects(del('user_c'), /has not been delivered yet/);
  const set = (sql) => db.query(`update orders set ${sql} where number = $1`, [number]);
  await set(`status = 'delivered'`);
  await assert.rejects(del('user_c'), /is not paid yet/);
  await set(`status = 'rejected', decision_reason = 'Sold out', payment_status = 'customer_paid'`);
  await assert.rejects(del('user_c'), /owe you a refund/);
  await set(`status = 'delivered', payment_status = 'confirmed'`);
  await del('user_c');

  for (const table of ['profiles', 'addresses', 'orders', 'notifications', 'push_tokens']) {
    assert.equal((await db.query(`select count(*)::int as n from ${table} where user_id = 'user_c'`)).rows[0].n, 0, table);
  }
  const kept = (await rpc('user_admin', 'admin_payments')).find((o) => o.number === number);
  assert.equal(kept.total_cents, 1300);
  assert.equal(kept.customer.name, 'Deleted customer');
  assert.doesNotMatch(JSON.stringify(kept), /Cara|Raffles|048619|user_c|1112222/);
  assert.ok(!(await rpc('user_admin', 'admin_customers')).some((c) => c.name === 'Deleted customer'));
  // Without any orders, nothing at all is left. Doing it twice is harmless.
  const people = async () => (await db.query('select count(*)::int as n from profiles')).rows[0].n;
  const before = await people();
  await del('user_c');
  assert.equal(await people(), before);
});

// Closed menus, deleted menus and the list of every order.
test('customers stop seeing a menu at its deadline, and admins still see it', async () => {
  const s = await setUpOrders();
  const seen = async (user) => [
    (await as(user, 'select id from menus where id = $1', [s.lunch])).rows.length,
    (await as(user, 'select id from menu_proteins where menu_id = $1', [s.lunch])).rows.length,
  ];
  assert.deepEqual(await seen('user_a'), [1, 2]);
  await db.query(`update menus set deadline = '2020-01-01' where id = $1`, [s.lunch]);
  assert.deepEqual(await seen('user_a'), [0, 0]);
  assert.deepEqual(await seen('user_admin'), [1, 2]);
  assert.ok((await rpc('user_admin', 'admin_menus')).some(({ id }) => id === s.lunch));
  // The customer's own orders still show what they ordered.
  assert.ok((await rpc('user_a', 'my_orders')).some(({ menu }) => menu.id === s.lunch));
  await db.query(`update menus set deadline = $2 where id = $1`, [s.lunch, lunch.deadline]);
});

test('admins look through every order with filters', async () => {
  const order = await newOrder();
  const list = async (args) => {
    const { total, orders } = await rpc('user_admin', 'admin_orders', { max_rows: 500, ...args });
    assert.equal(total, orders.length);
    return orders;
  };
  const has = async (args) => (await list(args)).some((o) => o.id === order.id);
  const set = (sql) => db.query(`update orders set ${sql} where id = $1`, [order.id]);
  const everyOrder = (await db.query('select count(*)::int as n from orders')).rows[0].n;
  assert.equal((await list({})).length, everyOrder);

  // Upcoming is soonest first, and the rest is latest first.
  const day = ({ menu, number }) => `${menu.delivery_date} ${String(number).padStart(9, '0')}`;
  const upcoming = (await list({ period: 'upcoming' })).map(day);
  assert.deepEqual(upcoming, [...upcoming].sort());
  const all = (await list({})).map(day);
  assert.deepEqual(all, [...all].sort().reverse());

  // Today's deliveries are upcoming until the day is over.
  assert.deepEqual([await has({ period: 'upcoming' }), await has({ period: 'past' })], [true, false]);
  await onDeliveryDay(async () => {
    const { rows } = await db.query(`select delivery_date >= singapore_today() as today from menus where id = $1`, [order.menu.id]);
    assert.deepEqual([await has({ period: 'upcoming' }), await has({ period: 'past' })], [rows[0].today, !rows[0].today]);
  });

  const statuses = ['pending', 'accepted', 'out_for_delivery', 'delivered', 'rejected', 'cancelled'];
  for (const status of statuses) {
    await set(`status = '${status}', decision_reason = 'x'`);
    for (const delivery of statuses) assert.equal(await has({ delivery }), delivery === status, `${status} ${delivery}`);
  }
  // Each order is in one payment group at most, the same one the Payments screen uses.
  const groups = [
    ['accepted', 'unpaid', 'unpaid'], ['pending', 'unpaid', 'unpaid'], ['accepted', 'customer_paid', 'check'],
    ['delivered', 'confirmed', 'paid'], ['rejected', 'confirmed', 'refund'], ['cancelled', 'customer_paid', 'refund'],
    ['cancelled', 'unpaid', 'none'],
  ];
  for (const [status, paid, group] of groups) {
    await set(`status = '${status}', payment_status = '${paid}'`);
    for (const payment of ['unpaid', 'check', 'paid', 'refund']) {
      assert.equal(await has({ payment }), payment === group, `${status} ${paid} ${payment}`);
    }
  }
  assert.deepEqual([await has({ area: 'Central' }), await has({ area: 'North' })], [true, false]);
  assert.equal(await has({ delivery: 'cancelled', payment: 'paid' }), false);

  const { number } = order;
  for (const search of ['nimal', ' PERERA ', 'al per', String(number), `OMM${number}`, `#omm${number}`, '9123 4567', '+65 9123']) {
    assert.equal(await has({ search }), true, search);
  }
  for (const search of ['zzz', '%', '_', `OMM${number}9`, '-', "o'brien"]) assert.equal(await has({ search }), false, search);

  const page = await rpc('user_admin', 'admin_orders', { max_rows: 2 });
  assert.deepEqual([page.orders.length, page.total], [2, everyOrder]);
  assert.deepEqual(page.orders.map(({ id }) => id), (await list({})).slice(0, 2).map(({ id }) => id));
  await set(`status = 'accepted', payment_status = 'unpaid', decision_reason = null`);
});

const paidOn = async (id) => (await db.query(`select count(*)::int as n from orders where menu_id = $1 and payment_status <> 'unpaid'`, [id])).rows[0].n;

test('admins filter every menu, however old', async () => {
  const s = await setUpOrders();
  await publish('user_admin', { ...lunch, delivery_date: '2100-03-02', region: 'North' });
  await db.query(`update menus set delivery_date = '2020-03-02', deadline = '2020-03-01' where region = 'North'`);
  const list = (args = {}) => rpc('user_admin', 'admin_menu_list', args);
  const shown = async (args) => (await list(args)).menus.map((m) => `${m.delivery_date} ${m.region ?? m.kind}`);
  // Two of these are from the notification tests.
  const active = ['2100-03-01 Central', '2100-03-06 lamprais', '2100-03-08 Central', '2100-03-10 West', '2100-03-14 lamprais'];
  const old = '2020-03-02 North';

  assert.deepEqual(await shown({ state: 'active' }), active);
  assert.deepEqual(await shown({ state: 'closed' }), [old]);
  assert.deepEqual(await shown({}), [...active].reverse().concat(old));
  assert.deepEqual(await shown({ menu_kind: 'lunch' }), [active[3], active[2], active[0], old]);
  assert.deepEqual(await shown({ area: 'North' }), [old]);
  assert.deepEqual(await shown({ area: 'North', state: 'active' }), []);
  // Choosing a day keeps the other days on offer.
  const day = await list({ state: 'active', delivery_day: '2100-03-06' });
  assert.deepEqual([day.total, day.menus.map(({ id }) => id)], [1, [s.lamprais]]);
  assert.deepEqual(day.days, ['2100-03-14', '2100-03-10', '2100-03-08', '2100-03-06', '2100-03-01']);
  const first = await list({ max_rows: 1 });
  assert.deepEqual([first.total, first.menus.length], [6, 1]);
  // The counts agree with the other list.
  const same = (await rpc('user_admin', 'admin_menus')).find(({ id }) => id === s.lunch);
  assert.deepEqual((await list({ area: 'Central', delivery_day: '2100-03-01' })).menus[0], { ...same, paid: await paidOn(s.lunch) });
  await db.query(`delete from menus where region = 'North'`);
});

test('deleting a menu removes its unpaid orders and tells the customers', async () => {
  const id = (await publish('user_admin', { ...lunch, delivery_date: '2100-03-03', deadline: '2100-03-02T20:00:00+08:00' })).rows[0].id;
  const egg = (await db.query(`select id from menu_proteins where menu_id = $1 and name = 'Egg'`, [id])).rows[0].id;
  const s = await setUpOrders();
  await saveAddress('user_a', 'work', '1 Raffles Place', '048616');
  await db.query(`insert into profiles values ('user_d', 'Dan', 'Lee', '+6592223333')`);
  await saveAddress('user_d', 'work', '2 Raffles Place', '048617');
  const order = async (user) => {
    const address = (await db.query(`select id from addresses where user_id = $1 and kind = 'work'`, [user])).rows[0].id;
    return (await place(user, { menu: id, address, meals: [{ protein_id: egg, quantity: 1 }], total: 1300 })).number;
  };
  const set = (number, sql) => db.query(`update orders set ${sql} where number = $1`, [number]);
  const waiting = await order('user_a');
  const accepted = await order('user_a');
  const cancelled = await order('user_d');
  await set(waiting, `status = 'pending'`);
  await set(cancelled, `status = 'cancelled'`);
  const other = await newOrder();
  const remove = (user = 'user_admin') => rpc(user, 'delete_menu', { menu_id: id });
  const left = async () => (await db.query('select count(*)::int as n from orders where menu_id = $1', [id])).rows[0].n;
  const listed = async () => (await rpc('user_admin', 'admin_menu_list', { delivery_day: '2100-03-03' })).menus[0];

  // Any payment stops it: said to be paid, accepted, or still to be refunded.
  for (const [number, change] of [
    [accepted, `payment_status = 'customer_paid'`], [accepted, `payment_status = 'confirmed'`],
    [cancelled, `payment_status = 'customer_paid'`],
  ]) {
    await set(number, change);
    await assert.rejects(remove(), /has paid for this menu/);
    assert.equal((await listed()).paid, 1);
    await set(number, `payment_status = 'unpaid'`);
  }
  await db.query(`update menus set deadline = '2020-01-01' where id = $1`, [id]);
  await assert.rejects(remove(), /have closed/);
  await db.query(`update menus set deadline = '2100-03-02T20:00:00+08:00' where id = $1`, [id]);
  await assert.rejects(remove('user_a'), /Only admins/);
  assert.equal(await left(), 3);

  const count = async (user) => (await rpc(user, 'my_notifications')).filter(({ title }) => title === 'Menu cancelled').length;
  assert.deepEqual([(await listed()).orders, (await listed()).paid], [3, 0]);
  await remove();
  assert.equal(await left(), 0);
  assert.equal(await listed(), undefined);
  const mine = await rpc('user_a', 'my_orders');
  assert.ok(!mine.some(({ number }) => number === waiting || number === accepted));
  // Orders for other menus stay.
  assert.ok(mine.some(({ number }) => number === other.number));
  // One message each, only for customers who were waiting for a meal.
  assert.deepEqual([await count('user_a'), await count('user_d')], [1, 0]);
  const note = (await rpc('user_a', 'my_notifications')).find(({ title }) => title === 'Menu cancelled');
  assert.equal(note.body, `Sorry, we cancelled the lunch for Wed 3 Mar. Your orders #OMM${waiting}, #OMM${accepted} were removed, so there is nothing to pay. If you already paid, please contact us.`);
  assert.deepEqual([note.menu_id, note.order_number], [null, null]);
  // Tapping twice is harmless, and the day is free again.
  await remove();
  assert.equal(await count('user_a'), 1);
  await publish('user_admin', { ...lunch, delivery_date: '2100-03-03', deadline: '2100-03-02T20:00:00+08:00' });
  await db.query(`delete from menus where delivery_date = '2100-03-03'`);
});

test('one lunch can be published to several regions, all or nothing', async () => {
  const { kind, region, ...shared } = { ...lunch, delivery_date: '2100-03-04', deadline: '2100-03-03T20:00:00+08:00', meal_limit: 9, photo_path: PHOTO };
  const send = (user, regions) => rpc(user, 'publish_lunches', { regions, ...shared, proteins: JSON.stringify(shared.proteins) });
  const saved = async () => (await db.query(`select m.region, m.kind, m.curries, m.salad, m.price_cents, m.delivery_fee_cents, m.meal_limit, m.photo_path, m.published_by,
    (select jsonb_agg(p.name order by p.position) from menu_proteins p where p.menu_id = m.id) as proteins from menus m where delivery_date = '2100-03-04' order by region`)).rows;

  await assert.rejects(send('user_a', ['North']), /can publish a menu/);
  await assert.rejects(send(null, ['North']), /permission denied/);
  await assert.rejects(send('user_admin', []), /Choose a region/);
  await assert.rejects(send('user_admin', null), /Choose a region/);
  await assert.rejects(send('user_admin', ['North', null]), /either regions or island-wide/);
  await assert.rejects(send('user_admin', ['North', 'North']), /menus_one_per_day_and_region/);
  await assert.rejects(send('user_admin', ['North', 'Nowhere']), /menus_region_check/);
  assert.equal((await saved()).length, 0);

  assert.equal((await send('user_admin', ['North', 'East', 'Central'])).length, 3);
  const menus = await saved();
  assert.deepEqual(menus.map((m) => m.region), ['Central', 'East', 'North']);
  for (const menu of menus) {
    assert.deepEqual(menu, { region: menu.region, kind: 'lunch', curries: ['Dhal', 'Pumpkin', 'Beans'], salad: lunch.salad,
      price_cents: 800, delivery_fee_cents: lunch.delivery_fee_cents, meal_limit: 9, photo_path: PHOTO, published_by: 'user_admin', proteins: ['Chicken', 'Egg'] });
  }
  // West is free, but East is taken, so neither is published.
  await assert.rejects(send('user_admin', ['West', 'East']), /menus_one_per_day_and_region/);
  assert.equal((await saved()).length, 3);
  await db.query(`delete from menus where delivery_date = '2100-03-04'`);
});

test('every customer sees every open menu, whatever their address', async () => {
  const id = (await publish('user_admin', { ...lunch, delivery_date: '2100-03-11', region: 'North', deadline: '2100-03-10T20:00:00+08:00' })).rows[0].id;
  // user_b only lives in the West, and user_new has no address or profile at all.
  for (const user of ['user_a', 'user_b', 'user_new']) {
    assert.equal((await as(user, 'select id from menus where id = $1', [id])).rows.length, 1, user);
    assert.equal((await as(user, 'select id from menu_proteins where menu_id = $1', [id])).rows.length, 2, user);
  }
  // A new address in that region is all it takes to order.
  const egg = (await db.query(`select id from menu_proteins where menu_id = $1 and name = 'Egg'`, [id])).rows[0].id;
  const order = (address) => place('user_a', { menu: id, address, meals: [{ protein_id: egg, quantity: 1 }], total: 1300 });
  await setUpOrders();
  const work = (await db.query(`select id from addresses where user_id = 'user_a' and kind = 'work'`)).rows[0].id;
  await assert.rejects(order(work), /for the North region only/);
  const added = (await addAddress('user_a', 'other', '9 Woodlands', '730009')).rows[0];
  assert.equal(added.region, 'North');
  assert.equal((await order(added.id)).status, 'accepted');
  await db.query(`delete from orders where menu_id = $1`, [id]);
  await db.query(`delete from menus where id = $1`, [id]);
  await db.query('delete from addresses where id = $1', [added.id]);
});

test('an island-wide lunch goes to any address and is announced to everyone', async () => {
  const { region, ...shared } = { ...lunch, delivery_date: '2100-03-12', deadline: '2100-03-11T20:00:00+08:00' };
  const id = (await publish('user_admin', shared)).rows[0].id;
  // One a day, beside the lunches for single regions.
  await assert.rejects(publish('user_admin', shared), /menus_one_per_day_and_region/);
  await publish('user_admin', { ...shared, region: 'East' });
  const listed = async (area) => (await rpc('user_admin', 'admin_menu_list', { area, delivery_day: '2100-03-12' })).menus.map((m) => m.region);
  assert.deepEqual([await listed('Island-wide'), await listed('East')], [[null], ['East']]);

  await setUpOrders();
  const egg = (await db.query(`select id from menu_proteins where menu_id = $1 and name = 'Egg'`, [id])).rows[0].id;
  const addresses = (await db.query(`select id, region from addresses where user_id = 'user_a' order by region`)).rows;
  assert.ok(new Set(addresses.map((a) => a.region)).size > 1);
  for (const address of addresses) {
    const placed = await place('user_a', { menu: id, address: address.id, meals: [{ protein_id: egg, quantity: 1 }], total: 1300 });
    assert.equal(placed.status, 'accepted', address.region);
  }
  const told = (await db.query('select user_id, body from notifications where menu_id = $1', [id])).rows;
  const customers = (await db.query('select user_id from profiles p where phone is not null and not exists (select 1 from blocked_customers b where b.user_id = p.user_id)')).rows;
  assert.deepEqual(told.map((n) => n.user_id).sort(), customers.map((c) => c.user_id).sort());
  assert.equal(told[0].body, 'Lunch for Fri 12 Mar (island-wide) is open for orders.');
  await db.query(`delete from orders where menu_id = $1`, [id]);
  await db.query(`delete from menus where delivery_date = '2100-03-12'`);
});

test('a lunch can have one protein or many, and each can be ordered', async () => {
  await setUpOrders();
  const address = (await db.query(`select id from addresses where user_id = 'user_a' and region = 'Central'`)).rows[0].id;
  for (const [day, count] of [[18, 1], [19, 10]]) {
    const proteins = Array.from({ length: count }, (_, i) => ({ name: `Protein ${i + 1}`, price_cents: i * 100 }));
    const id = (await publish('user_admin', { ...lunch, proteins, delivery_date: `2100-03-${day}`, deadline: `2100-03-${day - 1}T20:00:00+08:00` })).rows[0].id;
    const saved = (await as('user_a', 'select id, name, price_cents from menu_proteins where menu_id = $1 order by position', [id])).rows;
    assert.deepEqual(saved.map(({ name, price_cents }) => ({ name, price_cents })), proteins);
    const last = saved[count - 1];
    const total = lunch.price_cents + last.price_cents + lunch.delivery_fee_cents;
    const placed = await place('user_a', { menu: id, address, meals: [{ protein_id: last.id, quantity: 1 }], total });
    assert.equal(placed.status, 'accepted');
    await db.query('delete from orders where menu_id = $1', [id]);
    await db.query('delete from menus where id = $1', [id]);
  }
});

test('menus published together are announced once to everyone', async () => {
  await saveAddress('user_a', 'work', '1 Raffles Place', '048616');
  await db.query(`insert into profiles values ('user_e', 'Eva', 'Ong', '+6593334444')`);
  const send = async (regions, day) => {
    await db.query('delete from net.sent');
    const { kind, region, ...shared } = { ...lunch, delivery_date: `2100-03-${day}`, deadline: `2100-03-${day - 1}T20:00:00+08:00` };
    const before = (await db.query('select coalesce(max(id), 0)::int as id from notifications')).rows[0].id;
    const ids = await rpc('user_admin', 'publish_lunches', { regions, ...shared, proteins: JSON.stringify(shared.proteins) });
    const { rows } = await db.query('select user_id, menu_id, body from notifications where id > $1', [before]);
    return { ids, told: rows, of: (user) => rows.find((n) => n.user_id === user) };
  };
  await rpc('user_a', 'save_push_token', { token: TOKEN });
  await rpc('user_e', 'save_push_token', { token: 'ExponentPushToken[eva_phone_abcdefghij]' });

  const three = await send(['North-East', 'Central', 'North'], 15);
  const people = (await db.query('select user_id from profiles p where phone is not null and not exists (select 1 from blocked_customers b where b.user_id = p.user_id)')).rows;
  assert.deepEqual(three.told.map((n) => n.user_id).sort(), people.map((p) => p.user_id).sort());
  // In one of the regions: opens that menu. In none of them: opens the list, and says what to do.
  const text = 'Lunch for Mon 15 Mar is open for orders in North-East, Central and North.';
  assert.deepEqual([three.of('user_a').body, three.of('user_a').menu_id], [text, three.ids[1]]);
  assert.deepEqual([three.of('user_e').body, three.of('user_e').menu_id], [`${text} Add an address there to order.`, null]);
  const phones = await sent();
  assert.deepEqual(phones.filter((m) => m.to === TOKEN).map((m) => m.data.url), [`/meal?id=${three.ids[1]}`]);
  assert.deepEqual(phones.filter((m) => m.to.includes('eva')).map((m) => m.data.url), ['/menus']);

  const all = await send(['Central', 'South-West', 'City Fringe', 'East', 'North-East', 'West', 'North'], 16);
  assert.equal(all.told.length, people.length);
  assert.equal(all.of('user_a').body, 'Lunch for Tue 16 Mar is open for orders in all regions.');
  assert.equal(all.of('user_e').body, 'Lunch for Tue 16 Mar is open for orders in all regions. Add an address to order.');

  // A failed publish tells nobody.
  const count = async () => (await db.query('select count(*)::int as n from notifications')).rows[0].n;
  const before = await count();
  await assert.rejects(send(['North', 'North'], 17), /menus_one_per_day_and_region/);
  assert.equal(await count(), before);
  await rpc('user_a', 'remove_push_token', { token: TOKEN });
  await db.query(`delete from menus where delivery_date in ('2100-03-15', '2100-03-16')`);
  await db.query(`delete from profiles where user_id = 'user_e'`);
});

test('a backup puts everything back exactly, without telling anyone again', async () => {
  await setUpOrders();
  const address = (await db.query(`select id, region from addresses where user_id = 'user_a' and region = 'Central'`)).rows[0];
  const id = (await publish('user_admin', { ...lunch, delivery_date: '2100-03-22', deadline: '2100-03-21T20:00:00+08:00' })).rows[0].id;
  const egg = (await db.query(`select id from menu_proteins where menu_id = $1 and name = 'Egg'`, [id])).rows[0].id;
  const total = 2 * (lunch.price_cents + lunch.proteins.find((p) => p.name === 'Egg').price_cents) + lunch.delivery_fee_cents;
  await place('user_a', { menu: id, address: address.id, meals: [{ protein_id: egg, quantity: 2 }], total });
  const odd = `It's "less" \\ spicy;\n-- please, 'ස්තුතියි' 🌶️ NULL {a,b}`;
  await db.query('update order_meals set note = $1', [odd]);
  await db.query(`update menus set curries = array['Dhal, red', 'A "b"', 'It''s {c}'] where id = $1`, [id]);

  const tables = (await db.query(`select tablename as name from pg_tables where schemaname = 'public' order by 1`)).rows;
  const everything = async () => {
    const all = {};
    for (const { name } of tables) {
      all[name] = (await db.query(`select to_jsonb(t)::text as row from public.${name} t order by 1`)).rows.map((r) => r.row);
    }
    all.lastOrder = (await db.query('select last_value::int as n, is_called from public.orders_number_seq')).rows;
    all.triggers = (await db.query(`select tgrelid::regclass::text as t, tgname, tgenabled from pg_trigger where not tgisinternal order by 1, 2`)).rows;
    return all;
  };
  const before = await everything();
  const { sql, counts } = await dumpDatabase(async (text) => (await db.query(text)).rows);
  assert.deepEqual(await everything(), before, 'making a backup changes nothing');
  assert.equal(Object.keys(counts).length, tables.length);
  for (const { name } of tables) assert.equal(counts[name], before[name].length, name);
  assert.ok(counts.orders > 0 && counts.notifications > 0 && counts.admins > 0);

  // The accident: some rows are gone, some are wrong, and some are new.
  await db.exec(`delete from orders; delete from menus; update profiles set phone = '+6590001111' where user_id = 'user_a'; delete from admins;`);
  await db.query(`insert into profiles values ('user_new', 'New', 'Person', '+6595556666')`);
  await db.query('delete from net.sent');
  assert.notDeepEqual(await everything(), before);

  await db.exec(sql);
  assert.deepEqual(await everything(), before);
  assert.equal((await db.query('select * from net.sent')).rows.length, 0);

  // If restoring fails halfway, nothing changes.
  await assert.rejects(db.exec(sql.replace('commit;', 'select 1 / 0; commit;')), /division by zero/);
  await db.exec('rollback');
  assert.deepEqual(await everything(), before);
  await db.query('delete from orders where menu_id = $1', [id]);
  await db.query('delete from menus where id = $1', [id]);
});

test('the backup only connects to this project, and drops any password in the address', () => {
  const host = 'aws-0-ap-southeast-1.pooler.supabase.com';
  const good = { user: 'postgres.abc', host, port: 5432, database: 'postgres' };
  for (const secret of ['', ':[YOUR-PASSWORD]', ':p@ss:w/rd']) {
    assert.deepEqual(readAddress(` postgresql://postgres.abc${secret}@${host}:5432/postgres\n`, 'abc'), good);
  }
  assert.throws(() => readAddress(`postgresql://postgres.abc:x@${host}:6543/postgres`, 'abc'), /Session pooler/);
  assert.throws(() => readAddress('postgresql://postgres:x@db.abc.supabase.co:5432/postgres', 'abc'), /Session pooler/);
  assert.throws(() => readAddress(`postgresql://postgres.other:x@${host}:5432/postgres`, 'abc'), /different/);
  assert.throws(() => readAddress('hello', 'abc'), /not a connection string/);
});
