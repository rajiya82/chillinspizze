import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, cardText, Tag } from '@/components/Card';
import { MenuPhoto } from '@/components/Photos';
import { EmptyMessage, Page } from '@/components/Page';
import { formatDate, formatPrice, singaporeToday } from '@/lib/menuRules';
import { listMyOrders } from '@/lib/orders';
import { isLive, isUpcoming, mealSummary, paymentTag, STATUS_TAG } from '@/lib/orderView';
import { useLoad } from '@/lib/useLoad';
import { colors, fonts } from '@/theme';

const TABS = ['Upcoming', 'Past'] as const;

export default function OrdersScreen() {
  const source = useLoad(listMyOrders, 60_000);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Upcoming');

  const today = singaporeToday(source.now);
  const orders = source.data
    ?.filter((order) => isUpcoming(order, today) === (tab === 'Upcoming'))
    .sort((a, b) => {
      const days = a.menu.delivery_date.localeCompare(b.menu.delivery_date);
      // The next delivery first, or the latest one in Past.
      return tab === 'Upcoming' ? days || a.number - b.number : -days || b.number - a.number;
    });

  return (
    <Page
      source={source}
      top={
        <View accessibilityRole="tablist" style={styles.tabs}>
          {TABS.map((name) => (
            <Pressable
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected: name === tab }}
              onPress={() => setTab(name)}
              style={[styles.tab, name === tab && styles.tabSelected]}
            >
              <Text style={[styles.tabText, name === tab && styles.tabTextSelected]}>{name}</Text>
            </Pressable>
          ))}
        </View>
      }
    >
      {orders?.map((order) => {
        const status = STATUS_TAG[order.status];
        return (
          <Card
            key={order.id}
            onPress={() => router.push({ pathname: '/order', params: { number: order.number } })}
          >
            <View style={styles.row}>
              <MenuPhoto menu={order.menu} style={styles.photo} />
              <View style={styles.texts}>
                <Text style={cardText.title}>{formatDate(order.menu.delivery_date)}</Text>
                <Text style={cardText.body} numberOfLines={2}>
                  {mealSummary(order)}
                </Text>
                <Text style={cardText.strong}>{formatPrice(order.total_cents)}</Text>
                <View style={styles.tags}>
                  <Tag label={status.label} tone={status.tone} />
                  {isLive(order) && <Tag {...paymentTag(order)} />}
                </View>
              </View>
            </View>
          </Card>
        );
      })}
      {orders?.length === 0 && !source.error && (
        <EmptyMessage
          title={tab === 'Upcoming' ? 'No upcoming orders' : 'No past orders'}
          text={tab === 'Upcoming' ? 'Pick a menu to place your first order.' : undefined}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
  },
  tab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: colors.border,
  },
  tabSelected: {
    borderBottomColor: colors.cinnamon,
  },
  tabText: {
    color: colors.brown,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  tabTextSelected: {
    color: colors.text,
    fontFamily: fonts.bold,
  },
  row: {
    flexDirection: 'row',
    gap: 15,
  },
  photo: {
    width: 62,
    height: 62,
    borderRadius: 16,
  },
  texts: {
    flex: 1,
    gap: 3,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 7,
  },
});
