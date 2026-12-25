import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { database, isDatabaseConfigured, withTimeout } from '@/lib/supabase';

async function fetchIsAdmin(): Promise<boolean> {
  const { data, error } = await withTimeout(database().rpc('is_admin'));
  if (error) throw error;
  return data === true;
}

/**
 * Whether the signed-in user is an admin, or undefined until that is known.
 * This only chooses which screens to show. The database checks again on every
 * admin action.
 */
export function useIsAdmin(userId: string | null | undefined): boolean | undefined {
  const [known, setKnown] = useState<{ userId: string; isAdmin: boolean }>();

  useEffect(() => {
    if (!userId || !isDatabaseConfigured) return;
    let active = true;

    const check = () =>
      fetchIsAdmin().then(
        (isAdmin) => active && setKnown({ userId, isAdmin }),
        (error) => {
          console.warn('Could not check for admin access', error);
          // Show the customer screens, unless an earlier check already answered.
          if (active) setKnown((old) => (old?.userId === userId ? old : { userId, isAdmin: false }));
        },
      );

    check();
    // Check again when the app is reopened, so a new admin need not sign out first.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [userId]);

  if (!isDatabaseConfigured) return false;
  return known && known.userId === userId ? known.isAdmin : undefined;
}
