// Green Heart planting for the vegetation system, in the landmark frame.
import { rng, type Vec2, type Vec3 } from '../_kit/meta';
import { bedAt, FRAME, GROUND, inRing, LINK, MID, PATH, PATH_W, place, R, rect, TERRACES } from './layout';

const at = (species: string, x: number, y: number, z: number, height: number, crown: number) => ({ species, position: [x, y, z] as Vec3, height, crown });
const r = rng('green-heart');
const plants: ReturnType<typeof at>[] = [];
const lines: { species: string; points: Vec3[]; opts?: { flip?: boolean; scale?: [number, number] } }[] = [];
const MIDSIZE: [string, number, number][] = [['wild-scrub', 3.4, 3.6], ['macarthur-palm', 6, 4], ['bucida', 6.5, 5], ['wild-scrub', 2.8, 3.2], ['golden-cane-palm', 4.5, 3.5]];
const SHRUBS: [string, number, number][] = [['broadleaf-cluster', 1.6, 2.8], ['broadleaf-cluster', 1.3, 2.6], ['heliconia', 1.6, 2.0], ['fern-clump', 1.0, 1.9], ['ixora', 1.2, 2.0], ['wild-scrub', 2.2, 3.0], ['groundcover', 0.5, 2.6]];

/** Scatter explicit shrubs over a region, in drifts of one kind. */
function scatter(ring: readonly Vec2[], step: number, height: (x: number, z: number) => number | null, k = 1) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) {
    const px = x + r() * step, pz = z + r() * step;
    if (!inRing(px, pz, ring)) continue;
    const y = height(px, pz);
    if (y === null) continue;
    const drift = Math.floor(Math.abs(Math.sin(px * 0.21 + pz * 0.13) * 3 + Math.sin(pz * 0.27) * 2 + r() * 1.5)) % SHRUBS.length;
    const [s, h, c] = SHRUBS[drift], v = (0.8 + r() * 0.45) * k;
    plants.push(at(s, px, y, pz, h * v, c * v));
  }
}

const big = TERRACES.filter((t) => t.ring.length > 20);
const toward = (t: (typeof TERRACES)[number], i: number, k: number): [number, number] => {
  const q = t.ring[i % t.ring.length];
  return [t.c[0] + (q[0] - t.c[0]) * k, t.c[1] + (q[1] - t.c[1]) * k];
};
let g = 0;
for (const t of big) {
  // Denser cover near the edges that show from the path.
  if (t.step === 0) scatter(t.ring, 2.6, (x, z) => bedAt(x, z) || null, 1.15);
  if (t.top) {
    if (t.step > 1) {
      plants.push(at(['rain-tree', 'angsana', 'yellow-flame'][g++ % 3], t.c[0], t.y, t.c[1], 18, 15));
      for (let i = 0; i < 4; i++) { const [x, z] = toward(t, i * 9 + 2, 0.6); plants.push(at(i % 2 ? 'alexandra-palm' : 'macarthur-palm', x, t.y, z, i % 2 ? 11 : 7, i % 2 ? 5 : 4)); }
    } else {
      plants.push(at('pulai', t.c[0], t.y, t.c[1], 17, 9));
      for (let i = 0; i < 3; i++) { const [x, z] = toward(t, i * 12, 0.6); plants.push(at(['tembusu', 'sea-almond', 'mahogany'][i], x, t.y, z, 12 + i, 8)); }
    }
  } else if (t.step === 1) {
    for (let i = 0; i < 4; i++) { const [x, z] = toward(t, i * 9 + 5, 0.88); plants.push(at(['tembusu', 'sea-almond', 'mahogany', 'angsana'][i], x, bedAt(x, z), z, 12 + i, 8)); }
  }
  if (!t.top || t.step === 1) for (let i = 0; i < 6; i++) {
    const [x, z] = toward(t, i * 6 + t.step * 3, 0.9), [s, h, c] = MIDSIZE[(i + t.group + t.step) % MIDSIZE.length];
    plants.push(at(s, x, bedAt(x, z), z, h, c));
  }
}

/** Narrow upright trees of the kind planted around the entrances. */
let up = 0;
const upright = (x: number, y: number, z: number, h: number) => plants.push(up++ % 2 ? at('tembusu', x, y, z, h + 1, (h + 1) * 0.5) : at('young-street-tree', x, y, z, Math.min(h, 12), 5.8));

for (const t of TERRACES) if (t.ring.length <= 20) {
  const xs = t.ring.map((p) => p[0]), zs = t.ring.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const w = x1 - x0, d = z1 - z0, s = Math.sign(t.c[1]), front = s < 0 ? z0 : z1;
  if (t.c[0] > 20) {
    scatter(t.ring, 1.6, () => t.y, 0.8);
    plants.push(at('macarthur-palm', t.c[0], t.y, t.c[1], 7, 4));
    continue;
  }
  scatter(t.ring, 1.5, () => t.y, 1.3);
  const street = Math.abs(t.c[1]) > 70;
  if (street) lines.push({ species: 'hedge-low', points: [[x0 + 0.8, t.y, front - s * 0.8], [x1 - 0.8, t.y, front - s * 0.8]], opts: { scale: [1.2, 1.3] } });
  if (w > d) {
    const n = Math.max(1, Math.round(w / 4));
    for (let i = 0; i < n; i++) upright(x0 + ((i + 0.5) / n) * w, t.y, t.c[1] - s * 0.5 + (i % 2) * 0.6 * s, 11 + ((i * 7) % 4));
  } else {
    if (street) lines.push({ species: 'hedge-low', points: [[x1 - 0.8, t.y, z0 + 1.5], [x1 - 0.8, t.y, z1 - 1.5]], opts: { scale: [1.2, 1.3] } });
    for (let z = z0 + 2.5, i = 0; z < z1 - 1.5; z += 5.5, i++) {
      const x = t.c[0] + (i % 2 ? 0.5 : -0.5);
      upright(x, t.y, z, 11 + ((i * 5) % 4));
      if (z + 2.5 < z1 - 1) plants.push(at(i % 2 ? 'wild-scrub' : 'golden-cane-palm', x, t.y, z + 2.5, i % 2 ? 3.2 : 4.5, 3.4));
    }
  }
}

const linkRoof: Vec2[] = [[LINK.x0 + 1.5, MID - 16], [LINK.x1 - 1.5, MID - 16], [LINK.x1 - 1.5, MID + 16], [LINK.x0 + 1.5, MID + 16]];
scatter(linkRoof, 5, () => LINK.top, 1.2);
for (const [i, x] of [-72, -62, -52, -42].entries()) for (const [j, z] of [-9, 0, 9].entries())
  plants.push(at((i + j) % 2 ? 'young-street-tree' : 'frangipani', x + (j % 2) * 3, LINK.top, MID + z, (i + j) % 2 ? 9 : 5.5, 5));
for (const s of [-1, 1]) plants.push(at('frangipani', 75, 14.4, MID + s * 6, 4, 4));

for (const s of [-1, 1]) for (const [a, c, z] of [[34, 50, R.z1 + 2], [60, 78, R.z1 + 2], [-55, -37, 88.8], [-26, -5, 88.8]])
  lines.push({ species: 'bed-layered', points: place([[a, z], [c, z]], s).map(([x, zz]): Vec3 => [x, GROUND, zz]), opts: { flip: s > 0 } });
export default {
  frame: FRAME,
  plants,
  lines,
  clearances: [
    { corridor: PATH.map(([x, z]): Vec3 => [x, 0.1, z]), halfWidth: PATH_W / 2, headroom: 8 },
    // Street photos show open verges with low planting along Straits View and Commerce Street.
    { polygon: rect(-100, -100, -85, 92), affects: 'trees' as const },
    { polygon: rect(-100, -112, 40, -90), affects: 'trees' as const },
  ],
};
