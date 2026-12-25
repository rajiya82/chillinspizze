import type { CartItem } from '@/lib/cart';
import type { Area, MenuKind, Region } from '@/lib/menuRules';
import type { Order, OrderStatus } from '@/lib/orderView';
import { database, withTimeout } from '@/lib/supabase';

/** Runs one database function. */
async function call<T = void>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await withTimeout(database().rpc(name, args));
  if (error) throw error;
  return data as T;
}

// Customers

export type PlacedOrder = {
  number: number;
  /** An order with a note is pending until the kitchen accepts it. */
  status: 'pending' | 'accepted';
  total_cents: number;
};

type NewOrder = {
  menuId: string;
  addressId: string;
  items: CartItem[];
  totalCents: number;
  requestId: string;
};

export const placeOrder = (order: NewOrder) =>
  call<PlacedOrder>('place_order', {
    menu_id: order.menuId,
    address_id: order.addressId,
    meals: order.items.map(({ protein, quantity, note }) => ({
      protein_id: protein.id,
      quantity,
      note: note || null,
    })),
    expected_total_cents: order.totalCents,
    request_id: order.requestId,
  });

/** Free when the customer already pays for delivery of this menu to this address. */
export async function getDeliveryFee(menu: { id: string; delivery_fee_cents: number }, addressId: string) {
  const fee = await call<number | null>('delivery_fee', { menu_id: menu.id, address_id: addressId });
  return fee ?? menu.delivery_fee_cents;
}

export const listMyOrders = () => call<Order[]>('my_orders');
export const cancelOrder = (id: string) => call('cancel_order', { order_id: id });
export const reportPayment = (id: string) => call('report_payment', { order_id: id });

/** Removes the customer's details from the database. Their login is deleted separately. */
export const deleteMyData = () => call('delete_my_account');

export const savePushToken = (token: string) => call('save_push_token', { token });
export const removePushToken = (token: string) => call('remove_push_token', { token });

export type Notification = {
  id: number;
  title: string;
  body: string;
  created_at: string;
  read: boolean;
  menu_id: string | null;
  order_number: number | null;
};

export const listNotifications = () => call<Notification[]>('my_notifications');
export const markNotificationsRead = (upTo: number) =>
  call('mark_notifications_read', { up_to: upTo });

// Admins

export type Dashboard = {
  next: {
    id: string;
    kind: MenuKind;
    delivery_date: string;
    region: Region | null;
    meals: number;
  } | null;
  waiting: number;
  /** Payments to check in the bank, and refunds to send. */
  to_check: number;
  unpaid: number;
};

export type AdminMenu = {
  id: string;
  kind: MenuKind;
  delivery_date: string;
  region: Region | null;
  deadline: string;
  meal_limit: number | null;
  /** Every order ever placed on it, including rejected and cancelled ones. */
  orders: number;
  meals: number;
};

export type Customer = {
  user_id: string;
  name: string;
  phone: string;
  orders: number;
  total_cents: number;
  /** Set only when the customer is blocked. */
  blocked_reason: string | null;
};

export const getDashboard = () => call<Dashboard>('admin_dashboard');
export const listAdminMenus = () => call<AdminMenu[]>('admin_menus');

/** `paid` counts orders with a payment, including one still to check or to refund. */
export type ListedMenu = AdminMenu & { paid: number };

export type MenuFilters = {
  /** Active menus can still be ordered. */
  state: 'active' | 'closed' | null;
  menu_kind: MenuKind | null;
  area: Area | null;
  delivery_day: string | null;
};
/** The first `max_rows` menus that match, how many match, and the days to choose from. */
export const listMenus = (filters: MenuFilters & { max_rows: number }) =>
  call<{ total: number; days: string[]; menus: ListedMenu[] }>('admin_menu_list', filters);

export const deleteMenu = (id: string) => call('delete_menu', { menu_id: id });
export const listOpenOrders = () => call<Order[]>('admin_open_orders');

export type OrderFilters = {
  /** By delivery day. Upcoming includes today. */
  period: 'upcoming' | 'past' | null;
  delivery: OrderStatus | null;
  payment: 'unpaid' | 'check' | 'paid' | 'refund' | null;
  area: Region | null;
  search: string;
};

/** The first `max_rows` orders that match, and how many match in all. */
export const listOrders = (filters: OrderFilters & { max_rows: number }) =>
  call<{ total: number; orders: Order[] }>('admin_orders', filters);

export const listMenuOrders = (menuId: string) =>
  call<Order[]>('admin_menu_orders', { menu_id: menuId });
export const acceptOrder = (id: string) => call('decide_order', { order_id: id, accept: true });
export const rejectOrder = (id: string, reason: string) =>
  call('decide_order', { order_id: id, accept: false, reason });
export const setDeliveryStatus = (
  id: string,
  status: 'accepted' | 'out_for_delivery' | 'delivered',
) => call('set_delivery_status', { order_id: id, new_status: status });
export const sendOutMenu = (menuId: string) => call<number>('send_out_menu', { menu_id: menuId });
export const listPayments = () => call<Order[]>('admin_payments');
export const confirmPayment = (id: string, confirmed: boolean) =>
  call('confirm_payment', { order_id: id, confirmed });
/** The money never arrived. The customer sees the reason and can pay again. */
export const rejectPayment = (id: string, reason: string) => call('reject_payment', { order_id: id, reason });
export const listCustomers = () => call<Customer[]>('admin_customers');
export const listCustomerOrders = (id: string) =>
  call<Order[]>('admin_customer_orders', { customer_id: id });
export const setCustomerBlocked = (id: string, reason: string | null) =>
  call('set_customer_blocked', { customer_id: id, reason });
