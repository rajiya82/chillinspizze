import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card, cardText } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { PushCard } from '@/components/PushCard';
import { listNotifications, markNotificationsRead, type Notification } from '@/lib/orders';
import { formatMoment } from '@/lib/orderView';
import { useLoad } from '@/lib/useLoad';
import { colors } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

function open({ order_number, menu_id }: Notification) {
  if (order_number) router.push({ pathname: '/order', params: { number: order_number } });
  else if (menu_id) router.push({ pathname: '/meal', params: { id: menu_id } });
}

export default function NotificationsScreen() {
  const source = useLoad(listNotifications);
  const newest = source.data?.[0];

  // The dots stay for this visit, so the customer can see what was new.
  useEffect(() => {
    if (!newest || newest.read) return;
    markNotificationsRead(newest.id).catch((error) => console.warn('Could not mark as read', error));
  }, [newest]);

  return (
    <Page title="Notifications" onBack={goBack} source={source}>
      <PushCard />
      {source.data?.map((item) => (
        // Nothing to open once the menu and order are deleted.
        <Card key={item.id} onPress={item.order_number || item.menu_id ? () => open(item) : undefined}>
          <View style={styles.row}>
            <Text style={[cardText.title, styles.title]}>{item.title}</Text>
            {!item.read && <View accessibilityLabel="New" style={styles.dot} />}
          </View>
          <Text style={cardText.body}>{item.body}</Text>
          <Text style={cardText.muted}>{formatMoment(item.created_at)}</Text>
        </Card>
      ))}
      {source.data?.length === 0 && !source.error && (
        <EmptyMessage title="No notifications yet" text="We'll tell you here about new menus and your orders." />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flex: 1,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.cinnamon,
  },
});
