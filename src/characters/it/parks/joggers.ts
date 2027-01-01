/** Joggers running along park paths. Node-safe. */
import { K_WALK, type Adapter, type Edge } from '../../../world/crowds/sim/network';
import { hash, rnd, type Cast } from './data';

export interface Runner { id: number; k: number; e: Edge; s: number; dir: number; lat: number; lane: number; pace: number; travel: number; x: number; y: number; z: number; face: number; fade: number; gone: boolean; seed: number; mate: Runner | null; hops: number }

const UNFIT = /grass|road|junction|water/;
/** Whether a drawn surface is a path to jog on. */
export const jogOn = (kind: string | null | undefined) => !kind || !UNFIT.test(kind);

export const runnable = (e: Edge | null | undefined): e is Edge => !!e && e.live && e.kind === K_WALK && !e.cross && e.group < 0 && e.len > 4 && !e.covered;

export class Joggers {
  readonly list: Runner[] = [];
  private born = 1;
  constructor(private cast: Cast, private graph: Adapter, private edge: (i: number) => Edge | null | undefined, private inPark: (x: number, z: number) => boolean, private paved: (x: number, y: number, z: number) => boolean = () => true) {}

  clear() { this.list.length = 0; this.born = 1; }

  /** Starts a runner, sometimes with company, on one of `edges`. */
  spawn(edges: readonly Edge[], cx: number, cz: number, near: number, far: number, hidden: (x: number, y: number, z: number) => boolean, fade: number) {
    if (!edges.length) return false;
    for (let t = 0; t < 12; t++) {
      const id = hash(this.born++ * 2654435761), e = edges[Math.floor(rnd(id, 1) * edges.length)]!;
      const s = rnd(id, 2) * e.len, a = e.at(s), d = Math.hypot(a.x - cx, a.z - cz);
      if (d < near || d > far || !this.inPark(a.x, a.z) || !hidden(a.x, a.y, a.z) || !this.paved(a.x, a.y, a.z)) continue;
      if (this.list.some((r) => Math.hypot(r.x - a.x, r.z - a.z) < 12)) continue;
      const dir = rnd(id, 3) < 0.5 ? 1 : -1, pace = 2.5 + 0.8 * rnd(id, 4), not = new Set<string>();
      const two = rnd(id, 5) < 0.3 && a.wl + a.wr > 2.2;
      let lead: Runner | null = null;
      for (let i = 0; i < (two ? 2 : 1); i++) {
        const q = hash(id + i), k = this.cast.pick('jog', q, a.x, a.z, { not });
        if (k < 0) return false;
        // Keep left.
        const lane = dir * Math.min(0.7, (dir > 0 ? a.wl : a.wr) * 0.4) - dir * i * 0.8;
        // A companion runs a little behind and out of step.
        const r: Runner = { id: q, k, e, s: s - i * (0.6 + 0.8 * rnd(q, 9)) * dir, dir, lat: lane, lane, pace, travel: lead ? lead.travel : rnd(q, 6) * 5, x: 0, y: 0, z: 0, face: 0, fade, gone: false, seed: rnd(q, 7), mate: lead, hops: 0 };
        this.place(r, 1);
        this.list.push(r); lead ??= r;
      }
      return true;
    }
    return false;
  }

  private place(r: Runner, k: number) {
    const a = r.e.at(r.s, r.lat);
    r.x = a.x; r.y = a.y; r.z = a.z;
    const f = Math.atan2(a.tx * r.dir, a.tz * r.dir);
    r.face += Math.atan2(Math.sin(f - r.face), Math.cos(f - r.face)) * k;
  }

  /** The way on from the end of an edge: the straightest path that stays in the park. */
  private next(r: Runner): boolean {
    const at = r.dir > 0 ? r.e.b : r.e.a, node = this.graph.nodes[at];
    if (!node) return false;
    const end = r.e.at(r.dir > 0 ? r.e.len : 0), tx = end.tx * r.dir, tz = end.tz * r.dir;
    let best: Edge | null = null, top = -0.3, bd = 1;
    const key = (r.mate ?? r).id + r.hops * 31;
    for (const i of node.adj) {
      const e = this.edge(i);
      if (i === r.e.src || !runnable(e) || (e.a !== at && e.b !== at)) continue;
      const d = e.a === at ? 1 : -1;
      const a = e.at(d > 0 ? Math.min(3, e.len) : Math.max(0, e.len - 3));
      if (!this.paved(a.x, a.y, a.z)) continue;
      const sc = (a.tx * tx + a.tz * tz) * d + rnd(key, i) * 0.6 + (this.inPark(a.x, a.z) ? 0.5 : -0.5);
      if (sc > top) { top = sc; best = e; bd = d; }
    }
    if (!best) return false;
    const over = r.dir > 0 ? r.s - r.e.len : -r.s;
    if (bd !== r.dir) { r.lat = -r.lat; r.lane = -r.lane; }
    r.e = best; r.dir = bd; r.s = bd > 0 ? over : best.len - over; r.hops++;
    return true;
  }

  /** `others` lists x, z of people to pass. */
  step(dt: number, cx: number, cz: number, far: number, others: ArrayLike<number>, n: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i]!, m = r.pace * dt;
      r.s += m * r.dir; r.travel += m;
      if (!r.e.live) r.gone = true;
      else if ((r.s > r.e.len || r.s < 0) && !this.next(r)) r.gone = true;
      if (Math.hypot(r.x - cx, r.z - cz) > far) r.gone = true;
      r.fade = Math.max(0, Math.min(1, r.fade + (r.gone ? -dt : dt) * 1.5));
      if (r.gone && r.fade <= 0) { this.list.splice(i, 1); continue; }
      // Step around anyone ahead.
      let want = r.lane;
      const fx = Math.sin(r.face), fz = Math.cos(r.face);
      for (let j = 0; j < n; j++) {
        const dx = others[j * 2]! - r.x, dz = others[j * 2 + 1]! - r.z;
        if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
        const ahead = dx * fx + dz * fz, across = (dx * fz - dz * fx) * r.dir;
        if (ahead > 0 && ahead < 4 && Math.abs(across) < 0.9) want = r.lat + (across > 0 ? -1 : 1) * (0.9 - Math.abs(across));
      }
      r.lat += Math.max(-dt, Math.min(dt, want - r.lat));
      const a = r.e.at(r.s);
      r.lat = Math.max(-Math.max(a.wr * 0.8, 0.3), Math.min(Math.max(a.wl * 0.8, 0.3), r.lat));
      this.place(r, Math.min(1, dt * 8));
    }
  }
}
