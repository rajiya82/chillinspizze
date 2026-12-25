import type { Region } from '@/lib/regions';
import { database, withTimeout } from '@/lib/supabase';

export type AddressKind = 'home' | 'work' | 'other';

export const ADDRESS_NAMES: Record<AddressKind, string> = { home: 'Home', work: 'Work', other: 'Other' };

/** The database refuses a sixth. */
export const MAX_ADDRESSES = 5;

export type Address = {
  id: string;
  kind: AddressKind;
  street: string;
  unit: string | null;
  postal_code: string;
  /** Worked out by the database from the postal code. */
  region: Region;
};

export type Profile = { firstName: string; lastName: string; phone: string };

export async function listAddresses(): Promise<Address[]> {
  const { data, error } = await withTimeout(
    database()
      .from('addresses')
      .select('id, kind, street, unit, postal_code, region')
      .order('kind')
      .order('created_at'),
  );
  if (error) throw error;
  return data as Address[];
}

/** Changes the address with this ID, or adds a new one without it. */
export async function saveAddress(address: Pick<Address, 'kind' | 'street' | 'unit' | 'postal_code'>, id?: string) {
  const table = database().from('addresses');
  const { error } = await withTimeout(id ? table.update(address).eq('id', id) : table.insert(address));
  if (error) throw error;
}

/** Orders keep their own copy of the address, so they are not affected. */
export async function deleteAddress(id: string) {
  const { error } = await withTimeout(database().from('addresses').delete().eq('id', id));
  if (error) throw error;
}

/** Copies the sign-up details into the database once. An existing profile is left alone. */
export async function createProfileIfMissing({ firstName, lastName, phone }: Profile) {
  const { error } = await withTimeout(
    database()
      .from('profiles')
      .upsert(
        { first_name: firstName, last_name: lastName, phone },
        { onConflict: 'user_id', ignoreDuplicates: true },
      ),
  );
  if (error) throw error;
}
