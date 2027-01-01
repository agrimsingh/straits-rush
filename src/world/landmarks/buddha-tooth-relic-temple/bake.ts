// Baked occlusion and night light. Scans and per-surface weights live in mats.ts; fixtures are recorded
// by the builders themselves so that every uplight sits in its bay.
import { defineBake, type BakeLight, type Lod, type Vec3 } from '../_kit/kit';
import type { Fixture } from './g';

const GOLD = 0xffb850, AMBER = 0xffa050, WARM = 0xffc890;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function toLight(f: Fixture): BakeLight {
  switch (f.kind) {
    case 'up':
      return { type: 'uplight', pos: f.p, target: f.t, color: GOLD, intensity: 5.5 * f.k, reach: 1.3, range: 5.5, cone: 30, feather: 0.8, soften: 0.15, wrap: 0.2, radius: 0.1 };
    case 'eave':
      return { type: 'strip', points: [f.p, f.q!], dir: sub(f.t, f.p), color: AMBER, intensity: 2.2 * f.k, reach: 1.1, range: 3.2, spacing: 0.6, cone: 50, feather: 0.8, soften: 0.15, wrap: 0.2 };
    case 'walk':
      // canopy downlight on the route sides, washing the wall and the paving
      return { type: 'spot', pos: f.p, target: f.t, color: 0xffb070, intensity: 2.4 * f.k, reach: 2.2, range: 5.5, cone: 40, feather: 0.8, soften: 0.2, wrap: 0.25 };
    case 'down':
      return f.q
        ? { type: 'strip', points: [f.p, f.q], dir: sub(f.t, f.p), color: WARM, intensity: 1.6 * f.k, reach: 2.0, range: 5, spacing: 2.5, soften: 0.2, wrap: 0.2 }
        : { type: 'spot', pos: f.p, target: f.t, color: WARM, intensity: 2.2 * f.k, reach: 2.2, range: 5.5, cone: 38, feather: 0.8, soften: 0.2, wrap: 0.2 };
  }
}

/** Filled by build.ts, which always runs before the lights are read. */
export const fixtures: Fixture[][] = [[], [], []];
// Spill onto the surrounding pavement; the temple's own share is already in the lightmap.
const spill: BakeLight[] = ([[0, 3, 40], [0, 3, -39], [-17, 3, -15], [-17, 3, 10], [17, 3, -5]] as Vec3[]).map((pos) => (
  { type: 'point', pos, color: WARM, intensity: 0.5, reach: 5, range: 16, shadows: false, share: 'arcade' }));
const lights = (lod: Lod): BakeLight[] => [...fixtures[lod].map(toLight), ...spill];

export default defineBake({
  lights, size: [2048, 1024, 0], aoRadius: 3, aoFloor: 0.2, vertexAo: 0.3, lightGain: 2.6, bounce: 0.45, rays: 32,
  tiers: { high: { aoStrength: 1.1 } },
});
