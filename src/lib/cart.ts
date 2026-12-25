import { useSyncExternalStore } from 'react';

import type { MenuProtein, OpenMenu } from '@/lib/menus';
import { newId } from '@/lib/newId';

export type CartItem = {
  key: number;
  protein: MenuProtein;
  quantity: number;
  note: string;
};

type Cart = {
  /** Every meal in a cart is from this one menu. */
  menu: OpenMenu | null;
  items: CartItem[];
  /** Sent with the order. Trying again keeps it, so the order is only placed once. */
  requestId: string;
};

const emptyCart = (): Cart => ({ menu: null, items: [], requestId: newId() });

let cart = emptyCart();
let nextKey = 1;
const listeners = new Set<() => void>();

function change(next: Cart) {
  cart = next;
  listeners.forEach((listener) => listener());
}

export const clearCart = () => change(emptyCart());

/** Adds to the cart. A meal from another menu starts a new cart. */
export function addToCart(menu: OpenMenu, item: Omit<CartItem, 'key'>) {
  const items = cart.menu?.id === menu.id ? cart.items : [];
  change({ menu, items: [...items, { ...item, key: nextKey++ }], requestId: newId() });
}

export function removeFromCart(key: number) {
  const items = cart.items.filter((item) => item.key !== key);
  change(items.length ? { ...cart, items, requestId: newId() } : emptyCart());
}

/** Choosing another address makes it a different order. */
export const startNewRequest = () => change({ ...cart, requestId: newId() });

export function useCart(): Cart {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => cart,
  );
}
