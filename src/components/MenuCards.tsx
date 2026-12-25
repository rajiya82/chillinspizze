import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Tag } from '@/components/Card';
import { MenuPhoto } from '@/components/Photos';
import { areaNames, formatDate, formatDeadline, menuDay, menuTitle } from '@/lib/menuRules';
import type { OpenMenu } from '@/lib/menus';
import { fromPrice } from '@/lib/orderRules';
import { colors, fonts } from '@/theme';

type Props = { menu: OpenMenu; onPress: () => void };

/** Every menu of one day, on one card. `menu` is the one that opens. */
type DayProps = Props & { menus: OpenMenu[] };

/** The next day with a menu, as a large photo with its order deadline. */
export function FeaturedMenu({ menu, menus, onPress }: DayProps) {
  // Regions can close at different times. The first one is right for all of them.
  const [deadline] = menus.map((each) => each.deadline).sort((a, b) => Date.parse(a) - Date.parse(b));
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
      >
        <MenuPhoto menu={menu} style={styles.heroPhoto} />
        <View style={styles.heroTexts}>
          <Text style={styles.heroTitle}>{menuTitle(menu.kind, menu.delivery_date)}</Text>
          <Text style={styles.heroDate}>
            {menuDay(menu.kind, menu.delivery_date)} • {areaNames(menus).join(', ')}
          </Text>
          <View style={styles.deadline}>
            <Text style={styles.deadlineText}>Order by {formatDeadline(deadline)}</Text>
          </View>
        </View>
      </Pressable>
      <Text style={styles.price}>{fromPrice(...menus)}</Text>
    </View>
  );
}

/** One row of the Upcoming list. */
export function UpcomingMenu({ menu, menus, onPress }: DayProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <MenuPhoto menu={menu} style={styles.thumbnail} />
      <View style={styles.rowTexts}>
        <Text style={styles.rowTitle}>{menuTitle(menu.kind, menu.delivery_date)}</Text>
        <Text style={styles.rowDate}>{formatDate(menu.delivery_date).replace(',', '')}</Text>
        <View style={styles.tags}>
          {areaNames(menus).map((name) => (
            <Tag key={name} label={name} tone="green" />
          ))}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={22} color={colors.cinnamonPressed} />
    </Pressable>
  );
}

/** A full card for the Menus tab. */
export function MenuListCard({ menu, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <MenuPhoto menu={menu} style={styles.listPhoto} />
      <View style={styles.listTexts}>
        <Text style={styles.rowTitle}>
          {menuTitle(menu.kind, menu.delivery_date)},{' '}
          {/* Keeps the date on one line. */}
          {menuDay(menu.kind, menu.delivery_date).replaceAll(' ', '\u00a0')}
        </Text>
        <View style={styles.tags}>
          <Tag label={menu.region ?? 'Island-wide'} tone="green" />
          <Tag label={`Order by ${formatDeadline(menu.deadline)}`} tone="yellow" />
        </View>
        <Text style={styles.listPrice}>{fromPrice(menu)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={colors.cinnamonPressed} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.8,
  },
  hero: {
    minHeight: 250,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.brown,
  },
  heroPhoto: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  heroTexts: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'flex-start',
    padding: 18,
    experimental_backgroundImage:
      'linear-gradient(to bottom, rgba(31, 21, 18, 0) 15%, rgba(31, 21, 18, 0.65) 55%, rgba(31, 21, 18, 0.85) 100%)',
  },
  heroTitle: {
    color: colors.white,
    fontFamily: fonts.semiBold,
    fontSize: 24,
  },
  heroDate: {
    marginTop: 3,
    color: colors.white,
    fontFamily: fonts.medium,
    fontSize: 18,
  },
  deadline: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.turmeric,
  },
  deadlineText: {
    color: colors.brown,
    fontFamily: fonts.semiBold,
    fontSize: 17,
  },
  price: {
    marginTop: 16,
    marginLeft: 8,
    color: colors.brown,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  listPhoto: {
    width: 96,
    height: 116,
    borderRadius: 14,
  },
  listTexts: {
    flex: 1,
    gap: 8,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  listPrice: {
    color: colors.brown,
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  thumbnail: {
    width: 66,
    height: 66,
    borderRadius: 16,
  },
  rowTexts: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 17,
  },
  rowDate: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
});
