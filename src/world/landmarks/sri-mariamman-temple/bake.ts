import { defineBake, tierSurfaces, type BakeLight, type Vec3 } from '../_kit/kit';
import { M } from './materials';
import { FLANK_H, GALLERY, GALLERY_TOP, GATE_AT, GF, GH, GW, onNorth, wing } from './layout';

const WARM = 0xffdcb8, NEUTRAL = 0xf0ece4, COOL = 0xc4e4ff;
const W3 = (u: number, y: number, v: number): Vec3 => { const [x, z] = wing(u, v); return [x, y, z]; };
const N3 = (d: number, y: number, off: number): Vec3 => { const [x, z] = onNorth(d, off); return [x, y, z]; };
const lights: BakeLight[] = [];

// Lamps in the passage and the hall behind it.
lights.push({ type: 'point', pos: [0, 4.0, GF - 0.6], color: WARM, intensity: 0.7, reach: 2, range: 7, radius: 0.3 });
lights.push({ type: 'point', pos: [0, 3.8, -6.5], color: WARM, intensity: 1.2, reach: 2.5, range: 8 });
lights.push({ type: 'point', pos: [0, 3.8, -10], color: WARM, intensity: 1.2, reach: 2.5, range: 8 });
lights.push({ type: 'area', pos: [0, 2.2, GF + 0.1], u: [1.4, 0, 0], v: [0, 2, 0], dir: [0, 0, 1], color: WARM, intensity: 0.3, reach: 1.5, range: 6, shadows: false });

for (const s of [-1, 1]) {
  // floods washing the upper piers, and uplights on the flank shrines
  lights.push({ type: 'spot', pos: [s * 2.1, 2.8, GF + 2.0], target: [s * 2.1, 4.2, GF], cone: 50, feather: 0.8, color: COOL, intensity: 3.4, reach: 2.5, range: 6, shadows: false });
  lights.push({ type: 'spot', pos: [s * (GW + 2.0), 3.0, GF - 1.2], target: [s * GW, 4.2, GF - 1.6], cone: 60, feather: 0.8, color: COOL, intensity: 3.6, reach: 2.5, range: 6, shadows: false });
  lights.push({ type: 'uplight', pos: [s * 4.45, FLANK_H + 0.2, 0.6], target: [s * 4.45, FLANK_H + 1.0, -0.4], cone: 70, color: COOL, intensity: 2.5, reach: 1.2, range: 4, shadows: false });
  lights.push({ type: 'point', pos: [s * 2, GH + 1.5, GF + 1.5], color: WARM, intensity: 0.3, reach: 3, range: 10, shadows: false });
}
lights.push({ type: 'point', pos: [9.5, 5.2, 6.5], color: WARM, intensity: 0.35, reach: 2, range: 7, shadows: false });

// Gallery: tubes under the slab, the entrance shelter and the festoons.
for (let u = 4; u < 27; u += 8.4) lights.push({ type: 'point', pos: W3(u, GALLERY_TOP - 1.0, 2.6), color: NEUTRAL, intensity: 0.45, reach: 2, range: 7, shadows: false });
for (let v = 8; v < 64; v += 12) lights.push({ type: 'point', pos: W3(25.5, GALLERY_TOP - 1.0, v), color: NEUTRAL, intensity: 0.5, reach: 2.5, range: 8, shadows: false });
for (const u of [10.9, 13.4, 15.9]) lights.push({ type: 'spot', pos: W3(u, 2.75, -0.3), dir: [0, -1, 0], cone: 80, feather: 0.8, color: NEUTRAL, intensity: 0.9, reach: 2.5, range: 7, shadows: false, wrap: 0.4 });
lights.push({ type: 'strip', points: [W3(2, GALLERY + 1, -0.3), W3(27, GALLERY + 1, -0.3)], color: 0x9878c8, intensity: 0.3, reach: 0.8, range: 3, shadows: false, spacing: 2 });

// Sparse fittings along Pagoda Street and in the courts.
for (const d of [GATE_AT, 24]) lights.push({ type: 'point', pos: N3(d, 2.6, 0.8), color: WARM, intensity: 0.5, reach: 1.8, range: 6, shadows: false });
for (const [x, z] of [[-8, -15], [-8, -30], [18, -27], [14, -12], [0, -48]]) lights.push({ type: 'point', pos: [x, 3.5, z], color: WARM, intensity: 0.5, reach: 3, range: 10, shadows: false });

const STORE = 6;
const TS = { wall: M.wall, flank: M.flank, stone: M.stone, floorIn: M.floorIn, red: M.red };
export default defineBake({
  lights: [
    ...lights.map((l) => ({ ...l, intensity: (l.intensity ?? 1) * STORE })),
    { type: 'point', pos: [0, 3, GF + 1.5], color: WARM, intensity: 0.6, reach: 2.5, range: 10, shadows: false, share: 'window' },
  ],
  size: [2048, 1024, 0], aoRadius: 2.5, bounce: 0.6, maxLight: 32, lightGain: 1.2 / STORE,
  tiers: {
    high: { surfaces: tierSurfaces(TS, { wall: { scanStrength: 0.5 }, flank: { scanStrength: 0.5 }, stone: { scanStrength: 1 } }) },
    ultra: { surfaces: tierSurfaces(TS, { floorIn: { scanStrength: 0.8 }, red: { scanStrength: 0.8 } }) },
  },
});
