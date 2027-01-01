import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { FEET, foot } from './disc';
import { ARC, CX, CZ, DECK, DISC, DOORS, INSET, LOBBY, PAVS, PORCH, PORCH_END, PORCH_SIDE, PX1, TOP } from './plan';

const warm = { color: 0xffd8b0, soften: 0.2, wrap: 0.2, radius: 0.3 };
const cool = { color: 0xd8e4ff, soften: 0.5, wrap: 0.35, radius: 0.6 };


const lights: BakeLight[] = [];
// Downlights in the arcade.
for (const p of PAVS) {
  const run = (a: Vec3, e: Vec3) => lights.push({ ...warm, type: 'strip', points: [a, e], dir: [0, -1, 0], intensity: 0.5, reach: 2.5, range: 8, spacing: 4 });
  const y = ARC - 0.3, i = INSET - 1.0;
  if (p.open.includes('w')) run([p.x0 + i, y, p.z0 + i], [p.x0 + i, y, p.z1 - i]);
  if (p.open.includes('e') && p.x1 < PX1) run([p.x1 - i, y, p.z0 + i], [p.x1 - i, y, p.z1 - i]);
  if (p.open.includes('n')) run([p.x0 + i, y, p.z0 + i], [p.x1 - i, y, p.z0 + i]);
  if (p.open.includes('s')) run([p.x0 + i, y, p.z1 - i], [p.x1 - i, y, p.z1 - i]);
}
// Entrances.
for (const [x, z, dx, dz, hw] of DOORS) {
  const P = (s: number, y: number, o: number): Vec3 => [x + dx * o + dz * s, y, z + dz * o - dx * s];
  const r = dx ? PORCH_END : PORCH_SIDE;
  for (const s of [-3.5, 3.5]) {
    lights.push({ ...warm, type: 'point', pos: P(s, PORCH - 0.6, r / 2), intensity: 0.7, reach: 3.5, range: 11, share: s > 0 ? 'arcade' : false });
    lights.push({ ...warm, type: 'point', pos: P(s, 4.4, -LOBBY / 2), intensity: 0.9, reach: 3.5, range: 11 });
  }
  lights.push({ ...warm, type: 'area', pos: P(0, 14, 1.5), u: [dz * hw, 0, -dx * hw], v: [0, 7, 0], dir: [dx, 0, dz], intensity: 0.25, reach: 4, range: 12 });
}
// Cool uplight into the underside of the disc.
for (const a of FEET) {
  const [x, , z] = foot(a), ux = Math.cos(a), uz = -Math.sin(a);
  lights.push({ ...cool, type: 'uplight', pos: [x + ux * 2.5, TOP + 1.2, z + uz * 2.5], target: [CX + ux * 27, DISC.louvY, CZ + uz * 27], cone: 32, feather: 0.9, intensity: 2.2, reach: 10, range: 26 });
  lights.push({ ...cool, type: 'uplight', pos: [x - ux * 3, TOP + 1.2, z - uz * 3], target: [CX + ux * 8, DISC.under, CZ + uz * 8], cone: 40, feather: 0.9, intensity: 1.4, reach: 5, range: 14 });
}
// A few lamps on the terrace.
for (const s of [-1, 1]) for (const x of [-12, 2, 36, 50]) lights.push({ ...warm, type: 'point', pos: [x, DECK + 1, CZ + s * 30], intensity: 0.5, reach: 2, range: 6 });

export default defineBake({ lights, size: [2048, 1024, 0], aoRadius: 3, bounce: 0.7, spill: 0.3, maxLight: 6 });
