import { useCallback, useState } from 'react';

import { SelectField } from '@/components/SelectField';
import { singaporeToday } from '@/lib/menuRules';
import { getFullMenu } from '@/lib/menus';
import { listAdminMenus, listMenuOrders, type AdminMenu } from '@/lib/orders';
import { menuLabel } from '@/lib/orderView';
import { useLoad } from '@/lib/useLoad';

type PickedMenu = Pick<AdminMenu, 'id' | 'kind' | 'delivery_date' | 'region'>;

const label = (menu: PickedMenu) => `${menuLabel(menu)}${menu.kind === 'lamprais' ? ' lamprais' : ''}`;

/** The dishes and orders of one menu: the chosen one, however old, or the next delivery. */
export function useMenuOrders(firstId?: string) {
  const [chosenId, setChosenId] = useState(firstId);
  const load = useCallback(async () => {
    const [recent, chosen] = await Promise.all([listAdminMenus(), chosenId ? getFullMenu(chosenId) : null]);
    // The list only goes back 14 days.
    const menus: PickedMenu[] = chosen && !recent.some(({ id }) => id === chosen.id) ? [chosen, ...recent] : recent;
    const today = singaporeToday(Date.now());
    const menu =
      menus.find(({ id }) => id === chosenId) ??
      menus.find(({ delivery_date }) => delivery_date >= today) ??
      menus.at(-1);
    if (!menu) return { menus, orders: [] };
    const [orders, dishes] = await Promise.all([
      listMenuOrders(menu.id),
      menu.id === chosen?.id ? chosen : getFullMenu(menu.id),
    ]);
    return { menus, menu, orders, dishes };
  }, [chosenId]);
  const source = useLoad(load, 60_000);

  const { menus, menu } = source.data ?? {};
  const picker = menus && menu && (
    <SelectField
      label="Menu"
      display={label(menu)}
      value={menu.id}
      options={menus.map((option) => ({ value: option.id, label: label(option) }))}
      onChange={setChosenId}
    />
  );
  return { source, picker };
}
