/** Microscopic traffic simulation around a moving focus. Pure, fixed step. */
import type { Vec3 } from '../../../core/math';
import { Rng } from '../../../core/rng';
import { CLASSES, type VehicleClass } from '../sim/classes';
import { Clearance, NO_CLEARANCE } from '../sim/clearance';
import { boxTouches, segDist, type Obstacle } from '../sim/shared';
import { headwayAt, type BusRoute, type Call } from './buses';
import { dayFactor } from './demand';
import { conflictsOf, zipsOf, type Link, type Move, type Net, type Seg } from './net';
import { at, sample } from './path';
import { AMBER, GREEN, RED, T_LEFT, T_RIGHT, T_SLIGHT_L, T_SLIGHT_R, T_UTURN, busActive } from './source';

export const DT = 1 / 15;

export interface Veh {
  id: number; cls: number; C: VehicleClass; seed: number;
  link: Link;
  /** Front bumper along link. */
  s: number; v: number; a: number;
  half: number; pace: number; T: number;
  plan: Link[]; back: Link[]; held: Link[];
  /** Lane-change offset (+ left) and its initial value. */
  lat: number; lat0: number; latT: number; latDur: number; lcCool: number; signal: number; ghost: Link | null;
  wait: number; idle: number; age: number; fade: number; dying: boolean; alive: boolean;
  route: BusRoute | null; /** Route whose display the bus keeps showing. */ shown: BusRoute | null; ri: number; ci: number; dwell: number; dwellMax: number;
  stun: number; honk: number; guardT: number;
  // pose of body centre
  x: number; y: number; z: number; h: number; pitch: number; curv: number; odo: number;
  px: number; py: number; pz: number; ph: number; podo: number;
  dive: number; brake: number; kx: number;
  why: number;
}

const A = sample(), B = sample();
const circ = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const angDiff = circ;
const BUS_DD = CLASSES.findIndex((c) => c.id === 'bus-dd'), BUS_SD = CLASSES.findIndex((c) => c.id === 'bus-sd');
export const turnSign = (m: Move) => (m.turn === T_LEFT || m.turn === T_SLIGHT_L ? 1 : m.turn === T_RIGHT || m.turn === T_SLIGHT_R || m.turn === T_UTURN ? -1 : 0);

export interface SimEvents { honk?(v: Veh): void; busStop?(v: Veh, c: Call): void }

export class TrafficSim {
  cars: Veh[] = [];
  t = 0;
  /** Offset that aligns signal phases with the world clock. */
  sigOff = 0;
  clock = 16 * 3600;
  fx = 0; fz = 0;
  radius = 420;
  /** Beyond `radius`, out to this distance, only major roads carry a thinner flow. */
  reach = 0;
  cap = 200;
  density = 1;
  player: Obstacle | null = null;
  routes: BusRoute[] = [];
  events: SimEvents = {};
  rng: Rng;
  stats = { spawned: 0, cleared: 0, redRuns: 0, changes: 0, entered: 0 };
  private nextId = 1;
  private near: Seg[] = []; private nearCum: number[] = []; private demand = 0; private nearDemand = 0;
  private nx = 1e9; private nz = 1e9; private spawnT = 0; private tick = 0; private busT = 0;
  private weights: number[] = []; private wsum = 0;
  private closed: Seg[] = []; private closedLinks: Link[] = [];
  private base: Clearance | null = null; private zoned: Seg[] = []; private zonedLinks: Link[] = [];
  private zones = new Map<number, Link[]>(); private zoneId = 0;
  /**  Admission scratch */
  private gap = 0; private lv = 0; private stopGap = 0;
  private leader: Veh | null = null;

  constructor(readonly net: Net, seed: number | string = 1) {
    this.rng = new Rng(`traffic:${seed}`);
    CLASSES.forEach((c) => { this.wsum += c.share; this.weights.push(this.wsum); });
  }

  // ---------- world interaction
  setClearance(c: Clearance) {
    const hit = (l: Link, k: Clearance) => { const n = Math.ceil(l.len / 5); for (let i = 0; i <= n; i++) { at(l.path, (l.len * i) / n, A); if (k.has(A.x, A.y, A.z, 2)) return true; } return false; };
    const shut = (s: Seg, into: Seg[]) => { s.closed = true; into.push(s); for (const l of s.lanes) l.closed = true; };
    const cut = (l: Link, into: Link[]) => { l.closed = true; into.push(l); };
    const open = (S: Seg[], L: Link[]) => { for (const s of S) { s.closed = false; for (const l of s.lanes) l.closed = !!l.retired; } for (const l of L) l.closed = false; S.length = L.length = 0; };
    // Moving `suppress:` zones come and go, so only the roads around them are retested.
    const moving = c.masks.filter((m) => m.owner.startsWith('suppress:')), fixed = c.masks.filter((m) => !m.owner.startsWith('suppress:'));
    const had = this.zoned.length + this.zonedLinks.length;
    open(this.zoned, this.zonedLinks);
    const B = this.base;
    const same = !!B && B.segs === c.segs && B.masks.length === fixed.length && B.masks.every((m, i) => m === fixed[i]);
    if (!same) {
      open(this.closed, this.closedLinks);
      const k = (this.base = moving.length ? new Clearance(c.segs, fixed) : c);
      if (k !== NO_CLEARANCE && !k.empty) {
        for (const s of this.net.segs) if (s.lanes.some((l) => hit(l, k))) shut(s, this.closed);
        for (const J of this.net.junctions) for (const l of J.links) if (l.next[0].closed || (!J.minor && hit(l, k))) cut(l, this.closedLinks);
      }
    }
    if (moving.length) {
      const k = new Clearance([], moving), near = new Set<Seg>();
      for (const { bounds: b } of moving) {
        const r = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 80;
        for (const s of r < 3000 ? this.net.segsNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, r) : this.net.segs) near.add(s);
      }
      for (const s of near) if (!s.closed && s.lanes.some((l) => hit(l, k))) shut(s, this.zoned);
      for (const s of near) for (const m of [...s.out, ...s.inc]) for (const l of m.links) if (!l.closed && (l.next[0].closed || (!m.j.minor && hit(l, k)))) cut(l, this.zonedLinks);
    }
    if (same && !had && !this.zoned.length && !this.zonedLinks.length) return;
    for (const v of this.cars) {
      if (v.link.closed || v.held.some((l) => l.closed)) this.remove(v);
      else if (v.plan.some((l) => l.closed)) { while (v.held.length) this.release(v, 0); if (v.link.mv) this.hold(v, v.link); v.plan.length = 0; this.extend(v); }
    }
    this.cars = this.cars.filter((v) => v.alive);
    this.nx = 1e9;
  }

  yieldTo(a: Vec3, b: Vec3): () => void {
    const id = ++this.zoneId, list: Link[] = [];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, r = Math.hypot(a.x - b.x, a.z - b.z) / 2 + 40;
    const test = (l: Link) => {
      const n = Math.max(1, Math.ceil(l.len / 1.5));
      let best = 2.2, bs = -1;
      for (let i = 0; i <= n; i++) {
        const s = (l.len * i) / n; at(l.path, s, A);
        if (Math.abs(A.y - a.y) > 4) continue;
        const d = segDist(A.x, A.z, a.x, a.z, b.x, b.z);
        if (d < best) { best = d; bs = s; }
      }
      if (bs >= 0) { l.zones.push({ s: Math.max(0, bs - 3), id, w: 2 }); list.push(l); }
    };
    const seen = new Set<number>();
    for (const s of this.net.segsNear(mx, mz, r)) {
      s.lanes.forEach(test);
      if (s.j && !seen.has(s.j.id) && Math.hypot(s.j.x - mx, s.j.z - mz) < r + 20) { seen.add(s.j.id); s.j.links.forEach(test); }
    }
    this.zones.set(id, list);
    return () => { const L = this.zones.get(id); if (!L) return; this.zones.delete(id); for (const l of L) l.zones = l.zones.filter((z) => z.id !== id); };
  }

  occupied(a: Vec3, b: Vec3, half: number, sec: number): boolean {
    const lim = Math.hypot(a.x - b.x, a.z - b.z) + 20 + sec * 30;
    for (const v of this.cars) {
      if (Math.abs(v.x - a.x) > lim || Math.abs(v.z - a.z) > lim || Math.abs(v.y - a.y) > 4.5 || !v.alive) continue;
      if (boxTouches(v.x, v.z, v.h, v.C.length, v.C.width, a, b, half)) return true;
      if (sec > 0 && v.v > 0.3) {
        // Follow the planned path.
        let d = Math.max(2, v.v * sec), l = v.link, s = v.s, i = 0;
        while (d > 0) {
          const st = Math.min(3, d); d -= st; s += st;
          while (s > l.len) { s -= l.len; const n = v.plan[i]; if (!n || (n.mv && !v.held.includes(n) && v.why)) { d = 0; break; } l = n; i++; }
          if (s > l.len) break;
          at(l.path, s, A);
          if (segDist(A.x, A.z, a.x, a.z, b.x, b.z) <= half + v.C.width / 2) return true;
        }
      }
    }
    return false;
  }

  // ---------- population
  get target() { return Math.min(this.cap, Math.round(this.demand * dayFactor(this.clock) * this.density)); }

  private refresh() {
    this.nx = this.fx; this.nz = this.fz;
    this.near = []; this.nearCum = []; this.nearDemand = 0; let acc = 0;
    const R = Math.max(this.radius, this.reach), segs = this.net.segsNear(this.fx, this.fz, R);
    for (let pass = 0; pass < (R > this.radius ? 2 : 1); pass++) for (const s of segs) {
      if (s.closed || s.len < 4 || (!s.out.length && s.len < 60)) continue;
      const mx = (s.a.x + s.b.x) / 2, mz = (s.a.z + s.b.z) / 2, d = Math.hypot(mx - this.fx, mz - this.fz);
      const far = d > this.radius + s.len / 2;
      if (far !== (pass === 1) || d > R + s.len / 2 || (far && !isMajor(s))) continue;
      // Vehicles present ≈ flow (veh/h) / effective speed (km/h) per km.
      const kmh = s.src.rank >= 6 ? 70 : s.src.rank >= 5 ? 45 : 32;
      // Compress the spread so expressways don't take the whole capped population, and favour what is close.
      const flow = s.lanes.length * 300 * (s.w / s.lanes.length / 300) ** 0.6;
      const nearK = far ? (s.a.y > 9 ? 0.6 : 0.35) : d < 180 ? 1.6 : 1;
      const hid = s.src.covered && d > 120 ? 0.3 : 1;
      const n = ((flow / kmh) * (s.path.len / 1000)) * (s.fringe ? 0.5 : 1) * nearK * hid;
      acc += n; this.near.push(s); this.nearCum.push(acc);
      if (!far) this.nearDemand = acc;
    }
    this.demand = acc;
  }
  private farCount = 0; private farFull = false;
  private pickSeg(): Seg | null {
    if (!this.near.length) return null;
    // Nearby roads keep their share of a capped population.
    this.farFull = this.reach > this.radius && this.farCount >= Math.max(this.cap * 0.3, this.cap - this.nearDemand * dayFactor(this.clock) * this.density);
    const r = this.rng.next() * (this.farFull && this.nearDemand > 0 ? this.nearDemand : this.demand); let lo = 0, hi = this.near.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.nearCum[m] < r) lo = m + 1; else hi = m; }
    return this.near[lo];
  }
  private pickClass() { const r = this.rng.next() * this.wsum; let i = 0; while (this.weights[i] < r) i++; return i; }

  clear() { for (const v of this.cars) this.remove(v); this.cars = []; }
  /** Fill the area and run briefly so queues form. */
  populate(x: number, z: number, warm = 12) {
    this.clear(); this.farCount = 0; this.fx = x; this.fz = z; this.refresh();
    for (const r of this.routes) r.nextRun = -1e9;
    this.busCursor = this.rng.int(0, Math.max(1, this.routes.length));
    this.spawnBuses(true);
    const n = this.target;
    for (let i = 0; i < n * 3 && this.cars.length < n; i++) this.spawn(true);
    for (let i = 0; i < warm / DT; i++) { this.warming = true; this.step(); }
    this.warming = false;
    for (const v of this.cars) { v.fade = 1; v.px = v.x; v.py = v.y; v.pz = v.z; v.ph = v.h; }
  }
  private warming = false;
  /** Optional visibility test to avoid popping vehicles into view. */
  visible: ((x: number, z: number) => boolean) | null = null;

  private free(l: Link, s: number, C: VehicleClass, v: number) {
    // Someone still pulling out of this lane sideways.
    const g = l.leaving;
    if (g && g.alive && g.ghost === l && Math.abs(g.s - s) < 30 + v * 1.5) return false;
    for (const o of l.cars) {
      if (o.s - o.C.length > s - 1) { if (o.s - o.C.length - s < 6 + v * 1.2) return false; }
      else if (s - C.length - o.s < 6 + o.v * 1.2) return false;
    }
    return this.clearBehind(l, 25 + v * 1.5 - (s - C.length), 0);
  }
  private clearBehind(l: Link, d: number, depth: number): boolean {
    if (d <= 0 || depth > 4) return true;
    for (const p of l.prev) {
      if (p.res.length || (p.cars.length && p.len - p.cars[0].s < d)) return false;
      if (!this.clearBehind(p, d - p.len, depth + 1)) return false;
    }
    return true;
  }
  private spawn(warm: boolean) {
    const seg = this.pickSeg(); if (!seg) return;
    let s = this.rng.range(0, seg.len);
    const l = seg.lanes[this.rng.int(0, seg.lanes.length)];
    if (!l.next.length || busActive(l.bus, this.clock)) return;
    const cls = this.pickClass(), C = CLASSES[cls];
    s = Math.min(s, l.stop - 1);
    if (s < C.length) return;
    at(l.path, s, A);
    const d = Math.hypot(A.x - this.fx, A.z - this.fz);
    const R = isMajor(seg) ? Math.max(this.radius, this.reach) : this.radius;
    if (d > R || (d > this.radius && this.farFull)) return;
    if (!warm) {
      if (this.player && Math.hypot(A.x - this.player.pos.x, A.z - this.player.pos.z) < 60) return;
      const gate = !seg.inc.some((m) => !m.from.closed);
      if (this.visible) { if (!gate && this.visible(A.x, A.z) && (d < this.radius * 0.75 || (d < 450 && this.cars.length > this.target * 0.8))) return; }
      else if (!gate && d < this.radius * 0.6 && this.cars.length > this.target * 0.6) return;
    } else if (this.player && Math.hypot(A.x - this.player.pos.x, A.z - this.player.pos.z) < 25) return;
    if (l.stop - s < 8) return;
    // Leave room to stop for the first signal.
    let room = l.stop - s, q = l;
    for (let k = 0; k < 4 && q.next.length === 1 && q.next[0].mv!.j.minor; k++) { room += q.next[0].len + q.next[0].next[0].stop; q = q.next[0].next[0]; }
    const v = Math.min(l.vmax * 0.6, Math.sqrt(2.5 * room));
    for (const h of l.holds) if (Math.abs(h.s - s) < 30) return;
    if (!this.free(l, s, C, v)) return;
    if (d > this.radius) this.farCount++;
    this.add(cls, l, s, v, warm ? 1 : 0);
  }

  add(cls: number, l: Link, s: number, speed: number, fade = 1, route: BusRoute | null = null, ri = 0): Veh {
    const C = CLASSES[cls], r = this.rng;
    const v: Veh = {
      id: this.nextId++, cls, C, seed: r.u32(), link: l, s, v: speed, a: 0, half: C.length / 2, pace: C.pace * r.range(0.92, 1.1), T: C.headway * r.range(0.75, 1.05),
      plan: [], back: [], held: [], lat: 0, lat0: 0, latT: 0, latDur: 0, lcCool: r.range(2, 6), signal: 0, ghost: null,
      wait: 0, idle: 0, age: 0, fade, dying: false, alive: true, route, shown: route, ri, ci: 0, dwell: 0, dwellMax: 0, stun: 0, honk: 0, guardT: 0,
      x: 0, y: 0, z: 0, h: 0, pitch: 0, curv: 0, odo: r.range(0, 100), px: 0, py: 0, pz: 0, ph: 0, podo: 0, dive: 0, brake: 0, kx: 1e9, why: 0,
    };
    if (this.nextId > 900000) this.nextId = 1;
    if (l.prev.length) v.back.push(l.prev[0]);
    if (route) while (v.ci < route.calls.length && (route.calls[v.ci].i < ri || (route.calls[v.ci].i === ri && route.calls[v.ci].s < s))) v.ci++;
    this.insert(l, v); this.extend(v); this.pose(v);
    v.px = v.x; v.py = v.y; v.pz = v.z; v.ph = v.h; v.podo = v.odo;
    this.cars.push(v); this.stats.spawned++;
    return v;
  }
  private insert(l: Link, v: Veh) { const c = l.cars; let i = c.length; while (i > 0 && c[i - 1].s < v.s) i--; c.splice(i, 0, v); }
  private drop(l: Link, v: Veh) { const i = l.cars.indexOf(v); if (i >= 0) l.cars.splice(i, 1); }

  remove(v: Veh) {
    if (!v.alive) return;
    v.alive = false; this.drop(v.link, v);
    while (v.held.length) this.release(v, 0);
  }
  private release(v: Veh, i: number) { const l = v.held.splice(i, 1)[0]; const k = l.res.indexOf(v); if (k >= 0) l.res.splice(k, 1); }
  private hold(v: Veh, l: Link) { v.held.push(l); l.res.push(v); }

  // ---------- buses
  private busCursor = 0;
  private spawnBuses(warm: boolean) {
    const n = this.routes.length; if (!n) return;
    const maxBus = Math.max(4, Math.round(this.cap * 0.1));
    let live = 0; for (const v of this.cars) if (v.route) live++;
    const count = warm ? n : Math.min(n, 40);
    let owed = this.rng.next();
    for (let q = 0; q < count && live < maxBus; q++) {
      const r = this.routes[(this.busCursor = (this.busCursor + 1) % n)];
      if (this.t < r.nextRun) continue;
      const hw = headwayAt(r, this.clock);
      if (!hw) continue;
      const spacing = Math.min(hw, 1200) * 5.5;
      const c: number[] = [], R = this.closed.length ? Math.max(this.radius, Math.min(this.reach, 500)) : this.radius;
      let inside = 0, run = 0;
      for (let i = 0; i < r.segs.length - 1; i++) {
        const s = r.segs[i];
        if (s.closed || Math.hypot(s.a.x - this.fx, s.a.z - this.fz) > R) { if (inside && !this.closed.length) break; run = 0; continue; }
        inside += s.path.len; run += s.path.len;
        if (s.len > 20 && !r.segs[i + 1].closed && (warm || !c.length || run < 120)) c.push(i);
      }
      if (!c.length) { r.nextRun = this.t + 8; continue; }
      let pick = warm ? this.rng.pick(c) : c[0];
      if (warm) {
        // Of two candidates prefer the one nearer the viewer.
        const o = this.rng.pick(c), dd = (i: number) => Math.hypot(r.segs[i].a.x - this.fx, r.segs[i].a.z - this.fz);
        if (dd(o) < dd(pick)) pick = o;
      }
      r.nextRun = this.t + Math.min(hw, 900) * (warm ? this.rng.range(0.1, 0.8) : this.rng.range(0.6, 1.1));
      // Chance that one of this service's buses is inside the area now.
      if (warm) {
        // Carry fractions over so the area gets the expected number of buses.
        owed += (inside / spacing) * 2.2;
        if (owed < 1) continue;
      }
      if (!warm && pick === 0 && this.rng.next() > 0.3) { r.nextRun = this.t + 60; continue; }
      const seg = r.segs[pick];
      const cls = this.rng.next() < r.dd ? BUS_DD : BUS_SD, l = seg.out.find((m) => m.to === r.segs[pick + 1])?.links[0]?.prev[0] ?? seg.lanes[0], s = Math.min(l.len, 14);
      if (l.len < 16 || !this.free(l, s, CLASSES[cls], 6)) { r.nextRun = this.t + 3; continue; }
      owed = Math.min(owed - 1, 0.99);
      at(l.path, s, A);
      if (!warm && pick > 0 && this.visible?.(A.x, A.z) && Math.hypot(A.x - this.fx, A.z - this.fz) < this.radius * 0.7) { r.nextRun = this.t + 5; continue; }
      if (this.player && Math.hypot(A.x - this.player.pos.x, A.z - this.player.pos.z) < 40) continue;
      this.add(cls, l, s, Math.min(6, Math.sqrt(Math.max(0, l.stop - s) * 2)), warm ? 1 : 0, r, pick); live++;
    }
  }

  // ---------- route planning
  private choose(v: Veh, l: Link, ahead: number): Link | null {
    const nx = l.next;
    if (!nx.length) return null;
    if (v.route) {
      const w = v.route.segs[v.ri + ahead + 1];
      if (!w) return null;
      for (const c of nx) if (c.mv!.to === w && !c.closed) return c;
      for (const m of l.seg!.out) if (m.to === w && !m.to.closed && !m.links[0].closed) {
        // Wrong lane: plan through the right one; the driver will change over.
        let best = m.links[0];
        for (const c of m.links) if (Math.abs(c.prev[0].idx - l.idx) < Math.abs(best.prev[0].idx - l.idx)) best = c;
        return best;
      }
      return null;
    }
    let sum = 0;
    for (const c of nx) if (!c.closed) sum += c.mv!.w;
    if (sum <= 0) return null;
    if (nx.length === 1) return nx[0];
    let r = this.rng.next() * sum, last: Link | null = null;
    for (const c of nx) if (!c.closed) { last = c; r -= c.mv!.w; if (r <= 0) return c; }
    return last;
  }
  private extend(v: Veh) {
    const p = v.plan;
    let l = p.length ? p[p.length - 1] : v.link, d = v.link.len - v.s;
    for (let i = 0; i < p.length; i++) d += p[i].len;
    let ahead = 0; for (const q of p) if (q.seg) ahead++;
    while (d < 110 && p.length < 12) {
      const n = l.seg ? this.choose(v, l, ahead++) : l.next[0];
      if (!n) break;
      p.push(n); d += n.len; l = n;
    }
  }

  // ---------- step
  step() {
    this.t += DT; this.tick++;
    if (Math.hypot(this.fx - this.nx, this.fz - this.nz) > 60) this.refresh();
    if ((this.spawnT -= DT) <= 0) {
      this.spawnT = 0.2;
      this.cars = this.cars.filter((v) => v.alive);
      if (this.reach > this.radius) { this.farCount = 0; for (const v of this.cars) if ((v.x - this.fx) ** 2 + (v.z - this.fz) ** 2 > this.radius * this.radius) this.farCount++; }
      const miss = this.target - this.cars.length;
      for (let i = 0; i < Math.min(miss * 2, 8); i++) this.spawn(false);
    }
    if ((this.busT -= DT) <= 0 && !this.warming) { this.busT = 0.5; this.spawnBuses(false); }
    const cars = this.cars;
    for (const k of this.used) this.cells[k].length = 0;
    this.used.length = 0;
    for (let i = 0; i < cars.length; i++) { const v = cars[i], k = cellOf(v.x, v.z), c = this.cells[k] ??= []; if (!c.length) this.used.push(k); c.push(v); }
    for (let i = 0; i < cars.length; i++) if (cars[i].alive) this.drive(cars[i]);
    for (let i = 0; i < cars.length; i++) if (cars[i].alive) this.move(cars[i]);
  }

  private sigState(c: Link): number { return c.group < 0 ? GREEN : this.net.src.signals[c.mv!.j.sig].state(c.group, this.t + this.sigOff); }

  /** Why connector c can't be entered by v: 0 ok. */
  private blocked(v: Veh, c: Link, gap: number): number {
    const M = c.mv!, J = M.j;
    if (c.closed) return 1;
    if (c.prev[0] !== this.from) return 5;
    const st = this.sigState(c);
    if (st === RED) return 2;
    if (st === AMBER && (gap > 3 + (v.v * v.v) / 8 || v.v < 2)) return 2;
    if (c.zones.length && c.zones.some((z) => z.s < c.len)) return 6;
    const conf = conflictsOf(c);
    const loose = v.wait > 70;
    for (let i = 0; i < conf.length; i++) {
      const f = conf[i], o = f.o;
      for (let k = 0; k < o.res.length; k++) {
        const u = o.res[k];
        if (u === v) continue;
        const us = this.sOn(u, o);
        if (us - u.C.length > (f.o1 > o.len - 2 ? f.o1 : Math.min(f.o1, o.len)) + 1) continue;
        return 3;
      }
      if (loose) continue;
      // Yield to approaching higher-priority traffic.
      const app = o.prev[0].cars[0];
      if (!app || app === v || app.plan[0] !== o || app.held.includes(o) || app.dwell > 0) continue;
      const dist = o.prev[0].stop - app.s;
      if (dist > 70) continue;
      const eta = dist / Math.max(app.v, 3);
      const need = 2 + (gap + f.s1 + v.C.length) / Math.max(4, Math.min(c.vmax, 7));
      if (eta > Math.min(need, v.wait > 20 ? 2.5 : 6)) continue;
      let pri: boolean;
      if (J.sig >= 0 && c.group >= 0) {
        if (this.sigState(o) !== GREEN) continue;
        pri = isRight(M) && !isRight(o.mv!) && o.mv!.from !== M.from;
        if (pri && v.wait > 45) pri = eta < 2;
      } else if (c.group < 0 && o.group >= 0) pri = this.sigState(o) === GREEN;
      else pri = o.mv!.prio > M.prio && !(v.wait > 25 && eta > 2.5) && !(v.wait > 10 && app.why);
      if (pri && app.why !== 3 && app.why !== 4) return 7;
    }
    return 0;
  }
  private from: Link | null = null;
  /** Front position of u relative to connector c. */
  private sOn(u: Veh, c: Link): number {
    if (u.link === c) return u.s;
    if (u.link === c.next[0]) return c.len + u.s;
    let d = u.link.len - u.s;
    for (let i = 0; i < u.plan.length; i++) { if (u.plan[i] === c) return -d; d += u.plan[i].len; }
    return 1e6;
  }

  private consider(gap: number, lv: number) { if (gap < this.gap) { this.gap = gap; this.lv = lv; } }

  private drive(v: Veh) {
    const C = v.C, L = v.link;
    if (v.plan.length < 4) this.extend(v);
    this.gap = 1e9; this.lv = 0; this.stopGap = 1e9; this.leader = null; v.why = 0;
    let vmax = L.vmax * v.pace;
    let l = L, off = -v.s, i = -1;
    const look = 30 + v.v * 5;
    let found = false, committed = true;
    for (;;) {
      // leader
      if (!found) {
        const cs = l.cars;
        let o: Veh | null = null;
        if (i < 0) { const k = cs.indexOf(v); if (k > 0) o = cs[k - 1]; } else if (cs.length) o = cs[cs.length - 1];
        if (o) { found = true; this.leader = o; this.consider(off + o.s - o.C.length, o.v); }
        // a leader diverging onto a sibling connector
        if (l.mv && l.sibs.length > 1) {
          if (!l.conf) conflictsOf(l);
          for (const sb of l.sibs) if (sb !== l) {
            const o2 = sb.next[0].cars, tail = sb.cars[sb.cars.length - 1] ?? o2[o2.length - 1];
            if (!tail || tail.latDur) continue;
            const ts = tail.s + (tail.link === sb ? 0 : sb.len);
            if ((i >= 0 || ts > v.s) && ts - tail.C.length < Math.max(8, sb.diverge)) this.consider(off + ts - tail.C.length, tail.v);
          }
        }
        if (i >= 0 && l.seg) for (const p of l.prev) if (p !== v.plan[i - 1] && p !== L && p.cars.length) {
          const u = p.cars[p.cars.length - 1];
          if (u !== v) this.consider(off - (p.len - u.s) - u.C.length, u.v);
        }
      }
      const g0 = l.leaving;
      if (g0) {
        if (g0.ghost !== l || !g0.alive || g0.latT > g0.latDur * 0.7) l.leaving = null;
        else if (g0 !== v && off + g0.s > 0) this.consider(off + (g0.s / g0.link.len) * l.len - g0.C.length, g0.v);
      }
      // braking curve for slower links ahead
      if (i >= 0) { const lim = l.vmax * (l.mv ? 1 : v.pace); const allow = Math.sqrt(lim * lim + 2 * 1.6 * Math.max(0, off)); if (allow < vmax) vmax = allow; }
      else if (l.mv) vmax = l.vmax;
      for (let k = 0; k < l.holds.length; k++) {
        const h = l.holds[k], g = off + h.s;
        if (g < -0.5) continue;
        const st = this.net.src.signals[h.sig].state(h.group, this.t + this.sigOff);
        if (st === RED || (st === AMBER && g > (v.v * v.v) / 7)) this.halt(g);
      }
      for (let k = 0; k < l.zones.length; k++) { const g = off + l.zones[k].s; if (g > -2.5 && (g > (v.v * v.v) / 10 || v.v < 3)) this.halt(g); }
      if (found && i >= 0 && off > this.gap + 15) break;
      off += l.len;
      const n = v.plan[i + 1];
      if (off > look) break;
      if (!found && n?.cars.length) { const o = n.cars[n.cars.length - 1]; this.consider(off + o.s - o.C.length, o.v); }
      else if (!found && n && n.len < 14 && v.plan[i + 2]?.cars.length) { const cs = v.plan[i + 2].cars, o = cs[cs.length - 1]; this.consider(off + n.len + o.s - o.C.length, o.v); }
      if (!n) { if (off < 30 && !v.dying) v.dying = true; break; }
      if (n.mv) {
        if (!v.held.includes(n)) {
          const g = off - l.len + l.stop;
          if (found) {
            // Follower: respect a red light or an upcoming claim.
            const st = this.sigState(n);
            if (g > -0.5 && (st === RED || (st === AMBER && (g > 3 + (v.v * v.v) / 8 || v.v < 2)))) { this.halt(g); break; }
            if (n.prev[0] !== l) { this.halt(g); break; }
          } else if (committed) {
            if (g < Math.max(6, v.v * 2.2 + 3)) {
              const why = this.admit(v, i + 1, g);
              if (why) { v.why = why; committed = false; this.halt(g); break; }
            } else { committed = false; if (this.sigState(n) !== GREEN) { this.halt(g); break; } }
          } else if (this.sigState(n) !== GREEN) { this.halt(g); break; }
        }
      }
      l = n; i++;
    }
    if (L.seg && L.prev.length === 1 && L.prev[0].sibs.length > 1 && v.s < L.prev[0].diverge + 14) {
      const c = L.prev[0];
      for (const sb of c.sibs) if (sb !== c) {
        const o2 = sb.next[0].cars, tail = o2[o2.length - 1];
        if (tail && tail.s > v.s && tail.back[tail.back.length - 1] === sb && tail.s - tail.C.length + sb.len < sb.diverge) this.consider(tail.s - tail.C.length - v.s, tail.v);
      }
    }
    if (L.seg && L.next.length === 1 && !v.held.length && !L.zips?.length) {
      // Yield in a tapering merge to whoever is ahead in the neighbour lane.
      const c = L.next[0];
      if (c.mv!.j.minor) for (const f of conflictsOf(c)) if (f.merge && f.s0 < -1) {
        const nb = f.o.prev[0];
        for (const u of nb.cars) if (u.link.len - u.s < L.len - v.s && L.len - v.s < -f.s0 + 25 && u.link.len - u.s < -f.s0) this.consider(L.len - v.s - (nb.len - u.s) - u.C.length, u.v);
      }
    }
    if (L.seg && L.len - v.s < 200) {
      const Z = zipsOf(L);
      if (Z) for (let k = 0; k < Z.length; k++) {
        const z = Z[k], cs = z.o.cars;
        if (v.s < z.s0 - 60) continue;
        // Zipper: give way to whoever is further along the shared stretch.
        let lead = false;
        for (let q = cs.length - 1; q >= 0; q--) {
          const o = cs[q], os = o.s - z.k;
          if (os > v.s || (os === v.s && o.id < v.id)) { this.consider(os - o.C.length - v.s, o.v); lead = true; break; }
        }
        if (!lead) for (const c of z.o.next) {
          const o = c.cars[c.cars.length - 1];
          if (o && o.s - o.C.length < 25) this.consider(z.o.len + o.s - z.k - o.C.length - v.s, o.v);
        }
      }
    }
    if (L.mv && v.s < 30) {
      const P = L.prev[0], Z = P.zips;
      if (Z) for (let k = 0; k < Z.length; k++) {
        const z = Z[k], cs = z.o.cars, me = P.len + v.s;
        for (let q = cs.length - 1; q >= 0; q--) { const o = cs[q], os = o.s - z.k; if (os > me) { this.consider(os - o.C.length - me, o.v); break; } }
      }
    }
    if (this.player) this.avoidPlayer(v);
    this.guard(v);
    if (v.route) this.serve(v);
    if (v.stun > 0) { v.stun -= DT; vmax = 0; }
    if (v.ghost && v.latT < v.latDur * 0.5) { for (const o of v.ghost.cars) if (o.s > v.s && o.s - o.C.length - v.s < 15) this.consider(o.s - o.C.length - v.s, o.v); }

    // Each driver leaves a slightly different gap.
    const slack = ((v.seed >>> 8) & 255) / 255;
    if (this.stopGap < 200) this.stopGap = Math.max(0, this.stopGap - slack * 1.3);
    // IDM
    const a = C.accel * 1.15;
    let acc: number;
    if (vmax < 0.1) acc = -5;
    else {
      const r = v.v / vmax; acc = Math.max(-3, a * (1 - r * r * r * r));
      if (this.gap < 200 || this.stopGap < 200) acc = Math.min(acc, a * (1 - Math.min(1, r * r * r * r) * 0.3 - Math.max(this.idm(v, this.gap, this.lv, v.T), this.idm(v, this.stopGap + 1.6, 0, 0.8))));
      // Emergency envelope.
      const hard = Math.min(this.gap - 1, this.stopGap);
      const lv = this.gap - 1 < this.stopGap ? this.lv : 0;
      if (hard < 60) { const need = (lv * lv - v.v * v.v) / (2 * Math.max(0.3, hard)); if (need < -4.5) acc = Math.min(acc, need); }
    }
    if (acc < -9) acc = -9;
    // Smooth jerk a little.
    v.a = acc < v.a - 4 ? acc : v.a + Math.max(-12 * DT, Math.min(4 * DT, acc - v.a));
    if (this.gap < 0.5 && v.v > this.lv) v.a = -9;
    v.kx = Math.min(this.gap, this.stopGap + 2);

    if (((this.tick + v.id) & 7) === 0) this.lanes(v);
  }
  private halt(g: number) { if (g < this.stopGap) this.stopGap = Math.max(0, g); }
  private idm(v: Veh, gap: number, lv: number, T: number) {
    if (gap > 200) return 0;
    const ab = 2 * Math.sqrt(v.C.accel * v.C.decel);
    const q = (1.9 + ((v.seed >>> 16) & 255) / 255 + Math.max(0, v.v * T + (v.v * (v.v - lv)) / ab)) / Math.max(gap, 0.1);
    return q * q;
  }

  /** Try to claim connector plan[i] (plus followers across very short lanes). */
  private admit(v: Veh, i: number, gap: number): number {
    this.from = i === 0 ? v.link : v.plan[i - 1];
    const c0 = v.plan[i];
    // Link the chain.
    let end = i, room = 0, g = gap;
    for (;;) {
      const c = v.plan[end];
      const w = this.blocked(v, c, g);
      if (w) {
        if (w === 5 && end > i && room > 0) break;
        return w;
      }
      const out = c.next[0];
      room += out.stop;
      if (room > v.C.length + 3 || v.plan.length <= end + 2) break;
      // Stop chaining before a signalised junction when we're past a few metres.
      const c2 = v.plan[end + 2];
      if (c2.group >= 0 && (room > 4 || this.sigState(c2) !== GREEN || this.net.src.signals[c2.mv!.j.sig].state(c2.group, this.t + this.sigOff + 3) !== GREEN)) break;
      g += c.len + out.len; this.from = out; end += 2;
    }
    // Space beyond.
    const out = v.plan[end].next[0];
    let need = Math.max(2, v.C.length + 2 - (end > i ? room - out.stop : 0));
    if (c0.mv!.j.minor && end === i) need = Math.min(need, 4);
    const tailCar = out.cars[out.cars.length - 1];
    let space = tailCar ? tailCar.s - tailCar.C.length + (tailCar.v > 1.5 ? 8 + tailCar.v * 2 : 0) : 1e9;
    for (const p of out.prev) if (p !== v.plan[end]) for (const u of p.res) if (this.sOn(u, p) <= p.len) space -= u.C.length + 3;
    if (space < need && !(v.wait > 100)) return 4;
    if (end > i) for (let k = i; k < end; k += 2) { const m = v.plan[k].next[0]; if (m.cars.length && m.cars[m.cars.length - 1].s - m.cars[m.cars.length - 1].C.length < 3 && m.cars[0].v < 2) return 4; }
    // Don't reserve far ahead of a fast gap on slow turns.
    if (gap > 6 + v.v * (c0.mv!.j.minor ? 2.5 : 1.0) + (v.v * v.v) / (c0.group >= 0 ? 7 : 10)) return 0;
    for (let k = i; k <= end; k += 2) this.hold(v, v.plan[k]);
    return 0;
  }

  private cells: Veh[][] = []; private used: number[] = [];
  /** Proximity brake for bodies that stray across lanes where source geometry overlaps. */
  private guard(v: Veh) {
    if (v.guardT > 20) { v.guardT += DT; if (v.guardT > 26) v.guardT = 0; return; }
    const fx = -Math.sin(v.h), fz = -Math.cos(v.h), reach = 3 + v.v * 0.9;
    const cx = v.x + fx * (v.half + reach / 2), cz = v.z + fz * (v.half + reach / 2), R = reach / 2 + 8;
    let hit = false;
    for (let gx = Math.floor((cx - R) / 16); gx <= Math.floor((cx + R) / 16); gx++) for (let gz = Math.floor((cz - R) / 16); gz <= Math.floor((cz + R) / 16); gz++) {
      const c = this.cells[((gx & 63) << 6) | (gz & 63)];
      if (!c) continue;
      for (let i = 0; i < c.length; i++) {
        const o = c[i];
        if (o === v || o === this.leader || !o.alive || Math.abs(o.y - v.y) > 3) continue;
        const ox = -Math.sin(o.h), oz = -Math.cos(o.h), dot = ox * fx + oz * fz;
        if (dot < -0.7) continue; // oncoming lanes
        if (o.link === v.link || o.link === v.plan[0]) continue;
        if (o.link.seg && o.link.seg === v.link.seg && !o.latDur && !v.latDur) continue;
        const along = (o.x - v.x) * fx + (o.z - v.z) * fz;
        if (along < 0.5 && o.v > 0.5) continue;
        // One of the pair gives way: the one with the other more squarely ahead.
        const theirs = -((o.x - v.x) * ox + (o.z - v.z) * oz);
        if (o.v > 0.5 && (theirs > along || (theirs === along && o.id > v.id))) continue;
        for (let q = -1; q <= 1; q++) {
          const px = o.x + ox * (o.half - 0.5) * q - v.x, pz = o.z + oz * (o.half - 0.5) * q - v.z;
          const a = px * fx + pz * fz - v.half, l = Math.abs(px * fz - pz * fx);
          if (a > -0.5 && a < reach && l < v.C.width / 2 + o.C.width / 2 - 0.4) { this.consider(a + 0.8, Math.max(0, o.v * dot)); hit = true; break; }
        }
      }
    }
    if (hit && v.v < 0.5) v.guardT += DT; else if (!hit) v.guardT = Math.max(0, v.guardT - DT);
  }

  private avoidPlayer(v: Veh) {
    const P = this.player!, dx = P.pos.x - v.x, dz = P.pos.z - v.z;
    if (Math.abs(dx) > 60 || Math.abs(dz) > 60 || Math.abs(P.pos.y - v.y) > 4) return;
    // Predict 0.5 s.
    let l = v.link, base = -v.s, k = 0;
    const fx = -Math.sin(v.h), fz = -Math.cos(v.h);
    if (dx * fx + dz * fz < -2) return;
    for (let d = 0; d < 15 + v.v * 2.5; d += 2.5) {
      const ahead = Math.min(1.2, d / Math.max(4, v.v));
      while (d > base + l.len) { if (k >= v.plan.length) return; base += l.len; l = v.plan[k++]; }
      at(l.path, d - base, A);
      const w = v.C.width / 2 + P.radius + 0.3;
      for (let q = 0; q < 2; q++) {
        const tt = q ? ahead : 0;
        if (Math.hypot(P.pos.x + P.vel.x * tt - A.x, P.pos.z + P.vel.z * tt - A.z) < w) {
          const pv = Math.max(0, P.vel.x * A.dx + P.vel.z * A.dz);
          this.consider(Math.max(0, d - 2.5 - P.radius), q ? Math.min(pv, v.v) : pv);
          if (d < 14 && v.honk <= 0 && this.rng.next() < 0.04) { v.honk = 8; this.events.honk?.(v); }
          return;
        }
      }
    }
  }

  private serve(v: Veh) {
    const r = v.route!;
    if (v.dwell > 0) {
      v.dwell -= DT; this.halt(0); v.v = 0;
      if (v.dwell <= 0) { v.dwell = 0; v.ci++; }
      return;
    }
    let c = r.calls[v.ci];
    while (c && c.i < v.ri) c = r.calls[++v.ci];
    if (!c) return;
    const onLink = v.s;
    // Front of bus stops a little past the pole.
    const d = r.cum[c.i] + c.s - 2 + (r.segs[c.i].s0) - (r.cum[v.ri] + (v.link.seg ? onLink + v.link.seg.s0 : -10));
    if (d < -8) { v.ci++; return; }
    if (d > 80) return;
    if (v.link.seg && v.link.idx > 1) { if (d < 10) v.ci++; return; }
    const stopAt = v.link.seg && c.i === v.ri ? Math.min(d, v.link.stop - v.s) : d;
    if (c.i === v.ri && v.link.seg) {
      const g = stopAt;
      this.halt(Math.max(0, g));
      if (g < 2.5 && v.v < 0.6) {
        if (this.rng.next() < 0.35 + c.stop.busy) { v.dwell = v.dwellMax = 7 + c.stop.busy * 10 + this.rng.range(0, 4); this.events.busStop?.(v, c); }
        else v.ci++;
      }
    } else if (stopAt < 40) this.consider(stopAt + 20, 0);
  }

  // ---------- lane changes
  private lanes(v: Veh) {
    const L = v.link, seg = L.seg;
    v.lcCool -= DT * 8;
    if (!seg || seg.lanes.length < 2 || v.latDur > 0 || v.dwell > 0 || v.stun > 0) return;
    const n = v.plan[0];
    if (n && v.held.includes(n)) return;
    let target = -1, must = false;
    if (n && n.prev[0] !== L) { target = n.prev[0].idx; must = true; }
    else if (v.route) {
      // Look further down the route for the lane needed next.
      const c = v.route.calls[v.ci];
      const nextMove = v.plan.find((q) => q.mv && q.prev[0].idx !== (v.plan[v.plan.indexOf(q) - 1] ?? L).idx);
      if (nextMove) { target = (nextMove.prev[0].idx > L.idx ? 1 : -1) + L.idx; must = true; }
      else if (c && L.idx > 0 && v.route.cum[c.i] + c.s - v.route.cum[v.ri] - L.len < 250) { target = L.idx - 1; must = true; }
      else if (!n) return;
    } else if (busActive(L.bus, this.clock) && seg.lanes[L.idx + 1]) { target = L.idx + 1; }
    else if (!n && seg.out.length) {
      for (const l of seg.lanes) if (l.next.some((c) => !c.closed) && (target < 0 || Math.abs(l.idx - L.idx) < Math.abs(target - L.idx))) target = l.idx;
      must = true;
    } else if (v.lcCool <= 0 && !v.route && this.leader && this.leader.v < 1 && L.cars.length >= 4 && L.stop - v.s > 35 && L.stop - v.s < 120 && n && this.rng.next() < 0.3) {
      // Join a visibly shorter queue for the same exit.
      const o = seg.lanes[L.idx + (this.rng.next() < 0.5 ? 1 : -1)];
      if (o && !busActive(o.bus, this.clock) && o.cars.length + 2 < L.cars.length && o.next.some((c) => c.mv === n.mv && !c.closed) && this.roomy(v, o, 12)) target = o.idx;
    } else if (v.lcCool <= 0 && this.leader && this.leader.v < L.vmax * v.pace * 0.6 && this.gap < 40 && L.stop - v.s > 70 && v.v > 3 && this.rng.next() < 0.25) {
      const k = L.idx + (this.rng.next() < 0.6 ? 1 : -1), o = seg.lanes[k];
      if (o && !busActive(o.bus, this.clock) && o.next.length) { target = k; if (!this.roomy(v, o, 25)) target = -1; }
    }
    if (target < 0 || target === L.idx) return;
    if (!must && v.lcCool > 0) return;
    const dir = target > L.idx ? 1 : -1, to = seg.lanes[L.idx + dir];
    if (!to || to.retired) return;
    const remain = L.stop - v.s;
    if (remain < (must ? Math.max(8, (v.v * v.v) / 5) : 30)) { if (must) this.giveUp(v); return; }
    const s = (v.s / L.len) * to.len;
    if (to.cars.some((o) => o.ghost === L || (o.ghost && Math.abs(o.s - v.s) < 15))) return;
    if (s - v.C.length < 40) {
      const clear = s - v.C.length;
      for (const p of to.prev) {
        if (p.res.length && clear < 30) return;
        for (const o of p.prev[0].cars.slice(0, 1)) if (clear + (p.prev[0].len - o.s) + p.len < 8 + o.v * 2) return;
      }
    }
    if (to.len - s < 25) for (const c of to.next) { for (const o of c.cars) if (to.len - s + o.s - o.C.length < 6) return; for (const o of c.next[0].cars) if (to.len - s + c.len + o.s - o.C.length < 6) return; }
    for (const o of to.cars) {
      const front = o.s - o.C.length - s, rear = s - v.C.length - o.s;
      if (o.s - o.C.length <= s && o.s >= s - v.C.length) { if (must) this.giveUp(v); return; }
      if (o.s >= s) { if (front < (must ? 3 + Math.max(0, v.v * v.v - o.v * o.v) / 6 : 6 + v.v * 0.5)) return must ? this.giveUp(v) : undefined; }
      else if (rear < (must ? 4 + o.v * 1.2 + Math.max(0, o.v * o.v - v.v * v.v) / 6 : 6 + o.v + Math.max(0, o.v - v.v) * 3)) return must ? this.giveUp(v) : undefined;
    }
    for (const p of to.prev) if (p.res.length && s - v.C.length < 8) return;
    at(L.path, v.s, A); at(to.path, s, B);
    this.drop(L, v); v.ghost = L; L.leaving = v; v.link = to; v.s = s; this.insert(to, v);
    v.lat0 = v.lat = v.lat + (A.x - B.x) * B.dz - (A.z - B.z) * B.dx;
    v.latT = 0; v.latDur = Math.min(3, Math.max(1.5, remain / Math.max(4, v.v)));
    v.signal = -dir; v.lcCool = 8; this.stats.changes++;
    v.back.length = 0; v.back.push(...to.prev.slice(0, 1)); if (to.prev[0]?.prev[0]) v.back.unshift(to.prev[0].prev[0]);
    const keepMove = n?.mv; v.plan.length = 0;
    const same = to.next.find((c) => c.mv === keepMove && !c.closed);
    if (same) v.plan.push(same, same.next[0]);
    this.extend(v);
  }
  private giveUp(v: Veh) {
    // A bus that can't change in time rejoins later or drives on as ordinary traffic.
    if (v.why !== 5 || v.wait < 4) return;
    v.route = null; v.plan.length = 0; v.wait = 0; this.extend(v);
  }
  private roomy(v: Veh, o: Link, d: number) { return !o.cars.some((u) => u.s > v.s - 15 && u.s < v.s + d); }

  // ---------- integration
  private move(v: Veh) {
    v.px = v.x; v.py = v.y; v.pz = v.z; v.ph = v.h; v.podo = v.odo;
    const nv = Math.max(0, v.v + v.a * DT);
    let d = ((v.v + nv) / 2) * DT;
    const room = Math.max(0, v.kx - 1.2);
    if (d > room && v.kx < 50) { d = room; v.v = Math.min(nv, d / DT); } else v.v = nv;
    const nx0 = v.plan[0];
    if (nx0 && nx0.group >= 0 && v.link.stop > 6 && v.s <= v.link.stop + 0.5 && v.s + d > v.link.stop + 0.5) { this.stats.entered++; if (this.sigState(nx0) === RED) this.stats.redRuns++; }
    v.s += d; v.odo += d; v.age += DT; v.honk -= DT;
    const wasLat = v.latDur > 0;
    if (wasLat) {
      v.latT += DT * Math.min(1.2, 0.5 + v.v / 4);
      const u = Math.min(1, v.latT / v.latDur); v.lat = v.lat0 * (1 - u * u * (3 - 2 * u));
      if (u >= 1) { v.latDur = 0; v.lat = 0; v.signal = 0; v.ghost = null; }
    }
    while (v.s > v.link.len) {
      const n = v.plan.shift();
      if (!n) { this.remove(v); return; }
      if (n.mv) {
        if (n.prev[0] !== v.link) { this.remove(v); return; }
        if (!v.held.includes(n)) this.hold(v, n);
      } else if (v.route) {
        v.ri++;
        if (v.route.segs[v.ri] !== n.seg) v.route = null;
      }
      this.drop(v.link, v); v.back.push(v.link); if (v.back.length > 6) v.back.shift();
      v.s -= v.link.len; v.link = n; n.cars.push(v);
      v.wait = 0; v.ghost = null;
      this.extend(v);
    }
    for (let i = 0; i < v.held.length; i++) {
      const c = v.held[i];
      if (c === v.link || v.plan.includes(c)) {
        // Revoke a claim when the light turned and we can still stop.
        if (c === v.plan[0] && c.group >= 0) {
          const st = this.sigState(c), g = v.link.stop - v.s;
          // A claim made on green lapses if we are still well short when the phase ends.
          if (g > 0.3 && ((st === RED && g > (v.v * v.v) / 16) || (st === AMBER && (g > 3 + (v.v * v.v) / 8 || v.v < 2)))) { while (v.held.length > i) this.release(v, v.held.length - 1); break; }
        }
        continue;
      }
      if (this.sOn(v, c) - v.C.length > c.len + c.reach) { this.release(v, i); i--; }
    }
    // Pose
    if (v.v < 0.5) { if (v.why && v.why !== 2) v.wait += DT; v.idle += DT; } else { v.idle = 0; if (v.v > 3) v.wait = 0; }
    const dist = Math.hypot(v.x - this.fx, v.z - this.fz);
    if (dist > this.radius + 60 && (dist > this.reach + 60 || !isMajor(v.link.seg ?? v.link.mv!.to))) { this.remove(v); return; }
    if (!v.dying && ((v.idle > 150 && v.why !== 2) || v.idle > 260 || v.wait > 130)) {
      if (!this.visible?.(v.x, v.z) || dist > 150 || v.idle > 300) { v.dying = true; this.stats.cleared++; }
    }
    if (v.dying) { v.fade -= DT; if (v.fade <= 0) { this.remove(v); return; } }
    else if (v.fade < 1) v.fade = Math.min(1, v.fade + DT * 1.5);
    const br = v.a < -0.6 || v.v < 0.3 ? 1 : 0;
    v.brake += (br - v.brake) * (br ? 0.8 : 0.25);
    v.dive += (Math.max(-1, Math.min(1, -v.a / 4)) - v.dive) * 0.2;
    if (d > 0 || v.latDur > 0 || wasLat) {
      const ph = v.h; this.pose(v);
      if (d > 0.02) v.curv += (circ(v.h - ph) / d - v.curv) * 0.3;
    }
  }

  /** Point on the vehicle's trail at offset o from its front. */
  private trail(v: Veh, o: number, out: typeof A) {
    let l = v.link, s = v.s + o;
    if (s < 0) { for (let i = v.back.length - 1; i >= 0 && s < 0; i--) { l = v.back[i]; s += l.len; } }
    else for (let i = 0; s > l.len && i < v.plan.length; i++) { s -= l.len; l = v.plan[i]; }
    return at(l.path, s, out);
  }
  pose(v: Veh) {
    const wb = v.C.wheelbase / 2;
    this.trail(v, -v.half + wb, A); this.trail(v, -v.half - wb, B);
    let dx = A.x - B.x, dz = A.z - B.z; const len = Math.hypot(dx, dz);
    if (len < 0.1) { dx = A.dx; dz = A.dz; } else { dx /= len; dz /= len; }
    v.x = (A.x + B.x) / 2 + dz * v.lat; v.z = (A.z + B.z) / 2 - dx * v.lat; v.y = (A.y + B.y) / 2;
    v.h = Math.atan2(-dx, -dz);
    if (v.latDur > 0) { const u = v.latT / v.latDur; v.h += Math.atan2((-v.lat0 * 6 * u * (1 - u)) / v.latDur, Math.max(5, v.v)) * 0.8; }
    v.pitch = Math.atan2(A.y - B.y, Math.max(1, len));
  }
}
const cellOf = (x: number, z: number) => ((Math.floor(x / 16) & 63) << 6) | (Math.floor(z / 16) & 63);
const isMajor = (s: Seg) => !s.src.covered && (s.src.rank >= 4 || (s.src.rank >= 3 && s.a.y > 9));
const isRight = (m: Move) => m.turn === T_RIGHT || m.turn === T_UTURN;
