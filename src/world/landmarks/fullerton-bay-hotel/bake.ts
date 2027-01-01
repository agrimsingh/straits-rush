// Night fittings traced into the lightmap: pier uplights, porch and canopy downlights, spill from the balcony fins.
import { defineBake, tierSurfaces, type BakeLight } from '../_kit/kit';
import { bayX, CLEAR, roomLit } from './hotel';
import { M } from './look';
import { ARCADES } from './pier';
import { at, atE, CANOPY, CORE, DECK, dirOf, E, ELEVS, H, hash, LINK, lvl, P, PORTAL, PORTAL_Y, PORCH, PZ, RY, TERRACE, WATER, WINGS } from './plan';
import { BAR } from './roof';

const WARM = 0xffdcb4, LAMP = 0xffc890, WHITE = 0xfff0dc;
const up = { type: 'uplight' as const, color: WARM, soften: 0.35, wrap: 0.3, radius: 0.15, feather: 0.7 };

function lights(): BakeLight[] {
  const out: BakeLight[] = [];
  for (const a of ARCADES) {
    const k = a.light, Q = (s: number, y: number, o: number) => at(a, s, y, o);
    for (let i = 1; i < a.bays; i++) {
      const x = i * a.pitch, v = 0.85 + 0.3 * hash(i + a.rot * 7);
      out.push({ ...up, pos: Q(x, DECK + 0.2, 0.8), target: Q(x, P.wall, 0), cone: 30, intensity: 6 * k * v, reach: 2.8, range: 10 });
      out.push({ type: 'point', pos: Q(x, P.spring + 0.3, 0.5), color: 0xffb890, intensity: 0.8 * k, reach: 0.9, range: 3.5, shadows: false });
    }
    // one lamp in the aisle of every bay
    for (let i = 0; i < a.bays; i++) out.push({ type: 'point', pos: Q((i + 0.5) * a.pitch, P.wall - 0.6, -1.8), color: LAMP, intensity: (1.1 + 0.7 * hash(i * 3 + a.rot)) * k, reach: 2.8, range: 8, radius: 0.3, soften: 0.3 });
    out.push({ type: 'strip', points: [Q(0.5, P.wall - 0.5, 0.6), Q(a.L - 0.5, P.wall - 0.5, 0.6)], dir: dirOf(a, 0, 1, -0.6), color: WARM, intensity: 0.8 * k, reach: 1.0, range: 3.5, wrap: 0.3, spacing: 3 });
  }
  // gable wash from behind the parapet
  for (const z of [-9, -4.5, 0, 4.5, 9]) out.push({ ...up, pos: [P.gable + 1.6, P.eave - 0.1, PZ + z], target: [P.gable, 10, PZ + z * 0.7], cone: 45, intensity: 1.5, reach: 3.5, range: 12 });
  out.push({ type: 'strip', points: [[P.roof0 + 10, P.eave, PZ - 12], [P.gable - 2, P.eave, PZ - 12]], dir: [0, 1, 0.6], color: WARM, intensity: 1.2, reach: 2.5, range: 7, spacing: 4, shadows: false });

  // entrance
  for (let z = -11; z <= 11; z += 5.5) out.push({ type: 'spot', pos: [CANOPY.x0 + 3.5, PORTAL_Y.canopy - 0.2, PZ + z], cone: 60, color: LAMP, intensity: 1.1, reach: 3, range: 8, wrap: 0.3, share: z === 0 ? 'arcade' : undefined });
  for (const z of [-11, -5, 5, 11]) out.push({ ...up, pos: [PORTAL.x0 - 1.5, PORTAL_Y.canopy + 1, PZ + z], target: [PORTAL.x0, PORTAL_Y.top, PZ + z * 0.8], cone: 35, intensity: 1.2, reach: 3, range: 9 });
  out.push({ type: 'point', pos: [PORTAL.x0 + 4, 5, PZ], color: LAMP, intensity: 0.8, reach: 4, range: 12, radius: 0.5 });
  for (const w of WINGS) for (const x of [w.x0 - 1.2, w.x1 + 1.2]) out.push({ ...up, pos: [x, 0.4, (w.z0 + w.z1) / 2], target: [x < w.x0 ? w.x0 : w.x1, 7, (w.z0 + w.z1) / 2], cone: 50, intensity: 2.2, reach: 4.5, range: 13 });
  // the north wing's end faces the causeway approach
  const nw = WINGS[0], wx = (nw.x0 + nw.x1) / 2;
  out.push({ ...up, pos: [wx, 0.4, nw.z0 - 2.2], target: [wx, 7, nw.z0], cone: 55, intensity: 2.4, reach: 5, range: 13 });

  // porch
  const n = E.n, under = lvl(n.first) - PORCH.beam;
  for (const t of PORCH.cols) {
    const s = n.s0 + (n.s1 - n.s0) * t;
    out.push({ ...up, pos: atE(n, s, PORCH.floor + 0.2, -0.1), target: atE(n, s, under, -1.2), cone: 30, intensity: 2.4, reach: 3, range: 9 });
  }
  out.push({ type: 'strip', points: [atE(n, n.s0 + 2, under - 0.5, -4.5), atE(n, n.s1 - 2, under - 0.5, -4.5)], color: LAMP, intensity: 0.9, reach: 2.5, range: 9, spacing: 4, shadows: false });

  // faint spill from the fins and lit rooms
  for (const e of ELEVS) {
    if (e.lower === 'core') continue;
    for (let l = e.first; l < H.levels; l++) {
      const y = lvl(l);
      out.push({ type: 'strip', points: [atE(e, e.s0 + 1, y + 1.5, -0.5), atE(e, e.s1 - 1, y + 1.5, -0.5)], color: WHITE, intensity: 0.12, reach: 1, range: 3, spacing: 5, shadows: false });
      for (let i = 0; i < e.bays; i++) {
        const r = roomLit(e, i, l);
        if (r) out.push({ type: 'point', pos: atE(e, bayX(e, i + 0.5), y + CLEAR - 0.6, -1.2), color: LAMP, intensity: 0.6 * r, reach: 1.5, range: 4, shadows: false });
      }
    }
  }
  for (const z of [CORE.z0 + 2, CORE.z1 - 2]) out.push({ type: 'strip', points: [[CORE.x0 - 0.8, 2, z], [CORE.x0 - 0.8, 28, z]], color: LAMP, intensity: 0.35, reach: 1.5, range: 5, spacing: 4, shadows: false });

  // rooftop bar and terrace
  out.push({ type: 'strip', points: [[29, RY + 2.8, BAR.z0 + 1], [29, RY + 2.8, BAR.z1 - 1]], color: 0xff8060, intensity: 1.8, reach: 3, range: 8, spacing: 4, shadows: false });
  out.push({ type: 'strip', points: [[CORE.x1 + 1.2, RY + 4, CORE.z0 + 2], [CORE.x1 + 1.2, RY + 4, CORE.z1 - 2]], color: LAMP, intensity: 0.6, reach: 2, range: 7, spacing: 4, shadows: false });
  out.push({ type: 'strip', points: [[LINK.x1 + 1, 3, LINK.z0], [LINK.x1 + 1, 3, LINK.z1]], color: LAMP, intensity: 0.5, reach: 2.5, range: 8, spacing: 4, shadows: false });
  out.push({ type: 'strip', points: [[TERRACE.x1 - 1.8, 0.8, TERRACE.z0 + 1], [TERRACE.x1 - 1.8, 0.8, TERRACE.z1 - 1]], color: LAMP, intensity: 0.3, reach: 1, range: 4, spacing: 5, shadows: false });
  return out;
}

let cache: BakeLight[] | undefined;
export default defineBake({
  lights: () => (cache ??= lights()), size: [2048, 1024, 0], aoRadius: 3.5, aoFloor: 0.15, rays: 32, bounce: 0.4, spill: 0.3, maxLight: 8, ground: WATER,
  tiers: {
    high: { surfaces: tierSurfaces(M, { timber: { scanStrength: 0.75 }, grey: { scanStrength: 0.8 }, stone: { scanStrength: 0.7 }, deck: { scanStrength: 0.7 }, pave: { scanStrength: 1.1 } }) },
    ultra: { surfaces: tierSurfaces(M, { wall: { scanStrength: 0.45 }, roof: { scanStrength: 0.6 }, pile: { scanStrength: 0.9 } }) },
  },
});
