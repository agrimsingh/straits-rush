// Baked occlusion and night lighting for Anderson Bridge.
import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { ARCH_C, ARCH_W, BRACES, braceY, deckY, GH, GIRDERS, HALF, LAMP_DROP, LANE, nodeZ, PANELS, PIER_TOP, PZ, RX, topY, WATER } from './layout';
import { ROSE, S, VIOLET, WARM } from './look';

const steel = [S.steel, S.web, S.kerb, S.kerbDark];
const rails = [S.fascia, S.walk, S.board];
const masonry = [S.stone, S.trim, S.groove, S.coursed, S.fluted, S.plaque];
const ground = [S.pave, S.asphalt, S.walk, S.apron, S.edging, S.kerb, S.kerbDark];
const soft = { soften: 0.5, wrap: 0.4, radius: 0.12, feather: 0.9 };
const run = (x: number, y: (z: number) => number): Vec3[] => Array.from({ length: 11 }, (_, i) => { const z = -HALF + (i * HALF) / 5; return [x, y(z), z]; });

const lights: BakeLight[] = [];
for (const x of GIRDERS) for (const f of [-1, 1]) {
  for (let i = 2; i <= PANELS - 2; i++) {
    const z = nodeZ(i), y = deckY(z);
    // Rose uplight at the foot of each vertical
    lights.push({ ...soft, type: 'uplight', pos: [x + f * (GH + 0.9), y + 0.35, z], target: [x + f * 0.1, y + 4.5, z], cone: 22, color: ROSE, intensity: 2.0 + 0.8 * ((i * 7) % 3) / 2, reach: 2.5, range: 7, only: steel });
    // Violet scallop from a fitting on the chord
    lights.push({ ...soft, type: 'spot', pos: [x + f * (GH + 1.4), topY(z) - 0.2, z], target: [x, topY(z) - 3.5, z], cone: 30, color: VIOLET, intensity: 1.8, reach: 2.5, range: 6, only: steel });
  }
  lights.push({ type: 'strip', points: run(x + f * 1.3, (z) => deckY(z) + 0.6), dir: [-f, 0.8, 0], color: VIOLET, intensity: 0.2, reach: 2, range: 8, wrap: 0.5, shadows: false, only: steel });
}
for (const s of [-1, 1]) {
  // Railing wash from both sides
  for (const o of [-0.45, 0.5]) lights.push({ type: 'strip', points: run(s * (RX + o), (z) => deckY(z) + 0.35), dir: [-s * Math.sign(o), 0.9, 0], color: ROSE, intensity: 2.4, reach: 0.8, range: 3.5, wrap: 0.6, shadows: false, only: rails });
  for (const i of BRACES) {
    const z = nodeZ(i), y = braceY(z, 0.5) - LAMP_DROP + 0.3;
    lights.push({ type: 'point', pos: [s * LANE, y, z], color: WARM, intensity: 1.1, reach: 5, range: 14, soften: 0.5, radius: 0.2, wrap: 0.3 });
    lights.push({ type: 'point', pos: [s * LANE, braceY(z, 0.5) - 1.2, z + 1.2], color: ROSE, intensity: 1.0, reach: 2.5, range: 7, soften: 0.5, wrap: 0.6, shadows: false, only: steel });
  }
}
for (const e of [-1, 1]) {
  const Z = (d: number) => e * (PZ + d);
  lights.push({ type: 'point', pos: [0, PIER_TOP + 1.6, Z(1.6)], color: WARM, intensity: 1.0, reach: 6, range: 16, soften: 0.5, radius: 0.3, shadows: false, only: ground });
  for (const d of [-1, 1]) {
    for (const k of [-1, 1]) lights.push({ ...soft, type: 'uplight', pos: [k * 1.3, 0.3, Z(d * 2.0)], target: [0, 4.5, Z(d * 0.8)], cone: 35, color: WARM, intensity: 2.0, reach: 3, range: 10, only: masonry });
    for (const s of [-1, 1]) {
      const c = s * ARCH_C;
      for (const k of [-1, 1]) lights.push({ ...soft, type: 'uplight', pos: [c + k * (ARCH_W / 2 - 0.6), 0.3, Z(d * 2.1)], target: [c + k * (ARCH_W / 2 - 0.8), 5.5, Z(d * 0.9)], cone: 30, color: WARM, intensity: 2.0, reach: 3.5, range: 11, only: masonry });
    }
  }
  for (const s of [-1, 1]) lights.push({ type: 'point', pos: [s * ARCH_C, 3.7, Z(2.0)], color: WARM, intensity: 1.6, reach: 2.5, range: 10, soften: 0.5, radius: 0.2, wrap: 0.3 });
}

// Slender members would crowd the atlas; they occlude and keep their shaped light.
const thin = new Set([S.lacing, S.rail, S.pipe, S.iron, S.lamp, S.led, S.drain]);
export default defineBake({ lights, regions: [{ test: (_x, _y, _z, s) => !thin.has(s) }], size: [2048, 1024, 0], aoRadius: 2.5, ground: WATER, vertexAo: 0.3, lightGain: 1 });
