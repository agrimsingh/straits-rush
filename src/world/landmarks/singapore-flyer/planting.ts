// All planting on the site is drawn by the vegetation system.
import { offsetRing, pointInRing, type Vec3 } from '../_kit/meta';
import { COLUMN_Z, LEVELS } from './layout';
import { BEDS, FORE_BEDS, H, HALLP, mix, SIGN_HALF, signAt, v3, type P2 } from './site';
import { FRAME } from './wheel';

interface Plant { species: string; position: Vec3; height?: number; scale?: number }
interface Line { species: string; points: Vec3[]; opts?: { spacing?: number; jitter?: number; scale?: [number, number]; seed?: number } }

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const plants: Plant[] = [];
const lines: Line[] = [];
const add = (species: string, p: P2, y: number, height?: number) => plants.push({ species, position: [p[0], y, p[1]], ...(height ? { height } : {}) });
const pick = (a: string[]) => a[Math.floor(rand() * a.length)];
const ringOf = (c: P2, r: number, n: number, y: number, sp: string[], h: number) => {
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rand() * 0.3; add(sp[i % sp.length], [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r], y, h * (0.8 + 0.4 * rand())); }
};

// Forecourt.
const [A, B] = FORE_BEDS;
add('royal-palm', [A.c[0] + 0.6, A.c[1] + 0.3], 0.5, 13);
add('alexandra-palm', [A.c[0] - 0.9, A.c[1] - 0.7], 0.5, 9);
ringOf(A.c, 1.7, 9, 0.5, ['ixora', 'heliconia', 'broadleaf-cluster'], 0.9);
add('royal-palm', [B.c[0] - 0.5, B.c[1] - 0.3], 0.5, 12);
add('foxtail-palm', [B.c[0] + 0.7, B.c[1] + 0.5], 0.5, 8);
ringOf(B.c, 1.4, 7, 0.5, ['heliconia', 'ixora', 'ti-plant'], 0.9);
lines.push({ species: 'hedge-tall', points: [v3(signAt(-SIGN_HALF, -0.55), 0.5), v3(signAt(SIGN_HALF, -0.55), 0.5)], opts: { scale: [1.05, 1.15] } });
for (let x = -SIGN_HALF; x <= SIGN_HALF; x += 1.1) add(pick(['ixora', 'ixora', 'groundcover']), signAt(x, 0.95), 0.5, 0.55);

// Inside the entrance hall.
add('red-sealing-wax-palm', HALLP.at(0, -8), 0.75, 2.6);
ringOf(HALLP.at(0, -8), 0.7, 5, 0.75, ['heliconia', 'broadleaf-cluster'], 0.7);
for (const x of [-9.5, 9.5]) add('red-sealing-wax-palm', HALLP.at(x, -9.5), 0.75, 3);

// Courtyard rainforest. Palms stay off the wheel slot, the stairs and the column feet.
const I = offsetRing(H.filter((_, i) => i % 3 === 0), -3.2);
const blocked = (x: number, z: number) => Math.hypot(x, Math.abs(z) - COLUMN_Z) < 5.5 || (x > 10 && x < 19 && z > 0) || (x > 18 && x < 25 && z < 0)
  || pointInRing(x, z, [[-14, -4], [22, 6], [12, 22], [-4, 12]]);
const tall = ['alexandra-palm', 'foxtail-palm', 'frangipani', 'travellers-palm'];
let placed = 0;
for (let k = 0; k < 3000 && placed < 70; k++) {
  const x = -25 + rand() * 63, z = -24 + rand() * 60;
  if (!pointInRing(x, z, I) || Math.abs(z) < 13.5 || blocked(x, z) || plants.some((p) => Math.hypot(p.position[0] - x, p.position[2] - z) < 2.4)) continue;
  const sp = tall[(placed / 4) % 4];
  if (placed % 4 === 0) add(sp, [x, z], 0.1, sp === 'frangipani' ? 5.5 : 8 + rand() * 4);
  else add('red-sealing-wax-palm', [x, z], 0.1, 3 + rand() * 3.5);
  placed++;
}
const under = ['broadleaf-cluster', 'broadleaf-cluster', 'heliconia', 'ti-plant', 'fern-clump'];
for (let x = -36; x < 38; x += 2.1) for (let z = -24; z < 36; z += 2.1) {
  const p: P2 = [x + rand() * 1.4, z + rand() * 1.4];
  if (pointInRing(p[0], p[1], I) && !blocked(p[0], p[1])) add(pick(under), p, 0.1, 1.2 + rand() * 1.4);
}

// Terrace beds.
const MIX = [['ixora', 'heliconia'], ['broadleaf-cluster', 'ti-plant'], ['bougainvillea', 'ixora'], ['heliconia', 'ti-plant', 'ixora']];
BEDS.forEach((bed, n) => {
  const y = LEVELS[bed.t] + bed.h - 0.1;
  const line = (f: number) => bed.outer.map((p, i): Vec3 => { const q = mix(p, bed.inner[i], f); return [q[0], y, q[1]]; });
  if (bed.kind === 0 || bed.t < 2 && bed.kind === 3) lines.push({ species: 'hedge-low', points: line(0.5), opts: { scale: [0.9, 1.1], seed: n } });
  else {
    lines.push({ species: MIX[bed.kind][0], points: line(0.35), opts: { spacing: 1.0, jitter: 0.2, scale: [0.8, 1.15], seed: n } });
    lines.push({ species: MIX[bed.kind][1], points: line(0.7), opts: { spacing: 1.1, jitter: 0.2, scale: [0.8, 1.15], seed: n + 50 } });
  }
  if (bed.t === 2 && n % 2 === 0) {
    const p = bed.mid[Math.floor(bed.mid.length / 2)];
    if (Math.abs(p[1]) > 16) add(n % 4 ? 'frangipani' : 'red-sealing-wax-palm', p, y, 3.6);
  }
});

export default { frame: FRAME, plants, lines };
