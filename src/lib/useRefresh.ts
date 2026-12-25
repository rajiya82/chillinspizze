import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/** Opening a screen can report it more than once in quick succession. */
const REPEAT_MS = 1000;

/**
 * Runs `refresh` when the screen appears, and each time the user returns to it or
 * reopens the app.
 *
 * useFocusEffect alone is not enough: when a Stack.Protected guard chooses the
 * first screen, that screen may never be reported as focused, so it would load
 * forever.
 */
export function useRefresh(refresh: () => void) {
  const navigation = useNavigation();
  const last = useRef<{ refresh: () => void; at: number }>(undefined);

  useEffect(() => {
    const run = () => {
      const now = Date.now();
      if (last.current?.refresh === refresh && now - last.current.at < REPEAT_MS) return;
      last.current = { refresh, at: now };
      refresh();
    };
    run();
    const stopFocus = navigation.addListener('focus', run);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => {
      stopFocus();
      appState.remove();
    };
  }, [navigation, refresh]);
}
