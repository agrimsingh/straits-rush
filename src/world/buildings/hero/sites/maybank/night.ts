// Office light on Maybank Tower's bay front, read floor by floor from a November 2026 night photo.
// Each row runs from the top storey down: eight samples on the south flank, twelve on the flat face,
// eight on the north flank, left to right seen from the bay. 0 is dark, 9 is fully lit.

const ROWS = [
  '0000000000021000055000000000',
  '0000000000000000200033366763',
  '0000000155582133436267276120',
  '0756874060491000000001000000',
  '0000000000000000000000000000',
  '4865035110003660120764831452',
  '0000000000000000000000000000',
  '0000000000001456000000223485',
  '6779680587779612760010661186',
  '4661451897865403541356289987',
  '0042355601211100031186220101',
  '0000000000000000000000000000',
  '0000000012000674000001000000',
  '0450000000000000000000000000',
  '0000000000010000000000000000',
  '0000000000000000000000000000',
  '4421010044019100020035651000',
];
const KELVIN = [4600, 5000, 4400, 4800, 4600, 5200, 4600, 4000, 4600, 5000, 4400, 4600, 4200, 3800, 4600, 4600, 4200];
// A few dark storeys and the storeys the photo hides borrow an occupied row: [row, turn, mirrored].
// Night photos from 2023 to 2026 show 10-40% of the glazing lit; this keeps about a third.
const FILL: Record<number, [number, number, number]> = { 6: [16, 9, 1], 14: [7, 12, 1], 17: [3, 10, 0], 19: [16, 4, 1], 20: [10, 14, 0], 22: [7, 6, 1], 23: [5, 11, 1] };
const flip = (r: string) => [...r].reverse().join('');
const turn = (r: string, n: number) => r.slice(n) + r.slice(0, n);
const most = (a: string, b: string) => [...a].map((c, i) => (c > b[i] ? c : b[i])).join('');
const TABLE: string[] = [], SRC: number[] = [];
for (let r = 0; r < 25; r++) {
  const own = ROWS[r] ?? '0'.repeat(28), f = FILL[r];
  if (!f) { TABLE.push(own); SRC.push(r % ROWS.length); continue; }
  TABLE.push(most(own, turn(f[2] ? flip(ROWS[f[0]]) : ROWS[f[0]], f[1]))); SRC.push(f[0]);
}

const ZONES: Record<string, [number, number]> = { south: [0, 8], front: [8, 12], north: [20, 8] };
export type Zone = 'south' | 'front' | 'north' | 'endS' | 'endN' | 'back';


/** Row and temperature of storey `i`, counted up from the podium. */
export function storeyLight(i: number, n: number) {
  const r = Math.min(TABLE.length - 1, Math.max(0, n - 1 - i));
  return { row: TABLE[r], kelvin: KELVIN[SRC[r]], r };
}

/** Light level 0..1 at `t` across one face. */
export function lightAt(row: string, r: number, zone: Zone, t: number): number {
  const u = Math.min(0.999, Math.max(0, t));
  let src = row, z: [number, number] = ZONES[zone];
  if (!z) {
    // faces the photo does not show continue the nearest flank or reuse another storey
    if (zone === 'endS') z = [0, 5];
    else if (zone === 'endN') z = [23, 5];
    else { src = TABLE[(r + 7) % TABLE.length]; z = [0, 28]; }
  }
  // averaged over neighbours so lit runs read as rooms
  const i = z[0] + Math.floor(u * z[1]), at = (j: number) => +src[Math.min(z[0] + z[1] - 1, Math.max(z[0], j))];
  const v = (at(i - 1) + 2 * at(i) + at(i + 1)) / 4;
  // the rear and end walls face the river, where fewer rooms stay lit
  const q = ZONES[zone] ? v : v * 0.85;
  return q < 1.8 ? 0 : q < 4 ? 0.55 : q < 6 ? 0.8 : 1;
}
