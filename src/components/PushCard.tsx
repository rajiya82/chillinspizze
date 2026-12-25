import { useCallback, useState } from 'react';
import { Alert, Text } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText } from '@/components/Card';
import { getPushStatus, openPushSettings, turnOnPush, type PushStatus } from '@/lib/push';
import { useRefresh } from '@/lib/useRefresh';

/** Offers phone notifications while they are off. */
export function PushCard() {
  const [status, setStatus] = useState<PushStatus>();
  const [busy, setBusy] = useState(false);

  const check = useCallback(() => {
    getPushStatus().then(setStatus, (error) => console.warn('Could not check notifications', error));
  }, []);
  useRefresh(check);

  async function turnOn() {
    if (status === 'blocked') {
      openPushSettings();
      return;
    }
    setBusy(true);
    try {
      setStatus(await turnOnPush());
    } catch (error) {
      console.warn('Could not turn on notifications', error);
      Alert.alert("We couldn't turn on notifications", 'Check your connection and try again.');
    }
    setBusy(false);
  }

  if (status !== 'off' && status !== 'blocked') return null;
  return (
    <Card>
      <Text style={cardText.title}>Get these on your phone</Text>
      <Text style={cardText.body}>
        {status === 'off'
          ? 'Know when your order is accepted and on its way.'
          : "Notifications are turned off for this app in your phone's settings."}
      </Text>
      <Button
        label={status === 'off' ? 'Turn on notifications' : 'Open settings'}
        compact
        loading={busy}
        onPress={turnOn}
      />
    </Card>
  );
}
