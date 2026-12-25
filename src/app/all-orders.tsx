import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import { formatPrice, orNull } from '@/lib/menuRules';
import { listOrders, type OrderFilters } from '@/lib/orders';
import {
  addressLine,
  formatPhone,
  isLive,
  mealSummary,
  menuLabel,
  orderNumber,
  paymentTag,
  STATUS_TAG,
  type Order,
  type OrderStatus,
} from '@/lib/orderView';
import { REGIONS } from '@/lib/regions';
import { useLoad } from '@/lib/useLoad';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/today'));

const PAGE = 50;
/** The most the database sends at once. */
const MOST = 500;
const TYPING_MS = 400;

const PERIODS = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'all', label: 'All' },
] as const;
type Period = (typeof PERIODS)[number]['value'];

const STATUSES: OrderStatus[] = ['pending', 'accepted', 'out_for_delivery', 'delivered', 'rejected', 'cancelled'];
const DELIVERY = [
  { value: 'all', label: 'All' },
  ...STATUSES.map((status) => ({ value: status, label: STATUS_TAG[status].label })),
];
const PAYMENT = [
  { value: 'all', label: 'All' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'check', label: 'To check' },
  { value: 'paid', label: 'Paid' },
  { value: 'refund', label: 'Refund' },
];
const AREA = [{ value: 'all', label: 'All' }, ...REGIONS.map(({ name }) => ({ value: name as string, label: name as string }))];

const NO_FILTERS = { delivery: 'all', payment: 'all', area: 'all' };

export default function AllOrdersScreen() {
  const [period, setPeriod] = useState<Period>('upcoming');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState(PAGE);

  // Waits for a pause in the typing, so each letter is not its own search.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setRows(PAGE);
    }, TYPING_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const { delivery, payment, area } = filters;
  const key = [period, delivery, payment, area, search].join('|');
  const load = useCallback(async () => {
    const result = await listOrders({
      period: orNull(period),
      delivery: orNull(delivery),
      payment: orNull(payment),
      area: orNull(area),
      search,
      max_rows: rows,
    } as OrderFilters & { max_rows: number });
    return { ...result, key };
  }, [period, delivery, payment, area, search, rows, key]);
  const source = useLoad(load, 60_000);

  // Orders from the last filters are never shown under the new ones.
  const data = source.data?.key === key ? source.data : undefined;
  const filtered = !!search || Object.values(filters).some((value) => value !== 'all');

  const change = (changes: Partial<typeof NO_FILTERS>) => {
    setFilters((old) => ({ ...old, ...changes }));
    setRows(PAGE);
  };
  const clear = () => {
    setTyped('');
    setSearch('');
    change(NO_FILTERS);
  };
  const filter = (name: keyof typeof NO_FILTERS, label: string, options: { value: string; label: string }[]) => (
    <SelectField
      compact
      label={label}
      display={options.find(({ value }) => value === filters[name])?.label ?? ''}
      value={filters[name]}
      options={options}
      onChange={(value) => change({ [name]: value })}
    />
  );

  return (
    <Page
      title="All Orders"
      onBack={goBack}
      source={{ ...source, data: true }}
      top={
        <View style={styles.filters}>
          <SegmentedControl
            options={[...PERIODS]}
            value={period}
            onChange={(next) => {
              setPeriod(next);
              setRows(PAGE);
            }}
          />
          <View style={styles.search}>
            <Ionicons name="search" size={20} color={colors.textMuted} />
            <TextInput
              accessibilityLabel="Search by name, phone or order number"
              placeholder="Name, phone or order number"
              placeholderTextColor={colors.textMuted}
              value={typed}
              onChangeText={setTyped}
              autoCorrect={false}
              returnKeyType="search"
              style={styles.input}
            />
          </View>
          <View style={styles.row}>
            {filter('delivery', 'Delivery', DELIVERY)}
            {filter('payment', 'Payment', PAYMENT)}
            {filter('area', 'Region', AREA)}
          </View>
        </View>
      }
    >
      {data ? (
        <>
          {data.total > 0 && (
            <View style={styles.summary}>
              <Text accessibilityLiveRegion="polite" style={cardText.muted}>
                {data.total === 1 ? '1 order' : `${data.total} orders`}
              </Text>
              {filtered && <Button label="Clear filters" variant="text" compact onPress={clear} />}
            </View>
          )}
          {data.orders.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
          {data.total > data.orders.length && rows < MOST && (
            <Button label="Show more" variant="text" onPress={() => setRows(rows + PAGE)} />
          )}
          {data.total === 0 && (
            <>
              <EmptyMessage
                title={filtered ? 'No orders found' : 'No orders here yet'}
                text={filtered ? 'Try other filters, or look in All.' : undefined}
              />
              {filtered && <Button label="Clear filters" variant="text" onPress={clear} />}
            </>
          )}
        </>
      ) : (
        !source.error && <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
      )}
    </Page>
  );
}

function OrderCard({ order }: { order: Order }) {
  const { customer } = order;
  const refund = !isLive(order) && order.status !== 'pending' && order.payment_status !== 'unpaid';
  return (
    <Card
      // A deleted account has no phone number and no customer page.
      onPress={
        customer.phone ? () => router.push({ pathname: '/customer', params: { id: customer.user_id } }) : undefined
      }
    >
      <Text style={cardText.title}>
        {orderNumber(order.number)} • {formatPrice(order.total_cents)}
      </Text>
      <Text style={cardText.strong}>{customer.name}</Text>
      {!!customer.phone && <Text style={cardText.body}>{formatPhone(customer.phone)}</Text>}
      <Text style={cardText.muted}>{menuLabel(order.menu)}</Text>
      <Text style={cardText.body}>{mealSummary(order)}</Text>
      {!!order.street && <Text style={cardText.muted}>{addressLine(order)}</Text>}
      {order.status === 'rejected' && !!order.reason && (
        <Text style={cardText.muted}>Reason: {order.reason}</Text>
      )}
      <View style={styles.tags}>
        <Tag {...STATUS_TAG[order.status]} />
        {refund && <Tag label="Refund" tone="red" />}
        {(isLive(order) || order.status === 'pending') && <Tag {...paymentTag(order)} />}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  filters: {
    gap: 10,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.track,
  },
  input: {
    flex: 1,
    minHeight: 48,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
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
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  loading: {
    marginTop: 48,
  },
});
