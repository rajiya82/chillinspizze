// Turns every table of the app into one SQL file that puts the data back.
// The tables themselves come from supabase/migrations, so only the data is saved.

const ROWS_PER_INSERT = 200;

const TABLES = `
  select c.oid::int as id, c.relname as name, quote_ident(c.relname) as quoted,
    array_agg(quote_ident(a.attname) order by a.attnum) as columns
  from pg_class c join pg_attribute a on a.attrelid = c.oid
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    -- The database works out generated columns by itself.
    and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  group by c.oid, c.relname order by c.relname`;

const LINKS = `
  select conrelid::int as "from", confrelid::int as "to" from pg_constraint
  where contype = 'f' and conrelid <> confrelid and connamespace = 'public'::regnamespace`;

const COUNTERS = `
  select s.oid::regclass::text as name from pg_class s
  where s.relkind = 'S' and s.relnamespace = 'public'::regnamespace order by 1`;

/** Tables that others point to come first. */
function inOrder(tables, links) {
  const left = [...tables];
  const sorted = [];
  while (left.length > 0) {
    const next = left.findIndex(
      ({ id }) => !links.some((link) => link.from === id && left.some((table) => table.id === link.to)),
    );
    if (next < 0) throw new Error('Some tables point to each other, so they cannot be put in order.');
    sorted.push(...left.splice(next, 1));
  }
  return sorted;
}

/**
 * `query` runs one SQL statement and resolves to its rows. Everything is read at one
 * moment, so an order placed during the backup is either all in it or not in it at all.
 */
export async function dumpDatabase(query, now = new Date()) {
  await query('begin transaction isolation level repeatable read read only');
  try {
    // Refuse to run if access rules would hide any rows, instead of leaving them out.
    await query('set local row_security = off');
    await query(`set local timezone = 'UTC'`);
    // Without this, the names of counters below may lose their "public." part.
    await query(`set local search_path = ''`);

    const tables = inOrder(await query(TABLES), await query(LINKS));
    if (tables.length === 0) throw new Error('This database has no tables.');
    const names = tables.map(({ quoted }) => `public.${quoted}`);
    const counts = {};
    const lines = [
      `-- Chilli & Spizze backup, ${now.toISOString()}`,
      '-- WARNING: running this file REPLACES everything in the database with this backup.',
      '-- Anything newer than the backup is lost. See docs/BACKUP.md first.',
      '',
      'begin;',
      `set local timezone = 'UTC';`,
      // So that restoring orders and menus does not send notifications again.
      ...names.map((name) => `alter table ${name} disable trigger user;`),
      `truncate ${names.join(', ')};`,
    ];

    for (const [i, { name, columns }] of tables.entries()) {
      const values = columns.map((column) => `quote_nullable(${column}::text)`).join(', ');
      const rows = await query(`select concat_ws(', ', ${values}) as line from ${names[i]}`);
      counts[name] = rows.length;
      for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
        const part = rows.slice(start, start + ROWS_PER_INSERT).map(({ line }) => `(${line})`);
        lines.push(
          '',
          `insert into ${names[i]} (${columns.join(', ')}) overriding system value values`,
          `${part.join(',\n')};`,
        );
      }
    }

    lines.push('');
    for (const { name } of await query(COUNTERS)) {
      const [{ last_value: last, is_called: used }] = await query(`select last_value::text, is_called from ${name}`);
      lines.push(`select setval('${name.replaceAll("'", "''")}', ${last}, ${used});`);
    }
    lines.push(...names.map((name) => `alter table ${name} enable trigger user;`), 'commit;', '');
    return { sql: lines.join('\n'), counts };
  } finally {
    await query('rollback');
  }
}
