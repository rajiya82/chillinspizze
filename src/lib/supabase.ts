import { getClerkInstance } from '@clerk/expo';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False until the Supabase project's URL and key are in `.env`. */
export const isDatabaseConfigured = !!url && !!key;

let client: SupabaseClient | undefined;

/**
 * The database connection. Created on first use, because Supabase asks for a
 * token straight away and Clerk must have started by then. Each request uses the
 * current session's token, so it always matches whoever is signed in.
 */
export function database(): SupabaseClient {
  if (!url || !key) throw new Error('Supabase is not configured');
  client ??= createClient(url, key, {
    accessToken: async () => (await getClerkInstance().session?.getToken()) ?? null,
  });
  return client;
}

const TIMEOUT_MS = 15_000;

/** Fails a request that never answers, so no screen can load forever. */
export function withTimeout<T>(request: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The request timed out')), ms);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}
