import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { ReasonDialog } from '@/components/ReasonDialog';
import { formatPrice } from '@/lib/menuRules';
import { listCustomerOrders, listCustomers, setCustomerBlocked } from '@/lib/orders';
import { formatPhone, isLive, mealSummary, menuLabel, orderNumber, paymentTag, STATUS_TAG } from '@/lib/orderView';
import { useAction, useLoad } from '@/lib/useLoad';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/customers'));

export default function CustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(async () => {
    const [customers, orders] = await Promise.all([listCustomers(), listCustomerOrders(id)]);
    return { customer: customers.find(({ user_id }) => user_id === id), orders };
  }, [id]);
  const source = useLoad(load);
  const { busy, run } = useAction(source.reload);
  const [blocking, setBlocking] = useState(false);
  const { customer, orders } = source.data ?? {};

  const confirmUnblock = () =>
    Alert.alert('Unblock this customer?', 'They will be able to order again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unblock', onPress: () => run('block', () => setCustomerBlocked(id, null)) },
    ]);
  const callCustomer = (phone: string) =>
    Linking.openURL(`tel:${phone}`).catch(() => Alert.alert("We couldn't start the call", formatPhone(phone)));

  return (
    <Page title="Customer" onBack={goBack} source={source}>
      {customer ? (
        <>
          <View style={styles.person}>
            <Avatar name={customer.name} size={76} />
            <Text style={styles.name}>{customer.name}</Text>
            <Text style={cardText.body}>
              {customer.orders === 1 ? '1 order' : `${customer.orders} orders`}, {formatPrice(customer.total_cents)}
            </Text>
            <Button
              label={`Call ${formatPhone(customer.phone)}`}
              variant="text"
              onPress={() => callCustomer(customer.phone)}
            />
          </View>

          {customer.blocked_reason ? (
            <>
              <Card>
                <Tag label="Blocked" tone="red" />
                <Text style={cardText.body}>{customer.blocked_reason}</Text>
              </Card>
              <Button label="Unblock customer" loading={busy === 'block'} onPress={confirmUnblock} />
            </>
          ) : (
            <Button
              label="Block customer"
              variant="reject"
              loading={busy === 'block'}
              onPress={() => setBlocking(true)}
            />
          )}

          <Text accessibilityRole="header" style={cardText.heading}>
            Orders
          </Text>
          {orders?.map((order) => (
            <Card key={order.id}>
              <Text style={cardText.title}>
                #{orderNumber(order.number)} • {formatPrice(order.total_cents)}
              </Text>
              <Text style={cardText.muted}>{menuLabel(order.menu)}</Text>
              <Text style={cardText.body}>{mealSummary(order)}</Text>
              {order.status === 'rejected' && <Text style={cardText.muted}>Reason: {order.reason}</Text>}
              <View style={styles.tags}>
                <Tag {...STATUS_TAG[order.status]} />
                {isLive(order) && <Tag {...paymentTag(order)} />}
              </View>
            </Card>
          ))}
          {orders?.length === 0 && <Text style={cardText.muted}>No orders yet.</Text>}
        </>
      ) : (
        !source.error && <EmptyMessage title="We couldn't find this customer" />
      )}

      {blocking && customer && (
        <ReasonDialog
          title={`Block ${customer.name}?`}
          message="They won't be able to order. Only admins see this reason. Orders already placed are not changed."
          suggestions={["Doesn't pay", 'Wrong contact details']}
          confirmLabel="Block"
          onCancel={() => setBlocking(false)}
          onConfirm={(reason) => {
            setBlocking(false);
            run('block', () => setCustomerBlocked(id, reason));
          }}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  person: {
    alignItems: 'center',
    gap: 3,
  },
  name: {
    marginTop: 8,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 22,
    textAlign: 'center',
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
});
