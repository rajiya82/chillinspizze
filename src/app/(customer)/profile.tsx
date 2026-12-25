import { useClerk, useUser } from '@clerk/expo';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Page } from '@/components/Page';
import { confirmSignOut } from '@/lib/confirmSignOut';
import { listNotifications } from '@/lib/orders';
import { formatPhone } from '@/lib/orderView';
import { useLoad } from '@/lib/useLoad';
import { openWhatsApp } from '@/lib/whatsapp';
import { colors, fonts } from '@/theme';

export default function ProfileScreen() {
  const { signOut } = useClerk();
  const { user } = useUser();
  // Only for the badge, so a failure here is not shown.
  const { data: notifications } = useLoad(listNotifications);
  const unread = notifications?.filter(({ read }) => !read).length ?? 0;
  const name = user?.fullName ?? '';
  const phone = user?.unsafeMetadata.phone;

  return (
    <Page>
      <View style={styles.person}>
        <Avatar name={name} photo={user?.hasImage ? user.imageUrl : undefined} size={84} />
        <Text accessibilityRole="header" style={styles.name}>
          {name}
        </Text>
        {typeof phone === 'string' && <Text style={styles.detail}>{formatPhone(phone)}</Text>}
        <Text style={styles.detail}>{user?.primaryEmailAddress?.emailAddress}</Text>
      </View>

      <View style={styles.links}>
        <Row icon="home" label="My Addresses" onPress={() => router.push('/addresses')} />
        <Row
          icon="map"
          label="Check my region"
          onPress={() => router.push({ pathname: '/regions', params: { canAdd: 'yes' } })}
        />
        <Row
          icon="notifications"
          label="Notifications"
          badge={unread}
          onPress={() => router.push('/notifications')}
        />
        <Row icon="logo-whatsapp" label="Contact us on WhatsApp" onPress={openWhatsApp} />
        <Row icon="lock-closed" label="Privacy Policy" onPress={() => router.push('/privacy')} />
      </View>
      <Row icon="log-out-outline" label="Log out" danger onPress={() => confirmSignOut(signOut)} />
      <Row icon="trash-outline" label="Delete account" danger onPress={() => router.push('/delete-account')} />
    </Page>
  );
}

type RowProps = {
  icon: IoniconsIconName;
  label: string;
  badge?: number;
  danger?: boolean;
  onPress: () => void;
};

function Row({ icon, label, badge = 0, danger = false, onPress }: RowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={24} color={danger ? colors.red : colors.cinnamon} />
      <Text style={[styles.label, danger && styles.danger]}>{label}</Text>
      {badge > 0 && (
        <Text style={styles.badge} maxFontSizeMultiplier={1.2}>
          {badge}
        </Text>
      )}
      {!danger && <Ionicons name="chevron-forward" size={20} color={colors.text} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  person: {
    alignItems: 'center',
    gap: 3,
    paddingTop: 20,
    paddingBottom: 14,
  },
  name: {
    marginTop: 10,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 23,
  },
  detail: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  links: {
    paddingVertical: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 10,
  },
  pressed: {
    opacity: 0.6,
  },
  label: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  danger: {
    color: colors.red,
  },
  badge: {
    minWidth: 24,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.cinnamon,
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 13,
    textAlign: 'center',
  },
});
