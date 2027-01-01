// Baked occlusion for the complex and baked night light at street level.
// The floodlight on the cores stays in the shader so every LOD matches.
import { defineBake, type BakeLight } from '../_kit/kit';
import { HALF, HALL, R, TREES, east } from './plan';

const WARM = 0xffd2a0, COOL = 0xe8eeff;
const lights: BakeLight[] = [
  { type: 'area', pos: [0, 5, -7.2], u: [HALL.hw - 1, 0, 0], v: [0, 4, 0], dir: [0, 0, -1], color: WARM, intensity: 0.3, reach: 4, range: 20, shadows: false },
];
// light under the entrance canopies
for (const [x, z] of [[-3, -9.5], [3, -9.5], [-12.5, -13], [12.5, -13]] as const) lights.push({ type: 'spot', pos: [x, 4.2, z], dir: [0, -1, 0], cone: 55, feather: 0.8, color: WARM, intensity: 0.4, reach: 4, range: 10, shadows: false });
// uplights at the foot of each core
for (const s of [-1, 1]) for (const a of [0.35, 0.9, 1.5]) {
  const x = s * (HALF + (R + 1.2) * Math.sin(a)), z = -(R + 1.2) * Math.cos(a);
  lights.push({ type: 'uplight', pos: [x, 1.2, z], dir: [-s * Math.sin(a) * 0.25, 1, Math.cos(a) * 0.25], cone: 30, feather: 0.8, color: COOL, intensity: 0.3, reach: 8, range: 30, soften: 0.6, wrap: 0.4, shadows: false });
}
for (const [x, z] of TREES) lights.push({ type: 'uplight', pos: [x + 0.8, 0.8, z], dir: [0, 1, 0], cone: 35, color: WARM, intensity: 0.3, reach: 3, range: 8, shadows: false });
for (const z of [-20, 0, 20]) {
  const [[x, wz]] = east([[11.5, z]]);
  lights.push({ type: 'point', pos: [x, 4.5, wz], color: WARM, intensity: 0.3, reach: 4, range: 12, shadows: false });
}
for (const [x, z] of [[-42, 4]] as const) lights.push({ type: 'spot', pos: [x, 4.8, z], dir: [0, -1, 0], cone: 55, feather: 0.8, color: WARM, intensity: 0.5, reach: 5, range: 14, shadows: false });
for (const [x, z] of [[33, -9], [40, -16], [-52, -12], [46, -12]] as const) lights.push({ type: 'point', pos: [x, 4, z], color: WARM, intensity: 0.3, reach: 4, range: 12, shadows: false });

export default defineBake({
  lights,
  folder: 'ocbc-centre/ocbc-front',
  size: [2048, 1024, 0],
  aoRadius: 5,
  aoFloor: 0.2,
  vertexAo: 0.6,
  lightGain: 1,
  rays: 32,
  regions: [
    { min: [-80, -5, -30], max: [85, 30, 95], density: 1 },
    { min: [-80, 30, -30], max: [85, 210, 95], density: 0.5 },
  ],
  tiers: { high: { aoStrength: 1.1 } },
});
