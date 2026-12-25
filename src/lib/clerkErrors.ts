const FRIENDLY: Record<string, string> = {
  form_identifier_not_found: "We couldn't find an account with that email.",
  form_password_incorrect: 'That password is not correct.',
  form_identifier_exists: 'There is already an account with this email. Try signing in.',
  form_code_incorrect: 'That code is not correct.',
  verification_expired: 'That code has expired. Send a new one.',
};

const FALLBACK = 'Something went wrong. Check your connection and try again.';

/** Turns any error returned or thrown by Clerk into one sentence for the customer. */
export function clerkMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return FALLBACK;
  const first = 'errors' in error && Array.isArray(error.errors) ? error.errors[0] : error;
  const { code, longMessage, message } = first as {
    code?: string;
    longMessage?: string;
    message?: string;
  };
  if (code && FRIENDLY[code]) return FRIENDLY[code];
  return code ? longMessage || message || FALLBACK : FALLBACK;
}
