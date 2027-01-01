// Podium planting for the vegetation system (declarative form, no dependency).
import { rng } from '../_kit/pure';
import { BAYS, bayP, EXPO_CORNER, PLANTER_Y, PLANTER_Z, planterOf, FLOOR, POT_H, potsOf } from './podium-front';
import { apronAt, doorAt, ENTRANCES, HALLS, linkAt, LINK_LEN, LINK_ROOF, ORIGIN, PLANT_FRONT, type P2, type P3 } from './podium-plan';

const R = rng('mbs-podium-garden');
const plants: { species: string; position: P3; height: number; crown?: number }[] = [];
const lines: { species: string; points: P3[]; opts?: { spacing?: number; jitter?: number; scale?: [number, number]; flip?: boolean } }[] = [];
const pick = <T>(a: T[]) => a[Math.floor(R() * a.length)];
const GARDEN = ['foxtail-palm', 'alexandra-palm', 'frangipani', 'foxtail-palm', 'tembusu', 'travellers-palm'];
const add = (p: P3, h: number, species = pick(GARDEN)) => plants.push({ species, position: [p[0], p[1] - 0.3, p[2]], height: h });

HALLS.forEach((H, idx) => {
  const n = H.h.length;
  // garden along the foot of each apron
  for (let i = 1.2; i < n - 1.5; i += 0.35 + R() * 0.4) {
    add(apronAt(H, i, 0.06 + R() * 0.08), 5.5 + R() * 3.5);
    if (idx === 0 && R() < 0.7) add(apronAt(H, i + 0.2, 0.25 + R() * 0.3), 4 + R() * 2, pick(['frangipani', 'red-sealing-wax-palm', 'foxtail-palm']));
  }
  // planting above the Bayfront frame
  const F = H.front;
  for (let t = 6 + R() * 6; t < F.len - 6; t += 8 + R() * 10) add(F.p(t, -5, H.top + 0.2), 5 + R() * 3.5);
  lines.push({ species: 'mix-shrub', points: F.samples(3, F.len - 3).map((t) => F.p(t, -3, H.top - 0.4)), opts: { spacing: 3, jitter: 0.6 } });
  lines.push({ species: 'hedge-low', points: F.samples(3, F.len - 3).map((t) => F.p(t, -2.2, H.top - 0.4)), opts: { scale: [1.2, 1.4], flip: true } });
});
// Planters along the frame.
for (const q of BAYS.flat()) {
  potsOf(q).forEach(([x, z, h], i) => plants.push({ species: i % 2 && q.ground === 'foyer' ? 'ti-plant' : 'golden-cane-palm', position: bayP(q, x, FLOOR + POT_H - 0.08, z), height: i % 2 && q.ground === 'foyer' ? 1.8 : h, crown: 1.7 }));
  const pl = planterOf(q);
  if (!pl) continue;
  lines.push({ species: q.upper === 'decks' ? 'hedge-low' : q.i % 4 ? 'mix-shrub' : 'hedge-low', points: [bayP(q, pl[0] + 0.4, PLANTER_Y - 0.05, PLANTER_Z), bayP(q, pl[1] - 0.4, PLANTER_Y - 0.05, PLANTER_Z)],
    opts: q.upper === 'decks' || q.i % 4 === 0 ? { flip: true, scale: [0.9, 1.1] } : { spacing: 1.1, jitter: 0.2, scale: [0.7, 0.9] } });
}
// Hedge and palms on the forecourt along Bayfront Link.
const expo = HALLS[0].front;
lines.push({ species: 'bed-layered', points: expo.samples(4, EXPO_CORNER - 16).map((t) => expo.p(t, 3.2, 0)), opts: { flip: true } });
for (let t = 12; t < EXPO_CORNER - 16; t += 24 + R() * 6) add(expo.p(t, 3.4, 0.3), 7 + R() * 2, R() < 0.6 ? 'foxtail-palm' : 'alexandra-palm');
// Slender trees on the link bridge roof.
for (let t = 4; t < LINK_LEN - 8; t += 4.5 + R() * 1.5) {
  const [x, z] = linkAt(t, (R() - 0.5) * 2.4);
  plants.push({ species: 'casuarina', position: [x, LINK_ROOF - 0.2, z], height: 6 + R() * 2.5, crown: 2.6 + R() * 0.6 });
}
for (const o of [-3.2, 3.2]) lines.push({ species: 'hedge-low', points: [linkAt(2, o), linkAt(LINK_LEN - 2, o)].map(([x, z]) => [x, LINK_ROOF, z] as P3) });
lines.push({ species: 'mix-flowering', points: [linkAt(4, 0), linkAt(LINK_LEN - 4, 0)].map(([x, z]) => [x, LINK_ROOF, z] as P3), opts: { spacing: 2.5, jitter: 1.8 } });

// A few spaced trees in front of the plant house, leaving its facade readable from the avenue.
const front: P2[] = [[182, -140], [194, -222]];
front.forEach(([x, z], i) => add([x, 0.2, z], 14, i ? 'tembusu' : 'angsana'));
const bay = ENTRANCES[2];

export default {
  frame: { origin: ORIGIN, rotationY: 0 },
  plants, lines,
  clearances: [
    { polygon: [PLANT_FRONT.at(0, 0), PLANT_FRONT.at(PLANT_FRONT.len, 0), [168, -100], [166, -130], [176, -160], [184, -236]], affects: 'trees' },
    { corridor: [doorAt(bay, -2, 0), doorAt(bay, -2, 20)], halfWidth: 15, affects: 'all' },
    { corridor: [doorAt(ENTRANCES[0], 0, 0), doorAt(ENTRANCES[0], 0, 24)], halfWidth: 10, affects: 'trees' },
  ],
};
