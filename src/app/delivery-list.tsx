import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { useMenuOrders } from '@/components/MenuPicker';
import { EmptyMessage, Page } from '@/components/Page';
import { formatDate, singaporeToday } from '@/lib/menuRules';
import { sendOutMenu, setDeliveryStatus } from '@/lib/orders';
import { addressLine, formatPhone, isLive, mealSummary, orderNumber, riderList, type Order } from '@/lib/orderView';
import { useAction } from '@/lib/useLoad';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/today'));

export default function DeliveryListScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { source, picker } = useMenuOrders(id);
  const { busy, run } = useAction(source.reload);
  const { menu } = source.data ?? {};
  const orders = source.data?.orders.filter(isLive) ?? [];
  const toSend = orders.filter(({ status }) => status === 'accepted').length;
  const toDeliver = orders.filter(({ status }) => status !== 'delivered').length;
  const isDue = !!menu && menu.delivery_date <= singaporeToday(source.now);
  // Lets a development build test early. The database also needs its testing mode on.
  const canMark = isDue || __DEV__;

  async function share() {
    if (!menu) return;
    try {
      await Share.share({ message: riderList(menu, orders) });
    } catch (error) {
      console.warn('Could not share', error);
      Alert.alert("We couldn't share the list", 'Please try again.');
    }
  }

  const undo = (order: Order) => {
    const back = order.status === 'delivered' ? 'out_for_delivery' : 'accepted';
    Alert.alert(
      'Undo this step?',
      `#${orderNumber(order.number)} will go back to ${back === 'accepted' ? 'accepted' : 'out for delivery'}.`,
      [
        { text: 'No', style: 'cancel' },
        { text: 'Undo', onPress: () => run(order.id, () => setDeliveryStatus(order.id, back)) },
      ],
    );
  };

  const confirmSendAll = (menuId: string) =>
    Alert.alert('Send out all orders?', `${toSend === 1 ? '1 customer' : `${toSend} customers`} will be told their meal is on its way.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send all', onPress: () => run('all', () => sendOutMenu(menuId)) },
    ]);

  return (
    <Page title="Delivery List" onBack={goBack} source={source}>
      {!menu ? (
        !source.error && <EmptyMessage title="No menus yet" text="Publish a menu to start taking orders." />
      ) : (
        <>
          {picker}
          {toDeliver > 0 && <Button label="Share list with riders" variant="text" onPress={share} />}
          {canMark && toSend > 1 && (
            <Button
              label={`Send out all ${toSend}`}
              loading={busy === 'all'}
              disabled={!!busy}
              onPress={() => confirmSendAll(menu.id)}
            />
          )}
          {!isDue && orders.length > 0 && (
            <Text style={[cardText.muted, styles.centred]}>
              {canMark
                ? `Testing only: these are due on ${formatDate(menu.delivery_date)}.`
                : `You can mark deliveries from ${formatDate(menu.delivery_date)}.`}
            </Text>
          )}

          {orders.map((order) => (
            <Card key={order.id}>
              <Text style={cardText.title}>{order.customer.name}</Text>
              <Text style={cardText.body}>{addressLine(order)}</Text>
              <Text style={cardText.muted}>
                {formatPhone(order.customer.phone)} • #{orderNumber(order.number)}
              </Text>
              <Text style={cardText.body}>{mealSummary(order)}</Text>
              {order.status !== 'accepted' && (
                <Tag
                  label={order.status === 'delivered' ? 'Delivered' : 'Out for delivery'}
                  tone={order.status === 'delivered' ? 'grey' : 'green'}
                />
              )}
              {canMark && (
                <View style={styles.actions}>
                  {order.status !== 'delivered' && (
                    <View style={styles.action}>
                      <Button
                        label={order.status === 'accepted' ? 'Send out' : 'Mark delivered'}
                        variant="accept"
                        compact
                        loading={busy === order.id}
                        disabled={!!busy}
                        onPress={() =>
                          run(order.id, () =>
                            setDeliveryStatus(
                              order.id,
                              order.status === 'accepted' ? 'out_for_delivery' : 'delivered',
                            ),
                          )
                        }
                      />
                    </View>
                  )}
                  {order.status !== 'accepted' && (
                    <Button label="Undo" variant="text" compact disabled={!!busy} onPress={() => undo(order)} />
                  )}
                </View>
              )}
            </Card>
          ))}
          {orders.length === 0 && (
            <EmptyMessage title="No deliveries yet" text="Accepted orders for this menu show here." />
          )}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: {
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  action: {
    flex: 1,
  },
});
