// Layout of the fuller garden under the wings and on the sky terraces.
// Pure data shared by geometry, shaders and planting.
import { pointInRing, rng } from '../_kit/pure';
import { GEO } from './parkroyal-geo-look';
import { CORE_Y, TIER_Y } from './parkroyal-mat-plan';
import { CABANAS, CORES, CORE_REAR, DECK, PONDS, TERRACES, UPPER_COLS, WINGS, at, edge, resample, type P2 } from './plan';

export interface Tree { species: string; x: number; y: number; z: number; h: number }
/** A mass of dense shrubs drawn as cards: centre, base, width, height, facing. */
export interface Mass { x: number; y: number; z: number; w: number; h: number; a: number; seed: number; shade: number }

const sat = (v: number) => Math.min(1, Math.max(0, v));
const inBox = (x: number, z: number, b: readonly number[], m: number) => x > b[0] - m && x < b[1] + m && z > b[2] - m && z < b[3] + m;
const free = (x: number, z: number, m = 1.2) =>
  !UPPER_COLS.some((c) => Math.hypot(c[0] - x, c[1] - z) < m) &&
  ![...CORES, CORE_REAR].some((c) => inBox(x, z, c, 0.8)) &&
  !CABANAS.some((c) => Math.hypot(c[0] - x, c[1] - z) < 2.4) &&
  !PONDS.some((p) => inBox(x, z, [p.x0, p.x1, p.z0, p.z1], 0.3));

const TALL = ['macarthur-palm', 'foxtail-palm', 'macarthur-palm', 'golden-cane-palm', 'bucida', 'foxtail-palm', 'fan-palm', 'golden-cane-palm'];
const LOW = ['golden-cane-palm', 'golden-cane-palm', 'frangipani', 'macarthur-palm'];

export const TREES: Tree[] = [];
export const MASSES: Mass[] = [];
{
  const R = rng('pg-garden'), k = GEO.garden, tallK = 0.85 + 0.15 * k;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(R() * a.length)];
  const tree = (species: string, x: number, y: number, z: number, h: number) => TREES.push({ species, x, y, z, h });
  // Cards face the approach from the north-east, with a spread.
  const mass = (x: number, y: number, z: number, w: number, h: number, shade: number) => MASSES.push({ x, y, z, w, h, a: 0.5 + (R() - 0.5) * 1.4, seed: R() * 50, shade });

  // Under the east wing. Planting grows taller and denser toward the core and the rear, and stays lower at the
  // open corner so the soffit and the outer columns still read.
  const [x0, x1] = WINGS[2];
  const step = 3.4 / Math.sqrt(k);
  let nW = 0;
  for (let x = x0 + 1.2; x < x1; x += step) for (let z = -14; z < 14.5; z += step) {
    const px = x + (R() - 0.5) * 1.8, pz = z + (R() - 0.5) * 1.8;
    if (!free(px, pz, 1.4)) continue;
    const deep = sat(Math.min(x1 - px, pz + 16.6) / 7);
    if (R() > 0.75 + 0.25 * deep) continue;
    const tall = R() < 0.65 + 0.3 * deep, sp = pick(tall ? TALL : LOW);
    const h = tall ? Math.min(9.6, (6.6 + 2.0 * deep + R() * 1.2) * tallK) : 4.4 + R() * 1.6;
    // Trees stand in the band the camera sees; shrub masses fill in behind them.
    const edgeD = Math.min(x1 - px, pz + 16.6);
    if (tall && edgeD > 4.5 && edgeD < 9 && nW++ % 2 === 0) tree(sp, px, DECK, pz, h);
  }
  for (let i = 0; i < 44 * k; i++) {
    const px = x0 - 2 + R() * 17.5, pz = -13 + R() * 27;
    if (!free(px, pz, 0.8)) continue;
    const deep = sat(Math.min(x1 - px, pz + 16.6) / 8);
    mass(px, DECK, pz, 4 + R() * 2.5, (2.8 + 3.2 * deep + R() * 1.4) * tallK, 1 - 0.4 * deep);
  }
  // Tall palms just behind the outer columns, where the camera sees them against the soffit.
  for (const [x, z, h] of [[61.5, -13.2, 8.5], [64.5, -12.6, 7.5], [70, -13.4, 9], [72.6, -12.8, 7.8], [73.4, -10.5, 8.6], [73.2, -2.5, 9.2], [73.6, 0.2, 7.6], [73.3, 6.5, 8.8], [73.5, 9.2, 8]]) {
    tree(pick(['foxtail-palm', 'macarthur-palm', 'macarthur-palm', 'fan-palm']), x, DECK, z, h * Math.min(1.05, tallK));
  }
  // A screen of planting across the back of the gap.
  for (let x = x0 - 10; x < x1; x += 3.0) mass(x + R(), DECK + 0.5, 13.4 + R(), 5.5, (5 + R() * 2.5) * tallK, 0.65);
  for (let z = -9; z < 13; z += 4.2) mass(x1 - 5 + R() * 2, DECK, z, 4.5, (3.0 + R() * 2.6) * tallK, 0.85);
  for (let z = -8; z < 12; z += 4) mass(x1 - 8 + R() * 2, DECK, z, 5.5, (5 + R() * 2) * tallK, 0.7);
  for (let z = -6; z < 13; z += 3.4) mass(x0 + 0.6 + R(), DECK, z, 5, (4 + R() * 2.4) * tallK, 0.65);

  // The court beside it and the middle wing, seen through and past the gap.
  for (let i = 0; i < 10 * k; i++) {
    const px = 26 + R() * 32, pz = -13 + R() * 27;
    if (!free(px, pz, 1.4) || Math.hypot(px - 40, pz + 1) < 4) continue;
    const sp = pick(TALL), h = 6 + R() * 3;
    if (i < 3) tree(sp, px, DECK, pz, h);
    mass(px + 1, DECK, pz + 1, 4.5, 3 + R() * 2, 0.85);
  }
  // Front sky terraces of the east court: taller palms and fuller shrubs behind the lip.
  let nT = 0;
  for (const t of TERRACES) {
    if (t.rear || t.court !== 1) continue;
    const e = edge(resample(t.line, 1)), y = t.y + 0.3;
    const ring: P2[] = [...e.p, t.back[0], t.back[1]];
    const inside = (x: number, z: number) => pointInRing(x, z, ring) && x > t.x0 + 1.2 && x < t.x1 - 1.2;
    for (let s = 2 + R() * 2; s < e.len - 2; s += (4.5 + R() * 3) / k) {
      const q = at(e, s, -1.4 - R() * 0.8);
      if (inside(q.x, q.z)) { const sp = pick(['golden-cane-palm', 'macarthur-palm', 'bucida', 'golden-cane-palm', 'foxtail-palm']), h = 5.5 + R() * 3; if (nT++ % 3 === 0) tree(sp, q.x, y, q.z, h); }
    }
    for (let s = 3; s < e.len - 3; s += 3.2 / k) {
      const q = at(e, s + R(), -1.6);
      if (inside(q.x, q.z)) mass(q.x, y, q.z, 4.5, 3.6 + R() * 2.4, 1);
    }
  }

  // Palms rising from the notches of the east tiers: [x, z, tier, height].
  for (const [x, z, t, h] of [[77.9, -1.5, 1, 4.4], [78.8, 7.5, 0, 3.6], [54.5, -13.8, 1, 4.6]]) {
    tree(pick(['golden-cane-palm', 'macarthur-palm', 'golden-cane-palm']), x, TIER_Y[t][1] - 0.2, z, h * 1.2 * tallK);
  }
  // Fuller planting on the ledge of the core behind the colonnade.
  for (const [x, z] of [[68.9, -3], [68.9, -0.5], [70.7, 3.5], [70.7, 6.5], [66.4, -7.2], [62, -9.9], [58, -9.9], [54, -9.9]]) mass(x, CORE_Y.body - 0.3, z, 3.4, 1.6 + R() * 0.6, 0.6);
}
