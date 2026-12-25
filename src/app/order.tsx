import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { ADDRESS_NAMES } from '@/lib/addresses';
import { formatPrice, menuDay, menuTitle } from '@/lib/menuRules';
import { cancelOrder, listMyOrders } from '@/lib/orders';
import {
  addressLine,
  canCancel,
  formatMoment,
  isLive,
  mealName,
  orderNumber,
  paymentTag,
  timeline,
  type Order,
} from '@/lib/orderView';
import { useAction, useLoad } from '@/lib/useLoad';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/orders'));

export default function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const source = useLoad(listMyOrders, 20_000);
  const { busy, run } = useAction(source.reload);
  const order = source.data?.find((item) => item.number === Number(number));

  const confirmCancel = (id: string) =>
    Alert.alert('Cancel this order?', "You can't undo this, but you can order again before the deadline.", [
      { text: 'Keep order', style: 'cancel' },
      { text: 'Cancel order', style: 'destructive', onPress: () => run('cancel', () => cancelOrder(id)) },
    ]);

  return (
    <Page title={`Order #${orderNumber(Number(number))}`} onBack={goBack} source={source}>
      {order ? (
        <>
          <Timeline order={order} />
          <Banner order={order} />

          {isLive(order) && order.payment_status !== 'confirmed' && (
            <Button
              label={order.payment_status === 'unpaid' ? 'Pay with PayNow' : 'View payment'}
              onPress={() => router.push({ pathname: '/pay', params: { number: order.number } })}
            />
          )}

          <Card>
            <Text style={cardText.title}>
              {menuTitle(order.menu.kind, order.menu.delivery_date)}, {menuDay(order.menu.kind, order.menu.delivery_date)}
            </Text>
            <Text style={cardText.muted}>Delivery from 10:30 am to 12:30 pm</Text>
            {order.meals.map((meal, i) => (
              <View key={i} style={styles.meal}>
                <Line
                  label={mealName(order.menu.kind, meal)}
                  value={formatPrice(meal.unit_price_cents * meal.quantity)}
                />
                {!!meal.note && <Text style={cardText.muted}>Note: {meal.note}</Text>}
              </View>
            ))}
            <Line label="Delivery" value={order.delivery_fee_cents ? formatPrice(order.delivery_fee_cents) : 'Free'} />
            <View style={styles.total}>
              <Line label="Total" value={formatPrice(order.total_cents)} bold />
            </View>
            {isLive(order) && <Tag {...paymentTag(order)} />}
            {isLive(order) && order.payment_status === 'unpaid' && !!order.payment_reason && (
              <Text style={cardText.body}>Reason: {order.payment_reason}</Text>
            )}
          </Card>

          <Card>
            <Text style={cardText.muted}>Deliver to</Text>
            <Text style={cardText.title}>{ADDRESS_NAMES[order.address_kind]}</Text>
            <Text style={cardText.body}>{addressLine(order)}</Text>
          </Card>

          {canCancel(order, source.now) && (
            <Button
              label="Cancel order"
              variant="text"
              loading={busy === 'cancel'}
              onPress={() => confirmCancel(order.id)}
            />
          )}
        </>
      ) : (
        !source.error && <EmptyMessage title="We couldn't find this order" />
      )}
    </Page>
  );
}

function Timeline({ order }: { order: Order }) {
  const steps = timeline(order);
  return (
    <View style={styles.timeline}>
      {steps.map((step, i) => (
        <View
          key={step.label}
          accessible
          accessibilityLabel={`${step.label}, ${step.at ? formatMoment(step.at) : 'not yet'}`}
          style={styles.step}
        >
          <View style={styles.track}>
            <View style={[styles.dot, step.done && styles.dotDone]}>
              {step.done && <Ionicons name="checkmark" size={19} color={colors.white} />}
            </View>
            {i < steps.length - 1 && <View style={[styles.line, steps[i + 1].done && styles.lineDone]} />}
          </View>
          <View style={styles.stepTexts}>
            <Text style={styles.stepLabel}>{step.label}</Text>
            {!!step.at && <Text style={cardText.muted}>{formatMoment(step.at)}</Text>}
          </View>
        </View>
      ))}
    </View>
  );
}

type BannerLook = {
  title: string;
  text: string;
  icon: IoniconsIconName;
  badge: string;
  background: string;
  border: string;
};
const GREEN = { icon: 'checkmark', badge: colors.leaf, background: colors.tagGreen, border: colors.tagGreenBorder } as const;
const YELLOW = { icon: 'time', badge: colors.turmeric, background: colors.tagYellow, border: colors.tagYellowBorder } as const;
const RED = { icon: 'alert', badge: colors.red, background: colors.tagRed, border: colors.tagRedBorder } as const;
const GREY = { icon: 'close', badge: colors.textMuted, background: colors.track, border: colors.border } as const;

function bannerLook(order: Order): BannerLook {
  switch (order.status) {
    case 'pending':
      return { ...YELLOW, title: 'Order Under Review', text: 'The kitchen is checking your note.' };
    case 'accepted':
      return { ...GREEN, title: 'Order Accepted', text: 'Your meal is being prepared!' };
    case 'out_for_delivery':
      return { ...YELLOW, icon: 'bicycle', title: 'Out for Delivery', text: 'Your meal is on its way.' };
    case 'delivered':
      return { ...GREEN, title: 'Delivered', text: 'Enjoy your meal!' };
    case 'rejected':
      return {
        ...RED,
        title: 'Order Not Accepted',
        text: `Reason: ${order.reason}${order.payment_status === 'unpaid' ? '' : '\nPlease contact us about your payment.'}`,
      };
    case 'cancelled':
      return { ...GREY, title: 'Order Cancelled', text: 'You cancelled this order.' };
  }
}

function Banner({ order }: { order: Order }) {
  const look = bannerLook(order);
  return (
    <View style={[styles.banner, { backgroundColor: look.background, borderColor: look.border }]}>
      <View style={[styles.bannerBadge, { backgroundColor: look.badge }]}>
        <Ionicons name={look.icon} size={20} color={colors.white} />
      </View>
      <Text style={styles.bannerTitle}>{look.title}</Text>
      <Text style={styles.bannerText}>{look.text}</Text>
    </View>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.lineRow}>
      <Text style={[cardText.body, styles.lineLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[cardText.body, bold && styles.bold]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  timeline: {
    paddingTop: 6,
    paddingHorizontal: 22,
  },
  step: {
    flexDirection: 'row',
    gap: 20,
  },
  track: {
    alignItems: 'center',
  },
  dot: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#D9CFC5',
    borderRadius: 17,
    backgroundColor: colors.white,
  },
  dotDone: {
    borderColor: colors.leaf,
    backgroundColor: colors.leaf,
  },
  line: {
    width: 3,
    flex: 1,
    minHeight: 26,
    backgroundColor: '#E4DCD3',
  },
  lineDone: {
    backgroundColor: colors.tagGreenBorder,
  },
  stepTexts: {
    flex: 1,
    paddingTop: 5,
    paddingBottom: 18,
  },
  stepLabel: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  banner: {
    alignItems: 'center',
    gap: 3,
    marginTop: 12,
    paddingTop: 26,
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 16,
  },
  bannerBadge: {
    position: 'absolute',
    top: -17,
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  bannerTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  bannerText: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  meal: {
    marginTop: 4,
  },
  lineRow: {
    flexDirection: 'row',
    gap: 12,
  },
  lineLabel: {
    flex: 1,
  },
  bold: {
    fontFamily: fonts.bold,
    fontSize: 17,
  },
  total: {
    marginTop: 6,
    marginBottom: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
