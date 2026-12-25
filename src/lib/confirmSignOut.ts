import { Alert } from 'react-native';

import { forgetPush } from '@/lib/push';

/** Asks first, and says so if signing out could not reach the server. */
export function confirmSignOut(signOut: () => Promise<unknown>) {
  Alert.alert('Sign out?', 'You can sign back in at any time.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Sign out',
      style: 'destructive',
      onPress: () =>
        forgetPush()
          .then(signOut)
          .catch((error) => {
            console.warn('Could not sign out', error);
            Alert.alert("We couldn't sign you out", 'Check your connection and try again.');
          }),
    },
  ]);
}
