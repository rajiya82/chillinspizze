import { useSyncExternalStore } from 'react';

import { friendlyError } from '@/lib/errors';
import type { SavedProtein } from '@/lib/proteins';
import { DEFAULT_DEADLINE, singaporeToday, type Area, type MenuKind, type Region } from '@/lib/menuRules';
import { database, withTimeout } from '@/lib/supabase';

export type Protein = { name: string; price_cents: number; photo_path: string | null };

export type MenuDetails = {
  /** Lunch only. */
  curries: string[];
  salad: string;
  proteins: (Protein & SavedProtein)[];
  /** An uploaded photo, or null for the standard one. */
  photoPath: string | null;
  priceCents: number;
  deliveryFeeCents: number;
  /** Null means unlimited. */
  mealLimit: number | null;
};

type Draft = {
  /** Null until the admin picks one: the next free day is used. */
  date: string | null;
  /** Lunch only. Island-wide alone, or the same lunch for each of these regions. */
  regions: Area[];
  /** Position in DEADLINES. */
  deadline: number;
  details: MenuDetails | null;
};

const emptyDraft: Draft = { date: null, regions: [], deadline: DEFAULT_DEADLINE, details: null };

// The unpublished menus, shared by the Publish Menu and Menu Details screens.
let drafts: Record<MenuKind, Draft> = { lunch: emptyDraft, lamprais: emptyDraft };
/** The kind of menu open on the Publish Menu screen. */
let draftKind: MenuKind = 'lunch';
const listeners = new Set<() => void>();

export function updateDraft(kind: MenuKind, changes: Partial<Draft>) {
  drafts = { ...drafts, [kind]: { ...drafts[kind], ...changes } };
  listeners.forEach((listener) => listener());
}

export const resetDraft = (kind: MenuKind) => updateDraft(kind, emptyDraft);

export function setDraftKind(kind: MenuKind) {
  draftKind = kind;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useDraft = (kind: MenuKind): Draft => useSyncExternalStore(subscribe, () => drafts[kind]);
export const useDraftKind = (): MenuKind => useSyncExternalStore(subscribe, () => draftKind);
export const hasDraft = (kind: MenuKind) => drafts[kind].details !== null;

export type PublishedMenu = { delivery_date: string; region: Region | null };

/** The days and regions from today that already have a menu. */
export async function listPublished(): Promise<PublishedMenu[]> {
  const { data, error } = await withTimeout(
    database()
      .from('menus')
      .select('delivery_date, region')
      .gte('delivery_date', singaporeToday(Date.now())),
  );
  if (error) throw error;
  return data as PublishedMenu[];
}

/** A protein on a published menu. Its price is added to the menu's price. */
export type MenuProtein = Protein & { id: string };

export type OpenMenu = {
  id: string;
  kind: MenuKind;
  delivery_date: string;
  /** Null when it is delivered island-wide, as lamprais always is. */
  region: Region | null;
  curries: string[] | null;
  salad: string | null;
  price_cents: number;
  delivery_fee_cents: number;
  deadline: string;
  photo_path: string | null;
  menu_proteins: MenuProtein[];
};

const MENU_FIELDS =
  'id, kind, delivery_date, region, curries, salad, price_cents, delivery_fee_cents, deadline, photo_path, menu_proteins (id, name, price_cents, photo_path)';

const openMenus = () =>
  database()
    .from('menus')
    .select(MENU_FIELDS)
    .gt('deadline', new Date().toISOString())
    .order('position', { referencedTable: 'menu_proteins' });

/** Menus that can still be ordered, soonest delivery first. */
export async function listOpenMenus(): Promise<OpenMenu[]> {
  const { data, error } = await withTimeout(openMenus().order('delivery_date'));
  if (error) throw error;
  return data as OpenMenu[];
}

export type FullMenu = OpenMenu & { meal_limit: number | null };

/** For admins: any menu, to publish it again. Null if it was deleted. */
export async function getFullMenu(id: string): Promise<FullMenu | null> {
  const { data, error } = await withTimeout(
    database()
      .from('menus')
      .select(`meal_limit, ${MENU_FIELDS}`)
      .eq('id', id)
      .order('position', { referencedTable: 'menu_proteins' })
      .maybeSingle(),
  );
  if (error) throw error;
  return data as unknown as FullMenu | null;
}

/** A published menu's contents, as the details form shows them. */
export function detailsOf(menu: FullMenu, library: SavedProtein[]): MenuDetails {
  return {
    curries: menu.curries ?? [],
    salad: menu.salad ?? '',
    proteins: menu.menu_proteins.map((protein) => {
      const saved = library.find(({ name }) => name.trim().toLowerCase() === protein.name.toLowerCase());
      return { ...protein, id: saved?.id ?? protein.id, deleted: !saved };
    }),
    photoPath: menu.photo_path,
    priceCents: menu.price_cents,
    deliveryFeeCents: menu.delivery_fee_cents,
    mealLimit: menu.meal_limit,
  };
}

type NewMenu = {
  kind: MenuKind;
  date: string;
  /** Lunch only. Each region gets its own menu. Without any, the lunch is island-wide. */
  regions: Region[];
  deadlineIso: string;
  details: MenuDetails;
};

/** Publishes one menu, or the same lunch to several regions. It is all or nothing. */
export async function publishMenu({ kind, date, regions, deadlineIso, details }: NewMenu) {
  const many = regions.length > 1;
  const { error } = await withTimeout(
    database().rpc(many ? 'publish_lunches' : 'publish_menu', {
      ...(many ? { regions } : { kind }),
      delivery_date: date,
      price_cents: details.priceCents,
      delivery_fee_cents: details.deliveryFeeCents,
      deadline: deadlineIso,
      meal_limit: details.mealLimit,
      photo_path: details.photoPath,
      ...(kind === 'lunch' && {
        ...(!many && { region: regions[0] ?? null }),
        curries: details.curries,
        salad: details.salad,
        proteins: details.proteins.map(({ name, price_cents, photo_path }) => ({ name, price_cents, photo_path })),
      }),
    }),
  );
  if (error) throw error;
}

/** Turns a failed publish into a message the admin can act on. */
export function publishErrorMessage(error: unknown): string {
  const { code } = error as { code?: string };
  if (code === '23505') return 'A menu is already published for that day, so nothing was published. Choose another date, or other regions for lunch.';
  return friendlyError(
    error,
    "We couldn't confirm that the menu was published. Check your connection and try again.",
  );
}
