import { defineBake, surfaces, type BakeLight, type Surface } from '../../_kit/kit';
import { BAYS, bayDir, bayP, beamOf, CANOPY_Y, finned, FLOOR, hasRoom, potsOf, UPPER } from '../podium-front';
import { frontMats, mats } from '../podium-mats';
import { HALLS } from '../podium-plan';

const F = frontMats(), M = mats(0);
const WARM = 0xffc088, SOFT = 0xffd6a8;
const L: BakeLight[] = [];

for (const q of BAYS.flat()) {
  const top = beamOf(HALLS[q.hall]), cx = (q.x0 + q.x1) / 2, hw = (q.x1 - q.x0) / 2;
  const P = (x: number, y: number, z: number) => bayP(q, x, y, z);
  const vary = 0.7 + 0.6 * ((q.r * 13.1) % 1);
  // soft uplight washing each pier
  const px = q.i === 0 ? 0.7 : 0;
  L.push({ type: 'uplight', pos: P(px, 1.2, 1.6), target: P(px, 9, 0.2), color: SOFT, intensity: 1.3, reach: 4, range: 18, cone: 35, feather: 1, radius: 0.6, soften: 0.6, wrap: 0.3 });
  // downlights in the overhang
  L.push({ type: 'spot', pos: P(cx, top - 0.4, -3.5), dir: bayDir(q, 0, -1, -0.35), color: SOFT, intensity: 1.0 * vary, reach: 7, range: 22, cone: 50, feather: 0.9, radius: 1, soften: 0.5 });
  L.push({ type: 'strip', points: [P(q.x0 + 1, top - 2.5, q.z + 2.5), P(q.x1 - 1, top - 2.5, q.z + 2.5)], dir: [0, 1, 0], color: WARM, intensity: 0.7 * vary, reach: 2.5, range: 10, spacing: 4, shadows: false });
  if (q.upper === 'decks') {
    const h = (top - FLOOR) / 5;
    for (let k = 0; k < 5; k++) {
      const lv = [0.9, 0.35, 1.1, 0.55, 0.15][(k + (q.i > 3 ? 2 : 0)) % 5];
      L.push({ type: 'point', pos: P(cx, FLOOR + k * h + 2.2, q.z - 1.5), color: k % 2 ? 0xffe0b8 : 0xffc890, intensity: 1.4 * lv, reach: 4, range: 12, radius: 1, shadows: false });
    }
    continue;
  }
  if (hasRoom(q)) {
    // spill from the shop windows
    const big = q.ground === 'lobby';
    L.push({ type: 'area', pos: P(cx, 2.6, q.z + 0.5), u: bayDir(q, hw * 0.9, 0, 0), v: [0, 1.8, 0], dir: bayDir(q, 0, 0, 1), color: q.ground === 'boutique' ? 0xffdcb0 : WARM, intensity: (big ? 2.0 : 1.1) * vary, reach: 3, range: 14 });
    if (potsOf(q).length) L.push({ type: 'point', pos: P(cx, 3.6, q.z - 2.5), color: WARM, intensity: 1.8, reach: 3.5, range: 10, shadows: false, only: [F.void], share: 'shop' });
    L.push({ type: 'point', pos: P(q.ex, 3.8, q.z - q.ed / 2), color: WARM, intensity: 2.5, reach: 1.5, range: 6, radius: 0.4, shadows: false });
  } else if (q.ground === 'lightbox') {
    // blue spill from the Artwall onto the paving and canopy
    L.push({ type: 'area', pos: P(cx, 2.8, q.z + 0.6), u: bayDir(q, hw, 0, 0), v: [0, 2.2, 0], dir: bayDir(q, 0, 0, 1), color: 0x3040ff, intensity: 2.0, reach: 4, range: 16 });
  } else {
    L.push({ type: 'point', pos: P(q.x1 - 1.6, 3.1, q.z + 0.4), color: WARM, intensity: 1.5, reach: 1.5, range: 6, shadows: false });
  }
  if (q.upper === 'portal') {
    L.push({ type: 'area', pos: P(cx, (6 + top) / 2, q.z + 0.8), u: bayDir(q, hw * 0.9, 0, 0), v: [0, (top - 6) / 2.2, 0], dir: bayDir(q, 0, 0, 1), color: WARM, intensity: 1.8, reach: 4, range: 20 });
    for (const x of [q.x0 + 0.8, q.x1 - 0.8]) L.push({ type: 'uplight', pos: P(x, 1, q.z + 1.2), color: WARM, intensity: 2, reach: 5, range: 20, cone: 45, feather: 1, soften: 0.6, wrap: 0.5, shadows: false });
  } else if (q.ground === 'lightbox') {
    if (finned(q)) L.push({ type: 'strip', points: [P(q.x0 + 1, UPPER + 0.5, q.z + 4), P(q.x1 - 1, UPPER + 0.5, q.z + 4)], dir: [0, 1, 0], color: 0x7088ff, intensity: 0.8, reach: 5, range: 14, spacing: 4, shadows: false });
  } else if (q.upper !== 'corner') {
    for (const f of [0.25, 0.75]) L.push({ type: 'spot', pos: P(q.w * f, CANOPY_Y - 0.3, -4.5), dir: [0, -1, 0], color: WARM, intensity: 1.6, reach: 5, range: 10, cone: 55, feather: 0.9, radius: 0.5, shadows: false });
  }
  if (q.upper === 'clad' || q.upper === 'bands' || q.upper === 'solid') {
    L.push({ type: 'strip', points: [P(q.x0 + 1, UPPER + 0.3, q.z + 1.2), P(q.x1 - 1, UPPER + 0.3, q.z + 1.2)], dir: bayDir(q, 0, 1, -0.5), color: WARM, intensity: 1.2 * vary, reach: 3, range: 12, spacing: 3, soften: 0.5, wrap: 0.4, shadows: false });
  }
}

const lit = new Set<Surface>(Object.values(F));

export default defineBake({
  lights: L,
  surfaces: surfaces(M, {
    wall: 'render', pier: 'render',
    white: 'render', concrete: 'concrete', stone: 'cast-stone', gable: 'metal-painted', clad: 'metal-painted',
  }),
  // Alternating densities keep neighbouring floor and soffit strips from merging into one oversized chart.
  regions: [0, 1, 2].map((k) => ({ density: 1 - k * 0.01, test: (x: number, _y: number, z: number, s: Surface) => lit.has(s) && ((Math.floor((z + x * 0.3) / 14) % 3) + 3) % 3 === k })),
  size: [2560, 1024, 0],
  aoRadius: 3.5,
  spill: 0.6,
  lightGain: 0.4,
});
