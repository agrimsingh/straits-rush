// Night light of Far East Square and The Clan Hotel, set from the median of several night photos of each building
// (Mapillary, August 2023). The tiles of the st-cross-d-r1 atlas carry these levels; this file holds their gains and the
// stand-ins for LOD2.
//
// Far East Square, eight photos: no lit offices behind the teal screen. The shopfronts form one bright band, warm
// to the west and cool at the gym. The mezzanine stays dim, with ceiling fittings showing in about half its bays.
// The Clan Hotel, eleven photos: about 40% of rooms lit on the lowest nine floors and 22% above, fewer on the dark
// east strip. Lit rooms reach about 0.7 of the brightness of the neighbouring tower's windows.

/** Gains on the photographic sheets. */
export const GAIN = { teal: 1, lean: 1, hotel: 1, copper: 1.1, col: 1, shop: 1.2, mezz: 1.2, spill: 1.2, cano: 1, lobby: 0.5 };
/** Lit bays of the mezzanine sheet, nine of sixteen. */
export const MEZZ_ON = '1110011000111010';
/** Lit level of a hotel room and of the mezzanine at LOD2, before the Kit's overall NIGHT scale. */
export const ROOM = 0.4, MEZZ = 0.26, SHOP = 0.55;

/** Lit hotel rooms per face, as in rooms.json of the atlas inputs: one row per floor from the lowest, one digit per room. */
const ROOMS: Record<number, string> = {
  1: '000232020/002020320/003220030/020302200/032020300/023010000/002032000/300200000/020031000/210000000/000000000/032220000/000000000/000000000/010003000/320000000/000000000/000000000/000000000/020212000/300030000',
  4: '022032020/203200320/032002300/000320020/220003020',
  3: '000000000/000000000/000000000/000000000/000000000/000000000/000000000/000000000/000000000/002323000/000000000/000000000/000000000/000010000/000000000/020000000/000000000/000222000/002300000/222012000/000000000',
  2: '000000000/131000000/000000000/000000000/212000000/001000000/000000000/000000000/000000000/000000000/000000000/000000000',
  5: '000000000/010000000/000000000/230000000/000000000/000000000/120000000/010000000/000000000/000000000/000000000/000000000',
};
const GRID: Record<number, string[]> = Object.fromEntries(Object.entries(ROOMS).map(([k, v]) => [k, v.split('/')]));

/** Level of room g on floor f (0 is the first above the colonnade) of face sd. */
export function roomLevel(f: number, g: number, sd: number) {
  const rows = GRID[sd]; if (!rows) return 0;
  const row = rows[((f % rows.length) + rows.length) % rows.length];
  const c = row.charCodeAt(g % row.length) - 48;
  return c ? +(ROOM * [0, 0.7, 0.95, 1.15][c]).toFixed(2) : 0;
}
