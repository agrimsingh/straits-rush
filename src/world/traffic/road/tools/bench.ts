// npm run headless -- src/world/traffic/road/tools/bench.ts [roads|geo] [seconds] [x] [z]
import { writeFileSync } from 'node:fs';
import { loadWorld } from '../../../../sim/world';
import { loadNet } from '../load';
import { findOverlaps } from '../audit';
import { BusTracer } from '../buses';
import data from '../data/city.json';
import { type CityTraffic } from '../demand';
import { DT, TrafficSim, type Veh } from '../sim';

export default async ([file = 'roads', secs = '180', X = '-150', Z = '-150', dump = '']: string[]) => {
  const D = data as unknown as CityTraffic, w = await loadWorld(), tb = performance.now();
  const net = (await loadNet(w, file === 'geo'))!;
  console.log(net.src.name, `${net.segs.length} segs in ${Math.round(performance.now() - tb)}ms`);
  let t0 = performance.now();
  const tr = new BusTracer(net, D), routes = D.routes.map((_, i) => tr.trace(i)).filter((r) => !!r);
  let want = 0; for (const r of D.routes) for (let i = 0; i < r[7].length; i++) if (r[7][i] < 0) i += 3; else want++;
  const got = routes.reduce((a, r) => a + r.calls.length, 0);
  console.log(`routes ${routes.length}/${D.routes.length} calls ${got}/${want} in ${Math.round(performance.now() - t0)}ms`);
  const sim = new TrafficSim(net, 7); sim.routes = routes; sim.clock = 18 * 3600; sim.density = +(process.env.DENSITY ?? 1);
  t0 = performance.now(); sim.populate(+X, +Z);
  console.log(`populate ${(performance.now() - t0).toFixed(0)}ms cars ${sim.cars.length} target ${sim.target}`);
  const seen = new Map<string, number>(), kinds: Record<string, number> = {};
  const k = (v: Veh) => (v.link.seg ? 'L' : v.link.mv!.j.minor ? 'J' : 'C') + (v.latDur ? '*' : '');
  let ms = 0, sp = 0, n = 0, stopped = 0, maxIdle = 0;
  const N = +secs / DT;
  for (let i = 0; i < N; i++) {
    t0 = performance.now(); sim.step(); ms += performance.now() - t0;
    if (i % 15) continue;
    for (const v of sim.cars) { sp += v.v; n++; if (v.v < 0.5) stopped++; maxIdle = Math.max(maxIdle, v.idle); }
    for (const [a, b] of findOverlaps(sim)) {
      const key = Math.min(a.id, b.id) + ':' + Math.max(a.id, b.id);
      if (seen.has(key)) continue; seen.set(key, sim.t);
      const kk = [k(a), k(b)].sort().join('') + (a.link === b.link ? '=' : '');
      kinds[kk] = (kinds[kk] ?? 0) + 1;
      if (kinds[kk] < 3) console.log(kk, [a, b].map((v) => `${v.C.id} ${v.link.id} s${v.s.toFixed(1)}/${v.link.len.toFixed(0)} v${v.v.toFixed(1)} held[${v.held.map((h) => h.id)}] back[${v.back.slice(-2).map((h) => h.id)}] next${v.plan[0]?.id}`).join(' | '));
    }
  }
  const why: Record<number, number> = {}; for (const v of sim.cars) why[v.why] = (why[v.why] ?? 0) + 1;
  console.log(`${(ms / N).toFixed(3)}ms/step cars ${sim.cars.length} buses ${sim.cars.filter((v) => v.route).length} avg ${(sp / n * 3.6).toFixed(0)}kmh stopped ${(100 * stopped / n).toFixed(0)}% maxIdle ${maxIdle.toFixed(0)} overlaps ${seen.size}`, kinds, why, sim.stats);
  if (dump) writeFileSync(dump, JSON.stringify({ x: +X, z: +Z, lanes: net.segsNear(+X, +Z, 500).flatMap((s) => s.lanes.map((l) => ({ p: Array.from(l.path.p), n: l.next.map((c) => Array.from(c.path.p)) }))), cars: sim.cars.map((v) => [v.x, v.z, v.h, v.C.length, v.v, v.route ? 1 : 0]) }));
};
