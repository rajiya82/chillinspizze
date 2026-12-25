import { useUser } from '@clerk/expo';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { FeaturedMenu, UpcomingMenu } from '@/components/MenuCards';
import { createProfileIfMissing, listAddresses } from '@/lib/addresses';
import { useCart } from '@/lib/cart';
import { listOpenMenus, type OpenMenu } from '@/lib/menus';
import { groupByDay, menuForRegions, type Region } from '@/lib/menuRules';
import { countMeals } from '@/lib/orderRules';
import { useRefresh } from '@/lib/useRefresh';
import { useStillOpen } from '@/lib/useStillOpen';
import { colors, fonts } from '@/theme';

const openMeal = (menu: OpenMenu) => router.push({ pathname: '/meal', params: { id: menu.id } });

export default function HomeScreen() {
  const { user } = useUser();
  const { firstName, lastName } = user ?? {};
  const phone = user?.unsafeMetadata.phone;

  const mealsInCart = countMeals(useCart().items);
  const [menus, setMenus] = useState<OpenMenu[] | null>(null);
  const [regions, setRegions] = useState<Region[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    // Neither of these should stop the menus from showing.
    if (firstName && lastName && typeof phone === 'string') {
      createProfileIfMissing({ firstName, lastName, phone }).catch((error) =>
        console.warn('Could not save the profile', error),
      );
    }
    listAddresses().then(
      (addresses) => setRegions(addresses.map(({ region }) => region)),
      (error) => console.warn('Could not check addresses', error),
    );
    try {
      setMenus(await listOpenMenus());
      setFailed(false);
    } catch (error) {
      console.warn('Could not load menus', error);
      setFailed(true);
    }
  }, [firstName, lastName, phone]);
  useRefresh(load);

  async function pullToRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // One card for each day. It opens the menu for the customer's own region.
  const [next, ...upcoming] = groupByDay(useStillOpen(menus)).map((sameDay) => ({
    menus: sameDay,
    menu: menuForRegions(sameDay, regions ?? []),
  }));

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={pullToRefresh}
            colors={[colors.cinnamon]}
            tintColor={colors.cinnamon}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.greeting}>
            <Text accessibilityRole="header" style={styles.hello}>
              {firstName ? `Hi ${firstName},` : 'Hi,'}
            </Text>
            <Text style={styles.question}>what&apos;s cooking?</Text>
          </View>
          {mealsInCart > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Your cart, ${mealsInCart} ${mealsInCart === 1 ? 'meal' : 'meals'}`}
              onPress={() => router.push('/cart')}
              style={({ pressed }) => [styles.cart, pressed && styles.pressed]}
            >
              <Ionicons name="cart-outline" size={26} color={colors.brown} />
              <View style={styles.badge}>
                <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>
                  {mealsInCart}
                </Text>
              </View>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Your account" onPress={() => router.push('/profile')}>
            <Avatar name={user?.fullName ?? ''} photo={user?.hasImage ? user.imageUrl : undefined} />
          </Pressable>
        </View>

        {regions?.length === 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/addresses')}
            style={({ pressed }) => [styles.notice, pressed && styles.pressed]}
          >
            <Text style={styles.noticeText}>
              Add your home or work address so we know where to deliver.
            </Text>
          </Pressable>
        )}

        {failed && (
          <View style={styles.message}>
            <Text style={styles.messageText}>
              We couldn&apos;t load the {menus ? 'latest ' : ''}menus. Check your connection and try again.
            </Text>
            <Button label="Try again" variant="text" onPress={load} />
          </View>
        )}
        {!menus ? (
          !failed && <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
        ) : next ? (
          <>
            <FeaturedMenu {...next} onPress={() => openMeal(next.menu)} />
            {upcoming.length > 0 && (
              <View style={styles.upcoming}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>
                  Upcoming
                </Text>
                {upcoming.map((day) => (
                  <UpcomingMenu key={day.menus[0].id} {...day} onPress={() => openMeal(day.menu)} />
                ))}
              </View>
            )}
          </>
        ) : (
          !failed && (
            <View style={styles.message}>
              <Text style={styles.emptyTitle}>Nothing cooking yet</Text>
              <Text style={styles.messageText}>New menus will show here as soon as they are ready.</Text>
            </View>
          )
        )}
      </ScrollView>
    </SafeAreaView>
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
    paddingTop: 20,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 22,
  },
  greeting: {
    flex: 1,
    paddingLeft: 8,
  },
  hello: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 25,
  },
  question: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  cart: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 21,
    height: 21,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.cinnamon,
  },
  badgeText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  notice: {
    marginBottom: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.tagCreamBorder,
    borderRadius: 14,
    backgroundColor: colors.tagCream,
  },
  noticeText: {
    color: colors.brown,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 21,
  },
  pressed: {
    opacity: 0.7,
  },
  upcoming: {
    marginTop: 28,
    gap: 12,
  },
  sectionTitle: {
    marginLeft: 8,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  loading: {
    marginTop: 60,
  },
  message: {
    paddingVertical: 24,
    paddingHorizontal: 8,
    gap: 6,
  },
  emptyTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 19,
  },
  messageText: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
});
