// Occlusion and shadowed spill for the rebuilt frontage. The shader adds the fittings' own washes.
import { defineBake, surfaces, type BakeLight, type Surface } from '../_kit/kit';
import { RB, RB_KIND } from './mbs-race-rebuild-look';
import { rmats } from './mbs-race-rebuild-mats';
import { CAN_Y, isExpo, LEDGE0, LOW, RALL, U0, UP } from './mbs-race-rebuild-plan';
import { bayDir, bayP, potsOf } from './podium-front';
import { mats } from './podium-mats';

const R = rmats(), M = mats(0);
const WARM = 0xffc890, SOFT = 0xffdcc0;
const L: BakeLight[] = [];

for (const q of RALL) {
  const cx = (q.x0 + q.x1) / 2, hw = (q.x1 - q.x0) / 2, P = (x: number, y: number, z: number) => bayP(q, x, y, z);
  const vary = 0.8 + 0.4 * ((q.r * 13.1) % 1);
  L.push({ type: 'uplight', pos: P(q.p0, 1.2, 1.6), target: P(q.p0, 9, 0.2), color: SOFT, intensity: 1.0, reach: 4, range: 16, cone: 35, feather: 1, radius: 0.6, soften: 0.6, wrap: 0.3 });
  if (q.up === UP.decks) continue;
  if (q.up !== UP.box) L.push({ type: 'spot', pos: P(cx, q.top - 0.4, -3.5), dir: bayDir(q, 0, -1, -0.35), color: SOFT, intensity: 0.9 * vary, reach: 7, range: 22, cone: 50, feather: 0.9, radius: 1, soften: 0.5 });
  const h = Math.min(q.ceil, 10) - 0.6;
  if (q.lev > 0) {
    L.push({ type: 'area', pos: P(cx, 0.4 + h / 2, q.gz + 0.6), u: bayDir(q, hw * 0.9, 0, 0), v: [0, h / 2, 0], dir: bayDir(q, 0, 0, 1), color: WARM, intensity: 1.2 * q.lev, reach: 3.5, range: 14 });
    if (potsOf(q).length) L.push({ type: 'point', pos: P(cx, 3.6, q.gz - 2.5), color: WARM, intensity: 1.8, reach: 3.5, range: 10, shadows: false, only: [R.void], share: 'shop' });
  } else if (q.low === LOW.art) {
    L.push({ type: 'area', pos: P(cx, 2.8, q.gz + 0.6), u: bayDir(q, hw, 0, 0), v: [0, 2.2, 0], dir: bayDir(q, 0, 0, 1), color: 0x4050ff, intensity: 1.4, reach: 4, range: 14 });
  }
  if (q.canopy) for (const f of [0.25, 0.75]) L.push({ type: 'spot', pos: P(q.w * f, CAN_Y - 0.4, -4.5), dir: [0, -1, 0], color: SOFT, intensity: 1.2, reach: 5, range: 10, cone: 55, feather: 0.9, radius: 0.5, shadows: false });
  if (isExpo(q)) L.push({ type: 'spot', pos: P(cx, LEDGE0 - 1, -4.5), dir: [0, -1, 0], color: SOFT, intensity: 0.8, reach: 6, range: 12, cone: 55, feather: 0.9, radius: 0.8, shadows: false });
  else if (q.up === UP.solid || q.up === UP.course || q.up === UP.bands) L.push({ type: 'strip', points: [P(q.x0 + 1, U0 + 0.4, q.gz + 2.2), P(q.x1 - 1, U0 + 0.4, q.gz + 2.2)], dir: bayDir(q, 0, 1, -0.5), color: WARM, intensity: 0.9 * vary, reach: 3, range: 12, spacing: 3, soften: 0.5, wrap: 0.4, shadows: false });
}

const lit = (s: Surface) => s.spec.shift === RB_KIND && s.spec.uber === R.frame.uber && (s.spec.params?.[0] ?? 99) <= RB.louvre;

export default defineBake({
  folder: 'marina-bay-sands/podium/rebuild1',
  lights: L,
  surfaces: surfaces(M, { wall: 'render', pier: 'render', white: 'render', concrete: 'concrete', stone: 'cast-stone', gable: 'metal-painted', clad: 'metal-painted' }),
  // Alternating densities keep neighbouring floor and soffit strips from merging into one oversized chart.
  regions: [0, 1, 2].map((k) => ({ density: 1 - k * 0.01, test: (x: number, _y: number, z: number, s: Surface) => lit(s) && ((Math.floor((z + x * 0.3) / 14) % 3) + 3) % 3 === k })),
  size: [2048, 1024, 0],
  aoRadius: 3.5,
  spill: 0,
  lightGain: 0.4,
});
