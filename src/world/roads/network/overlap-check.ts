// Scans every public lane for intrusions from neighbouring roads: a foreign surface inside kart
// headroom, or one of the network's own walls inside the lane.
// npm run headless -- src/world/roads/network/overlap-check.ts [report.json]
import fs from 'node:fs';
import { loadRoads, type Roads } from '../sim/api';

export interface Intrusion { type: 'surface' | 'wall'; what: string; lane: string; connector: boolean; edge: number; other: number; x: number; y: number; z: number; dy: number; metres: number }

const OWN = new Set(['parapet', 'trench', 'tunnel', 'railing', 'seawall']);
const r1 = (v: number) => Math.round(v * 10) / 10;

export function findIntrusions(R: Roads, step = 1): Intrusion[] {
  const G = R.laneGraph, C = R.collision, out: Intrusion[] = [];
  for (const l of G.lanes) {
    if (l.roadKind === 'service' || l.restricted) continue;
    const seen = new Map<string, Intrusion>();
    const note = (type: Intrusion['type'], what: string, other: number, q: { x: number; y: number; z: number }, dy: number) => {
      const k = type + what + other, o = seen.get(k);
      if (o) { o.metres += step; return; }
      const i = { type, what, lane: l.key, connector: l.kind === 'connector', edge: l.edge, other, x: r1(q.x), y: r1(q.y), z: r1(q.z), dy: r1(dy), metres: step };
      seen.set(k, i); out.push(i);
    };
    for (let s = Math.min(0.5, l.length / 2); s < l.length; s += step) {
      for (const off of [0, 0.8, -0.8]) {
        const q = G.sample(l.id, s, off);
        const g = C.groundAt(q, 3);
        if (g && g.y - q.y > 0.5) {
          const h = R.surfaceAt(q.x, q.z, g.y);
          if (h && (h.edge !== l.edge || l.kind === 'connector')) note('surface', h.kind, h.edge, q, g.y - q.y);
        }
      }
      const q = G.sample(l.id, s), w = C.wallAt(q, 0.9);
      if (w && OWN.has(w.kind ?? '')) note('wall', w.kind!, -1, q, 0);
    }
  }
  return out;
}

export default async function main([file]: string[]) {
  const R = await loadRoads();
  if (!R) throw new Error('no road data: run npm run sync-assets');
  const list = findIntrusions(R);
  const count: Record<string, number> = {};
  for (const i of list) { const k = `${i.type}:${i.what}:${i.connector ? 'connector' : 'lane'}`; count[k] = (count[k] ?? 0) + 1; }
  if (file) fs.writeFileSync(file, JSON.stringify({ count, list }, null, 1));
  console.log(count);
}
