// Decodes the citywide survey supplement. The baked road data carries surveyed symbols and lines only
// around Marina Bay; these fill in the rest of the city.
import { Grid } from '../kit/geom';
import type { Feature } from '../kit/types';
import { CITY_CHORDS, CITY_HATCH, CITY_MARKS } from './city-survey-data';

export const CITY_ARROWS = ['straight', 'left', 'right', 'straight_left', 'straight_right', 'left_right', 'straight_left_right', 'merge_left', 'merge_right', 'u_turn'];
export const CITY_WORDS = ['SLOW', 'AHEAD', 'HUMP', 'BUS', 'X-ING', '07:30-', '40', '50', '60', '70'];
/** Full-day solid and broken, part-day solid and broken, dense approach dashes. */
export const CITY_LINES = ['Q', 'Q1', 'Q2', 'A6', 'A7', 'L', 'A1', 'A3', 'C'];

function undelta(a: number[], n: number, coords: number, k: number) {
  const o = a.slice(); let x = 0, z = 0;
  for (let i = 0; i < o.length; i += n) for (let c = 0; c < coords; c += 2) { x += a[i + c]; z += a[i + c + 1]; o[i + c] = x * k; o[i + c + 1] = z * k; }
  return o;
}

const box = (x: number, z: number, r: number) => ({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });

/** Surveyed symbols that the baked features do not already hold. */
export function cityMarks(baked: Feature[]): Feature[] {
  const have = new Grid<Feature>(8);
  for (const f of baked) have.insert(box(f.x, f.z, 0), f);
  const out: Feature[] = [];
  const M = undelta(CITY_MARKS, 4, 2, 0.2);
  for (let i = 0; i < M.length; i += 4) {
    const x = M[i], z = M[i + 1], k = M[i + 3], arrow = k < CITY_ARROWS.length;
    if (have.query(box(x, z, 1.5)).some((f) => (f.kind === 'arrow') === arrow && Math.hypot(f.x - x, f.z - z) < 1.5)) continue;
    out.push({ geo: '', kind: arrow ? 'arrow' : 'roadText', x, z, heading: (M[i + 2] * Math.PI) / 90, props: arrow ? { subtype: CITY_ARROWS[k] } : { text: CITY_WORDS[k - CITY_ARROWS.length] } });
  }
  return out;
}

export function cityChords(f: (ax: number, az: number, bx: number, bz: number, code: string) => void) {
  const C = undelta(CITY_CHORDS, 5, 4, 0.2);
  for (let i = 0; i < C.length; i += 5) f(C[i], C[i + 1], C[i + 2], C[i + 3], CITY_LINES[C[i + 4]]);
}

export function cityHatching(): Grid<[number, number]> {
  const g = new Grid<[number, number]>(16);
  const H = undelta(CITY_HATCH, 2, 2, 1);
  for (let i = 0; i < H.length; i += 2) g.insert(box(H[i], H[i + 1], 0), [H[i], H[i + 1]]);
  return g;
}
