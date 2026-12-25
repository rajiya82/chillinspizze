import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Card, cardText } from '@/components/Card';
import { useMenuOrders } from '@/components/MenuPicker';
import { EmptyMessage, Page } from '@/components/Page';
import { cookingList, orderNumber } from '@/lib/orderView';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/today'));
const meals = (count: number) => (count === 1 ? '1 meal' : `${count} meals`);

export default function CookingListScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { source, picker } = useMenuOrders(id);
  const { proteins, total, waiting, notes } = cookingList(source.data?.orders ?? []);

  return (
    <Page title="Cooking List" onBack={goBack} source={source}>
      {!source.data?.menu ? (
        !source.error && <EmptyMessage title="No menus yet" text="Publish a menu to start taking orders." />
      ) : (
        <>
          {picker}
          {source.data.dishes?.kind === 'lunch' && (
            <Card>
              <Text style={cardText.title}>{total > 0 ? `Dishes for ${meals(total)}` : 'Dishes'}</Text>
              {['Rice', ...(source.data.dishes.curries ?? []), source.data.dishes.salad].map((dish, i) => (
                <Text key={i} style={cardText.strong}>
                  • {dish}
                </Text>
              ))}
              <Text style={cardText.muted}>
                Proteins offered: {source.data.dishes.menu_proteins.map(({ name }) => name).join(', ')}
              </Text>
            </Card>
          )}
          {total > 0 ? (
            <>
              <View style={styles.proteins}>
                {proteins.map(({ name, count }) => (
                  <View key={name} accessible accessibilityLabel={`${name}: ${count}`} style={styles.protein}>
                    <Text style={styles.name}>{name}</Text>
                    <Text style={styles.count}>{count}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.total}>Total: {meals(total)}</Text>
            </>
          ) : (
            <EmptyMessage title="Nothing to cook yet" text="Accepted orders for this menu show here." />
          )}
          {waiting > 0 && (
            <Text style={[cardText.body, styles.waiting]}>
              {meals(waiting)} more {waiting === 1 ? 'is' : 'are'} waiting for approval.
            </Text>
          )}
          {notes.length > 0 && (
            <>
              <Text accessibilityRole="header" style={cardText.heading}>
                Notes
              </Text>
              {notes.map((item, i) => (
                <Card key={i}>
                  <Text style={cardText.title}>{item.note}</Text>
                  <Text style={cardText.muted}>
                    {item.meal} • #{orderNumber(item.number)}
                  </Text>
                </Card>
              ))}
            </>
          )}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  proteins: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    rowGap: 16,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  protein: {
    minWidth: 90,
    alignItems: 'center',
  },
  name: {
    color: colors.brown,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  count: {
    color: colors.brown,
    fontFamily: fonts.bold,
    fontSize: 42,
  },
  total: {
    paddingVertical: 8,
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 19,
    textAlign: 'center',
  },
  waiting: {
    textAlign: 'center',
  },
});
