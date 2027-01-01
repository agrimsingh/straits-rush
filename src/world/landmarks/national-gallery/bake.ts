// Night fittings traced into the lightmap: cool white on the Supreme Court, warm in the City Hall loggia and under the veil.
import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { BAYS, COLX, COLZ } from './court';
import { hash } from './geom';
import { ATRIUM, CAN, CH, CH_R, FRONT, REAR, SC, SC_L, SC_R, SIGN, STAIR, southX } from './plan';

const COOL = 0xe6ecff, SOFT = 0xffe2c4, WARM = 0xffc080;
const up = { type: 'uplight' as const, color: WARM, soften: 0.55, wrap: 0.3, radius: 0.15, feather: 0.7 };
const vary = (i: number) => 0.85 + 0.3 * hash(i * 3.7 + 1);

function lights(): BakeLight[] {
  const L: BakeLight[] = [];
  const X = SC.x;
  // Supreme Court portico.
  COLX.forEach((d, i) => { for (const s of [-1, 1]) {
    const x = X + s * d;
    L.push({ ...up, color: COOL, pos: [x + s * 0.5, 9.2, COLZ + 1.6], target: [x, SC.colTop, COLZ + 0.6], cone: 16, intensity: 6 * vary(i + s), reach: 6, range: 20, soften: 0.75 });
  } });
  for (const d of BAYS) {
    L.push({ ...up, color: SOFT, pos: [X + d, 9.1, FRONT + 1.6], target: [X + d, 20, FRONT], cone: 28, intensity: 2.2, reach: 5, range: 16 });
    L.push({ type: 'point', pos: [X + d, 5.6, SC.porchZ - 4], color: WARM, intensity: 2.2, reach: 2.5, range: 9, radius: 0.4 });
  }
  L.push({ type: 'strip', points: [[X - 12, SC.colTop - 0.6, SC.porticoZ + 1.2], [X + 12, SC.colTop - 0.6, SC.porticoZ + 1.2]], dir: [0, 1, -0.5], color: COOL, intensity: 2.2, reach: 1.5, range: 6, wrap: 0.4 });
  L.push({ type: 'strip', points: [[X - 10, SC.cornice + 0.2, SC.porticoZ + 1.0], [X + 10, SC.cornice + 0.2, SC.porticoZ + 1.0]], dir: [0, 1, -0.8], color: COOL, intensity: 2.4, reach: 1.2, range: 5, wrap: 0.4 });
  for (const s of [-1, 1]) {
    L.push({ type: 'point', pos: [X + s * 13.2, 4.6, SC.porticoZ + 0.9], color: WARM, intensity: 1.6, reach: 1.2, range: 6 });
    L.push({ ...up, color: COOL, pos: [X + s * 13.3, 9.2, SC.porticoZ - 1.2], target: [X + s * 13.3, 22, FRONT + 1], cone: 14, intensity: 2.5, reach: 5, range: 16 });
    // Wings.
    for (let i = 0; i < 6; i++) {
      const x = X + s * (15.15 + i * 4.1);
      L.push({ ...up, color: SOFT, pos: [x, 8.8, FRONT + 2.4], target: [x, 17.5, FRONT + 0.5], cone: 18, intensity: 2.6 * vary(i + s * 9), reach: 5, range: 13, soften: 0.7 });
      if (i % 2 === 0) L.push({ ...up, color: SOFT, pos: [x, 0.8, FRONT + 1.0], target: [x, 7, FRONT], cone: 22, intensity: 1.3, reach: 3, range: 8 });
    }
    const a = X + s * 14.5, c = X + s * 36.5;
    L.push({ type: 'strip', points: [[a, 20.5, FRONT + 0.9], [c, 20.5, FRONT + 0.9]], dir: [0, 1, -0.4], color: COOL, intensity: 2.0, reach: 1.5, range: 7, wrap: 0.4 });
    L.push({ type: 'strip', points: [[a, SC.colTop - 0.5, FRONT + 1.3], [c, SC.colTop - 0.5, FRONT + 1.3]], dir: [0, 1, -0.5], color: COOL, intensity: 2.0, reach: 1.5, range: 6, wrap: 0.4 });
  }
  for (let i = 0; i < 4; i++) L.push({ ...up, color: SOFT, pos: [SC_L - 2, 0.8, 11 + i * 5], target: [SC_L, 14, 11 + i * 5], cone: 20, intensity: 1.3, reach: 6, range: 22 });

  // Drum and dome.
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2, at = (r: number, y: number): Vec3 => [X + Math.sin(t) * r, y, SC.domeZ + Math.cos(t) * r];
    L.push({ ...up, color: i % 2 ? COOL : SOFT, pos: at(9.6, 34.1), target: at(8.2, 40), cone: 25, intensity: 3, reach: 3, range: 10 });
    if (i % 2 === 0) {
      L.push({ ...up, color: COOL, pos: at(8.3, 41.5), target: at(7.2, 45), cone: 35, intensity: 2, reach: 2, range: 6 });
      L.push({ ...up, color: 0xc8e8ff, pos: at(10.5, 43), target: at(5.5, 51), cone: 30, intensity: 4, reach: 7, range: 18, shadows: false });
    }
  }
  L.push({ type: 'point', pos: [X, 57.8, SC.domeZ + 2.5], color: COOL, intensity: 1.2, reach: 1.5, range: 5, shadows: false });

  // Rear centre of the Supreme Court and the south range.
  for (const d of [-8.6, -2.8, 2.8, 8.6]) L.push({ ...up, pos: [X + d, 8.5, REAR - 2.8], target: [X + d, 20, REAR - 1.2], cone: 14, intensity: 2.5, reach: 5, range: 15 });
  for (let z = -30; z < 6; z += 7.4) L.push({ type: 'point', pos: [southX(z) - 0.8, 3.6, z], color: WARM, intensity: 1.4, reach: 1.5, range: 7 });
  for (let x = -94; x < -28; x += 8) if (Math.abs(x - X) > 11) L.push({ type: 'point', pos: [x, 3.6, REAR - 0.8], color: WARM, intensity: 1.2, reach: 1.5, range: 7 });

  // City Hall loggia.
  for (let i = 0; i < 18; i++) {
    const x = CH.x + (i - 8.5) * CH.bay;
    if (i % 2 === 0) L.push({ ...up, pos: [x - 0.6, CH.base + 0.4, CH.colZ + 0.55], target: [x - 0.2, 14, CH.colZ + 0.4], cone: 16, intensity: 4 * vary(i), reach: 3.5, range: 13, soften: 0.7 });
    if (i === 17) break;
    const m = x + CH.bay / 2;
    L.push({ ...up, pos: [m, CH.colTop - 2.6, CH.colZ - 1.6], cone: 55, intensity: 2.2 * vary(i + 30), reach: 2.4, range: 7 });
    L.push({ type: 'spot', pos: [m, CH.colTop - 0.8, CH.wallZ + 1.6], target: [m, 10, CH.wallZ], color: WARM, cone: 35, intensity: 1.6 * vary(i + 60), reach: 4, range: 14, soften: 0.5, wrap: 0.3, feather: 0.8 });
    if (Math.abs(m - CH.x) > 12) L.push({ type: 'strip', points: [[m - 1.8, 3.4, STAIR.z0 + 0.5], [m + 1.8, 3.4, STAIR.z0 + 0.5]], dir: [0, -1, -0.4], color: WARM, intensity: 0.9, reach: 1, range: 4, wrap: 0.3 });
  }
  for (const [a, c] of [[-7, -3], [-1.4, 1.4], [3, 7]]) L.push({ type: 'strip', points: [[CH.x + a * CH.bay + 1, 8.7, CH.wallZ + 0.6], [CH.x + c * CH.bay - 1, 8.7, CH.wallZ + 0.6]], dir: [0, -1, -0.2], color: WARM, intensity: 1.4, reach: 1.5, range: 6, wrap: 0.3 });
  L.push({ type: 'strip', points: [[CH.x - CH.inner, CH.colTop - 0.5, STAIR.z0 + 1.2], [CH.x + CH.inner, CH.colTop - 0.5, STAIR.z0 + 1.2]], dir: [0, 1, -0.5], color: WARM, intensity: 1.0, reach: 1.2, range: 5, wrap: 0.4 });
  L.push({ type: 'strip', points: [[CH.x - CH.inner, CH.cornice + 0.3, STAIR.z0 + 0.9], [CH.x + CH.inner, CH.cornice + 0.3, STAIR.z0 + 0.9]], dir: [0, 1, -0.5], color: WARM, intensity: 0.9, reach: 1, range: 4, wrap: 0.4 });
  for (const s of [-1, 1]) {
    const c = CH.x + (s * (CH.inner + CH.hw)) / 2;
    L.push({ ...up, pos: [c, CH.base + 0.5, FRONT - 0.2], target: [c, 15, FRONT - 1.2], cone: 22, intensity: 2.4, reach: 4, range: 14 });
    for (const d of [STAIR.hw + 0.8, STAIR.cheek - 0.8]) L.push({ type: 'point', pos: [CH.x + s * d, CH.base + 3.6, STAIR.z0 + STAIR.cheekOut - 0.7], color: WARM, intensity: 1.3, reach: 3, range: 12, radius: 0.4, soften: 0.3 });
    L.push({ type: 'point', pos: [CH.x + s * (STAIR.cheek - 0.6), 3, STAIR.z0 + STAIR.cheekOut / 2], color: WARM, intensity: 1.5, reach: 1.5, range: 6 });
  }
  // Coleman Street.
  for (let z = -21; z <= 17; z += 4.53) L.push({ ...up, pos: [CH_R + 1.8, CH.base + 0.4, z], target: [CH_R + 0.5, 16, z], cone: 14, intensity: 2.2, reach: 4, range: 14 });
  L.push({ type: 'strip', points: [[CH_R + 1.3, 3.6, -21], [CH_R + 1.3, 3.6, 10]], dir: [0, -1, 0], color: WARM, intensity: 1.3, reach: 2, range: 7, wrap: 0.3 });

  // Veil, atrium and roof terrace.
  L.push({ type: 'strip', points: [[CAN.veilX0 + 1, 0.6, CAN.veilOut + 2.5], [CAN.veilX1 - 1, 0.6, CAN.veilOut + 2.5]], dir: [0, 1, -0.5], color: 0xffc27a, intensity: 2.0, reach: 6, range: 28, soften: 0.6, wrap: 0.4 });
  L.push({ type: 'area', pos: [ATRIUM.x, 4, CAN.doorZ + 1], u: [6, 0, 0], v: [0, 3, 0], dir: [0, 0, 1], color: WARM, intensity: 1.4, reach: 4, range: 16 });
  for (const z of [14, 0, -14, -25]) L.push({ type: 'point', pos: [ATRIUM.x, 7, z], color: WARM, intensity: 1.6, reach: 6, range: 22, soften: 0.4, radius: 1 });
  L.push({ type: 'strip', points: [[CH.x - 38, CH.deck + 0.5, CAN.frontZ1 - 3.5], [CH.x + 38, CH.deck + 0.5, CAN.frontZ1 - 3.5]], dir: [0, 1, 0], color: WARM, intensity: 1.2, reach: 3, range: 8 });
  L.push({ type: 'strip', points: [[SIGN.x0, 1.3, SIGN.z + 0.6], [SIGN.x1, 1.3, SIGN.z + 0.6]], dir: [0, 0.5, -1], color: WARM, intensity: 0.8, reach: 1, range: 4 });
  return L;
}

export default defineBake({
  lights: lights(), size: [3072, 1024, 0], aoRadius: 4, aoFloor: 0.15, rays: 24, bounce: 0.6, spill: 0.4, maxLight: 10, lightGain: 0.55, vertexAo: 0.3,
  regions: [
    { test: (x, y) => y > 27 && Math.abs(x - SC.x) < 12, density: 1.3 },
    { test: (_x, y, z) => z > 21 && y < 32, density: 1.4 },
    { test: (_x, y) => y > 20.5, density: 0.6 },
    { test: (x) => x > SC_R - 1 && x < -7, density: 0.8 },
    { density: 0.6 },
  ],
});
