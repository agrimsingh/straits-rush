// Baked occlusion and night light from the fittings under the base.
import { defineBake, type BakeLight } from '../_kit/kit';
import { BUS, CUBE, FOUNTAIN, GX, GZ, PORCHES, SOFFIT, X1 } from './plan';

const WARM = 0xffd2a0, NEUTRAL = 0xffe8d0;
const lights: BakeLight[] = [];
const down = (x: number, y: number, z: number, k = 0.8, color = WARM) =>
  lights.push({ type: 'spot', pos: [x, y - 0.3, z], dir: [0, -1, 0], cone: 50, feather: 0.8, color, intensity: k, reach: y, range: y * 2.2, soften: 0.5, wrap: 0.3, shadows: false });

for (let z = -80; z <= 80; z += 9) if (Math.abs(z) > CUBE.half) down(GX + 6, SOFFIT, z);
for (let x = -50; x <= 30; x += 9) { down(x, SOFFIT, GZ + 4); down(x, SOFFIT, -GZ - 3, 0.6); }
for (const [z0, z1] of PORCHES) for (let z = z0 + 4; z < z1; z += 6) down(GX + 4, 5, z, 1);
for (let x = CUBE.back + 6; x < X1; x += 11) for (const z of [-16, 0, 16]) down(x, CUBE.y, z, 0.7, NEUTRAL);
for (let x = BUS.x0 + 3; x < BUS.x1; x += 6) down(x, 3.3, BUS.z, 0.8, NEUTRAL);
lights.push({ type: 'uplight', pos: [CUBE.col[0] + 1.5, 0.5, CUBE.col[1]], dir: [-0.2, 1, 0], cone: 30, feather: 0.8, color: NEUTRAL, intensity: 0.8, reach: 6, range: 16, wrap: 0.5, shadows: false });
lights.push({ type: 'point', pos: [FOUNTAIN.x, 1.5, FOUNTAIN.z], color: NEUTRAL, intensity: 0.6, reach: 5, range: 14, shadows: false });
lights.push({ type: 'point', pos: [20, 10, -CUBE.half + 2], color: 0xe0a0c8, intensity: 0.4, reach: 5, range: 14, shadows: false });
for (const z of [-40, -12, 4, 18, 52, 70]) lights.push({ type: 'point', pos: [-60, 4, z], color: NEUTRAL, intensity: 0.6, reach: 4, range: 10, shadows: false });

export default defineBake({
  lights,
  size: [2048, 1024, 0],
  aoRadius: 6,
  aoFloor: 0.2,
  vertexAo: 0.5,
  lightGain: 1,
  spill: 0.6,
  rays: 32,
  inheritUnbaked: true,
  regions: [{ min: [-70, -5, -100], max: [60, 24, 102], density: 1 }],
  tiers: { high: { aoStrength: 1.1 } },
});
