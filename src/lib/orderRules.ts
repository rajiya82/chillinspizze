// Prices and checks for the cart. The database repeats every one of these when
// an order is placed, so they are here to help the customer, not for safety.
import { formatPrice, type Region } from './menuRules.ts';

export const MAX_MEALS = 20;
export const MAX_NOTE = 200;

type Priced = { price_cents: number };
type Item = { protein: Priced; quantity: number };

export const mealPrice = (menu: Priced, protein: Priced) => menu.price_cents + protein.price_cents;

/** "S$15.00", or "From S$9.00" when the protein or the region changes the price. */
export function fromPrice(...menus: (Priced & { menu_proteins: Priced[] })[]): string {
  const prices = menus.flatMap((menu) => menu.menu_proteins.map((protein) => mealPrice(menu, protein)));
  const lowest = Math.min(...prices);
  return `${Math.max(...prices) > lowest ? 'From ' : ''}${formatPrice(lowest)}`;
}

export const countMeals = (items: { quantity: number }[]) =>
  items.reduce((total, item) => total + item.quantity, 0);

export function cartTotals(menu: Priced, items: Item[], delivery: number) {
  const meals = items.reduce((total, item) => total + mealPrice(menu, item.protein) * item.quantity, 0);
  return { meals, delivery, total: meals + delivery };
}

/** Why this address can't take this menu, or null when it can. A menu without a region goes anywhere. */
export function addressProblem(
  menu: { region: Region | null },
  menuName: string,
  address: { region: Region },
): string | null {
  if (!menu.region || menu.region === address.region) return null;
  return `${menuName} is for the ${menu.region} region only, and this address is in ${address.region}. Choose or add an address in ${menu.region}.`;
}
