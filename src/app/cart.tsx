import { useUser } from '@clerk/expo';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { PageHeader } from '@/components/Page';
import { MenuPhoto } from '@/components/Photos';
import { SelectField } from '@/components/SelectField';
import { FormError } from '@/components/TextField';
import { ADDRESS_NAMES, createProfileIfMissing, listAddresses, type Address } from '@/lib/addresses';
import { clearCart, removeFromCart, startNewRequest, useCart } from '@/lib/cart';
import { friendlyError } from '@/lib/errors';
import { formatAmount, formatPrice, menuTitle } from '@/lib/menuRules';
import type { OpenMenu } from '@/lib/menus';
import { addressProblem, cartTotals, mealPrice } from '@/lib/orderRules';
import { getDeliveryFee, placeOrder } from '@/lib/orders';
import { turnOnPush } from '@/lib/push';
import { useRefresh } from '@/lib/useRefresh';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'));

/** "Work, 1 Raffles Place • Central". The street tells two home addresses apart. */
const addressLabel = ({ kind, street, region }: Address) => `${ADDRESS_NAMES[kind]}, ${street} • ${region}`;

export default function CartScreen() {
  const { menu, items, requestId } = useCart();
  const { user } = useUser();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addressesFailed, setAddressesFailed] = useState(false);
  const [chosenId, setChosenId] = useState<string>();
  const [error, setError] = useState<string>();
  const [placing, setPlacing] = useState(false);
  const [fee, setFee] = useState<{ key: string; cents: number }>();
  const [feeCheck, setFeeCheck] = useState(0);

  const load = useCallback(async () => {
    try {
      setAddresses(await listAddresses());
      setAddressesFailed(false);
      setFeeCheck((n) => n + 1);
    } catch (reason) {
      console.warn('Could not load addresses', reason);
      setAddressesFailed(true);
    }
  }, []);
  useRefresh(load);

  const title = menu ? menuTitle(menu.kind, menu.delivery_date) : '';
  // Start with an address this menu can go to, if the customer has one.
  const address =
    addresses?.find(({ id }) => id === chosenId) ??
    addresses?.find((option) => menu && !addressProblem(menu, title, option)) ??
    addresses?.[0];
  const addressId = address?.id;
  const feeKey = `${menu?.id} ${addressId}`;

  // A second order for the same menu and address has no delivery fee.
  useEffect(() => {
    if (!menu || !addressId) return;
    let active = true;
    const save = (cents: number) => active && setFee({ key: `${menu.id} ${addressId}`, cents });
    getDeliveryFee(menu, addressId).then(save, (reason) => {
      // The database checks the total again, so the usual fee is a safe answer.
      console.warn('Could not check the delivery fee', reason);
      save(menu.delivery_fee_cents);
    });
    return () => {
      active = false;
    };
  }, [menu, addressId, feeCheck]);

  if (!menu) {
    return (
      <SafeAreaView style={styles.fill}>
        <PageHeader title="Your Cart" onBack={goBack} />
        <View style={styles.content}>
          <Text style={styles.empty}>Your cart is empty.</Text>
          <Button label="See the menus" onPress={() => router.dismissTo('/home')} />
        </View>
      </SafeAreaView>
    );
  }

  const feeReady = !address || fee?.key === feeKey;
  const totals = cartTotals(menu, items, feeReady && fee && address ? fee.cents : menu.delivery_fee_cents);
  const freeDelivery = menu.delivery_fee_cents > 0 && totals.delivery === 0;
  const problem = address && addressProblem(menu, title, address);

  async function submit(currentMenu: OpenMenu) {
    setError(undefined);
    if (!address) {
      setError('Add a delivery address first.');
      return;
    }
    // Already explained under the address.
    if (problem) return;
    if (Date.parse(currentMenu.deadline) <= Date.now()) {
      setError('Orders for this menu have closed.');
      return;
    }

    setPlacing(true);
    try {
      const phone = user?.unsafeMetadata.phone;
      if (user?.firstName && user.lastName && typeof phone === 'string') {
        await createProfileIfMissing({ firstName: user.firstName, lastName: user.lastName, phone });
      }
      const placed = await placeOrder({
        menuId: currentMenu.id,
        addressId: address.id,
        items,
        totalCents: totals.total,
        requestId,
      });
      clearCart();
      router.dismissTo('/orders');
      router.push({ pathname: '/order', params: { number: placed.number } });
      // The moment a customer wants to hear from the kitchen. Phones only ask once.
      turnOnPush().catch((reason) => console.warn('Could not turn on notifications', reason));
    } catch (reason) {
      console.warn('Could not place the order', reason);
      setError(
        friendlyError(
          reason,
          "We couldn't confirm your order. Check your connection and tap Place Order again. It won't be ordered twice.",
        ),
      );
      // The database refused it, perhaps because the delivery fee is different now.
      if ((reason as { code?: string } | null)?.code === 'P0001') setFeeCheck((n) => n + 1);
      setPlacing(false);
    }
  }

  return (
    <SafeAreaView style={styles.fill}>
      <PageHeader title="Your Cart" onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.items}>
          {items.map((item) => {
            const name = `${item.quantity > 1 ? `${item.quantity} × ` : ''}${
              menu.kind === 'lunch' ? `Lunch w. ${item.protein.name}` : 'Lamprais'
            }`;
            return (
              <View key={item.key} style={styles.item}>
                <MenuPhoto menu={menu} style={styles.thumbnail} />
                <View style={styles.itemTexts}>
                  <Text style={styles.itemName}>{name}</Text>
                  <Text style={styles.itemPrice}>
                    {formatPrice(mealPrice(menu, item.protein) * item.quantity)}
                  </Text>
                  {!!item.note && <Text style={styles.itemNote}>Note: {item.note}</Text>}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${name}`}
                  disabled={placing}
                  onPress={() => {
                    setError(undefined);
                    removeFromCart(item.key);
                  }}
                  style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
                >
                  <Ionicons name="trash-outline" size={23} color={colors.cinnamonPressed} />
                </Pressable>
              </View>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={placing}
          onPress={() => router.dismissTo({ pathname: '/meal', params: { id: menu.id } })}
          style={({ pressed }) => [styles.addAnother, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={21} color={colors.brown} />
          <Text style={styles.addAnotherText}>Add Another Meal</Text>
        </Pressable>

        {addresses?.length ? (
          <>
            <SelectField
              label="Deliver to"
              display={address ? addressLabel(address) : ''}
              value={address?.id}
              options={
                placing
                  ? undefined
                  : addresses.map((option) => ({ value: option.id, label: addressLabel(option) }))
              }
              onChange={(id) => {
                setChosenId(id);
                setError(undefined);
                startNewRequest();
              }}
            />
            {!!problem && (
              <View>
                <FormError message={problem} />
                <Button
                  label={`Add an address in ${menu.region}`}
                  variant="text"
                  onPress={() => {
                    // So the new address is picked when the customer comes back.
                    setChosenId(undefined);
                    startNewRequest();
                    router.push('/address-form');
                  }}
                />
              </View>
            )}
          </>
        ) : addresses ? (
          <Button label="Add a delivery address" variant="text" onPress={() => router.push('/addresses')} />
        ) : addressesFailed ? (
          <View>
            <FormError message="We couldn't load your addresses. Check your connection." />
            <Button label="Try again" variant="text" onPress={load} />
          </View>
        ) : (
          <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
        )}

        <View style={styles.totals}>
          <TotalRow label="Meals" cents={totals.meals} />
          <TotalRow label="Delivery" cents={totals.delivery} />
          <TotalRow label="Total" cents={totals.total} bold />
        </View>
        {freeDelivery && (
          <Text style={styles.free}>Free delivery: your other order is going to the same address.</Text>
        )}

        {!!error && <FormError message={error} />}
        <View style={styles.action}>
          <Button label="Place Order" loading={placing || !feeReady} onPress={() => submit(menu)} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function TotalRow({ label, cents, bold }: { label: string; cents: number; bold?: boolean }) {
  return (
    <View style={styles.totalRow}>
      <Text style={[styles.totalText, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.totalText, styles.amount, bold && styles.bold]}>${formatAmount(cents)}</Text>
    </View>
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
    paddingTop: 10,
    paddingBottom: 32,
  },
  pressed: {
    opacity: 0.6,
  },
  empty: {
    marginVertical: 32,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 16,
    textAlign: 'center',
  },
  items: {
    gap: 12,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 11,
    paddingLeft: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  thumbnail: {
    width: 60,
    height: 60,
    borderRadius: 16,
  },
  itemTexts: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 16,
  },
  itemPrice: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  itemNote: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  remove: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addAnother: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: colors.tagCreamBorder,
    borderRadius: 16,
    backgroundColor: colors.tagCream,
  },
  addAnotherText: {
    color: colors.brown,
    fontFamily: fonts.semiBold,
    fontSize: 16,
  },
  loading: {
    marginVertical: 24,
  },
  totals: {
    marginTop: 18,
    paddingTop: 14,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: colors.tagCreamBorder,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  totalText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  amount: {
    fontVariant: ['tabular-nums'],
  },
  bold: {
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  free: {
    marginTop: 8,
    color: colors.leaf,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  action: {
    marginTop: 18,
  },
});
