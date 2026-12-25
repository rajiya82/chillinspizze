import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

import { removePushToken, savePushToken } from '@/lib/orders';

const projectId: string | undefined =
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

/** Expo Go can't receive push notifications, and Expo needs the project's ID to send them. */
export const isPushAvailable = Platform.OS !== 'web' && !!projectId && !isRunningInExpoGo();

// Loaded only when it can be used, because it raises an error inside Expo Go on Android.
const load = () => import('expo-notifications');

export type PushStatus = 'unavailable' | 'on' | 'off' | 'blocked';

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushAvailable) return 'unavailable';
  const { granted, canAskAgain } = await (await load()).getPermissionsAsync();
  return granted ? 'on' : canAskAgain ? 'off' : 'blocked';
}

let savedToken: string | undefined;

/** Links this phone to the signed-in customer, if they allow notifications. */
export async function syncPush() {
  if ((await getPushStatus()) !== 'on') return;
  const notifications = await load();
  const { data: token } = await notifications.getExpoPushTokenAsync({ projectId });
  await savePushToken(token);
  savedToken = token;
}

/** Asks for permission if the phone still allows asking, then links the phone. */
export async function turnOnPush(): Promise<PushStatus> {
  if (!isPushAvailable) return 'unavailable';
  const notifications = await load();
  if (Platform.OS === 'android') {
    // Android only asks for permission once there is a channel.
    await notifications.setNotificationChannelAsync('default', {
      name: 'Orders and menus',
      importance: notifications.AndroidImportance.HIGH,
    });
  }
  if ((await getPushStatus()) === 'off') await notifications.requestPermissionsAsync();
  await syncPush();
  return getPushStatus();
}

export const openPushSettings = () => Linking.openSettings();

/** Call before signing out, so the next person on this phone doesn't get these messages. */
export async function forgetPush() {
  if (!savedToken) return;
  const token = savedToken;
  savedToken = undefined;
  // Signing out should not wait long for this.
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
  await Promise.race([removePushToken(token), timeout]).catch((error) =>
    console.warn('Could not turn off notifications for this phone', error),
  );
}

/** Shows messages while the app is open, and calls `open` with the page of any that is tapped. */
export async function listenForPush(open: (url: string) => void): Promise<() => void> {
  if (!isPushAvailable) return () => {};
  const notifications = await load();
  notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  const handle = (url: unknown) => {
    // Only the pages the database sends people to.
    if (typeof url === 'string' && /^\/(menus|order\?number=\d+|meal\?id=[\da-f-]+)$/.test(url)) open(url);
    notifications.clearLastNotificationResponse();
  };
  // A tap that started the app arrived before anyone was listening.
  const first = notifications.getLastNotificationResponse();
  if (first) handle(first.notification.request.content.data?.url);
  const subscription = notifications.addNotificationResponseReceivedListener((response) =>
    handle(response.notification.request.content.data?.url),
  );
  return () => subscription.remove();
}
