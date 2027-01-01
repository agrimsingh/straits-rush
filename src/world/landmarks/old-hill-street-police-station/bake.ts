// Baked occlusion and the light of the fittings: pier uplights, canopy strips and washes under the overhangs.
import { defineBake, tierSurfaces, type BakeLight } from '../_kit/kit';
import { CZ } from './facade';
import { M } from './look';
import { at, BALC, CANOPY, FACES, FL, REC, SOFFIT, street } from './plan';

const WARM = 0xffd2a0;
const soft = { color: WARM, soften: 0.5, wrap: 0.4, radius: 0.15, feather: 0.9 };

function lights(): BakeLight[] {
  const out: BakeLight[] = [];
  for (const f of FACES) {
    if (!street(f)) continue;
    const centre = f.kind === 'centre', z = centre ? CZ : -REC;
    if (f.kind === 'wing') out.push({ ...soft, type: 'strip', points: [at(f, 1, CANOPY - 0.2, 0.6), at(f, f.len - 1, CANOPY - 0.2, 0.6)], intensity: 0.5, reach: 1.5, range: 5, spacing: 4.6, shadows: false });
    f.bays.forEach((k, i) => {
      const mid = (k.x0 + k.x1) / 2;
      if (centre) out.push({ ...soft, type: 'uplight', pos: at(f, k.x0 + 0.1, 0.6, 1.4), target: at(f, k.x0 + 0.1, 7, 0), cone: 25, intensity: 0.8, reach: 2.5, range: 8 });
      for (const s of centre ? [2, 3, 4, 5] : [2, 3, 4]) {
        if (k.balc && s === 4) continue;
        out.push({ ...soft, type: 'uplight', pos: at(f, k.x0, FL[s] + 0.15, 0.5), target: at(f, k.x0, FL[s] + 3.5, z + 0.4), cone: 28, intensity: 0.6, reach: 1.5, range: 4.5, shadows: false });
      }
      if (!centre) {
        const top = k.balc ? BALC : SOFFIT;
        out.push({ ...soft, type: 'uplight', pos: at(f, mid, top - 3, z + 0.9), target: at(f, mid, top, z + 0.7), cone: 40, intensity: 0.7, reach: 2.5, range: 5 });
      }
      if (k.ground === 'pass') out.push({ type: 'point', pos: at(f, mid, 3, centre ? CZ - 1.3 : -1.3), color: WARM, intensity: 1.2, reach: 1.5, range: 6, shadows: false, share: centre || i === 8 ? 'arcade' : undefined });
    });
  }
  return out;
}

let cache: BakeLight[] | undefined;
export default defineBake({
  lights: () => (cache ??= lights()), size: [2048, 1024, 0], aoRadius: 3.5, aoFloor: 0.15, aoStrength: 1.15, vertexAo: 0.4, rays: 32, bounce: 0.5, spill: 0, maxLight: 8,
  regions: [{ test: (_x, y) => y > -0.5 }],
  tiers: { high: { surfaces: tierSurfaces(M, { wall: { scanStrength: 0.7 }, inner: { scanStrength: 0.7 }, base: { scanStrength: 0.7 }, trim: { scanStrength: 0.6 } }) } },
});
