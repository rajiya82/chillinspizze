import { router } from 'expo-router';

import { MenuListCard } from '@/components/MenuCards';
import { EmptyMessage, Page } from '@/components/Page';
import { listOpenMenus } from '@/lib/menus';
import { useLoad } from '@/lib/useLoad';
import { useStillOpen } from '@/lib/useStillOpen';

export default function MenusScreen() {
  const source = useLoad(listOpenMenus);
  const menus = useStillOpen(source.data);

  return (
    <Page title="Menus" source={source}>
      {menus.map((menu) => (
        <MenuListCard
          key={menu.id}
          menu={menu}
          onPress={() => router.push({ pathname: '/meal', params: { id: menu.id } })}
        />
      ))}
      {menus.length === 0 && !source.error && (
        <EmptyMessage title="Nothing cooking yet" text="New menus will show here as soon as they are ready." />
      )}
    </Page>
  );
}
