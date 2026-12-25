import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { PhotoField } from '@/components/PhotoField';
import { MenuPhoto } from '@/components/Photos';
import { ProteinChooser, type ChosenProtein } from '@/components/ProteinChooser';
import { Screen } from '@/components/Screen';
import { FormError, TextField } from '@/components/TextField';
import { ISLAND_WIDE, formatAmount, parsePrice, type MenuKind } from '@/lib/menuRules';
import { updateDraft, useDraft, type MenuDetails } from '@/lib/menus';
import { listProteins, type SavedProtein } from '@/lib/proteins';
import { useLoad } from '@/lib/useLoad';
import { hasErrors, type Errors } from '@/lib/validation';
import { colors, fonts } from '@/theme';

type Field = 'curries' | 'salad' | 'proteins' | 'price' | 'fee' | 'limit';

const PRICE_ERROR = 'Enter a price, such as 11 or 11.50.';
const replaceAt = <T,>(list: T[], index: number, item: T) =>
  list.map((old, i) => (i === index ? item : old));

export default function MenuDetailsScreen() {
  const { kind, date } = useLocalSearchParams<{ kind?: string; date?: string }>();
  // The photo depends on the date, so this screen only opens from Publish Menu.
  if (!date || Number.isNaN(Date.parse(date))) return <Redirect href="/publish-menu" />;
  return <MenuDetailsForm kind={kind === 'lamprais' ? 'lamprais' : 'lunch'} date={date} />;
}

function MenuDetailsForm({ kind, date }: { kind: MenuKind; date: string }) {
  const isLunch = kind === 'lunch';
  const { details, regions } = useDraft(kind);
  const region = regions[0] && regions[0] !== ISLAND_WIDE ? regions[0] : null;

  const [curries, setCurries] = useState(details?.curries ?? ['', '', '']);
  const [salad, setSalad] = useState(details?.salad ?? '');
  // On the menu being published again, but no longer in the list of proteins.
  const [deletedProteins] = useState(() => details?.proteins.filter(({ deleted }) => deleted) ?? []);
  const loadProteins = useCallback(
    async (): Promise<SavedProtein[]> => [...(await listProteins()), ...deletedProteins],
    [deletedProteins],
  );
  const library = useLoad(loadProteins);
  const [picked, setPicked] = useState<ChosenProtein[]>(
    () => details?.proteins.map(({ id, price_cents }) => ({ id, price: formatAmount(price_cents) })) ?? [],
  );
  const [photo, setPhoto] = useState(details?.photoPath ?? null);
  const [uploading, setUploading] = useState(false);
  const [price, setPrice] = useState(details ? formatAmount(details.priceCents) : '');
  const [fee, setFee] = useState(details ? formatAmount(details.deliveryFeeCents) : '');
  const [limit, setLimit] = useState(details?.mealLimit?.toString() ?? '');
  const [errors, setErrors] = useState<Errors<Field>>({});

  // Forgets any protein that was deleted meanwhile.
  const chosen = library.data ? picked.filter(({ id }) => library.data?.some((p) => p.id === id)) : picked;

  function readProteins(): MenuDetails['proteins'] | string {
    if (!library.data) return 'Wait for the proteins to load.';
    if (chosen.length === 0) return 'Choose at least one protein.';
    const read: MenuDetails['proteins'] = [];
    for (const { id, price: text } of chosen) {
      const protein = library.data.find((p) => p.id === id);
      const cents = parsePrice(text);
      if (!protein || cents === null) return 'Enter an extra price for each protein. Use 0 for no extra.';
      read.push({ ...protein, price_cents: cents });
    }
    return read;
  }

  function save() {
    const found: Errors<Field> = {};
    const priceCents = parsePrice(price);
    const deliveryFeeCents = parsePrice(fee);
    const mealLimit = limit.trim() ? Number(limit) : null;
    const readList = isLunch ? readProteins() : [];

    if (isLunch && curries.some((curry) => !curry.trim())) found.curries = 'Enter all 3 curries.';
    if (isLunch && !salad.trim()) found.salad = 'Enter the salad.';
    if (typeof readList === 'string') found.proteins = readList;
    if (!priceCents) found.price = PRICE_ERROR;
    if (deliveryFeeCents === null) found.fee = 'Enter the delivery fee. Use 0 for free delivery.';
    if (mealLimit !== null && !(Number.isInteger(mealLimit) && mealLimit >= 1 && mealLimit <= 10_000)) {
      found.limit = 'Enter a whole number, or leave this empty for no limit.';
    }
    setErrors(found);
    if (hasErrors(found) || typeof readList === 'string' || !priceCents || deliveryFeeCents === null) return;

    updateDraft(kind, {
      details: {
        curries: curries.map((curry) => curry.trim()),
        salad: salad.trim(),
        proteins: readList,
        photoPath: photo,
        priceCents,
        deliveryFeeCents,
        mealLimit,
      },
    });
    router.back();
  }

  return (
    <Screen title={isLunch ? 'Lunch Details' : 'Lamprais Details'} onBack={() => router.back()}>
      <View style={styles.form}>
        <Section title="Photo">
          <PhotoField
            value={photo}
            onChange={setPhoto}
            uploading={uploading}
            onUploading={setUploading}
            aspect={[16, 10]}
            width={1200}
          >
            <MenuPhoto menu={{ kind, delivery_date: date, region, photo_path: photo }} style={styles.photo} />
          </PhotoField>
        </Section>
        {isLunch && (
          <>
            <Section title="Curries" error={errors.curries}>
              {curries.map((curry, i) => (
                <TextField
                  key={i}
                  label={`Curry ${i + 1}`}
                  value={curry}
                  onChangeText={(text) => setCurries(replaceAt(curries, i, text))}
                  autoCapitalize="words"
                  maxLength={60}
                />
              ))}
            </Section>
            <Section title="Salad" error={errors.salad}>
              <TextField
                label="Salad"
                value={salad}
                onChangeText={setSalad}
                autoCapitalize="words"
                maxLength={60}
              />
            </Section>
          </>
        )}

        <Section title={isLunch ? 'Price without protein (S$)' : 'Price (S$)'} error={errors.price}>
          <TextField label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={6} />
        </Section>

        {isLunch && (
          <Section title="Choose one or more proteins" error={errors.proteins}>
            {library.data ? (
              <ProteinChooser proteins={library.data} chosen={chosen} onChange={setPicked} />
            ) : library.error ? (
              <>
                <FormError message={library.error} />
                <Button label="Try again" variant="text" compact onPress={library.reload} />
              </>
            ) : (
              <ActivityIndicator color={colors.cinnamon} />
            )}
          </Section>
        )}

        <Section title="Delivery fee (S$)" error={errors.fee}>
          <TextField label="Delivery fee" value={fee} onChangeText={setFee} keyboardType="decimal-pad" maxLength={6} />
        </Section>
        <Section title="Meal limit" error={errors.limit}>
          <TextField
            label="No limit (optional)"
            value={limit}
            onChangeText={setLimit}
            keyboardType="number-pad"
            maxLength={5}
          />
        </Section>
        {hasErrors(errors) && <FormError message="Check the fields marked above." />}
        <Button label="Save Details" disabled={uploading} onPress={save} />
      </View>
    </Screen>
  );
}

function Section({ title, error, children }: { title: string; error?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
      {!!error && <FormError message={error} />}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 20,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  photo: {
    width: '100%',
    height: 190,
    borderRadius: 18,
  },
});
