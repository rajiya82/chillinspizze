import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Card, cardText, Tag } from '@/components/Card';
import { EmptyMessage, Page } from '@/components/Page';
import { formatPrice } from '@/lib/menuRules';
import { listCustomers } from '@/lib/orders';
import { matchesSearch } from '@/lib/orderView';
import { useLoad } from '@/lib/useLoad';
import { colors, fonts } from '@/theme';

export default function CustomersScreen() {
  const source = useLoad(listCustomers);
  const [search, setSearch] = useState('');
  const customers = source.data?.filter((customer) => matchesSearch(customer, search));

  return (
    <Page
      source={source}
      top={
        <View style={styles.search}>
          <Ionicons name="search" size={21} color={colors.textMuted} />
          <TextInput
            accessibilityLabel="Search by name or phone"
            placeholder="Search..."
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            returnKeyType="search"
            style={styles.input}
          />
        </View>
      }
    >
      {customers?.map((customer) => (
        <Card
          key={customer.user_id}
          onPress={() => router.push({ pathname: '/customer', params: { id: customer.user_id } })}
        >
          <View style={styles.row}>
            <Avatar name={customer.name} size={48} />
            <View style={styles.texts}>
              <Text style={cardText.title}>{customer.name}</Text>
              <Text style={cardText.muted}>{customer.orders === 1 ? '1 order' : `${customer.orders} orders`}</Text>
              <Text style={cardText.strong}>{formatPrice(customer.total_cents)}</Text>
              {customer.blocked_reason && <Tag label="Blocked" tone="red" />}
            </View>
            <Ionicons name="chevron-forward" size={21} color={colors.brown} />
          </View>
        </Card>
      ))}
      {customers?.length === 0 && !source.error && (
        <EmptyMessage
          title={source.data?.length ? 'No customers found' : 'No customers yet'}
          text={source.data?.length ? 'Try another name or phone number.' : 'Customers show here after they sign up.'}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.track,
  },
  input: {
    flex: 1,
    minHeight: 50,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
});
