// Fixtures baked into the grounds.
import { defineBake, type BakeLight, type Vec3 } from '../../_kit/kit';
import { eastF, type Fr } from '../plan';
import { BAYS, BAY_LIGHT, BAYW, BED, BEDS, BUFFET, CANOPY, DECK, FLOOR, FRONT, LAMPS, LAMP_H, MARQUEE, PARASOLS, PE, PENDANTS, PL, ROOM, SIDE_WIN, STEPS, UPLIGHTS, edgeAt } from './layout';
import { NEAR } from './mats';

const P = (f: Fr, s: number, y: number, o: number): Vec3 => { const p = f.at(s, o); return [p[0], y, p[1]]; };
const D = (f: Fr, s: number, y: number, o: number): Vec3 => [f.d[0] * s + f.n[0] * o, y, f.d[1] * s + f.n[1] * o];
const E = (s: number, y: number, o: number) => P(eastF, s, y, o);
const F = (x: number, y: number, z: number) => P(FRONT, x, y, z);

const warm = { color: 0xffdcb8, soften: 0.15, wrap: 0.2, radius: 0.2 };
const amber = { ...warm, color: 0xffcc98 };
const indoor = { ...warm, color: 0xffc890, soften: 0, wrap: 0.1 };
const hue = (w: number) => (w > 0.6 ? 0xffb060 : w > 0.4 ? 0xffc890 : 0xffdcc0);
const mid = (CANOPY.o0 + CANOPY.o1) / 2;
const st = edgeAt(STEPS.edge, STEPS.at);

const lights: BakeLight[] = [
  // Under the canopy: downlights over the tables and uplights into the membrane.
  ...CANOPY.peaks.flatMap((p) => [-1, 1].flatMap((k): BakeLight[] => [
    { ...warm, type: 'spot', pos: E(p + k * 1.8, 3.1, mid + k * 1.5), dir: [0, -1, 0], cone: 55, feather: 0.8, intensity: 0.9, reach: 2.6, range: 7, share: k > 0 ? 'arcade' : false },
    { ...warm, type: 'point', pos: E(p + k * 1.8, 3.1, mid - k * 1.5), intensity: 0.2, reach: 2.6, range: 7 },
  ])),
  ...UPLIGHTS.map(([s, y, o], i): BakeLight => ({ ...warm, type: 'uplight', pos: E(s, y + 0.15, o), dir: [0, 1, 0], cone: 28, feather: 0.8, intensity: i < 6 ? 0.5 : 1.1, reach: 3, range: 8 })),
  ...[3.6, 9.0].map((s): BakeLight => ({ ...amber, type: 'point', pos: E(s, FLOOR + 0.8, 16), intensity: 0.6, reach: 1.2, range: 4 })),
  { ...warm, type: 'point', pos: E(MARQUEE.s, 2.8, MARQUEE.o), intensity: 0.5, reach: 2.2, range: 5 },
  ...[15.6, 19.6].map((s): BakeLight => ({ ...warm, type: 'point', pos: E(s, 2.8, 10), intensity: 0.55, reach: 2.4, range: 6 })),
  ...LAMPS.map(([s, o]): BakeLight => ({ ...warm, type: 'point', pos: E(s, LAMP_H - 0.6, o), intensity: 0.5, reach: 4.5, range: 14, share: 'street' })),
  { ...warm, type: 'point', pos: E(st.p[0] + st.n[0], 1.6, st.p[1] + st.n[1]), intensity: 0.45, reach: 1.6, range: 5 },
  // Spill from the doors of the east front.
  ...BAYS.map((s): BakeLight => ({ ...warm, type: 'area', pos: E(s, 2.6, 1.0), u: D(eastF, 1.0, 0, 0), v: [0, 1.4, 0], dir: D(eastF, 0, 0, 1), intensity: 0.35, reach: 2, range: 6 })),
  // Restaurant front.
  ...BAY_LIGHT.map(([k, w, off], i): BakeLight[] => {
    const x = PE + (i + 0.5) * BAYW + off, color = hue(w);
    return [
      { ...warm, type: 'point', pos: F(x - off, 3.6, 0.4), intensity: 0.3, reach: 2.4, range: 6, share: i % 2 === 0 ? 'shop' : false },
      ...PENDANTS.map(([y, z], j): BakeLight => ({ ...indoor, color, type: 'point', pos: F(j ? x - 2 * off : x, y - 0.4, z), intensity: 0.9 * k, reach: 1.6, range: 4 })),
      { ...indoor, color: hue(w * 0.5), type: 'spot', pos: F(x, 3.4, BUFFET.counter + 0.3), target: F(x, BUFFET.y + 0.9, BUFFET.counter), cone: 45, feather: 0.9, intensity: 1.0 * k, reach: 1.8, range: 4 },
      { ...indoor, color, type: 'spot', pos: F(x, 4.2, ROOM.back + 0.6), target: F(x, 2.4, ROOM.back), cone: 40, feather: 0.9, intensity: 0.9 * k, reach: 1.8, range: 4 },
    ];
  }).flat(),
  // Light washing the pale planters.
  ...BEDS.map(([a, e]): BakeLight => ({ ...warm, type: 'strip', points: [F(a + 0.3, 0.9, BED.z1 + 0.5), F(e - 0.3, 0.9, BED.z1 + 0.5)], intensity: 0.5, reach: 0.8, range: 2.5 })),
  ...[2.6, PL - 1.6].map((x): BakeLight => ({ ...warm, type: 'point', pos: F(x, 3.45, 0.75), intensity: 0.6, reach: 1.2, range: 4 })),
  ...[PE / 2, PL - PE / 2].flatMap((x) => [-2.6, -5.6].map((z): BakeLight => ({ ...indoor, type: 'point', pos: F(x, 3.2, z), intensity: 0.9, reach: 2.4, range: 6 }))),
  // Separate uplights at the pavilion corners.
  ...[0.6, PE - 0.6, PL - PE + 0.6, PL - 0.6].map((x): BakeLight => ({ ...warm, type: 'uplight', pos: F(x, 0.3, 0.7), target: F(x, 7, 0), cone: 16, feather: 0.85, intensity: 1.8, reach: 3, range: 10, soften: 0.5, wrap: 0.4 })),
  ...[-1, 1].flatMap((k) => [-2.5, 2.5].map((d): BakeLight => {
    const x = k < 0 ? 0 : PL, z = -SIDE_WIN + d;
    return { ...warm, type: 'uplight', pos: F(x + k * 0.7, 0.3, z), target: F(x, 7, z), cone: 16, feather: 0.85, intensity: 1.7, reach: 3, range: 10, soften: 0.5, wrap: 0.4 };
  })),
  // Pool deck.
  ...PARASOLS.map(([x, z]): BakeLight => ({ ...warm, type: 'point', pos: F(x + 0.15, DECK + 2.0, z), intensity: 0.4, reach: 2.2, range: 6 })),
];

export default defineBake({
  folder: 'fullerton/grounds/r3',
  lights, size: [2048, 1024, 0], aoRadius: 3, bounce: 0.7, spill: 0.3, maxLight: 6,
  surfaces: [[NEAR.glassFar, { bake: { light: 0.3, density: 0.4, emit: { color: 0xffc890, intensity: 0.6 } } }]],
});
