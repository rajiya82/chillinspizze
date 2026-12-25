import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { listenForPush, syncPush } from '@/lib/push';

/** Keeps phone notifications working while a customer is signed in. */
export function usePush() {
  useEffect(() => {
    let active = true;
    let stop = () => {};
    const sync = () => syncPush().catch((error) => console.warn('Could not set up notifications', error));

    sync();
    // Permission may have been given in the phone's settings meanwhile.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    listenForPush((url) => router.push(url as Href)).then(
      (remove) => {
        if (active) stop = remove;
        else remove();
      },
      (error) => console.warn('Could not listen for notifications', error),
    );
    return () => {
      active = false;
      stop();
      appState.remove();
    };
  }, []);
}
