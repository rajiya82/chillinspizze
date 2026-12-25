import { Tabs } from 'expo-router';

import { tab, tabScreenOptions } from '@/components/tabOptions';

export const unstable_settings = { anchor: 'today' };

export default function KitchenTabs() {
  return (
    <Tabs screenOptions={tabScreenOptions} backBehavior="initialRoute">
      <Tabs.Screen name="today" options={tab('Today', 'home-outline', 'home')} />
      <Tabs.Screen name="publish-menu" options={tab('Menus', 'restaurant-outline', 'restaurant')} />
      <Tabs.Screen name="approvals" options={tab('Orders', 'receipt-outline', 'receipt')} />
      <Tabs.Screen name="customers" options={tab('Customers', 'people-outline', 'people')} />
    </Tabs>
  );
}
