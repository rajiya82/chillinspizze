import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { ReasonDialog } from '@/components/ReasonDialog';
import { SegmentedControl } from '@/components/SegmentedControl';
import { acceptOrder, listOpenOrders, rejectOrder } from '@/lib/orders';
import { mealName, menuLabel, orderNumber, PAYMENT_TAG, type Order } from '@/lib/orderView';
import { useAction, useLoad } from '@/lib/useLoad';

const VIEWS = [
  { value: 'pending', label: 'Waiting' },
  { value: 'accepted', label: 'Accepted' },
] as const;

const REASONS = ["We can't do this request", 'Sold out', 'Kitchen is closed that day'];

export default function ApprovalsScreen() {
  const source = useLoad(listOpenOrders, 30_000);
  const { busy, run } = useAction(source.reload);
  const [view, setView] = useState<'pending' | 'accepted'>('pending');
  const [rejecting, setRejecting] = useState<Order>();
  const orders = source.data?.filter(({ status }) => status === view);

  return (
    <Page
      title="Order Approvals"
      source={source}
      top={<SegmentedControl options={[...VIEWS]} value={view} onChange={setView} />}
    >
      {orders?.map((order) => (
        <View key={order.id} style={styles.order}>
          <Card>
            <Text style={cardText.title}>{order.customer.name}</Text>
            <Text style={cardText.muted}>
              #{orderNumber(order.number)} • {menuLabel(order.menu)}
            </Text>
            {order.meals.map((meal, i) => (
              <View key={i}>
                <Text style={cardText.strong}>{mealName(order.menu.kind, meal)}</Text>
                {!!meal.note && <Text style={cardText.body}>Note: {meal.note}</Text>}
              </View>
            ))}
            {order.payment_status !== 'unpaid' && (
              <Tag
                label={order.payment_status === 'confirmed' ? 'Paid' : 'Says paid'}
                tone={PAYMENT_TAG[order.payment_status].tone}
              />
            )}
          </Card>
          <View style={styles.actions}>
            {view === 'pending' && (
              <View style={styles.action}>
                <Button
                  label="Accept"
                  variant="accept"
                  compact
                  loading={busy === `accept ${order.id}`}
                  disabled={!!busy}
                  onPress={() => run(`accept ${order.id}`, () => acceptOrder(order.id))}
                />
              </View>
            )}
            <View style={styles.action}>
              <Button
                label="Reject"
                variant="reject"
                compact
                loading={busy === `reject ${order.id}`}
                disabled={!!busy}
                onPress={() => setRejecting(order)}
              />
            </View>
          </View>
        </View>
      ))}
      {orders?.length === 0 && !source.error && (
        <EmptyMessage
          title={view === 'pending' ? 'No orders waiting' : 'No accepted orders'}
          text={
            view === 'pending'
              ? 'Orders with a note wait here. Orders without one are accepted automatically.'
              : 'Accepted orders show here until they go out for delivery.'
          }
        />
      )}

      {rejecting && (
        <ReasonDialog
          title={`Reject #${orderNumber(rejecting.number)}?`}
          message={`${rejecting.customer.name} will see this reason.${
            rejecting.payment_status === 'unpaid' ? '' : ' They have paid, so remember to refund them.'
          }`}
          suggestions={REASONS}
          confirmLabel="Reject"
          onCancel={() => setRejecting(undefined)}
          onConfirm={(reason) => {
            const { id } = rejecting;
            setRejecting(undefined);
            run(`reject ${id}`, () => rejectOrder(id, reason));
          }}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  order: {
    gap: 10,
    marginBottom: 6,
  },
  actions: {
    flexDirection: 'row',
    gap: 14,
  },
  action: {
    flex: 1,
  },
});
