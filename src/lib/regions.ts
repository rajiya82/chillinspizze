// Delivery regions, given by the owner. The database works out the region of every
// saved address with the same list, in region_for_postal_code.

export const REGIONS = [
  {
    name: 'Central',
    codes: [[1, 8], [17, 30]],
    areas: 'Raffles Place, Tanjong Pagar, City Hall, Bugis, Little India, Orchard, Tanglin, Novena',
  },
  {
    name: 'South-West',
    codes: [[9, 16]],
    areas: 'Tiong Bahru, Queenstown, HarbourFront, Sentosa, Buona Vista, West Coast',
  },
  {
    name: 'City Fringe',
    codes: [[31, 41]],
    areas: 'Toa Payoh, Balestier, MacPherson, Potong Pasir, Geylang, Eunos, Paya Lebar',
  },
  {
    name: 'East',
    codes: [[42, 52], [81, 81]],
    areas: 'Katong, Marine Parade, Bedok, Changi, Tampines, Pasir Ris',
  },
  {
    name: 'North-East',
    codes: [[53, 57], [82, 82]],
    areas: 'Hougang, Sengkang, Punggol, Serangoon Gardens, Ang Mo Kio, Bishan',
  },
  {
    name: 'West',
    codes: [[58, 71]],
    areas: 'Upper Bukit Timah, Clementi Park, Jurong, Boon Lay, Tuas, Bukit Panjang, Choa Chu Kang, Tengah',
  },
  {
    name: 'North',
    codes: [[72, 80]],
    areas: 'Woodlands, Admiralty, Kranji, Yishun, Sembawang, Upper Thomson, Seletar',
  },
] as const;

export type Region = (typeof REGIONS)[number]['name'];

/** The region of a postal code, or null while it is not a full, valid one. */
export function regionForPostalCode(postalCode: string): Region | null {
  if (!/^\d{6}$/.test(postalCode)) return null;
  const sector = Number(postalCode.slice(0, 2));
  return REGIONS.find(({ codes }) => codes.some(([from, to]) => sector >= from && sector <= to))?.name ?? null;
}

const two = (sector: number) => String(sector).padStart(2, '0');

/** "01-08, 17-30" */
export const codesLabel = ({ codes }: (typeof REGIONS)[number]) =>
  codes.map(([from, to]) => (from === to ? two(from) : `${two(from)}-${two(to)}`)).join(', ');
