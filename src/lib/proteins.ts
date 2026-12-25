import { database, withTimeout } from '@/lib/supabase';

/** A protein that admins can put on a menu. */
export type SavedProtein = {
  id: string;
  name: string;
  photo_path: string | null;
  /** On the menu being published again, but no longer in the list. */
  deleted?: boolean;
};

const table = () => database().from('proteins');

export async function listProteins(): Promise<SavedProtein[]> {
  const { data, error } = await withTimeout(table().select('id, name, photo_path').order('created_at').order('name'));
  if (error) throw error;
  return data;
}

/** Changes the protein with this ID, or adds a new one without it. */
export async function saveProtein(protein: Pick<SavedProtein, 'name' | 'photo_path'>, id?: string) {
  const { error } = await withTimeout(id ? table().update(protein).eq('id', id) : table().insert(protein));
  if (error) throw error;
}

/** Menus keep their own copy, so they are not affected. */
export async function deleteProtein(id: string) {
  const { error } = await withTimeout(table().delete().eq('id', id));
  if (error) throw error;
}
