import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { MenuPhoto } from '@/components/Photos';
import { ProteinPicker } from '@/components/ProteinPicker';
import { FormError, TextField } from '@/components/TextField';
import { addToCart, useCart } from '@/lib/cart';
import { formatDeadline, formatPrice, groupByDay, ISLAND_WIDE, menuDay, menuTitle } from '@/lib/menuRules';
import { listOpenMenus, type OpenMenu } from '@/lib/menus';
import { countMeals, fromPrice, MAX_MEALS, MAX_NOTE, mealPrice } from '@/lib/orderRules';
import { useRefresh } from '@/lib/useRefresh';
import { useStillOpen } from '@/lib/useStillOpen';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'));

export default function MealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<OpenMenu[]>();
  // This menu and the ones for other regions on the same day.
  const sameDay = groupByDay(useStillOpen(loaded)).find((menus) => menus.some((option) => option.id === id));
  // Undefined while loading, null once the menu has closed.
  const menu = loaded && (sameDay?.find((option) => option.id === id) ?? null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoaded(await listOpenMenus());
      setFailed(false);
    } catch (error) {
      console.warn('Could not load the menu', error);
      setFailed(true);
    }
  }, []);
  useRefresh(load);

  return (
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.top}>
            {menu && <MenuPhoto menu={menu} style={styles.photo} />}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={goBack}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            >
              <Ionicons name="arrow-back" size={24} color={colors.cinnamonPressed} />
            </Pressable>
          </View>

          {menu ? (
            <MealForm key={menu.id} menu={menu} sameDay={sameDay ?? [menu]} />
          ) : failed ? (
            <View>
              <Text style={styles.message}>
                We couldn&apos;t load this menu. Check your connection and try again.
              </Text>
              <Button label="Try again" variant="text" onPress={load} />
            </View>
          ) : menu === null ? (
            <Text style={styles.message}>
              Orders for this menu have closed. Go back to see what else is cooking.
            </Text>
          ) : (
            <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MealForm({ menu, sameDay }: { menu: OpenMenu; sameDay: OpenMenu[] }) {
  const cart = useCart();
  const isLunch = menu.kind === 'lunch';
  const [proteinId, setProteinId] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();

  // With only one protein, like the chicken in lamprais, there is nothing to choose.
  const onlyOne = menu.menu_proteins.length === 1;
  const protein = onlyOne
    ? menu.menu_proteins[0]
    : menu.menu_proteins.find((option) => option.id === proteinId);
  const inThisCart = cart.menu?.id === menu.id ? countMeals(cart.items) : 0;

  function add() {
    if (!protein) {
      setError('Choose one protein first.');
      return;
    }
    if (Date.parse(menu.deadline) <= Date.now()) {
      setError('Orders for this menu have closed.');
      return;
    }
    if (inThisCart + quantity > MAX_MEALS) {
      setError(
        `One order can have up to ${MAX_MEALS} meals, and your cart has ${inThisCart}. Please contact us for a larger order.`,
      );
      return;
    }
    setError(undefined);

    const save = () => {
      addToCart(menu, { protein, quantity, note: note.trim() });
      setProteinId(undefined);
      setQuantity(1);
      setNote('');
      router.push('/cart');
    };
    if (cart.menu && cart.menu.id !== menu.id) {
      const current = `${menuTitle(cart.menu.kind, cart.menu.delivery_date)}, ${menuDay(cart.menu.kind, cart.menu.delivery_date)}`;
      Alert.alert(
        'Start a new cart?',
        `Your cart has meals from ${current}. Each order is for one menu, so those meals will be removed.`,
        [
          { text: 'Keep my cart', style: 'cancel' },
          { text: 'Start new cart', style: 'destructive', onPress: save },
        ],
      );
    } else {
      save();
    }
  }

  return (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        {menuTitle(menu.kind, menu.delivery_date)}, {menuDay(menu.kind, menu.delivery_date)}
      </Text>
      {sameDay.length > 1 && (
        <>
          <Text style={styles.regionLabel}>Choose your region:</Text>
          <View accessibilityRole="radiogroup" style={styles.regions}>
            {sameDay.map(({ id, region }) => {
              const selected = id === menu.id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => router.setParams({ id })}
                  style={[styles.region, selected && styles.tagRegion]}
                >
                  <Text style={[styles.regionText, selected && styles.regionTextSelected]}>{region ?? ISLAND_WIDE}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      <View style={styles.tags}>
        {sameDay.length === 1 && <Text style={[styles.tag, styles.tagRegion]}>{menu.region ?? ISLAND_WIDE}</Text>}
        <Text style={[styles.tag, styles.tagDeadline]}>Order by {formatDeadline(menu.deadline)}</Text>
      </View>
      {menu.curries && (
        <View style={styles.dishes}>
          <Text style={styles.dishesTitle}>Rice with 3 curries and salad</Text>
          {[...menu.curries, menu.salad].map((dish, i) => (
            <View key={i} style={styles.dish}>
              <Ionicons
                name={i < 3 ? 'restaurant' : 'leaf'}
                size={18}
                color={i < 3 ? colors.cinnamon : colors.leaf}
              />
              <Text style={styles.dishName}>{dish}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={styles.price}>
        {protein ? formatPrice(mealPrice(menu, protein) * quantity) : fromPrice(menu)}
      </Text>

      {isLunch ? (
        <>
          <Text style={styles.label}>{onlyOne ? 'Comes with:' : 'Choose one protein:'}</Text>
          <ProteinPicker
            proteins={menu.menu_proteins}
            selectedId={protein?.id}
            onSelect={(next) => {
              setProteinId(next);
              setError(undefined);
            }}
          />
        </>
      ) : (
        <View style={styles.stepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="One less"
            accessibilityState={{ disabled: quantity <= 1 }}
            disabled={quantity <= 1}
            onPress={() => setQuantity(quantity - 1)}
            style={[styles.step, quantity <= 1 && styles.disabled]}
          >
            <Ionicons name="remove" size={24} color={colors.text} />
          </Pressable>
          <Text accessibilityLabel={`Quantity ${quantity}`} style={styles.quantity}>
            {quantity}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="One more"
            accessibilityState={{ disabled: quantity >= MAX_MEALS }}
            disabled={quantity >= MAX_MEALS}
            onPress={() => setQuantity(quantity + 1)}
            style={[styles.step, quantity >= MAX_MEALS && styles.disabled]}
          >
            <Ionicons name="add" size={24} color={colors.text} />
          </Pressable>
        </View>
      )}

      <View style={styles.note}>
        <TextField
          label="Note for the kitchen (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={MAX_NOTE}
          autoCapitalize="sentences"
        />
        {!!note.trim() && (
          <Text style={styles.hint}>Orders with a note wait for the kitchen to accept them.</Text>
        )}
      </View>
      {!!error && <FormError message={error} />}
      <View style={styles.action}>
        <Button label="Add to Cart" onPress={add} />
      </View>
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
    paddingTop: 12,
    paddingBottom: 32,
  },
  top: {
    minHeight: 64,
    marginBottom: 18,
  },
  photo: {
    width: '100%',
    height: 215,
    borderRadius: 18,
  },
  back: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
  loading: {
    marginTop: 40,
  },
  message: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 31,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 11,
  },
  tag: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderWidth: 1,
    borderRadius: 15,
    overflow: 'hidden',
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  regionLabel: {
    marginTop: 12,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  regions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  region: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    backgroundColor: colors.white,
  },
  regionText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  regionTextSelected: {
    color: colors.tagGreenText,
    fontFamily: fonts.bold,
  },
  tagRegion: {
    borderColor: colors.tagGreenBorder,
    backgroundColor: colors.tagGreen,
    color: colors.tagGreenText,
  },
  tagDeadline: {
    borderColor: colors.turmeric,
    backgroundColor: colors.turmeric,
    color: colors.brown,
  },
  dishes: {
    marginTop: 16,
    gap: 9,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.tagCreamBorder,
    borderRadius: 16,
    backgroundColor: colors.tagCream,
  },
  dishesTitle: {
    marginBottom: 2,
    color: colors.brown,
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  dish: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  dishName: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
  },
  price: {
    marginTop: 14,
    color: colors.brown,
    fontFamily: fonts.bold,
    fontSize: 24,
  },
  label: {
    marginTop: 18,
    marginBottom: 10,
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 17,
  },
  stepper: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'center',
    marginTop: 26,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  step: {
    width: 60,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.3,
  },
  quantity: {
    minWidth: 44,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
    textAlign: 'center',
  },
  note: {
    marginTop: 22,
    gap: 6,
  },
  hint: {
    marginHorizontal: 4,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  action: {
    marginTop: 18,
  },
});
