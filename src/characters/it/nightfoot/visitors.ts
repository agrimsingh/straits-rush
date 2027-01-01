/** Fits the visitors of the promenade layer to the measured ground. Node-safe. */
import type { CrowdBuffer } from '../../../world/crowds/shared/contract';
import { Grid, type Spot } from '../nightwalk/room';
import { footing, type Footing, type Relief } from '../pedfit/relief';
import { rnd } from '../pedfit/scenes';
import { Footings } from '../pedfit/spacing';

/** What the promenade layer keeps for each visitor. */
export interface Visitor { still: boolean; x: number; y: number; z: number; yaw: number; role: string; with?: Visitor[] }
/** Where the layer stood someone, and the shift from there. */
interface Stand extends Spot { p: Visitor; ox: number; oy: number; oz: number; f: Footing; seen: number; easing: boolean }
interface Walk { dx: number; dz: number; lift: number; seen: number }

/** Within this range walkers go round obstacles; further off only their height is fitted. */
const NEAR = 60;

export class Visitors {
  private F: Footings;
  private stands = new WeakMap<Visitor, Stand>();
  private walks = new Map<number, Walk>();
  /** Where each visitor of the crowd last stood. */
  private last = new Map<number, Stand>();
  private list: Stand[] = [];
  private fresh: Stand[] = [];
  private room = new Grid<Stand>();
  private frame = 0;
  private time = 0;
  private ex = NaN; private ez = NaN;
  private ids = 0x40000000;
  private me: Stand | null = null;
  private buf: CrowdBuffer | null = null;
  private kept: number[] = [];

  constructor(private R: Relief) { this.F = new Footings(R); }

  private lift(x: number, y: number, z: number) {
    if (!this.R.covers(x, y, z)) return 0;
    const l = this.R.lift(x, z, y);
    return l === l ? l : 0;
  }

  private spaced = (x: number, z: number) => {
    const me = this.me!;
    let ok = true;
    this.room.near(x, me.y, z, 0.7, (o) => { if (o !== me) ok = false; });
    return ok;
  };

  private stand(p: Visitor, id: number) {
    let s = this.stands.get(p);
    if (!s) {
      const f = footing(p.y, id);
      s = { p, x: p.x, y: p.y, z: p.z, ox: p.x, oy: p.y, oz: p.z, f, seen: 0, easing: false };
      this.stands.set(p, s);
      this.fresh.push(s);
    }
    s.seen = this.frame;
    this.list.push(s);
    return s;
  }

  private settle(s: Stand) {
    const R = this.R, f = s.f, w = this.walks.get(f.id);
    const came = !!w && this.frame - w.seen <= 2;
    let x = s.ox, z = s.oz;
    if (!R.covers(x, s.oy, z)) return;
    this.me = s;
    if (s.p.role === 'rail' && !R.open(x, z)) {
      // Someone leaning on a rail steps straight back from it.
      const fx = -Math.sin(s.p.yaw), fz = -Math.cos(s.p.yaw);
      for (let d = 0.1; d <= 0.8; d += 0.1) if (R.open(x - fx * d, z - fz * d)) { x -= fx * d; z -= fz * d; break; }
    }
    let mate: Footing | null = null;
    if (!R.open(x, z)) this.room.near(x, s.y, z, 2, (o) => { if (!mate && o !== s && (o.f.tx || o.f.tz) && (o.ox - x) ** 2 + (o.oz - z) ** 2 < 2.5) mate = o.f; });
    if (came) { f.dx = w!.dx - (x - s.ox); f.dz = w!.dz - (z - s.oz); f.lift = w!.lift; }
    R.settle(f, x, z, rnd(f.id, 61), this.spaced, !came, mate);
    f.dx += x - s.ox; f.tx += x - s.ox; f.dz += z - s.oz; f.tz += z - s.oz;
    s.easing = came;
    s.x = s.ox + f.tx; s.z = s.oz + f.tz;
  }

  /**
   * Moves this frame's visitors onto the ground. Walkers' slots in `b` stay shifted until `restore`.
   */
  apply(b: CrowdBuffer, taken: Int32Array, n: number, X: CrowdBuffer, people: Map<number, Visitor>, leaving: Visitor[], ex: number, ez: number, time: number) {
    this.restore();
    const R = this.R, F = this.F;
    if (!R.near(ex, ez, 120)) return;
    if (!(Math.hypot(ex - this.ex, ez - this.ez) < 40)) { F.clear(); this.walks.clear(); this.last.clear(); }
    this.ex = R.ex = ex; this.ez = R.ez = ez;
    const dt = Math.min(0.1, Math.max(0, time - this.time));
    this.time = time; this.frame++;
    this.list.length = 0; this.fresh.length = 0;

    for (let q = 0; q < n; q++) {
      const id = b.uid[taken[q]!]!, p = people.get(id);
      if (!p?.still) continue;
      this.last.set(id, this.stand(p, id));
      if (p.with) for (const g of p.with) this.stand(g, this.stands.get(g)?.f.id ?? this.ids++);
    }
    for (let i = 0; i < X.count; i++) {
      if (X.fade[i]! <= 0.01) continue;
      const p = people.get(X.uid[i]!);
      if (p?.still) this.stand(p, X.uid[i]!);
    }
    for (const g of leaving) this.stand(g, this.stands.get(g)?.f.id ?? this.ids++);

    if (this.fresh.length) {
      this.room.clear();
      for (const s of this.list) this.room.add(s);
      for (const s of this.fresh) {
        this.settle(s);
        // The grid keeps the first spot; claim the new one too.
        if (s.f.tx || s.f.tz) this.room.add(s);
      }
    }

    F.begin(time);
    for (const s of this.list) {
      const f = s.f;
      if (s.easing) {
        R.ease(f, s.ox, s.oz, dt);
        if (f.dx === f.tx && f.dz === f.tz) s.easing = false;
      }
      if (Math.abs(s.x - ex) < NEAR + 6 && Math.abs(s.z - ez) < NEAR + 6) {
        const o = F.add(f.id, s.ox, s.oy, s.oz, 0, 0, false, true);
        o.ax = f.tx; o.az = f.tz;
      }
    }
    for (let q = 0; q < n; q++) {
      const i = taken[q]!, id = b.uid[i]!, p = people.get(id);
      if (!p || p.still) continue;
      const x = b.x[i]!, z = b.z[i]!, w = this.walks.get(id), r = w ? NEAR + 8 : NEAR;
      if (Math.abs(x - ex) > r || Math.abs(z - ez) > r) { if (w) this.walks.delete(id); continue; }
      const f = F.add(id, x, b.y[i]!, z, b.heading[i]!, b.speed[i]!, true);
      const s = this.last.get(id);
      if (s) {
        this.last.delete(id);
        // Set off from where they stood.
        if (!f.fixed && this.frame - s.seen <= 2) { f.snap = false; f.dt = dt; f.dx = s.ox + s.f.dx - x; f.dz = s.oz + s.f.dz - z; f.lift = s.f.lift; f.think = 0; }
      }
    }
    F.end();

    for (const s of this.list) { s.p.x = s.ox + s.f.dx; s.p.y = s.oy + s.f.lift; s.p.z = s.oz + s.f.dz; }

    this.buf = b;
    for (let q = 0; q < n; q++) {
      const i = taken[q]!, id = b.uid[i]!, p = people.get(id);
      if (!p || p.still) continue;
      const x = b.x[i]!, y = b.y[i]!, z = b.z[i]!, f = F.get(id);
      const l = f ? f.lift : this.lift(x, y, z);
      if (f) {
        let w = this.walks.get(id);
        if (!w) this.walks.set(id, (w = { dx: 0, dz: 0, lift: 0, seen: 0 }));
        w.dx = f.dx; w.dz = f.dz; w.lift = l; w.seen = this.frame;
      }
      if (!l && !(f && (f.dx || f.dz))) continue;
      this.kept.push(i, x, y, z);
      if (f) { b.x[i] = x + f.dx; b.z[i] = z + f.dz; }
      b.y[i] = y + l;
    }
    if ((this.frame & 511) === 0) {
      for (const [k, w] of this.walks) if (this.frame - w.seen > 600) this.walks.delete(k);
      for (const [k, s] of this.last) if (this.frame - s.seen > 600) this.last.delete(k);
    }
  }

  /** Gives the crowd's buffer its own positions back. */
  restore() {
    const b = this.buf, K = this.kept;
    if (b) for (let k = 0; k < K.length; k += 4) { const i = K[k]!; b.x[i] = K[k + 1]!; b.y[i] = K[k + 2]!; b.z[i] = K[k + 3]!; }
    K.length = 0; this.buf = null;
  }
}
