/** Traces real bus services over the lane network. */
import type { CityTraffic } from './demand';
import type { Net, Seg } from './net';
import { at, project, sample } from './path';

export interface BusStop { code: string; name: string; x: number; z: number; busy: number }
export interface Call { stop: BusStop; /** index in route.segs */ i: number; /** s on that seg's lanes */ s: number }
export interface BusRoute { no: string; op: string; dest: string; headway: number[]; first: number; last: number; dd: number; segs: Seg[]; /** distance at each seg start */ cum: number[]; calls: Call[]; len: number; nextRun: number }
interface Snap { seg: Seg; s: number; cost: number }
interface Chain { at: Snap; segs: Seg[]; calls: Call[]; cost: number; x: number; z: number }

export class BusTracer {
  private snaps = new Map<string, Snap[]>();
  private hops = new Map<number, Seg[] | null>();
  private dist: Float64Array; private prev: Int32Array; private seen: number[] = [];
  private q = sample();
  constructor(readonly net: Net, readonly d: CityTraffic) {
    this.dist = new Float64Array(net.segs.length).fill(Infinity); this.prev = new Int32Array(net.segs.length).fill(-1);
  }
  private snap(x: number, z: number, h: number, stop: BusStop | null): Snap[] {
    const key = `${x},${z},${h}`;
    let r = this.snaps.get(key);
    if (r) return r;
    r = [];
    const fx = -Math.sin(h / 100), fz = -Math.cos(h / 100);
    const hint = stop ? this.net.src.busStops.get(stop.code) : undefined;
    for (const seg of this.net.segsNear(x, z, 50)) {
      const p = project(seg.path, x, z);
      if (p.d > 40) continue;
      let cost = p.d;
      if (h !== 999) { at(seg.path, Math.min(p.s, seg.path.len - 0.01), this.q); const dot = this.q.dx * fx + this.q.dz * fz; if (dot < 0.2) continue; cost += (1 - dot) * 20; }
      if (stop && seg.src.covered) cost += 20;
      const on = hint && hint.edge === seg.edge && hint.dir === seg.dir;
      if (on) cost -= 15;
      r.push({ seg, s: Math.max(0, Math.min(seg.len, (on ? hint.s : p.s) - seg.s0)), cost });
    }
    r.sort((a, b) => a.cost - b.cost);
    r = r.filter((c) => c.cost < r![0].cost + 15).slice(0, 3);
    this.snaps.set(key, r);
    return r;
  }
  private hop(a: Seg, b: Seg, max: number): Seg[] | null {
    const key = a.id * 100000 + b.id;
    const hit = this.hops.get(key);
    if (hit !== undefined) return hit;
    const { dist, prev, seen } = this;
    const C: number[] = [0], V: number[] = [a.id];
    dist[a.id] = 0; seen.push(a.id);
    let found = false;
    while (C.length) {
      const c = C[0], v = V[0], lc = C.pop()!, lv = V.pop()!;
      if (C.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= C.length) break; if (k + 1 < C.length && C[k + 1] < C[k]) k++; if (C[k] >= lc) break; C[i] = C[k]; V[i] = V[k]; i = k; } C[i] = lc; V[i] = lv; }
      if (c > dist[v]) continue;
      if (v === b.id) { found = true; break; }
      for (const m of this.net.segs[v].out) {
        const o = m.to, w = c + o.path.len * (o.src.rank < 2 ? 1.4 : 1) + (Math.abs(m.angle) > 0.8 ? 15 : 2);
        if (w >= dist[o.id] || w > max) continue;
        if (dist[o.id] === Infinity) seen.push(o.id);
        dist[o.id] = w; prev[o.id] = v;
        let i = C.length; C.push(w); V.push(o.id);
        while (i) { const p = (i - 1) >> 1; if (C[p] <= w) break; C[i] = C[p]; V[i] = V[p]; i = p; }
        C[i] = w; V[i] = o.id;
      }
    }
    let out: Seg[] | null = null;
    if (found) { out = []; for (let v = b.id; v !== a.id; v = prev[v]) out.push(this.net.segs[v]); out.reverse(); }
    for (const v of seen) dist[v] = Infinity;
    seen.length = 0;
    this.hops.set(key, out);
    return out;
  }
  trace(k: number): BusRoute | null {
    const [no, op, dest, headway, first, last, dd, seq] = this.d.routes[k];
    let chains: Chain[] = [], best = null as Chain | null, misses = 0;
    const keep = () => { for (const c of chains) if (!best || c.calls.length > best.calls.length) best = c; };
    for (let n = 0; n < seq.length; n++) {
      let x: number, z: number, h: number, stop: BusStop | null = null;
      if (seq[n] < 0) { x = seq[n + 1]; z = seq[n + 2]; h = seq[n + 3]; n += 3; }
      else { const S = this.d.stops[seq[n]]; x = S[1]; z = S[2]; h = S[4]; stop = { code: S[0], name: S[3], x, z, busy: S[5] / 100 }; }
      const C = this.snap(x, z, h, stop);
      if (!C.length) continue;
      const nxt: Chain[] = [];
      for (const c of C) {
        let top: Chain | null = null;
        for (const ch of chains) {
          const hop = ch.at.seg === c.seg ? (c.s >= ch.at.s - 15 ? [] : null) : this.hop(ch.at.seg, c.seg, Math.hypot(x - ch.x, z - ch.z) * 1.8 + 250);
          if (!hop) continue;
          const cost = ch.cost + c.cost + hop.reduce((a, s) => a + s.path.len, 0) * 0.1;
          if (top && cost >= top.cost) continue;
          const segs = hop.length ? ch.segs.concat(hop) : ch.segs;
          top = { at: c, segs, calls: stop ? [...ch.calls, { stop, i: segs.length - 1, s: c.s }] : ch.calls, cost, x, z };
        }
        if (top) nxt.push(top);
      }
      if (nxt.length) { chains = nxt; misses = 0; continue; }
      if (chains.length && (!stop || (chains[0].calls.length >= 4 && ++misses < 3))) continue;
      keep(); misses = 0;
      chains = C.map((c) => ({ at: c, segs: [c.seg], calls: stop ? [{ stop, i: 0, s: c.s }] : [], cost: c.cost, x, z }));
    }
    keep();
    if (!best || best.calls.length < 2) return null;
    const cum: number[] = []; let len = 0;
    for (const s of best.segs) { cum.push(len); len += s.path.len; }
    return { no, op, dest, headway, first, last, dd: dd < 0 ? 0.55 : dd / 100, segs: best.segs, cum, calls: best.calls, len, nextRun: -1e9 };
  }
}

/** Headway in seconds at `clock`, 0 when out of service. */
export function headwayAt(r: BusRoute, clock: number): number {
  let m = clock / 60;
  if (m < r.first && m + 1440 <= r.last + 15) m += 1440;
  if (m < r.first || m > r.last + 15) return 0;
  const h = m / 60;
  return (r.headway[h < 8.5 ? 0 : h < 17 ? 1 : h < 19 ? 2 : 3] || 0) * 60;
}
