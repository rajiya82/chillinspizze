/** Turns a failed database request into one sentence for the person using the app. */
export function friendlyError(error: unknown, fallback: string): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  // Rules written in the database functions, already in plain words.
  if (code === 'P0001' && message) return message;
  if (code === '42501') return "Your account can't do this. Sign out and in again, or contact us.";
  // The app is newer than the database: a file in supabase/migrations has not been run.
  if (code === 'PGRST202' || code === 'PGRST205') return "This isn't ready yet. Please try again later.";
  return fallback;
}
