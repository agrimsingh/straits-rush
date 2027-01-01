// Fixtures baked into the roof: an uplight at every pilaster, spill from lit rooms, the Lighthouse lamps and the attic floods.
import { defineBake, type BakeLight, type Vec3 } from '../../_kit/kit';
import { H, northF, southF, type Fr } from '../plan';
import { edgeF, dist } from './geo';
import { AT, ATTIC, ATTIC_LOW, HOUSE, HS, JOIN, RUNS, Y, bayX, hash, openHalf, roomLevel } from './layout';
import { TENTS } from './lighthouse';
import { atticCount, atticX } from './lower';

const WARM = 0xffcfa0, ROOM = 0xffb070;
/** Room light from deep amber to neutral white, matching rfLamp in the shader. */
const ROOMS = [0xff9a48, 0xffa85c, 0xffb470, 0xffc48c, 0xffdcb8];
const P = (f: Fr, s: number, y: number, o: number): Vec3 => { const p = f.at(s, o); return [p[0], y, p[1]]; };
const D = (f: Fr, s: number, y: number, o: number): Vec3 => [f.d[0] * s + f.n[0] * o, y, f.d[1] * s + f.n[1] * o];

const lights: BakeLight[] = [];
for (const r of RUNS) {
  if (!r.n) continue;
  const k0 = r.kind === 'bays' ? 1 : 0.7, d = r.kind === 'pavilion' ? 0.5 : 0.34;
  for (let k = 0; k <= r.n; k++) {
    const x = Math.min(r.L - 0.6, Math.max(0.6, r.s0 + k * r.step)), v = k0 * (0.7 + 0.6 * hash(r.i * 7 + k)), lean = (hash(r.i * 3 + k * 1.9) - 0.5) * 0.3;
    lights.push({ type: 'uplight', pos: P(r.F, x, Y.floor + 0.2, d + 0.6), target: P(r.F, x + lean, Y.floor + 2.2, d), cone: 17 + 6 * hash(k + r.i * 13), feather: 0.6, color: WARM, intensity: 4.0 * v, reach: 1.5, range: 7, soften: 0.2, wrap: 0.15, radius: 0.08 });
  }
  for (let k = 0; k < r.n; k++) {
    const l = roomLevel(r, k);
    if (l < 0.2) continue;
    lights.push({ type: 'area', pos: P(r.F, bayX(r, k), 33.7, 0.15), u: D(r.F, openHalf(r) * 0.8, 0, 0), v: [0, 0.8, 0], dir: D(r.F, 0, 0, 1), color: ROOMS[Math.floor(hash(r.i * 5 + k * 2.3) * 5)], intensity: 0.8 * l, reach: 1.2, range: 4, shadows: false });
  }
}
// Attic floods.
ATTIC.forEach((a, i) => {
  const n = atticCount(i), c = ATTIC[(i + 1) % ATTIC.length];
  if (!n) return;
  const f = edgeF(a, c), L = dist(a, c);
  for (let k = 0; k <= n; k++) {
    const x = k === 0 ? 0.8 : k === n ? L - 0.8 : (atticX(L, n, k - 1) + atticX(L, n, k)) / 2;
    lights.push({ type: 'uplight', pos: P(f, x, AT.y0 + 0.25, i === 0 ? 0.8 : 1.1), target: P(f, x, AT.y0 + 3.2, 0), cone: 18, feather: 0.6, color: WARM, intensity: 3.6 * (0.6 + 0.8 * hash(i * 9 + k)), reach: 1.8, range: 9, soften: 0.3, wrap: 0.15, radius: 0.1 });
  }
});
// Floods at the foot of the attic base.
{
  const f = edgeF(ATTIC_LOW[0], ATTIC_LOW[1]), L = dist(ATTIC_LOW[0], ATTIC_LOW[1]);
  for (const k of [-1.8, 1.8]) lights.push({ type: 'uplight', pos: P(f, L / 2 + k, H.deck + 0.3, 0.9), target: P(f, L / 2 + k, H.deck + 3.4, 0), cone: 20, feather: 0.6, color: WARM, intensity: k < 0 ? 4.2 : 3, reach: 2, range: 10, soften: 0.3, wrap: 0.15, radius: 0.1 });
}
// Lamps on the end terraces.
for (const [x, z] of [[4.6, -21.9], [-3.5, -16.6], [6.5, -16.6]]) lights.push({ type: 'point', pos: P(northF, x, Y.floor + 1.2, z), color: WARM, intensity: 0.8, reach: 1.5, range: 5, radius: 0.2 });
lights.push({ type: 'strip', points: [P(northF, JOIN.north.x0 + 1, Y.floor + 0.15, JOIN.north.front - 1.5), P(northF, JOIN.north.x1 - 1, Y.floor + 0.15, JOIN.north.front - 1.5)], dir: D(northF, 0, 1, 0.6), color: WARM, intensity: 0.7, reach: 0.8, range: 3 });
lights.push({ type: 'strip', points: [P(southF, JOIN.south.x0 + 1, Y.floor + 0.15, JOIN.south.front - 1.5), P(southF, JOIN.south.x1 - 1, Y.floor + 0.15, JOIN.south.front - 1.5)], dir: D(southF, 0, 1, 0.6), color: WARM, intensity: 0.6, reach: 0.8, range: 3 });
// Lighthouse.
for (const [x, z] of [...TENTS, [-1.4, 1.6], [1.4, 1.6], [0, -1.2]])
  lights.push({ type: 'point', pos: P(HOUSE, x, HS.eave - 0.5, z), color: 0xffc890, intensity: 1.5, reach: 1.6, range: 6, soften: 0.4, wrap: 0.4, radius: 0.2 });
lights.push({ type: 'strip', points: [P(HOUSE, -HS.w, HS.deck + 0.9, HS.d + 0.2), P(HOUSE, HS.w, HS.deck + 0.9, HS.d + 0.2)], color: WARM, intensity: 0.8, reach: 0.8, range: 3, shadows: false });
lights.push({ type: 'area', pos: P(HOUSE, 0, HS.floor + 1.5, HS.d + 0.6), u: D(HOUSE, 6, 0, 0), v: [0, 1.2, 0], dir: D(HOUSE, 0, 0, 1), color: ROOM, intensity: 0.8, reach: 1.5, range: 5, shadows: false });
for (const k of [-1, 1]) lights.push({ type: 'area', pos: P(HOUSE, k * (HS.w + 0.5), HS.floor + 1.5, 0), u: D(HOUSE, 0, 0, 3.5), v: [0, 1.2, 0], dir: D(HOUSE, k, 0, 0), color: ROOM, intensity: 0.6, reach: 1.5, range: 4, shadows: false });

export default defineBake({ folder: 'fullerton/roof/r3', lights, size: [2048, 1024, 0], aoRadius: 3.5, rays: 40, bounce: 0.7, spill: 0, vertexAo: 0.3, ground: 23 });
