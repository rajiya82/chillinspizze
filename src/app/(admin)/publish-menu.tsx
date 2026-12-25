import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import { FormError } from '@/components/TextField';
import {
  DEADLINES,
  deadlineFor,
  deliveryDates,
  formatDate,
  formatPrice,
  isDeadlineOpen,
  isRegionTaken,
  isTaken,
  openDeadline,
  type MenuKind,
} from '@/lib/menuRules';
import {
  listPublished,
  publishErrorMessage,
  publishMenu,
  resetDraft,
  setDraftKind,
  updateDraft,
  useDraft,
  useDraftKind,
  type PublishedMenu,
} from '@/lib/menus';
import { REGIONS } from '@/lib/regions';
import { useRefresh } from '@/lib/useRefresh';
import { colors, fonts } from '@/theme';

const KINDS: { value: MenuKind; label: string }[] = [
  { value: 'lunch', label: 'Lunch' },
  { value: 'lamprais', label: 'Lamprais' },
];

export default function PublishMenuScreen() {
  const kind = useDraftKind();
  const draft = useDraft(kind);
  const [published, setPublished] = useState<PublishedMenu[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string>();
  const [publishing, setPublishing] = useState(false);

  const refresh = useCallback(() => {
    setNow(Date.now());
    // Only used to mark taken days and regions. The database refuses a second menu either way.
    listPublished().then(setPublished, (reason) =>
      console.warn('Could not load published menus', reason),
    );
  }, []);
  useRefresh(refresh);

  const dates = deliveryDates(kind, now);
  const isFree = (date: string) => !isTaken(kind, date, published);
  const date =
    draft.date && dates.includes(draft.date) && isFree(draft.date)
      ? draft.date
      : (dates.find(isFree) ?? dates[0]);
  const region = draft.region && !isRegionTaken(date, draft.region, published) ? draft.region : null;
  const deadlineIndex = openDeadline(date, draft.deadline, now);
  const { details } = draft;
  const isLunch = kind === 'lunch';

  function confirmPublish() {
    setError(undefined);
    if (isLunch && !region) {
      setError('Choose a region first.');
      return;
    }
    if (!details) {
      setError(isLunch ? 'Add the dishes and prices first.' : 'Add the price first.');
      return;
    }
    const deadline = deadlineFor(date, openDeadline(date, draft.deadline, Date.now()));
    const lines = [
      `${formatDate(date)} • ${isLunch ? region : 'Island-wide'}`,
      ...(isLunch
        ? [
            `${details.curries.join(', ')} + ${details.salad}`,
            details.proteins.map((p) => `${p.name} +${formatPrice(p.price_cents)}`).join(', '),
          ]
        : []),
      `Price ${formatPrice(details.priceCents)}, delivery ${formatPrice(details.deliveryFeeCents)}`,
      ...(details.mealLimit ? [`Limit ${details.mealLimit} meals`] : []),
      `Order by ${deadline.label}`,
    ];

    Alert.alert(`Publish this ${isLunch ? 'lunch' : 'lamprais'} menu?`, lines.join('\n'), [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Publish',
        onPress: async () => {
          setPublishing(true);
          try {
            await publishMenu({ kind, date, region, deadlineIso: deadline.iso, details });
            resetDraft(kind);
            Alert.alert('Menu published', `${formatDate(date)}${region && isLunch ? ` (${region})` : ''} is now open for orders.`);
          } catch (reason) {
            console.warn('Could not publish menu', reason);
            setError(publishErrorMessage(reason));
          } finally {
            setPublishing(false);
            refresh();
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content}>
        <SegmentedControl
          options={KINDS}
          value={kind}
          onChange={(next) => {
            setDraftKind(next);
            setError(undefined);
          }}
        />

        <View style={styles.fields}>
          <SelectField
            label="Date"
            display={formatDate(date)}
            icon="calendar-outline"
            value={date}
            options={dates.map((day) => ({
              value: day,
              label: formatDate(day),
              unavailable: isFree(day)
                ? undefined
                : isLunch || published.some(({ delivery_date }) => delivery_date === day)
                  ? 'Published'
                  : 'Weekend taken',
            }))}
            onChange={(day) => updateDraft(kind, { date: day })}
          />
          {isLunch ? (
            <SelectField
              label="Region"
              display={region ?? 'Choose a region'}
              value={region ?? undefined}
              options={REGIONS.map(({ name }) => ({
                value: name,
                label: name,
                unavailable: isRegionTaken(date, name, published) ? 'Published' : undefined,
              }))}
              onChange={(next) => {
                updateDraft(kind, { region: next });
                setError(undefined);
              }}
            />
          ) : (
            <SelectField label="Region" display="Island-wide" />
          )}
          <SelectField
            label="Order by"
            display={deadlineFor(date, deadlineIndex).label}
            icon="calendar-outline"
            value={deadlineIndex}
            options={DEADLINES.map((_, i) => ({
              value: i,
              label: deadlineFor(date, i).label,
              unavailable: isDeadlineOpen(date, i, now) ? undefined : 'Passed',
            }))}
            onChange={(next) => updateDraft(kind, { deadline: next })}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityHint="Opens the dishes and prices"
          onPress={() => {
            setError(undefined);
            router.push({ pathname: '/menu-details', params: { kind, date } });
          }}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <Text style={styles.cardTitle}>{isLunch ? '3 Curries + Salad' : 'Lamprais'}</Text>
          {details && isLunch && (
            <Text style={styles.hint}>
              {[...details.curries, details.salad, ...details.proteins.map(({ name }) => name)].join(', ')}
            </Text>
          )}
          <Text style={[styles.price, !details && styles.hint]}>
            {details
              ? formatPrice(details.priceCents)
              : isLunch
                ? 'Tap to add dishes and prices'
                : 'Tap to add the price'}
          </Text>
        </Pressable>

        {!!error && <FormError message={error} />}
        <View style={styles.actions}>
          <Button label="Publish Menu" loading={publishing} onPress={confirmPublish} />
          <Button label="Published menus" variant="text" onPress={() => router.push('/published-menus')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
  },
  fields: {
    marginTop: 18,
    gap: 10,
  },
  card: {
    marginTop: 14,
    paddingHorizontal: 15,
    paddingVertical: 18,
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
  cardTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  price: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  hint: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  actions: {
    marginTop: 20,
    gap: 4,
  },
});
