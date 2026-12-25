// Dates and prices for menus. Dates are plain YYYY-MM-DD text in Singapore time,
// so the phone's own time zone never shifts a delivery day.

import { REGIONS, type Region } from './regions.ts';

export type { Region };
export type MenuKind = 'lunch' | 'lamprais';

/** What the admin picks for a menu without a region, which any address can order. */
export const ISLAND_WIDE = 'Island-wide';
export type Area = Region | typeof ISLAND_WIDE;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 24 * 60 * 60 * 1000;
const SINGAPORE_OFFSET_MS = 8 * 60 * 60 * 1000;

const DELIVERY_DAYS: Record<MenuKind, number[]> = { lunch: [1, 2, 3, 4, 5], lamprais: [6, 0] };

/** When orders can close, counted back from the delivery day. The latest is last. */
export const DEADLINES = [
  { daysBefore: 2, hour: 20 },
  { daysBefore: 1, hour: 12 },
  { daysBefore: 1, hour: 15 },
  { daysBefore: 1, hour: 18 },
  { daysBefore: 1, hour: 20 },
  { daysBefore: 1, hour: 22 },
] as const;
export const DEFAULT_DEADLINE = 4;

const weekday = (date: string) => new Date(date).getUTCDay();

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export const singaporeToday = (now: number) =>
  new Date(now + SINGAPORE_OFFSET_MS).toISOString().slice(0, 10);

/** "Mon, 1 Mar" */
export function formatDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${DAYS[weekday(date)]}, ${day} ${MONTHS[month - 1]}`;
}

/** "Sun 8:00 PM", from the exact time saved in the database. */
export function formatDeadline(iso: string): string {
  const time = new Date(Date.parse(iso) + SINGAPORE_OFFSET_MS);
  const hour = time.getUTCHours();
  const minutes = String(time.getUTCMinutes()).padStart(2, '0');
  return `${DAYS[time.getUTCDay()]} ${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** The picker for a filter calls "no filter" All. */
export const orNull = <Value extends string>(value: Value | 'all') => (value === 'all' ? null : (value as Value));

const LUNCH_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
};

/** "Monday Lunch" or "Weekend Lamprais" */
export const menuTitle = (kind: MenuKind, date: string) =>
  kind === 'lunch' ? `${LUNCH_NAMES[weekday(date)]} Lunch` : 'Weekend Lamprais';

/** "1 Mar" for lunch, whose name already says the day, or "Sat 27 Feb" for lamprais. */
export function menuDay(kind: MenuKind, date: string): string {
  const day = formatDate(date).replace(',', '');
  return kind === 'lunch' ? day.slice(4) : day;
}

export function deadlineFor(date: string, index: number) {
  const { daysBefore, hour } = DEADLINES[index];
  const day = addDays(date, -daysBefore);
  const iso = `${day}T${String(hour).padStart(2, '0')}:00:00+08:00`;
  return { iso, label: `${formatDate(day)}, ${hour % 12 || 12}:00 PM` };
}

export const isDeadlineOpen = (date: string, index: number, now: number) =>
  Date.parse(deadlineFor(date, index).iso) > now;

/** The chosen deadline, or the latest one if the chosen one has already passed. */
export const openDeadline = (date: string, index: number, now: number) =>
  isDeadlineOpen(date, index, now) ? index : DEADLINES.length - 1;

/** The next days this kind of menu can still be ordered for. */
export function deliveryDates(kind: MenuKind, now: number, count = 12): string[] {
  const dates: string[] = [];
  for (let date = singaporeToday(now); dates.length < count; date = addDays(date, 1)) {
    if (
      DELIVERY_DAYS[kind].includes(weekday(date)) &&
      isDeadlineOpen(date, DEADLINES.length - 1, now)
    ) {
      dates.push(date);
    }
  }
  return dates;
}

/**
 * Which standard photo a lunch gets. It mixes the photos across days and regions, and
 * depends only on the menu, so the admin and every customer see the same one.
 */
export function lunchPhotoIndex(date: string, region: Region | null, count: number): number {
  const day = Math.round(Date.parse(date) / DAY_MS);
  return (day + Math.max(0, REGIONS.findIndex(({ name }) => name === region))) % count;
}

type DayMenu = { kind: MenuKind; delivery_date: string; region: Region | null };

/** Puts the menus of one kind and day together, with their regions in the usual order. */
export function groupByDay<Menu extends DayMenu>(menus: Menu[]): Menu[][] {
  const groups = new Map<string, Menu[]>();
  for (const menu of menus) {
    const key = `${menu.kind} ${menu.delivery_date}`;
    groups.set(key, [...(groups.get(key) ?? []), menu]);
  }
  // Island-wide has no place in the list of regions, so it comes first.
  const place = ({ region }: Menu) => REGIONS.findIndex(({ name }) => name === region);
  return [...groups.values()].map((group) => group.sort((a, b) => place(a) - place(b)));
}

/** Where the menus of one day go: ["Central", "East"], or ["All regions"]. */
export function areaNames(menus: DayMenu[]): string[] {
  return REGIONS.every(({ name }) => menus.some(({ region }) => region === name))
    ? ['All regions']
    : menus.map(({ region }) => region ?? ISLAND_WIDE);
}

/** The menu to open first: one that goes to the customer's addresses, if there is one. */
export const menuForRegions = <Menu extends DayMenu>(menus: Menu[], regions: Region[]): Menu =>
  menus.find(({ region }) => region && regions.includes(region)) ??
  menus.find(({ region }) => !region) ??
  menus[0];

type Published = { delivery_date: string; region: Region | null }[];

/** Each region can have one lunch a day, and so can the whole island. */
export const isRegionTaken = (date: string, area: Area, published: Published) =>
  published.some((menu) => menu.delivery_date === date && (menu.region ?? ISLAND_WIDE) === area);

/**
 * Whether nothing more can be published for this day. Lamprais is sold on one day of
 * each weekend, so either day takes the whole weekend.
 */
export function isTaken(kind: MenuKind, date: string, published: Published): boolean {
  if (kind === 'lunch') return REGIONS.every(({ name }) => isRegionTaken(date, name, published));
  const otherDay = addDays(date, weekday(date) === 6 ? 1 : -1);
  return published.some(({ delivery_date }) => delivery_date === date || delivery_date === otherDay);
}

/** Reads "11", "11.5" or "S$11.00" as cents, or null if it is not a price up to S$500. */
export function parsePrice(text: string): number | null {
  const match = /^(?:S?\$)?\s*(\d{1,3})(?:\.(\d{1,2}))?$/i.exec(text.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents <= 50_000 ? cents : null;
}

export const formatAmount = (cents: number) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

export const formatPrice = (cents: number) => `S$${formatAmount(cents)}`;
