import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { ReasonDialog } from '@/components/ReasonDialog';
import { SegmentedControl } from '@/components/SegmentedControl';
import { formatPrice } from '@/lib/menuRules';
import { confirmPayment, listPayments, rejectPayment } from '@/lib/orders';
import {
  formatMoment,
  isLive,
  menuLabel,
  orderNumber,
  paymentView,
  type Order,
  type PaymentView,
} from '@/lib/orderView';
import { useAction, useLoad } from '@/lib/useLoad';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/today'));

const VIEWS = [
  { value: 'check', label: 'To check' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'paid', label: 'Paid' },
] as const;

const EMPTY: Record<PaymentView, { title: string; text?: string }> = {
  check: { title: 'Nothing to check', text: 'When a customer says they have paid, check your bank and decide here.' },
  unpaid: { title: 'No unpaid orders' },
  paid: { title: 'No accepted payments yet' },
};

const REASONS = ["We can't see it in our bank", 'The amount is not correct'];

/** Rejected after the customer paid, so the money has to go back. */
const needsRefund = (order: Order) => !isLive(order);

export default function PaymentsScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  const source = useLoad(listPayments, 30_000);
  const { busy, run } = useAction(source.reload);
  const [view, setView] = useState<PaymentView>(params.view === 'unpaid' ? 'unpaid' : 'check');
  const [rejecting, setRejecting] = useState<Order>();
  const orders = source.data
    ?.filter((order) => paymentView(order) === view)
    // Refunds first.
    .sort((a, b) => Number(needsRefund(b)) - Number(needsRefund(a)));

  const ask = (order: Order, confirmed: boolean, title: string, text: string, action: string) =>
    Alert.alert(title, text, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, onPress: () => run(order.id, () => confirmPayment(order.id, confirmed)) },
    ]);

  const accept = (order: Order) =>
    ask(
      order,
      true,
      'Is the money in your bank?',
      `Accept only if you can see ${formatPrice(order.total_cents)} from ${order.customer.name}.`,
      'Accept',
    );
  const undo = (order: Order) =>
    ask(order, false, 'Mark as not paid?', `${order.customer.name} will see this order as unpaid.`, 'Not paid');
  const refunded = (order: Order) =>
    ask(
      order,
      false,
      'Is this refund finished?',
      `Check your bank first. If ${formatPrice(order.total_cents)} arrived, send it back to ${order.customer.name}. If it never arrived, there is nothing to send. This order will then leave the list.`,
      'Finished',
    );

  return (
    <Page
      title="Payments"
      onBack={goBack}
      source={source}
      top={<SegmentedControl options={[...VIEWS]} value={view} onChange={setView} />}
    >
      {orders?.map((order) => {
        const buttons = { compact: true, disabled: !!busy } as const;
        return (
          <Card key={order.id}>
            <Text style={cardText.title}>
              {orderNumber(order.number)} • {formatPrice(order.total_cents)}
            </Text>
            <Text style={cardText.body}>{order.customer.name}</Text>
            <Text style={cardText.muted}>{menuLabel(order.menu)}</Text>
            {view === 'check' && !!order.payment_reported_at && (
              <Text style={cardText.body}>Says paid: {formatMoment(order.payment_reported_at)}</Text>
            )}
            {needsRefund(order) && <Tag label="Order rejected: refund" tone="red" />}
            {view === 'unpaid' && !!order.payment_reason && (
              <Text style={cardText.muted}>Payment rejected: {order.payment_reason}</Text>
            )}

            {needsRefund(order) ? (
              <View style={styles.actions}>
                <Button label="Refund finished" {...buttons} loading={busy === order.id} onPress={() => refunded(order)} />
              </View>
            ) : view === 'check' ? (
              <View style={styles.decision}>
                <View style={styles.half}>
                  <Button
                    label="Accept"
                    variant="accept"
                    {...buttons}
                    loading={busy === order.id}
                    onPress={() => accept(order)}
                  />
                </View>
                <View style={styles.half}>
                  <Button
                    label="Reject"
                    variant="reject"
                    {...buttons}
                    loading={busy === `reject ${order.id}`}
                    onPress={() => setRejecting(order)}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.actions}>
                <Button
                  label={view === 'paid' ? 'Not paid' : 'Mark as paid'}
                  variant="text"
                  {...buttons}
                  loading={busy === order.id}
                  onPress={() => (view === 'paid' ? undo(order) : accept(order))}
                />
              </View>
            )}
          </Card>
        );
      })}
      {orders?.length === 0 && !source.error && <EmptyMessage {...EMPTY[view]} />}

      {rejecting && (
        <ReasonDialog
          title={`Reject payment for ${orderNumber(rejecting.number)}?`}
          message={`Check your bank first. ${rejecting.customer.name} will see this reason and can pay again. The order is not cancelled.`}
          suggestions={REASONS}
          confirmLabel="Reject"
          onCancel={() => setRejecting(undefined)}
          onConfirm={(reason) => {
            const { id } = rejecting;
            setRejecting(undefined);
            run(`reject ${id}`, () => rejectPayment(id, reason));
          }}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  decision: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  half: {
    flex: 1,
  },
});
