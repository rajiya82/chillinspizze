// How orders are shown and counted. No app imports, so the tests can run it directly.
import type { AddressKind } from './addresses.ts';
import { formatDate, formatDeadline, menuDay, menuTitle, type MenuKind, type Region } from './menuRules.ts';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'out_for_delivery'
  | 'delivered';
export type PaymentStatus = 'unpaid' | 'customer_paid' | 'confirmed';

export type OrderMeal = { protein: string; quantity: number; unit_price_cents: number; note: string | null };

export type Order = {
  id: string;
  number: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  /** Why an admin rejected the last payment. Cleared when the customer pays again. */
  payment_reason?: string | null;
  /** When the customer said they paid. */
  payment_reported_at?: string | null;
  address_kind: AddressKind;
  street: string;
  unit: string | null;
  postal_code: string;
  region: Region | null;
  meals_cents: number;
  delivery_fee_cents: number;
  total_cents: number;
  reason: string | null;
  created_at: string;
  accepted_at: string | null;
  out_for_delivery_at: string | null;
  delivered_at: string | null;
  menu: {
    id: string;
    kind: MenuKind;
    delivery_date: string;
    region: Region | null;
    deadline: string;
    photo_path?: string | null;
  };
  /** The phone is null once the customer has deleted their account. */
  customer: { user_id: string; name: string; phone: string | null };
  meals: OrderMeal[];
};

export type Tone = 'green' | 'yellow' | 'red' | 'grey';

export const STATUS_TAG: Record<OrderStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'yellow' },
  accepted: { label: 'Confirmed', tone: 'green' },
  out_for_delivery: { label: 'Out for delivery', tone: 'yellow' },
  delivered: { label: 'Delivered', tone: 'green' },
  rejected: { label: 'Not accepted', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};

export const PAYMENT_TAG: Record<PaymentStatus, { label: string; tone: Tone }> = {
  unpaid: { label: 'Unpaid', tone: 'red' },
  customer_paid: { label: 'Pending', tone: 'yellow' },
  confirmed: { label: 'Paid', tone: 'green' },
};

/** The payment tag shown beside an order's own status. */
export function paymentTag(order: Pick<Order, 'payment_status' | 'payment_reason'>): { label: string; tone: Tone } {
  if (order.payment_status === 'customer_paid') return { label: 'Payment pending', tone: 'yellow' };
  if (order.payment_status === 'unpaid' && order.payment_reason) return { label: 'Payment not received', tone: 'red' };
  return PAYMENT_TAG[order.payment_status];
}

/** Accepted, and not yet rejected or cancelled. */
export const isLive = ({ status }: Pick<Order, 'status'>) =>
  status === 'accepted' || status === 'out_for_delivery' || status === 'delivered';

export const orderNumber = (number: number) => `OMM${number}`;

/** "Sun, 8:15 PM" */
export const formatMoment = (iso: string) => formatDeadline(iso).replace(' ', ', ');

/** "2 × Lunch w. Chicken" */
export function mealName(kind: MenuKind, { protein, quantity }: Pick<OrderMeal, 'protein' | 'quantity'>) {
  const name = kind === 'lunch' ? `Lunch w. ${protein}` : 'Lamprais';
  return quantity > 1 ? `${quantity} × ${name}` : name;
}

export const mealSummary = (order: Pick<Order, 'menu' | 'meals'>) =>
  order.meals.map((meal) => mealName(order.menu.kind, meal)).join(', ');

export const addressLine = ({ street, unit, postal_code }: Pick<Order, 'street' | 'unit' | 'postal_code'>) =>
  `${street}${unit ? `, ${unit}` : ''}, S(${postal_code})`.replace(', S()', '');

/** "Mon, 1 Mar • Central" */
export const menuLabel = (menu: { delivery_date: string; region: Region | null }) =>
  `${formatDate(menu.delivery_date)} • ${menu.region ?? 'Island-wide'}`;

/** Still to come, or on its way. A finished or missed day moves to Past. */
export const isUpcoming = (order: Order, today: string) =>
  ['pending', 'accepted', 'out_for_delivery'].includes(order.status) && order.menu.delivery_date >= today;

/** Matches the rules in cancel_order. */
export const canCancel = (order: Order, now: number) =>
  (order.status === 'pending' || order.status === 'accepted') &&
  order.payment_status === 'unpaid' &&
  Date.parse(order.menu.deadline) > now;

export type PaymentView = 'check' | 'unpaid' | 'paid';

/** Where an order belongs on the admin's Payments screen. Refunds are checked too. */
export function paymentView(order: Pick<Order, 'status' | 'payment_status'>): PaymentView {
  if (order.payment_status === 'customer_paid' || !isLive(order)) return 'check';
  return order.payment_status === 'confirmed' ? 'paid' : 'unpaid';
}

export function timeline(order: Order): { label: string; at: string | null; done: boolean }[] {
  const steps = [
    { label: 'Placed', at: order.created_at },
    { label: 'Accepted', at: order.accepted_at },
  ];
  // A rejected or cancelled order stops where it got to.
  if (order.status === 'rejected' || order.status === 'cancelled') {
    return steps.filter(({ at }) => at).map((step) => ({ ...step, done: true }));
  }
  return [
    ...steps,
    { label: 'Out for delivery', at: order.out_for_delivery_at },
    { label: 'Delivered', at: order.delivered_at },
  ].map((step) => ({ ...step, done: !!step.at }));
}

/** What to cook. Meals still waiting for a decision are counted apart. */
export function cookingList(orders: Order[]) {
  const counts = new Map<string, { name: string; count: number }>();
  const notes: { number: number; meal: string; note: string }[] = [];
  let total = 0;
  let waiting = 0;
  for (const order of orders) {
    for (const meal of order.meals) {
      if (order.status === 'pending') waiting += meal.quantity;
      if (!isLive(order)) continue;
      total += meal.quantity;
      const key = meal.protein.toLowerCase();
      const entry = counts.get(key) ?? { name: meal.protein, count: 0 };
      entry.count += meal.quantity;
      counts.set(key, entry);
      if (meal.note) {
        notes.push({ number: order.number, meal: mealName(order.menu.kind, meal), note: meal.note });
      }
    }
  }
  return { proteins: [...counts.values()].sort((a, b) => b.count - a.count), total, waiting, notes };
}

/** Plain text for the riders' WhatsApp: only what they need to deliver. */
export function riderList(
  menu: { kind: MenuKind; delivery_date: string; region: Region | null },
  orders: Order[],
): string {
  const stops = orders
    .filter(({ status }) => status === 'accepted' || status === 'out_for_delivery')
    .map((order, i) =>
      [
        `${i + 1}. ${order.customer.name}, ${formatPhone(order.customer.phone)}`,
        addressLine(order),
        `#${orderNumber(order.number)}: ${mealSummary(order)}`,
      ].join('\n'),
    );
  const title = `${menuTitle(menu.kind, menu.delivery_date)}, ${menuDay(menu.kind, menu.delivery_date)} (${menu.region ?? 'Island-wide'})`;
  return [title, ...stops].join('\n\n');
}

/** "+65 9123 4567" */
export const formatPhone = (phone: string | null) =>
  phone?.replace(/^(\+65)(\d{4})(\d{4})$/, '$1 $2 $3') ?? 'No phone number';

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('')
    .toUpperCase();

/** Finds a customer by any part of the name or phone number. */
export function matchesSearch(customer: { name: string; phone: string }, search: string): boolean {
  const text = search.trim().toLowerCase();
  if (!text) return true;
  const digits = text.replace(/[\s+-]/g, '');
  return (
    customer.name.toLowerCase().includes(text) ||
    (/^\d+$/.test(digits) && customer.phone.includes(digits))
  );
}
