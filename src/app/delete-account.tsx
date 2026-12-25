import { useClerk, useSession, useUser } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { cardText } from '@/components/Card';
import { Page } from '@/components/Page';
import { FormError, TextField } from '@/components/TextField';
import { clerkMessage } from '@/lib/clerkErrors';
import { friendlyError } from '@/lib/errors';
import { deleteMyData } from '@/lib/orders';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

export default function DeleteAccountScreen() {
  const { signOut } = useClerk();
  const { session } = useSession();
  const { user } = useUser();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [error, setError] = useState<string>();
  const [deleting, setDeleting] = useState(false);

  async function deleteAccount() {
    if (!user || !session) return;
    setDeleting(true);
    try {
      // Checked first, because nothing can be undone after this.
      await session.startVerification({ level: 'first_factor' });
      const { status } = await session.attemptFirstFactorVerification({ strategy: 'password', password });
      if (status !== 'complete') {
        setError("We couldn't check that it's you. Please contact us.");
        setDeleting(false);
        return;
      }
    } catch (reason) {
      setPasswordError(clerkMessage(reason));
      setDeleting(false);
      return;
    }

    try {
      await deleteMyData();
    } catch (reason) {
      console.warn('Could not delete the data', reason);
      setError(friendlyError(reason, "We couldn't delete your account. Check your connection and try again."));
      setDeleting(false);
      return;
    }

    try {
      await user.delete();
    } catch (reason) {
      console.warn('Could not delete the login', reason);
      setError('Your details are deleted, but your login is not. Check your connection and try again.');
      setDeleting(false);
      return;
    }
    // The login is gone, so this only clears the phone. The root layout then shows the welcome screen.
    await signOut().catch(() => {});
    Alert.alert('Account deleted', 'Thank you for eating with us.');
  }

  function submit() {
    setError(undefined);
    setPasswordError(undefined);
    if (!password) {
      setPasswordError('Enter your password.');
      return;
    }
    if (!user?.deleteSelfEnabled) {
      setError('Please contact us to delete your account.');
      return;
    }
    Alert.alert('Delete your account?', "This can't be undone.", [
      { text: 'Keep account', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: deleteAccount },
    ]);
  }

  return (
    <Page title="Delete Account" onBack={deleting ? undefined : goBack}>
      <Text style={cardText.body}>
        This deletes your login, name, phone number, addresses, notes and notifications for good.
      </Text>
      <Text style={cardText.body}>
        We keep past orders for our accounts, without your name, phone number or address.
      </Text>
      <Text style={cardText.body}>Orders must be delivered and paid first.</Text>
      <View style={styles.form}>
        <TextField
          label="Your password"
          password
          value={password}
          onChangeText={setPassword}
          error={passwordError}
          autoCapitalize="none"
          autoComplete="current-password"
          editable={!deleting}
        />
        {!!error && <FormError message={error} />}
        <Button label="Delete my account" variant="reject" loading={deleting} onPress={submit} />
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 14,
    marginTop: 10,
  },
});
