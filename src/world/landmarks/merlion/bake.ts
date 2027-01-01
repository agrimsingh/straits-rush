import { along, defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import * as L from './layout';
import { BOLLARD_H, BOLLARDS, FLOODS, MAST_H, MASTS, PLANTERS, TREES, padAt } from './site';

const WARM = 0xffdcb4, COOL = 0xf2ece4;
const lift = (l: readonly (readonly [number, number])[], y: number): Vec3[] => l.map(([x, z]) => [x, L.DECK + y, z]);
const lights: BakeLight[] = [];

// Mast floods pool light on the plaza.
for (const [x, z] of MASTS) lights.push({
  type: 'spot', pos: [x, L.DECK + MAST_H - 1, z], dir: [0, -1, 0], cone: 58, feather: 0.9, color: WARM,
  intensity: 0.75, reach: 7, range: 18, radius: 0.6, soften: 0.2,
});

// Bollards in the north corner.
for (const [x, z] of BOLLARDS) lights.push({ type: 'point', pos: [x - 0.3, L.DECK + BOLLARD_H - 0.1, z], color: WARM, intensity: 0.55, reach: 2.2, range: 9, shadows: false });

// Floodlights around the statue graze the wave crests.
for (const [x, z] of FLOODS) {
  const col = x > 0 ? COOL : WARM;
  lights.push({ type: 'uplight', pos: [x, 0.75, z], target: [x * 0.4, 2.2, 0], cone: 60, feather: 0.8, color: col, intensity: 0.8, reach: 1.2, range: 6, wrap: 0.3, radius: 0.15 });
  lights.push({ type: 'point', pos: [x, 1.1, z], color: col, intensity: 0.2, reach: 1.5, range: 6, shadows: false });
}
// Light bounced off the lit statue.
lights.push({ type: 'point', pos: [2.6, 4, 0], color: WARM, intensity: 0.35, reach: 5, range: 14, shadows: false });
lights.push({ type: 'point', pos: [-2.8, 4, 0], color: WARM, intensity: 0.3, reach: 5, range: 12, shadows: false });

// Cub basin.
const [cx, , cz] = L.CUB;
for (const a of [-1, 1, 2.4, -2.4]) lights.push({ type: 'uplight', pos: [cx - Math.cos(a) * 1.5, 0.7, cz + Math.sin(a) * 1.5], target: [cx, 1.6, cz], cone: 55, color: WARM, intensity: 0.8, reach: 1, range: 4, wrap: 0.3 });
lights.push({ type: 'point', pos: [cx - 1.2, 2.6, cz], color: WARM, intensity: 0.4, reach: 3, range: 8, shadows: false });

// Strips under the pier handrail and along its kerb.
lights.push({ type: 'strip', points: lift(L.offsetLine(L.PIER_RAIL, 0.15), 1.0), color: 0xfff0dc, intensity: 0.7, reach: 1.2, range: 6, shadows: false, spacing: 0.8 });
lights.push({ type: 'strip', points: lift(L.offsetLine(L.PIER_RAIL, 0.2), 0.2), color: 0xfff0dc, intensity: 0.6, reach: 0.5, range: 2.5, shadows: false, spacing: 0.5 });

// Strip under the river-side handrail, facing the bridge.
lights.push({ type: 'strip', points: lift(L.offsetLine(L.RIVER_RAIL, 0.15), 1.0), color: 0xfff0dc, intensity: 0.6, reach: 1.2, range: 6, shadows: false, spacing: 0.8 });
lights.push({ type: 'strip', points: lift(L.offsetLine(L.RIVER_RAIL, 0.2), 0.2), color: 0xfff0dc, intensity: 0.5, reach: 0.5, range: 2.5, shadows: false, spacing: 0.5 });

// Small fittings washing the waterfront steps.
for (const [line, ends] of [[L.SOUTH_STEPS, L.SOUTH_ENDS], [L.NORTH_STEPS, L.NORTH_ENDS]] as const)
  lights.push(...along<BakeLight>(lift(L.offsetLine(line, 1.2, ends), 0.6), 6, (p) => ({ type: 'point', pos: p, color: WARM, intensity: 0.25, reach: 2, range: 6, shadows: false })));

// Uplights in tree pits and under the planter seats.
for (const t of TREES) lights.push({ type: 'point', pos: [t.x + 0.5, L.DECK + 0.4, t.z + 0.5], color: WARM, intensity: 0.5, reach: 1, range: 4, shadows: false });
for (const p of PLANTERS) lights.push({ type: 'strip', points: lift([padAt(p, -p.w / 2 + 0.5, p.d / 2 + 0.3), padAt(p, p.w / 2 - 0.5, p.d / 2 + 0.3)], 0.25), color: WARM, intensity: 0.6, reach: 0.5, range: 2.5, shadows: false });

// Store the light brighter than it is shown, so dim falloff keeps its precision in the compressed atlas.
const STORE = 3;
// Two masts and the north bollards also reach the trees and crowds through the renderer.
const shared: BakeLight[] = [MASTS[0], MASTS[2]].map(([x, z]) => ({ type: 'spot', pos: [x, L.DECK + MAST_H - 1, z], cone: 60, color: WARM, intensity: 0.5, reach: 7.5, range: 24, shadows: false, share: 'street' }));
shared.push({ type: 'point', pos: [BOLLARDS[1][0] - 1, L.DECK + 1.5, BOLLARDS[1][1]], color: WARM, intensity: 0.2, reach: 4, range: 12, shadows: false, share: 'street' });
export default defineBake({
  lights: [...lights.map((l) => ({ ...l, intensity: (l.intensity ?? 1) * STORE })), ...shared],
  size: [2048, 1024, 0], aoRadius: 2.5, ground: L.WATER, bounce: 0.6, maxLight: 4, lightGain: 1.4 / STORE,
});
