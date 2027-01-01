import { defineBake, type BakeLight, type Vec3 } from '../../_kit/kit';
import { INSIDE } from './annexe';
import { along3 } from './geo';
import { ANNEXE, BAY, DOOR, EAST, NOSE0, NOSE1, TOWER, WEST, Y, type Path } from './layout';
import { BAY_WINS, DOWNLIGHTS, LAMPS, LOOK, UPPER } from './schedule';

const WARM = 0xffd2a4, PALE = 0xffead4;
const dir = (p: Path, s: number, o: number, y: number): Vec3 => { const n = p.n(s); return [n[0] * o, y, n[1] * o]; };
const lights: BakeLight[] = [];

for (const l of LAMPS) {
  lights.push({ type: 'spot', pos: l.p.p3(l.s, l.y - 0.15, 0.3), dir: dir(l.p, l.s, -0.25, -1), cone: 60, color: WARM, intensity: 1.6, reach: 0.8, range: 4, wrap: 0.3 });
  lights.push({ type: 'point', pos: l.p.p3(l.s, l.y, 0.45), color: WARM, intensity: 0.4, reach: 1, range: 4, shadows: false });
}
for (const s of DOWNLIGHTS) lights.push({ type: 'spot', pos: WEST.p3(s, Y.balcony - Y.slab - 0.1, 1.7), dir: dir(WEST, s, -0.3, -1), cone: 45, color: WARM, intensity: 1.0, reach: 2.5, range: 7, wrap: 0.2, share: s === 12.4 ? 'arcade' : undefined });
lights.push({ type: 'strip', points: along3(WEST, 6, 18, Y.balcony - Y.slab - 0.3, 1.6, 3), color: WARM, intensity: 0.3, reach: 1.2, range: 5, shadows: false });
for (const s of [9.4, 12.6]) lights.push({ type: 'spot', pos: WEST.p3(s, Y.balcony - 0.7, 2.9), target: BAY.p3(DOOR, 3.6, 0), cone: 40, color: PALE, intensity: 0.35, reach: 2, range: 5 });
lights.push({ type: 'point', pos: BAY.p3(DOOR, 2.9, -0.7), color: WARM, intensity: 1.2, reach: 1.5, range: 6 });
for (const w of BAY_WINS) {
  const c = (w.s0 + w.s1) / 2, d = w.p.d(c), h = (w.s1 - w.s0) / 2;
  lights.push({ type: 'area', pos: w.p.p3(c, 2.4, 0.1), u: [d[0] * h, 0, d[1] * h], v: [0, 0.8, 0], dir: dir(w.p, c, 1, 0), color: WARM, intensity: 0.8, reach: 1, range: 5 });
}
// Uplights washing the upper storey and the tower.
for (const s of UPPER.slice(1, 5)) lights.push({ type: 'uplight', pos: WEST.p3(s + 1.5, Y.balcony + 0.15, 0.6), dir: dir(WEST, s, -0.2, 1), cone: 35, color: PALE, intensity: 0.9, reach: 2, range: 7, soften: 0.4, wrap: 0.3 });
for (const s of [NOSE0 + 0.6, NOSE1 + 0.5, NOSE1 + 5.5]) lights.push({ type: 'uplight', pos: TOWER.p3(s, 0.3, 1.6), target: TOWER.p3(s, 7, 0), cone: 32, color: PALE, intensity: 0.8, reach: 5, range: 16, soften: 0.7, feather: 1, wrap: 0.3 });
for (const s of [3.4, 9.7, 15.6]) lights.push({ type: 'uplight', pos: WEST.p3(s, Y.brow + 0.3, 0.7), dir: dir(WEST, s, -0.3, 1), cone: 50, feather: 0.9, color: PALE, intensity: 0.9, reach: 1.2, range: 5, wrap: 0.3 });
for (const s of [5.8, 12.8, 18.6, 24.6]) lights.push({ type: 'uplight', pos: EAST.p3(s, Y.brow + 0.3, 0.7), dir: dir(EAST, s, -0.3, 1), cone: 50, feather: 0.9, color: PALE, intensity: 0.9, reach: 1.2, range: 5, wrap: 0.3 });
lights.push({ type: 'strip', points: along3(EAST, LOOK.s0 + 1, LOOK.s1 - 1, LOOK.y1 - 0.5, LOOK.out + 0.4, 3), color: WARM, intensity: 0.8, reach: 1, range: 4 });
lights.push({ type: 'strip', points: along3(EAST, 3, EAST.L - 1, Y.brow - 0.3, 0.7, 3), color: WARM, intensity: 0.45, reach: 1.2, range: 4 });
// Annexe.
INSIDE.forEach((q, i) => lights.push({ type: 'point', pos: [q[0], 3.6, q[1]], color: WARM, intensity: 2.5, reach: 2.5, range: 9, radius: 0.3, share: i === 2 ? 'shop' : undefined }));
lights.push({ type: 'strip', points: along3(ANNEXE, 3, ANNEXE.L - 3, Y.annexe + 0.2, -0.6, 3), color: WARM, intensity: 0.5, reach: 1, range: 4 });

export default defineBake({
  lights, size: [2048, 1024, 0], aoRadius: 3.5, bounce: 1.3, spill: 0.8, lightGain: 0.7,
});
