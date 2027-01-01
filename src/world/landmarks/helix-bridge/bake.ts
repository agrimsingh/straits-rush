// Baked occlusion and a share of the night light on the broad surfaces.
// The slender tubes keep their analytic, view-dependent light and only cast occlusion.
import { defineBake, type BakeLight } from '../_kit/kit';
import { LAMPS, LAMP_H, MAGENTA, ZONES } from './fixtures';
import { at, DECK, FORKS, joinD, PIERS, RAMPS, WATER, wayP } from './layout';

/** Roles in look.ts that receive the lightmap: deck, ramp, concrete, cap, soffit. */
const BROAD = new Set([2, 3, 4, 5, 12]);

const lights: BakeLight[] = [];
for (const { s, side, e } of LAMPS)
  lights.push({ type: 'spot', pos: at(s, e - side * 0.1, LAMP_H - 0.35), target: at(s, e * 0.4), cone: 50, feather: 0.8, color: 0xfff0e0, intensity: 1.6, reach: 4.2, range: 12, radius: 0.15, soften: 0.4 });
for (const [s, k] of ZONES)
  lights.push({ type: 'point', pos: at(s, 0, 3.4), color: MAGENTA, intensity: 0.8 * k, reach: 4, range: 18, soften: 0.6, shadows: false });
for (const c of PIERS) for (const side of [1, -1])
  lights.push({ type: 'point', pos: at(c, side * 4.4, WATER + 1.4 - DECK + 1.2), color: 0xffc890, intensity: 1.5, reach: 2.5, range: 8, soften: 0.5, wrap: 0.5, shadows: false });
RAMPS.forEach((r, i) => {
  for (let k = 2; k * 10 + 5 < joinD(r) - 4; k++) {
    const d = k * 10 + 5;
    if (d < FORKS[i].inn.d) continue;
    const side = (k % 2) * 2 - 1;
    lights.push({ type: 'point', pos: wayP(r, d, side * (r.half(d) - 0.5), 1.0), color: 0xfff0e0, intensity: 1.4, reach: 2, range: 8, soften: 0.5, wrap: 0.4, shadows: false });
  }
});

export default defineBake({
  lights,
  folder: 'helix-bridge/geo1',
  regions: [{ test: (_x, _y, _z, s) => BROAD.has(s.spec.shift ?? 0) }],
  size: [2048, 1024, 0], aoRadius: 3, aoFloor: 0.3, ground: WATER, vertexAo: 0.6, spill: 0, lightGain: 0.4,
});
