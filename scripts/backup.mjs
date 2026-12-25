// Saves a copy of the live database and menu photos on this computer.
// Run it with: npm run backup. See docs/BACKUP.md.
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

import pg from 'pg';

import { dumpDatabase } from './dump.mjs';

// Outside the project, so that customers' details can never end up on GitHub.
const FOLDER = join(homedir(), 'Documents', 'ChilliSpizze Backups');
const BUCKET = 'menu-photos';

class Problem extends Error {}

/** Never leaves a half-written file under the final name. */
function writeWhole(path, content) {
  writeFileSync(`${path}.part`, content);
  renameSync(`${path}.part`, path);
}

/** Reads the address from Supabase's "Connect" window. Any password in it is ignored. */
export function readAddress(text, projectId) {
  const match = /^postgres(?:ql)?:\/\/([^:@/\s]+)(?::.*)?@([^:@/\s]+):(\d+)\/(\w+)/.exec(text.trim());
  if (!match) throw new Problem('That is not a connection string. It starts with postgresql://');
  const [, user, host, port, database] = match;
  if (!host.endsWith('.pooler.supabase.com') || port !== '5432') {
    throw new Problem('Please copy the "Session pooler" connection string. It has "pooler" in it and port 5432.');
  }
  if (user !== `postgres.${projectId}`) throw new Problem('That connection string is for a different Supabase project.');
  return { user, host, port: Number(port), database };
}

async function ask(question, { hidden = false } = {}) {
  let quiet = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!quiet) process.stdout.write(chunk);
      done();
    },
  });
  const reader = createInterface({ input: process.stdin, output, terminal: true });
  reader.on('SIGINT', () => process.exit(130));
  const answer = reader.question(question);
  quiet = hidden;
  try {
    return (await answer).trim();
  } finally {
    reader.close();
    if (hidden) process.stdout.write('\n');
  }
}

/** Photos never change once uploaded, so only new ones are downloaded. */
async function savePhotos(names, folder, projectUrl) {
  const photos = join(folder, 'photos');
  mkdirSync(photos, { recursive: true });
  const saved = new Set(readdirSync(photos));
  const failed = [];
  let added = 0;
  for (const name of names) {
    if (saved.has(name)) continue;
    try {
      if (!/^[\w-][\w.-]*$/.test(name)) throw new Error('Unexpected file name');
      const response = await fetch(`${projectUrl}/storage/v1/object/public/${BUCKET}/${name}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      writeWhole(join(photos, name), Buffer.from(await response.arrayBuffer()));
      added += 1;
    } catch (reason) {
      failed.push(`${name}: ${reason.message}`);
    }
  }
  return { added, failed };
}

/** Backs up through a connected pg client, and says what was saved. */
export async function backUp(client, folder, projectUrl, now = new Date()) {
  const query = async (sql) => (await client.query(sql)).rows;
  const { sql, counts } = await dumpDatabase(query, now);
  mkdirSync(folder, { recursive: true });
  const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
  const file = join(folder, `backup-${stamp.replace('T', '-').replaceAll(':', '')}.sql`);
  writeWhole(file, sql);
  const names = (await query(`select name from storage.objects where bucket_id = '${BUCKET}'`)).map(({ name }) => name);
  return { file, counts, photos: { total: names.length, ...(await savePhotos(names, folder, projectUrl)) } };
}

function explain(error) {
  if (error instanceof Problem) return error.message;
  if (error.code === '28P01') return 'Wrong database password. Try again, or reset it in Supabase.';
  if (['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN'].includes(error.code) || /timeout/i.test(error.message)) {
    return 'Could not reach Supabase. Check your internet, and that the project is not paused.';
  }
  return error.message;
}

async function main() {
  const project = new URL('../', import.meta.url);
  for (const name of ['.env.local', '.env']) {
    const env = new URL(name, project);
    if (existsSync(env)) process.loadEnvFile(env);
  }
  const projectUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  if (!projectUrl) throw new Problem('EXPO_PUBLIC_SUPABASE_URL is missing from the .env file.');
  if (!process.stdin.isTTY) throw new Problem('Run this in a terminal, because it asks for your database password.');
  const projectId = new URL(projectUrl).hostname.split('.')[0];

  mkdirSync(FOLDER, { recursive: true });
  const addressFile = join(FOLDER, 'connection.txt');
  let address;
  if (existsSync(addressFile)) {
    address = readAddress(readFileSync(addressFile, 'utf8'), projectId);
  } else {
    console.log('First time only: in Supabase, click Connect, then copy the "Session pooler" connection string.');
    console.log('Leave [YOUR-PASSWORD] in it as it is.\n');
    address = readAddress(await ask('Paste it here: '), projectId);
    writeWhole(addressFile, `postgresql://${address.user}@${address.host}:${address.port}/${address.database}\n`);
  }

  const password = await ask('Database password (hidden while you type): ', { hidden: true });
  if (!password) throw new Problem('No password entered.');
  console.log('Backing up...');
  const client = new pg.Client({
    ...address,
    password,
    connectionTimeoutMillis: 15_000,
    ssl: { ca: readFileSync(new URL('supabase-ca.crt', import.meta.url), 'utf8') },
  });
  // Without this, a dropped connection would end the script with a long error.
  client.on('error', () => {});
  await client.connect();
  try {
    const { file, counts, photos } = await backUp(client, FOLDER, projectUrl);
    console.log(`\nBackup saved: ${file}`);
    console.log(`  Customers: ${counts.profiles}\n  Orders: ${counts.orders}\n  Menus: ${counts.menus}`);
    console.log(`  Photos: ${photos.total - photos.failed.length} of ${photos.total} (${photos.added} new)`);
    if (photos.failed.length > 0) {
      console.error(`\nThe data is safe, but these photos were not saved. Run the backup again:\n  ${photos.failed.join('\n  ')}`);
      process.exitCode = 1;
    }
    console.log('\nIt holds customers\' personal details. Keep it private.');
  } finally {
    await client.end().catch(() => {});
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(`\nBackup NOT made. ${explain(error)}`);
    process.exitCode = 1;
  });
}
