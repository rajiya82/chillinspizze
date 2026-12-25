import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';

import { friendlyError } from '@/lib/errors';
import { useRefresh } from '@/lib/useRefresh';

/**
 * Loads a screen's data when it opens, when the user returns to it, on pull to
 * refresh, and every `everyMs` while it is in front. `fetcher` must not change
 * between renders.
 */
export function useLoad<T>(fetcher: () => Promise<T>, everyMs?: number) {
  const navigation = useNavigation();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  /** When the data was last checked, for deadlines and today's date. */
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(0);

  const reload = useCallback(async () => {
    // Only the newest request counts, so a slow old answer can't replace a new one.
    const request = ++latest.current;
    setNow(Date.now());
    try {
      const result = await fetcher();
      if (request !== latest.current) return;
      setData(result);
      setError(undefined);
    } catch (reason) {
      if (request !== latest.current) return;
      console.warn('Could not load', reason);
      setError(friendlyError(reason, "We couldn't load this. Check your connection and try again."));
    }
  }, [fetcher]);
  useRefresh(reload);

  useEffect(() => {
    if (!everyMs) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && navigation.isFocused()) reload();
    }, everyMs);
    return () => clearInterval(timer);
  }, [everyMs, navigation, reload]);

  const pull = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return { data, error, now, reload, refreshing, pull };
}

/**
 * Runs one change at a time, explains a failure, then reloads. `busy` is the key of
 * the change in progress. Resolves to true when it worked.
 */
export function useAction(reload: () => Promise<unknown>) {
  const [busy, setBusy] = useState<string>();
  const running = useRef(false);

  const run = useCallback(
    async (key: string, change: () => Promise<unknown>) => {
      if (running.current) return false;
      running.current = true;
      setBusy(key);
      try {
        await change();
        return true;
      } catch (reason) {
        console.warn('Could not save', reason);
        Alert.alert(
          "That didn't work",
          friendlyError(reason, 'We could not confirm the change. Check your connection and look again.'),
        );
        return false;
      } finally {
        await reload();
        running.current = false;
        setBusy(undefined);
      }
    },
    [reload],
  );

  return { busy, run };
}
