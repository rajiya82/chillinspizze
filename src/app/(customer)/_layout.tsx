import { Tabs } from 'expo-router';

import { tab, tabScreenOptions } from '@/components/tabOptions';
import { usePush } from '@/lib/usePush';

export const unstable_settings = { anchor: 'home' };

export default function CustomerTabs() {
  usePush();

  return (
    <Tabs screenOptions={tabScreenOptions} backBehavior="initialRoute">
      <Tabs.Screen name="home" options={tab('Home', 'home-outline', 'home')} />
      <Tabs.Screen name="menus" options={tab('Menus', 'restaurant-outline', 'restaurant')} />
      <Tabs.Screen name="orders" options={tab('Orders', 'receipt-outline', 'receipt')} />
      <Tabs.Screen name="profile" options={tab('Profile', 'person-outline', 'person')} />
    </Tabs>
  );
}
