import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { FormError, TextField } from '@/components/TextField';
import {
  ADDRESS_NAMES,
  deleteAddress,
  listAddresses,
  MAX_ADDRESSES,
  saveAddress,
  type Address,
  type AddressKind,
} from '@/lib/addresses';
import { friendlyError } from '@/lib/errors';
import { regionForPostalCode } from '@/lib/regions';
import { hasErrors, isPostalCode, type Errors } from '@/lib/validation';
import { colors, fonts } from '@/theme';

const KINDS = Object.keys(ADDRESS_NAMES) as AddressKind[];

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/addresses'));

/** Edits the address with this ID, or adds a new one without it, starting from a postal code if given. */
export default function AddressFormScreen() {
  const { id, postalCode } = useLocalSearchParams<{ id?: string; postalCode?: string }>();
  const [saved, setSaved] = useState<Address[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    listAddresses().then(
      (rows) => active && setSaved(rows),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, []);

  const current = id ? saved?.find((address) => address.id === id) : undefined;

  return (
    <Screen title={id ? 'Edit Address' : 'Add Address'} onBack={goBack}>
      {failed ? (
        <FormError message="We couldn't load your addresses. Go back and try again." />
      ) : !saved ? (
        <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
      ) : id && !current ? (
        <FormError message="This address was deleted. Go back to see your addresses." />
      ) : !id && saved.length >= MAX_ADDRESSES ? (
        <View style={styles.fields}>
          <FormError message={`You have ${MAX_ADDRESSES} addresses, which is the most you can save. Delete one you no longer need first.`} />
          <Button label="My Addresses" onPress={() => router.replace('/addresses')} />
        </View>
      ) : (
        <AddressFields
          current={current}
          firstPostalCode={postalCode}
          // The first kind the customer doesn't have yet.
          firstKind={KINDS.find((kind) => !saved.some((address) => address.kind === kind)) ?? 'other'}
        />
      )}
    </Screen>
  );
}

type FieldsProps = { current?: Address; firstKind: AddressKind; firstPostalCode?: string };

function AddressFields({ current, firstKind, firstPostalCode = '' }: FieldsProps) {
  const [kind, setKind] = useState(current?.kind ?? firstKind);
  const [street, setStreet] = useState(current?.street ?? '');
  const [unit, setUnit] = useState(current?.unit ?? '');
  const [postalCode, setPostalCode] = useState(current?.postal_code ?? firstPostalCode);
  const [errors, setErrors] = useState<Errors<'street' | 'postalCode' | 'form'>>({});
  const [busy, setBusy] = useState<'save' | 'delete'>();
  const region = regionForPostalCode(postalCode.trim());

  async function submit() {
    const found: typeof errors = {};
    if (street.trim().length < 3) found.street = 'Enter your block and street.';
    if (!isPostalCode(postalCode)) found.postalCode = 'Enter a valid 6-digit Singapore postal code.';
    setErrors(found);
    if (hasErrors(found)) return;

    setBusy('save');
    try {
      await saveAddress(
        { kind, street: street.trim(), unit: unit.trim() || null, postal_code: postalCode.trim() },
        current?.id,
      );
      goBack();
    } catch (error) {
      console.warn('Could not save address', error);
      setErrors({
        form: friendlyError(error, "We couldn't save your address. Check your connection and try again."),
      });
      setBusy(undefined);
    }
  }

  const confirmDelete = ({ id }: Address) =>
    Alert.alert('Delete this address?', 'Orders you already placed are not affected.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await deleteAddress(id);
            goBack();
          } catch (error) {
            console.warn('Could not delete address', error);
            setErrors({ form: "We couldn't delete your address. Check your connection and try again." });
            setBusy(undefined);
          }
        },
      },
    ]);

  return (
    <View style={styles.fields}>
      <View style={styles.kinds}>
        {KINDS.map((option) => {
          const selected = option === kind;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setKind(option)}
              style={[styles.kind, selected && styles.kindSelected]}
            >
              <Text style={[styles.kindText, selected && styles.kindTextSelected]}>
                {ADDRESS_NAMES[option]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextField
        label="Block and Street"
        value={street}
        onChangeText={setStreet}
        error={errors.street}
        autoComplete="street-address"
        autoCapitalize="words"
        maxLength={120}
      />
      <TextField label="Unit Number (optional)" value={unit} onChangeText={setUnit} maxLength={20} />
      <TextField
        label="Postal Code"
        value={postalCode}
        onChangeText={setPostalCode}
        error={errors.postalCode}
        keyboardType="number-pad"
        autoComplete="postal-code"
        maxLength={6}
      />
      <View style={styles.region}>
        <Text accessibilityLiveRegion="polite" style={styles.regionText}>
          {region ? (
            <>
              Your region: <Text style={styles.regionName}>{region}</Text>
            </>
          ) : (
            'Enter your postal code to see your region.'
          )}
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/regions')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Ionicons name="map-outline" size={19} color={colors.cinnamon} />
          <Text style={styles.linkText}>See regions and key areas</Text>
        </Pressable>
      </View>
      {!!errors.form && <FormError message={errors.form} />}
      <View style={styles.action}>
        <Button label="Save Address" loading={busy === 'save'} disabled={!!busy} onPress={submit} />
        {current && (
          <Button
            label="Delete address"
            variant="text"
            loading={busy === 'delete'}
            disabled={!!busy}
            onPress={() => confirmDelete(current)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kinds: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  kind: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  kindSelected: {
    borderColor: colors.tagGreenBorder,
    backgroundColor: colors.tagGreen,
  },
  kindText: {
    color: colors.textMuted,
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  kindTextSelected: {
    color: colors.tagGreenText,
  },
  region: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  regionText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  regionName: {
    color: colors.tagGreenText,
    fontFamily: fonts.bold,
  },
  link: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  linkText: {
    color: colors.cinnamon,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.6,
  },
  fields: {
    gap: 9,
  },
  loading: {
    marginTop: 40,
  },
  action: {
    marginTop: 13,
    gap: 4,
  },
});
