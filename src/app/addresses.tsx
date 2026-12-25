import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { AddressCard } from '@/components/AddressCard';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { listAddresses, MAX_ADDRESSES, type Address } from '@/lib/addresses';
import { isDatabaseConfigured } from '@/lib/supabase';
import { useRefresh } from '@/lib/useRefresh';
import { colors, fonts } from '@/theme';

export default function AddressesScreen() {
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!isDatabaseConfigured) return;
    setFailed(false);
    try {
      setAddresses(await listAddresses());
    } catch (error) {
      console.warn('Could not load addresses', error);
      setFailed(true);
    }
  }, []);

  useRefresh(load);

  function add(count: number) {
    if (count >= MAX_ADDRESSES) {
      Alert.alert(
        `You have ${MAX_ADDRESSES} addresses`,
        'That is the most you can save. Tap one you no longer need and delete it, then add the new one.',
      );
      return;
    }
    router.push('/address-form');
  }

  return (
    <Screen title="My Addresses" onBack={() => router.back()}>
      {!isDatabaseConfigured ? (
        <Text style={styles.message}>
          You&apos;re signed in. Addresses will work once the database is connected.
        </Text>
      ) : failed ? (
        <View>
          <Text style={styles.message}>
            We couldn&apos;t load your addresses. Check your connection and try again.
          </Text>
          <Button label="Try again" variant="text" onPress={load} />
        </View>
      ) : !addresses ? (
        <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
      ) : (
        <View style={styles.list}>
          {addresses.length === 0 && (
            <Text style={styles.message}>
              Add your home or work address so we know where to deliver.
            </Text>
          )}
          {addresses.map((address) => (
            <AddressCard
              key={address.id}
              address={address}
              onPress={() => router.push({ pathname: '/address-form', params: { id: address.id } })}
            />
          ))}
          <View style={styles.action}>
            <Button label="Add Address" onPress={() => add(addresses.length)} />
            <Text style={styles.count}>
              {addresses.length} of {MAX_ADDRESSES} addresses saved
            </Text>
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 12,
  },
  message: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  loading: {
    marginTop: 40,
  },
  action: {
    marginTop: 8,
    gap: 10,
  },
  count: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
  },
});
