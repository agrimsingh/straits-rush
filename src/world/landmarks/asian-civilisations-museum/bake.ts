// Night fittings traced into the lightmap: uplights on the ledge, wall lanterns, loggia and canopy downlights.
import { defineBake, tierSurfaces, type BakeLight } from '../_kit/kit';
import { M } from './look';
import { at, dirOf, hash, KWEK, onEdge, PORCHES, PORTAL, SKYLIGHTS, STEPS, TOWER_FACES, WING, Y } from './plan';
import { ELEVS, LANTERN_Y, lanternX } from './schedule';
import { LAMPS } from './site';

const WARM = 0xfff4e8, LAMP = 0xffe6c8;
const up = { type: 'uplight' as const, color: WARM, soften: 0.45, wrap: 0.35, radius: 0.2, feather: 0.8 };

function lights(): BakeLight[] {
  const out: BakeLight[] = [];
  for (const e of ELEVS) {
    const { f, light: k } = e;
    if (!k) continue;
    const P = (s: number, y: number, o: number) => at(f, s, y, o);
    for (const q of e.bays) {
      const v = 0.9 + 0.2 * hash(f.i * 13 + q.i);
      // Uplights stand clear of the pedestals, either side of each window. Secondary faces light every other bay.
      if (k > 0.7 || q.i % 2 === 0) for (const s of [-1, 1]) {
        const px = q.c + s * (q.w / 2 + 0.75);
        if (px < 0.3 || px > f.L - 0.3) continue;
        out.push({ ...up, pos: P(px, Y.ledge + 0.2, 1.3), target: P(px + s * 0.3, Y.cap, 0.1), cone: 26, intensity: 0.9 * k * v, reach: 2.0, range: 10 });
      }
      // soft fill on the entrance front stands in for the spill that keeps its pilasters from going black
      if (e.loggia) out.push({ type: 'point', pos: P(q.c, 10.5, 4), color: WARM, intensity: 0.2 * k, reach: 4, range: 10, wrap: 0.3, shadows: false });
      if (k > 0.7) out.push({ type: 'strip', points: [P(q.c - 0.6, Y.win1 + 0.85, 0.6), P(q.c + 0.6, Y.win1 + 0.85, 0.6)], dir: dirOf(f, 0, 1, -0.6), cone: 50, feather: 0.4, color: WARM, intensity: 1.6 * k, reach: 0.8, range: 3.5, wrap: 0.4, spacing: 0.4 });
      if (q.ground === 'loggia') {
        out.push({ type: 'point', pos: P(q.c, 4.8, -(e.loggia ? 3.4 : 1.2)), color: LAMP, intensity: 1.25, reach: 2.4, range: 8, radius: 0.4, soften: 0.4, wrap: 0.3 });
      }
    }
    out.push({ type: 'strip', points: [P(0.5, Y.cap + 0.1, 1.4), P(f.L - 0.5, Y.cap + 0.1, 1.4)], dir: dirOf(f, 0, 0.6, -1), color: WARM, intensity: (e.loggia ? 1.2 : 0.55) * k, reach: 1.4, range: 4, wrap: 0.4, soften: 0.5, spacing: 1.5, shadows: false });
    for (const i of e.lanterns) out.push({ type: 'point', pos: P(lanternX(e, i), LANTERN_Y, 0.5), color: WARM, intensity: (e.loggia ? 2.0 : 1.6) * Math.max(k, 0.8), reach: 0.85, range: 5, radius: 0.15, wrap: 0.35, soften: 0.15 });
  }
  for (const f of TOWER_FACES) if (f.rank === 2) for (let i = 1; i < f.bays; i++)
    out.push({ ...up, pos: at(f, i * f.pitch + 0.6, Y.parapet + 0.5, 0.8), target: at(f, i * f.pitch + 0.4, Y.upCap, 0), cone: 22, intensity: 1.5, reach: 2, range: 7 });
  for (let x = WING.c0 + 2.3; x < WING.c1 - 1; x += 9.2) out.push({ type: 'spot', pos: [x, Y.canopy - 0.2, WING.glass + 2], cone: 55, color: LAMP, intensity: 1.2, reach: 3, range: 8, wrap: 0.3, share: x > 8 && x < 18 ? 'arcade' : undefined });
  out.push({ type: 'strip', points: [[WING.core + 1, 3, WING.glass + 0.4], [PORTAL.o0 - 1, 3, WING.glass + 0.4]], color: LAMP, intensity: 0.4, reach: 1.5, range: 6, shadows: false, spacing: 4 });
  out.push({ type: 'strip', points: [[PORTAL.i0 + 1, 3, WING.glass + 0.4], [PORTAL.i1 - 1, 3, WING.glass + 0.4]], color: WARM, intensity: 0.4, reach: 2, range: 7, shadows: false, spacing: 3 });
  // grazers at the foot of each portal cheek
  for (const [o, i, s] of [[PORTAL.o0, PORTAL.i0, 1], [PORTAL.o1, PORTAL.i1, -1]]) for (const t of [0.25, 0.5, 0.75]) {
    const x = i + (o - i) * t, z = WING.glass + (WING.front - WING.glass) * t;
    out.push({ ...up, pos: [x + s * 0.4, Y.terrace + 0.1, z + 0.4], target: [x, Y.canopy, z], cone: 24, intensity: 1.2, reach: 1.2, range: 5 });
  }
  SKYLIGHTS.forEach(([x, z], i) => { if (i % 2 === 0) out.push({ type: 'point', pos: [x, Y.canopy + WING.slab + 0.3, z], color: WARM, intensity: 0.5, reach: 1.2, range: 4, shadows: false }); });
  const [sx, sz] = onEdge(STEPS.s, -1.5);
  out.push({ type: 'point', pos: [sx, 3, sz], color: LAMP, intensity: 0.5, reach: 4, range: 12, shadows: false });
  out.push({ type: 'strip', points: [[KWEK.x0 + 1, 3, KWEK.z0 + 3.5], [KWEK.x1 - 1, 3, KWEK.z0 + 3.5]], color: LAMP, intensity: 0.6, reach: 1.5, range: 6, shadows: false });
  for (const p of PORCHES) out.push({ type: 'point', pos: [(p.x0 + p.x1) / 2, 4.5, (p.z0 + p.z1) / 2], color: LAMP, intensity: 1.4, reach: 2, range: 7 });
  for (const [x, z] of LAMPS) out.push({ type: 'point', pos: [x, 4.3, z], color: LAMP, intensity: 0.7, reach: 3, range: 9, shadows: false });
  return out;
}

let cache: BakeLight[] | undefined;
export default defineBake({
  lights: () => (cache ??= lights()), size: [2048, 1024, 0], aoRadius: 3.5, aoFloor: 0.15, rays: 32, bounce: 0.4, spill: 0.3, maxLight: 8,
  tiers: {
    high: { surfaces: tierSurfaces(M, { trim: { scanStrength: 0.5 }, roof: { scanStrength: 1.2 }, pave: { scanStrength: 1.15 }, retain: { scanStrength: 0.9 } }) },
    ultra: { surfaces: tierSurfaces(M, { wall: { scanStrength: 0.45 }, base: { scanStrength: 0.45 }, paveIn: { roughness: 0.24 } }) },
  },
  regions: [{ test: (_x, y) => y > -0.6 }],
});
