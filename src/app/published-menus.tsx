import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import {
  DEFAULT_DEADLINE,
  formatDate,
  ISLAND_WIDE,
  menuTitle,
  orNull,
  type MenuKind,
  type Area,
} from '@/lib/menuRules';
import { detailsOf, getFullMenu, hasDraft, setDraftKind, updateDraft } from '@/lib/menus';
import { deleteMenu, listMenus, type ListedMenu } from '@/lib/orders';
import { formatMoment, menuLabel } from '@/lib/orderView';
import { listProteins } from '@/lib/proteins';
import { REGIONS } from '@/lib/regions';
import { useAction, useLoad } from '@/lib/useLoad';
import { colors } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/publish-menu'));

const PAGE = 50;
/** The most the database sends at once. */
const MOST = 500;

const openCooking = (menu: ListedMenu) => router.push({ pathname: '/cooking-list', params: { id: menu.id } });

const STATES = [
  { value: 'active', label: 'Active' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
] as const;
type State = (typeof STATES)[number]['value'];

const KINDS: { value: MenuKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'lamprais', label: 'Lamprais' },
];
const AREAS: { value: Area | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: ISLAND_WIDE, label: ISLAND_WIDE },
  ...REGIONS.map(({ name }) => ({ value: name, label: name })),
];

export default function PublishedMenusScreen() {
  const [state, setState] = useState<State>('active');
  const [day, setDay] = useState('all');
  const [kind, setKind] = useState<MenuKind | 'all'>('all');
  const [area, setArea] = useState<Area | 'all'>('all');
  const [rows, setRows] = useState(PAGE);

  const key = [state, day, kind, area].join('|');
  const load = useCallback(async () => {
    const result = await listMenus({
      state: orNull(state),
      menu_kind: orNull(kind),
      area: orNull(area),
      delivery_day: orNull(day),
      max_rows: rows,
    });
    return { ...result, key };
  }, [state, kind, area, day, rows, key]);
  const source = useLoad(load, 60_000);
  const { busy, run } = useAction(source.reload);

  // Menus from the last filters are never shown under the new ones.
  const data = source.data?.key === key ? source.data : undefined;
  const filtered = day !== 'all' || kind !== 'all' || area !== 'all';
  const days = [...new Set([...(day === 'all' ? [] : [day]), ...(source.data?.days ?? [])])].sort().reverse();

  /** Runs a filter's change, and starts again from the first menus. */
  const filter =
    <Value,>(set: (value: Value) => void) =>
    (value: Value) => {
      set(value);
      setRows(PAGE);
    };
  const clear = () => {
    setDay('all');
    setKind('all');
    setArea('all');
    setRows(PAGE);
  };

  const confirmDelete = (menu: ListedMenu) =>
    Alert.alert(
      'Delete this menu?',
      menu.orders === 0
        ? `${menuLabel(menu)} will disappear from the app.`
        : `${menuLabel(menu)} and ${
            menu.orders === 1 ? 'its order' : `all ${menu.orders} of its orders`
          } will be deleted for you and the customers. Customers still waiting for a meal will be notified. You can't undo this.`,
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => run(menu.id, () => deleteMenu(menu.id)) },
      ],
    );

  /** Copies the dishes and prices to Publish Menu, where the admin picks the new date and deadline. */
  const copy = (menu: ListedMenu) =>
    run(`copy ${menu.id}`, async () => {
      const [full, library] = await Promise.all([getFullMenu(menu.id), listProteins()]);
      // P0001 marks a message written for people, like the database's own.
      if (!full) throw Object.assign(new Error('This menu was deleted.'), { code: 'P0001' });
      updateDraft(menu.kind, {
        date: null,
        regions: [menu.region ?? ISLAND_WIDE],
        deadline: DEFAULT_DEADLINE,
        details: detailsOf(full, library),
      });
      setDraftKind(menu.kind);
      router.dismissTo('/publish-menu');
    });
  const publishAgain = (menu: ListedMenu) =>
    hasDraft(menu.kind)
      ? Alert.alert('Replace the menu you are preparing?', 'Its dishes and prices are not published yet.', [
          { text: 'Keep it', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: () => copy(menu) },
        ])
      : copy(menu);

  return (
    <Page
      title="Published Menus"
      onBack={goBack}
      source={{ ...source, data: true }}
      top={
        <View style={styles.filters}>
          <SegmentedControl options={[...STATES]} value={state} onChange={filter(setState)} />
          <View style={styles.row}>
            <SelectField
              compact
              label="Date"
              display={day === 'all' ? 'All' : formatDate(day)}
              value={day}
              options={[
                { value: 'all', label: 'All' },
                ...days.map((date) => ({ value: date, label: formatDate(date) })),
              ]}
              onChange={filter(setDay)}
            />
            <SelectField
              compact
              label="Type"
              display={KINDS.find(({ value }) => value === kind)?.label ?? ''}
              value={kind}
              options={KINDS}
              onChange={filter(setKind)}
            />
            <SelectField
              compact
              label="Region"
              display={area === 'all' ? 'All' : area}
              value={area}
              options={AREAS}
              onChange={filter(setArea)}
            />
          </View>
        </View>
      }
    >
      {data ? (
        <>
          {(data.total > 0 || filtered) && (
            <View style={styles.summary}>
              <Text accessibilityLiveRegion="polite" style={cardText.muted}>
                {data.total === 1 ? '1 menu' : `${data.total} menus`}
              </Text>
              {filtered && <Button label="Clear filters" variant="text" compact onPress={clear} />}
            </View>
          )}
          {data.menus.map((menu) => {
            const open = Date.parse(menu.deadline) > source.now;
            return (
              <Card key={menu.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Shows what to cook"
                  onPress={() => openCooking(menu)}
                  style={({ pressed }) => [styles.menu, pressed && styles.pressed]}
                >
                  <View style={styles.texts}>
                    <Text style={cardText.title}>{menuTitle(menu.kind, menu.delivery_date)}</Text>
                    <Text style={cardText.body}>{menuLabel(menu)}</Text>
                    <Text style={cardText.muted}>Order by {formatMoment(menu.deadline)}</Text>
                    <Text style={cardText.strong}>
                      {menu.meals}
                      {menu.meal_limit ? ` of ${menu.meal_limit}` : ''} {menu.meals === 1 && !menu.meal_limit ? 'meal' : 'meals'} ordered
                    </Text>
                    <Tag label={open ? 'Active' : 'Closed'} tone={open ? 'green' : 'grey'} />
                  </View>
                  <Ionicons name="chevron-forward" size={21} color={colors.brown} />
                </Pressable>
                {open && menu.paid > 0 && (
                  <Text style={cardText.muted}>
                    {menu.paid === 1 ? '1 order has' : `${menu.paid} orders have`} a payment, so this menu can&apos;t be deleted.
                  </Text>
                )}
                <View style={styles.actions}>
                  <Button label="What to cook" variant="text" compact onPress={() => openCooking(menu)} />
                  {!open && (
                    <Button
                      label="Publish again"
                      variant="text"
                      compact
                      loading={busy === `copy ${menu.id}`}
                      disabled={!!busy}
                      onPress={() => publishAgain(menu)}
                    />
                  )}
                  {/* The same rules as delete_menu in the database. */}
                  {(menu.orders === 0 || (open && !menu.paid)) && (
                    <Button
                      label="Delete"
                      variant="text"
                      compact
                      loading={busy === menu.id}
                      disabled={!!busy}
                      onPress={() => confirmDelete(menu)}
                    />
                  )}
                </View>
              </Card>
            );
          })}
          {data.total > data.menus.length && rows < MOST && (
            <Button label="Show more" variant="text" onPress={() => setRows(rows + PAGE)} />
          )}
          {data.total === 0 && (
            <EmptyMessage
              title={filtered ? 'No menus found' : state === 'active' ? 'No active menus' : 'No menus yet'}
              text={filtered ? 'Try other filters, or look in All.' : 'Go back to publish one.'}
            />
          )}
        </>
      ) : (
        !source.error && <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  filters: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  summary: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pressed: {
    opacity: 0.6,
  },
  texts: {
    flex: 1,
    gap: 4,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 4,
  },
  loading: {
    marginTop: 48,
  },
});
