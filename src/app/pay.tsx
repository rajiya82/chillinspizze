import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { cardText } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { PAYNOW_NAME, PAYNOW_NUMBER } from '@/lib/business';
import { formatPrice } from '@/lib/menuRules';
import { listMyOrders, reportPayment } from '@/lib/orders';
import { isLive, orderNumber, PAYMENT_TAG, type PaymentStatus } from '@/lib/orderView';
import { savePayNowQr } from '@/lib/savePayNowQr';
import { useAction, useLoad } from '@/lib/useLoad';
import { openWhatsApp } from '@/lib/whatsapp';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/orders'));

const DOTS: Record<PaymentStatus, string> = {
  unpaid: colors.red,
  customer_paid: '#C98A1B',
  confirmed: '#6FA84B',
};

export default function PayScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const source = useLoad(listMyOrders, 20_000);
  const { busy, run } = useAction(source.reload);
  const [copied, setCopied] = useState(false);
  const [qrState, setQrState] = useState<'saving' | 'saved'>();
  const order = source.data?.find((item) => item.number === Number(number));

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyNumber() {
    try {
      await Clipboard.setStringAsync(PAYNOW_NUMBER.replace(/\s/g, ''));
      setCopied(true);
    } catch (error) {
      console.warn('Could not copy', error);
    }
  }

  async function saveQr() {
    setQrState('saving');
    try {
      if (await savePayNowQr()) {
        setQrState('saved');
        return;
      }
      Alert.alert('The QR code was not saved', "Allow photos for Chilli & Spizze in your phone's settings, or take a screenshot.");
    } catch (error) {
      console.warn('Could not save the QR code', error);
      Alert.alert("We couldn't save the QR code", 'Take a screenshot instead, or pay to our mobile number.');
    }
    setQrState(undefined);
  }

  const confirmPaid = (id: string, amount: string) =>
    Alert.alert('Have you sent the payment?', `Only continue if you have already sent ${amount} by PayNow.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: "Yes, I've paid", onPress: () => run('paid', () => reportPayment(id)) },
    ]);

  if (source.data && !order) {
    return (
      <Page title="Pay with PayNow" onBack={goBack} source={source}>
        <EmptyMessage title="We couldn't find this order" />
      </Page>
    );
  }
  if (order && !isLive(order)) {
    return (
      <Page title="Pay with PayNow" onBack={goBack} source={source}>
        <EmptyMessage
          title={order.status === 'pending' ? 'Not yet' : 'Nothing to pay'}
          text={
            order.status === 'pending'
              ? 'You can pay as soon as the kitchen accepts your order.'
              : 'This order is not going ahead.'
          }
        />
      </Page>
    );
  }

  return (
    <Page title="Pay with PayNow" onBack={goBack} source={source}>
      {order && (
        <>
          <View style={styles.amount}>
            <Text style={styles.amountLabel}>Amount</Text>
            <Text style={styles.amountValue}>{formatPrice(order.total_cents)}</Text>
          </View>

          {order.payment_status === 'unpaid' && !!order.payment_reason && (
            <View style={styles.rejected}>
              <Text style={cardText.title}>Payment not received</Text>
              <Text style={cardText.body}>Reason: {order.payment_reason}</Text>
              <Text style={cardText.body}>
                Check your bank app first. If the money has left your account, message us before you pay again.
              </Text>
              <Button label="Contact us on WhatsApp" variant="text" compact onPress={openWhatsApp} />
            </View>
          )}

          {order.payment_status === 'confirmed' ? (
            <EmptyMessage title="Payment received" text="Thank you! There is nothing more to do." />
          ) : (
            <>
              <Text style={[cardText.title, styles.centred]}>Option 1: Scan the QR code</Text>
              <Image
                source={require('../../assets/paynow-qr.png')}
                style={styles.qr}
                accessibilityLabel="PayNow QR code"
              />
              {qrState === 'saved' ? (
                <Text accessibilityLiveRegion="polite" style={[cardText.body, styles.centred]}>
                  Saved to your gallery. In your bank app, choose Scan, then pick this picture.
                </Text>
              ) : (
                <Button
                  label="Save QR code to gallery"
                  variant="text"
                  compact
                  loading={qrState === 'saving'}
                  onPress={saveQr}
                />
              )}
              <Text style={[cardText.title, styles.centred]}>Option 2: Pay to our mobile number</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Copy PayNow number ${PAYNOW_NUMBER}`}
                onPress={copyNumber}
                style={({ pressed }) => [styles.number, pressed && styles.pressed]}
              >
                <View style={styles.numberTexts}>
                  <Text style={cardText.body}>{copied ? 'Copied' : 'PayNow mobile number'}</Text>
                  <Text style={styles.numberValue}>{PAYNOW_NUMBER}</Text>
                </View>
                <Ionicons
                  name={copied ? 'checkmark' : 'copy-outline'}
                  size={24}
                  color={copied ? colors.leaf : colors.brown}
                />
              </Pressable>
              <Text style={[cardText.body, styles.centred]}>
                Before you pay, check that your bank app shows the name{' '}
                <Text style={styles.payee}>{PAYNOW_NAME}</Text>
              </Text>
              <Text style={[cardText.muted, styles.centred]}>
                Enter {formatPrice(order.total_cents)} as the amount and {orderNumber(order.number)} as the reference.
              </Text>

              {order.payment_status === 'unpaid' ? (
                <Button
                  label="I've paid"
                  loading={busy === 'paid'}
                  onPress={() => confirmPaid(order.id, formatPrice(order.total_cents))}
                />
              ) : (
                <Text style={[cardText.strong, styles.centred]}>
                  Thanks! We&apos;ll check our bank account and let you know.
                </Text>
              )}
            </>
          )}

          <View
            accessible
            accessibilityLabel={`Payment status: ${PAYMENT_TAG[order.payment_status].label}`}
            style={styles.legend}
          >
            {(['unpaid', 'customer_paid', 'confirmed'] as const).map((status) => {
              const current = status === order.payment_status;
              return (
                <View key={status} style={[styles.legendItem, !current && styles.notCurrent]}>
                  <View style={[styles.dot, { backgroundColor: DOTS[status] }]} />
                  <Text style={[styles.legendText, current && styles.current]}>{PAYMENT_TAG[status].label}</Text>
                </View>
              );
            })}
          </View>
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  amount: {
    alignItems: 'center',
    marginTop: 10,
  },
  amountLabel: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  amountValue: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 30,
  },
  rejected: {
    gap: 4,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.tagRedBorder,
    borderRadius: 16,
    backgroundColor: colors.tagRed,
  },
  qr: {
    alignSelf: 'center',
    width: 220,
    height: 220,
    borderRadius: 12,
  },
  number: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
  numberTexts: {
    flex: 1,
    gap: 2,
  },
  numberValue: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  payee: {
    fontFamily: fonts.bold,
  },
  centred: {
    textAlign: 'center',
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 22,
    marginTop: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  notCurrent: {
    opacity: 0.45,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  legendText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  current: {
    fontFamily: fonts.bold,
  },
});
