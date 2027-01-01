// Bakes the real lane layout under the Flyer stretch and the decks that cross over it.
// npm run headless -- tools/lookdev/flyer/lanes.ts
import fs from 'node:fs';
import { trackOf } from '../../../src/sim/track';
import def from '../../../src/tracks/marina-night/track';
import { routeLayout, type RouteLanes, type RoutePoint } from '../../../src/world/roads/markings/route-layout';
import { loadCity } from '../../../src/world/roads/sim/data';
import { S0, S1 } from '../../../src/world/lookdev/stretches/flyer/plan';

const STEP = 4;
const kerb = (k: RouteLanes['left']) => (k === 'doubleYellow' ? 2 : k === 'white' ? 1 : 0);
const turn = (t: string[]) => (t.some((q) => q === 'through' || q.startsWith('merge')) ? 1 : 0) + (t.some((q) => /left/i.test(q)) ? 2 : 0) + (t.some((q) => /right/i.test(q)) ? 4 : 0);

export default async function main() {
  const t = trackOf(def)!, city = await loadCity(), pts: RoutePoint[] = [];
  for (let s = S0 - 20; s <= S1 + 20; s += STEP) { const p = t.pointAt(0, s, 0); pts.push({ x: p.x, y: p.y, z: p.z, s }); }
  const found = routeLayout(city, pts).lanes;
  // A crossing street touched for a few metres is not the one being driven.
  const raw = found.map((q) => (q && found.filter((o) => o?.edge === q.edge).length < 4 ? null : q));
  // Fill gaps and single stray samples from the neighbouring street.
  const L = raw.map((q, i) => {
    const a = raw[i - 1], b = raw[i + 1];
    if (a && b && a.edge !== q?.edge && b.edge !== q?.edge) return b;
    if (q) return q;
    for (let k = 1; k < 20; k++) { const n = raw[i + k] ?? raw[i - k]; if (n) return n; }
    throw new Error('no street');
  });
  const mid = L.map((q) => (q.centres[0] + q.centres[q.centres.length - 1]) / 2);
  const rows = L.map((q, i) => {
    let sum = 0, n = 0;
    for (let k = -12; k <= 12; k++) { const j = i + k; if (L[j] && L[j].lanes === q.lanes) { sum += mid[j]; n++; } }
    // The race corridor is wider than the street and wanders off its line, so the lanes are eased toward its middle.
    const w = q.lanes > 3 ? 3.6 : 3.8, half = (w * q.lanes) / 2, lim = Math.max(0, t.sampleAt(0, pts[i].s).halfWidth - half - 0.7);
    // Beside the Flyer the only double yellow runs along the right kerb, so the lanes keep to that side.
    const s = pts[i].s, loop = s > 3955 && s < 4248, k = Math.min(1, Math.max(0, (4290 - s) / 42));
    const free = Math.max(-lim, Math.min(lim, (sum / n) * 0.6)), c = s > 3955 ? free + (-lim - free) * k : free;
    const bus = q.bus === 'none' ? 0 : (q.bus === 'full' ? 1 : q.bus === 'part' ? 2 : 3) + (q.busBroken ? 4 : 0);
    return `[${(c + half).toFixed(2)}, ${w.toFixed(2)}, ${q.lanes}, ${bus}, ${loop ? 0 : kerb(q.left)}, ${kerb(q.right)}, ${q.turns.reduce((m, x, j) => m + turn(x) * 8 ** j, 0)}]`;
  });
  const decks: string[] = [], spans = [...city.data.edges, ...city.data.walks.filter((w) => w.owner === 'structures')].filter((e) => e.grade === 'elevated');
  for (let s = S0 - 10; s <= S1 + 10; s += 2) {
    let h = Infinity;
    for (const d of [-13, -6, 0, 6, 13]) {
      const q = t.pointAt(0, s, d);
      for (const e of spans) for (let i = 0; i + 5 < e.pts.length; i += 3) {
        const [ax, ay, az, bx, by, bz] = e.pts.slice(i, i + 6), ex = bx - ax, ez = bz - az;
        const u = Math.max(0, Math.min(1, ((q.x - ax) * ex + (q.z - az) * ez) / (ex * ex + ez * ez || 1)));
        const y = ay + (by - ay) * u - q.y;
        if (y > 3 && Math.hypot(q.x - ax - ex * u, q.z - az - ez * u) < e.width / 2 + 1) h = Math.min(h, y);
      }
    }
    if (h < Infinity) decks.push(`[${s}, ${h.toFixed(1)}]`);
  }
  fs.writeFileSync('src/world/lookdev/stretches/flyer/lanes.ts', `// Written by tools/lookdev/flyer/lanes.ts from the city's street layout.
/** [left edge, lane width, lanes, bus, left kerb, right kerb, turns] every ${STEP} m from s ${S0 - 20}. */
export const LANE_S0 = ${S0 - 20}, LANE_STEP = ${STEP};
export const LANES: number[][] = [
${rows.join(',\n')},
];
/** [s, height above the road] of decks crossing the route. */
export const DECKS: [number, number][] = [${decks.join(', ')}];
`);
}
