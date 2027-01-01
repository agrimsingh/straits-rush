// Baked occlusion and night light for the terminal, forecourt and boarding deck.
import { defineBake, type BakeLight } from '../_kit/kit';
import { BOARD_Y, COLUMN_Z, LEVELS } from './layout';
import { BLUE, WARM } from './palette';
import { BOLLARDS, COLUMNS, DOWNLIGHTS, floorY, FORE_BEDS, HALLP, LAMPS, ROOF, ROOMS, signAt, soffitY, v3 } from './site';

function lights(): BakeLight[] {
  const L: BakeLight[] = [];
  const soft = { color: WARM, soften: 0.4, wrap: 0.3, radius: 0.2 };
  // Soffit downlights wash the facade and the walk below.
  for (const d of DOWNLIGHTS) {
    const y = soffitY(d.t), h = y - floorY(d.t);
    L.push({ ...soft, type: 'spot', pos: v3(d.p, y - 0.35), target: v3(d.wall, floorY(d.t) + h * 0.25), cone: 62, feather: 0.8, intensity: 2.2 * d.k, reach: h * 0.6, range: h * 1.8 });
    L.push({ ...soft, type: 'point', pos: v3(d.p, y - 1.2), intensity: 0.5 * d.k, reach: 1.5, range: 5, shadows: false });
  }
  // Grazing uplight on some ground-floor columns.
  COLUMNS.forEach((c, k) => {
    if (c.t || k % 3) return;
    L.push({ ...soft, type: 'uplight', pos: v3(c.p, 0.6), cone: 70, feather: 1, intensity: 0.8 * c.lit, reach: 2, range: 7, shadows: false });
  });
  // Light inside each room spills onto the walk.
  for (const r of ROOMS) {
    if (r.light < 0.2) continue;
    const P = r.run.path, y = floorY(r.t), w = r.s1 - r.s0;
    for (const f of [0.27, 0.73]) L.push({ ...soft, color: r.color, type: 'point', pos: v3(P.at(r.s0 + w * f, -r.depth * 0.45), y + r.height - 0.7), intensity: 2.4 * r.light, reach: 2.5, range: 10, radius: 0.5 });
    const q = P.sample((r.s0 + r.s1) / 2);
    L.push({ ...soft, color: r.color, type: 'area', pos: v3(P.at((r.s0 + r.s1) / 2, 0.4), y + 1.8), u: [q.n[1] * w * 0.4, 0, -q.n[0] * w * 0.4], v: [0, 1.3, 0], dir: [q.n[0], -0.2, q.n[1]], intensity: 0.9 * r.light, reach: 2, range: 8 });
  }
  // Entrance hall.
  for (const x of [-8, -2.7, 2.7, 8]) for (const z of [-6, -11.5]) L.push({ ...soft, color: 0xffe2c4, type: 'point', pos: v3(HALLP.at(x, z), 4.8), intensity: 2, reach: 3, range: 12, radius: 0.5 });
  for (const x of [-6, 0, 6]) L.push({ ...soft, type: 'point', pos: v3(HALLP.at(x, -19), 3.8), intensity: 2.5, reach: 3, range: 10 });
  L.push({ ...soft, type: 'area', pos: v3(HALLP.at(0, -1), 3), u: [HALLP.tx * 10, 0, HALLP.tz * 10], v: [0, 2, 0], dir: [-HALLP.tz, -0.2, HALLP.tx], intensity: 1.6, reach: 4, range: 18, share: 'shop' });
  // Forecourt.
  L.push({ type: 'strip', points: [v3(signAt(-5.5, 1.8), 1.4), v3(signAt(5.5, 1.8), 1.4)], color: 0xc8d8ff, intensity: 1.5, reach: 1.5, range: 7, soften: 0.4 });
  for (const p of LAMPS) L.push({ ...soft, type: 'point', pos: v3(p, 4.6), intensity: 2.2, reach: 4, range: 14, shadows: false });
  for (const f of FORE_BEDS) L.push({ ...soft, type: 'point', pos: v3(f.c, 1.5), intensity: 1, reach: 2, range: 6, shadows: false });
  // Terraces.
  for (const { t, p } of BOLLARDS) L.push({ ...soft, type: 'point', pos: v3(p, LEVELS[t] + 1), intensity: 1.6, reach: 1.5, range: 6, shadows: false });
  for (const it of ROOF) if (it.kind !== 'plant') L.push({ ...soft, type: 'point', pos: v3(it.p, LEVELS[2] + (it.kind === 'pergola' ? 2.4 : 3.8)), intensity: 1.5, reach: 3, range: 9, shadows: false });
  // Boarding deck and the blue spill under the wheel.
  for (const s of [-1, 1]) {
    for (let x = -12; x <= 12; x += 6) L.push({ ...soft, type: 'point', pos: [x, BOARD_Y + 3.2, s * 8.4], intensity: 1.8, reach: 2.5, range: 9 });
    L.push({ type: 'strip', points: [[-28, BOARD_Y + 1, s * 3.2], [28, BOARD_Y + 1, s * 3.2]], color: BLUE, intensity: 1.2, reach: 3, range: 14, soften: 0.5, wrap: 0.4, shadows: false, spacing: 4 });
    L.push({ type: 'strip', points: [[-20, BOARD_Y - 1.6, s * 7.2], [20, BOARD_Y - 1.6, s * 7.2]], color: 0xc8dcff, intensity: 1.2, reach: 4, range: 18, soften: 0.5, shadows: false, spacing: 5 });
    L.push({ ...soft, type: 'uplight', pos: [0, 1, s * (COLUMN_Z + 3)], target: [0, 20, s * COLUMN_Z], cone: 40, intensity: 1.5, reach: 6, range: 25, shadows: false });
  }
  return L;
}

export default defineBake({
  lights,
  size: [3072, 1024, 0],
  regions: [{ min: [-90, -4, -60], max: [80, 40, 80] }],
  aoRadius: 3.5,
  vertexAo: 0.3,
  spill: 0,
  rays: 32,
  lightGain: 0.6,
});
