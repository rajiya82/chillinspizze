export type Errors<Field extends string> = Partial<Record<Field, string>>;

export const hasErrors = (errors: object) => Object.keys(errors).length > 0;

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** Returns a Singapore number as +65XXXXXXXX, or null if it is not one. */
export function toSingaporePhone(value: string): string | null {
  const digits = value.replace(/[\s()-]/g, '').replace(/^(\+65|0065)/, '');
  const local = digits.length === 10 && digits.startsWith('65') ? digits.slice(2) : digits;
  return /^[3689]\d{7}$/.test(local) ? `+65${local}` : null;
}

/** Singapore postal sectors run from 01 to 82. Matches the database rule. */
export const isPostalCode = (value: string) => /^(0[1-9]|[1-7]\d|8[0-2])\d{4}$/.test(value.trim());
