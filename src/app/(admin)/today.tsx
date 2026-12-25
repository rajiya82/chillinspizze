import { useClerk } from '@clerk/expo';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Page } from '@/components/Page';
import { confirmSignOut } from '@/lib/confirmSignOut';
import { formatDate } from '@/lib/menuRules';
import { getDashboard } from '@/lib/orders';
import { useLoad } from '@/lib/useLoad';
import { colors, fonts } from '@/theme';

export default function TodayScreen() {
  const { signOut } = useClerk();
  const source = useLoad(getDashboard, 60_000);
  const { next, waiting = 0, to_check: toCheck = 0, unpaid = 0 } = source.data ?? {};

  return (
    <Page
      source={source}
      top={
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Kitchen Dashboard
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            onPress={() => confirmSignOut(signOut)}
            style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
          >
            <Ionicons name="log-out-outline" size={26} color={colors.cinnamonPressed} />
          </Pressable>
        </View>
      }
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(next ? { pathname: '/cooking-list', params: { id: next.id } } : '/publish-menu')}
        style={({ pressed }) => [styles.next, pressed && styles.pressed]}
      >
        <Text style={styles.nextLabel}>Next Delivery</Text>
        {next ? (
          <>
            <Text style={styles.nextTitle}>
              {`${formatDate(next.delivery_date).slice(0, 3)} ${next.kind === 'lunch' ? 'Lunch' : 'Lamprais'}, ${next.region ?? 'Island-wide'}`}
            </Text>
            <Text style={styles.nextLabel}>{formatDate(next.delivery_date)}</Text>
            <Text style={styles.nextTitle}>{next.meals === 1 ? '1 meal' : `${next.meals} meals`}</Text>
          </>
        ) : (
          <Text style={styles.nextTitle}>No menu yet. Tap to publish one.</Text>
        )}
      </Pressable>

      <View style={styles.row}>
        <Count value={waiting} label="Waiting" onPress={() => router.push('/approvals')} />
        <Count value={toCheck} label="To check" onPress={() => router.push('/payments')} />
        <Count
          value={unpaid}
          label="Unpaid"
          onPress={() => router.push({ pathname: '/payments', params: { view: 'unpaid' } })}
        />
      </View>
      <View style={styles.row}>
        <Shortcut
          icon="restaurant-outline"
          label="Cooking List"
          onPress={() => router.push({ pathname: '/cooking-list', params: next ? { id: next.id } : {} })}
        />
        <Shortcut
          icon="bicycle-outline"
          label="Delivery List"
          onPress={() => router.push({ pathname: '/delivery-list', params: next ? { id: next.id } : {} })}
        />
      </View>
      <View style={styles.row}>
        <Shortcut icon="receipt-outline" label="All Orders" onPress={() => router.push('/all-orders')} />
      </View>
    </Page>
  );
}

function Count({ value, label, onPress }: { value: number; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.count, pressed && styles.pressed]}
    >
      <Text style={styles.countValue}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </Pressable>
  );
}

function Shortcut({ icon, label, onPress }: { icon: IoniconsIconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={24} color={colors.cinnamon} />
      <Text style={styles.shortcutText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    marginLeft: 8,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 23,
  },
  signOut: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  next: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 24,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.highlightBorder,
    borderRadius: 18,
    backgroundColor: colors.highlight,
  },
  nextLabel: {
    color: colors.brown,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  nextTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 21,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: 14,
  },
  count: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.track,
  },
  countValue: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 32,
  },
  countLabel: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 16,
  },
  shortcut: {
    flex: 1,
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  shortcutText: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
});
