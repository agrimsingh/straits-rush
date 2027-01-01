/** Keeps the market around the eye populated: groups at the fronts and shoppers walking the lanes. Node-safe. */
import { isLocomotion, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import { headingOf, rnd, wrap } from '../pedfit/scenes';
import type { Group, Lane, Market, Spot } from './data';

export interface Settings { share: number; walk: number; bags: number }

export interface Live { g: Group; on: boolean; fade: number }
export interface Walker {
  key: number; lane: Lane; party: number; ax: number; az: number; dx: number; dz: number; len: number;
  s: number; side: number; give: number; aim: number; think: number; pace: number; speed: number; travel: number;
  x: number; y: number; z: number; yaw: number; fade: number; pair: number;
}

type Seen = (x: number, y: number, z: number) => boolean;
const REACH = 60;

export class Crowd {
  live = new Map<number, Live>();
  walkers: Walker[] = [];
  /** Everyone of ours standing, as x, y, z. */
  readonly standing: number[] = [];
  private at = [Infinity, Infinity];
  private check = 0; private born = 0;
  /** Others standing, and others walking, as x, y, z. */
  private others: number[] = [];
  private passing: number[] = [];
  private lanes: Lane[] = [];
  readonly out = [0, 0];
  /** Scales how many are added, for lower quality. */
  scale = 1;
  /** How far others are drawn from where the crowd has them. */
  shift: ((uid: number) => { dx: number; dz: number; lift: number } | null) | null = null;

  constructor(readonly M: Market, public set: Settings, private blocked: (x: number, y: number, z: number) => boolean) {}

  reset() { this.live.clear(); this.walkers = []; this.standing.length = 0; this.at = [Infinity, Infinity]; this.born = 0; }

  /** `extra` lists other added people standing about, as x, y, z. Returns true when laid out afresh. */
  follow(b: CrowdBuffer, extra: readonly number[], ex: number, ez: number, dt: number, seen: Seen) {
    const moved = Math.hypot(ex - this.at[0]!, ez - this.at[1]!), fresh = !(moved < 45);
    if (fresh) { this.live.clear(); this.walkers = []; }
    this.check -= dt;
    const relay = fresh || moved > 10;
    if (relay || this.check <= 0) {
      this.check = 0.5;
      this.scan(b, extra, ex, ez);
      if (relay) { this.at = [ex, ez]; this.lay(ex, ez, fresh, seen); }
      this.settle(ex, ez, fresh, seen);
    }
    for (const l of this.live.values()) l.fade = l.on ? Math.min(1, l.fade + dt) : Math.max(0, l.fade - dt * 1.5);
    this.stroll(ex, ez, dt, fresh, seen);
    return fresh;
  }

  private scan(b: CrowdBuffer, extra: readonly number[], ex: number, ez: number) {
    const O = this.others, Q = this.passing, R = REACH + 15;
    O.length = 0; Q.length = 0;
    for (let i = 0; i < b.count; i++) {
      let x = b.x[i]!, y = b.y[i]!, z = b.z[i]!;
      if (Math.abs(x - ex) > R || Math.abs(z - ez) > R || b.fade[i]! < 0.5) continue;
      const f = this.shift?.(b.uid[i]!);
      if (f) { x += f.dx; y += f.lift; z += f.dz; }
      if (!isLocomotion(b.clip[i]!)) { O.push(x, y, z); continue; }
      const h = b.heading[i]!;
      Q.push(x, y, z, -Math.sin(h) * b.speed[i]!, -Math.cos(h) * b.speed[i]!);
    }
    for (let i = 0; i < extra.length; i++) O.push(extra[i]!);
  }

  private hit(s: Spot, r: number, passing: boolean) {
    const O = this.others, Q = this.passing;
    for (let q = 0; q < O.length; q += 3) if (Math.abs(O[q]! - s.x) < r && Math.abs(O[q + 2]! - s.z) < r && Math.abs(O[q + 1]! - s.y) < 1.5) return true;
    if (passing) for (let q = 0; q < Q.length; q += 5) {
      if (Math.abs(Q[q]! - s.x) > 5 || Math.abs(Q[q + 2]! - s.z) > 5) continue;
      for (let t = -0.3; t <= 1.5; t += 0.6) if (Math.hypot(Q[q]! + Q[q + 3]! * t - s.x, Q[q + 2]! + Q[q + 4]! * t - s.z) < 0.9) return true;
    }
    return false;
  }
  private clash(g: Group, r: number, passing: boolean) { return g.spots.some((s) => this.hit(s, r, passing)); }

  private lay(ex: number, ez: number, fresh: boolean, seen: Seen) {
    const R = REACH + 12, share = this.set.share * this.scale;
    for (const [k, l] of this.live) if (Math.hypot(l.g.x - ex, l.g.z - ez) > R + 15) this.live.delete(k);
    this.lanes = [];
    const cand: [number, Group][] = [];
    for (const a of this.M.areas) {
      if (a.away(ex, ez) > R) continue;
      for (const l of a.lanes) {
        const t = Math.max(0, Math.min(l.len, (ex - l.ax) * l.dx + (ez - l.az) * l.dz));
        if (Math.hypot(l.ax + l.dx * t - ex, l.az + l.dz * t - ez) < 40) this.lanes.push(l);
      }
      for (const g of a.groups) {
        if (this.live.has(g.key) || Math.abs(g.x - ex) > R || Math.abs(g.z - ez) > R) continue;
        const d = Math.hypot(g.x - ex, g.z - ez);
        // After a cut, places in the middle distance fill first.
        const front = fresh && d > 5 && d < 22 && seen(g.x, g.y, g.z) ? 0.3 : 0;
        const want = a.m.food ? g.rank * 0.8 : g.rank - front;
        if (g.rank === 0 || want < share) cand.push([want, g]);
      }
    }
    cand.sort((p, q) => p[0] - q[0]);
    for (let [, g] of cand) {
      const d = Math.hypot(g.x - ex, g.z - ez), fixed = g.rank === 0;
      if (g.area.m.food && !fixed) {
        // A queue shortens where others stand in its way.
        const cut = g.spots.findIndex((s) => this.hit(s, 0.8, fresh) || (fresh && Math.hypot(s.x - ex, s.z - ez) < 5.5));
        if (cut === 0) continue;
        if (cut > 0) g = { ...g, spots: g.spots.slice(0, cut) };
      } else {
        if (fresh && g.spots.some((s) => Math.hypot(s.x - ex, s.z - ez) < (fixed ? 3 : 5))) continue;
        if (!fixed && this.clash(g, 1.1, fresh)) continue;
      }
      if (g.spots.some((s) => this.blocked(s.x, s.y, s.z))) continue;
      let near = false;
      for (const l of this.live.values()) {
        if (Math.abs(l.g.x - g.x) > 6 || Math.abs(l.g.z - g.z) > 6) continue;
        const gap = g.area !== l.g.area ? 2 : 0.6;
        if (l.g.spots.some((p) => g.spots.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < gap))) { near = true; break; }
      }
      if (near) continue;
      // Nobody appears in plain view close by.
      const hide = !fresh && d < 40 && seen(g.x, g.y, g.z);
      this.live.set(g.key, { g, on: !hide, fade: fresh ? 1 : 0 });
    }
  }

  private settle(ex: number, ez: number, fresh: boolean, seen: Seen) {
    const S = this.standing; S.length = 0;
    for (const l of this.live.values()) {
      const g = l.g;
      if (g.rank > 0 && Math.abs(g.x - ex) < REACH && Math.abs(g.z - ez) < REACH) {
        if (this.clash(g, 0.7, false)) l.on = false;
        else if (!l.on && (fresh || !seen(g.x, g.y, g.z))) l.on = true;
      }
      if (l.on) for (const s of g.spots) S.push(s.x, s.y, s.z);
    }
  }

  private each(f: (x: number, z: number) => void) {
    const S = this.standing, O = this.others;
    for (let q = 0; q < S.length; q += 3) f(S[q]!, S[q + 2]!);
    for (let q = 0; q < O.length; q += 3) f(O[q]!, O[q + 2]!);
  }

  private crowded(x: number, z: number, r: number) {
    let hit = false;
    this.each((a, c) => { if (Math.abs(a - x) < r && Math.abs(c - z) < r) hit = true; });
    const Q = this.passing;
    for (let q = 0; q < Q.length && !hit; q += 5) if (Math.abs(Q[q]! - x) < r * 1.5 && Math.abs(Q[q + 2]! - z) < r * 1.5) hit = true;
    return hit;
  }

  private stroll(ex: number, ez: number, dt: number, fresh: boolean, seen: Seen) {
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!, far = Math.hypot(w.x - ex, w.z - ez);
      if (far < 35 && dt > 0) this.avoid(w, dt);
      const m = w.speed * dt; w.s += m; w.travel += m;
      const left = w.len - w.s;
      w.fade = Math.min(1, w.fade + dt, Math.max(0, left - 0.5), Math.max(0, (REACH + 10 - far) / 5));
      if (left < 0.5 || far > REACH + 10) { this.walkers.splice(i, 1); continue; }
      this.place(w, dt);
    }
    const L = this.lanes;
    if (!L.length) return;
    const food = L[0]!.area.m.food, want = Math.round(this.set.walk * this.scale * (food ? 0.5 : 1));
    const first = fresh ? Math.round(want * 0.45) : 0;
    for (let tries = fresh ? want * 20 : 2; tries > 0 && this.walkers.length < want; tries--) {
      const key = (Math.imul(++this.born, 2654435761) ^ 0x77a1) | 0, u = (k: number) => rnd(key, k);
      const lane = L[Math.floor(u(1) * L.length)]!;
      const back = u(2) < 0.5, ax = back ? lane.ax + lane.dx * lane.len : lane.ax, az = back ? lane.az + lane.dz * lane.len : lane.az;
      const dx = back ? -lane.dx : lane.dx, dz = back ? -lane.dz : lane.dz;
      // Later arrivals set off from the end of a lane, out of sight or far off.
      const s = fresh ? u(3) * (lane.len - 6) : 0.5, x = ax + dx * s, z = az + dz * s, y = this.M.at(x, z), far = Math.hypot(x - ex, z - ez);
      if (Number.isNaN(y) || far > 50 || this.blocked(x, y, z)) continue;
      const front = this.walkers.length < first && tries > want * 8;
      if (fresh ? far < 8 || (front && (far > 24 || !seen(x, y, z))) : far < 30 && seen(x, y, z)) continue;
      if (this.walkers.some((w) => Math.hypot(w.x - x, w.z - z) < 3.5) || this.crowded(x, z, 1.4)) continue;
      const wide = (q: number, o: number) => Math.abs(this.M.at(ax + dx * q - dz * o, az + dz * q + dx * o) - y) < 0.15;
      const n = lane.covered ? 1 : u(4) < 0.45 && [s, (s + lane.len) / 2, lane.len - 1].every((q) => wide(q, 0.6) && wide(q, -0.6)) ? (u(5) < 0.15 ? 3 : 2) : 1;
      const pace = (food ? 1.1 : 0.95) + 0.3 * u(6) - (n > 1 ? 0.08 : 0);
      for (let j = 0; j < n; j++) {
        const w: Walker = { key: (key + j * 7919) | 0, lane, party: key, ax, az, dx, dz, len: lane.len, s: Math.max(0, s - (j === 2 ? 1.0 : j * 0.25)), side: n > 1 && j < 2 ? (j ? 0.42 : -0.42) : 0,
          give: 0, aim: 0, think: j * 0.1, pace, speed: pace, travel: j * 0.5, x: 0, y, z: 0, yaw: headingOf(dx, dz), fade: fresh ? 1 : 0, pair: n > 1 && j < 2 ? (j ? 1 : -1) : 0 };
        this.place(w, 0); this.walkers.push(w);
      }
    }
  }

  private hits: number[] = [];
  private avoid(w: Walker, dt: number) {
    const rx = -w.dz, rz = w.dx, cx = w.ax + w.dx * w.s + rx * w.side, cz = w.az + w.dz * w.s + rz * w.side, H = this.hits;
    w.think -= dt;
    if (w.think <= 0) {
      w.think = 0.25; H.length = 0;
      const note = (x: number, z: number) => {
        const ox = x - cx, oz = z - cz;
        if (Math.abs(ox) > 6 || Math.abs(oz) > 6) return;
        const f = ox * w.dx + oz * w.dz, l = ox * rx + oz * rz;
        if (f > -0.5 && f < 4.5 && Math.abs(l) < 3) H.push(l, f);
      };
      this.each(note);
      for (const o of this.walkers) if (o.party !== w.party) note(o.x + o.dx * o.speed * 0.8, o.z + o.dz * o.speed * 0.8);
      const Q = this.passing;
      for (let q = 0; q < Q.length; q += 5) note(Q[q]! + Q[q + 3]! * 0.8, Q[q + 2]! + Q[q + 4]! * 0.8);
      let best = 0, score = -Infinity, slow = 1;
      if (H.length) for (let k = 0; k <= 14; k++) {
        const g = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25;
        let gap = 1.0;
        for (let q = 0; q < H.length; q += 2) gap = Math.min(gap, Math.abs(H[q]! - g) + Math.max(0, H[q + 1]! - 3) * 0.1);
        const sc = gap * 4 - Math.abs(g) * 0.3 - Math.abs(g - w.aim) * 0.5;
        if (sc <= score) continue;
        if (g !== 0 && !(Math.abs(this.M.at(cx + rx * g, cz + rz * g) - w.y) < 0.12 && Math.abs(this.M.at(cx + rx * g + w.dx * 1.5, cz + rz * g + w.dz * 1.5) - w.y) < 0.12)) continue;
        score = sc; best = g; slow = gap < 0.6 ? 0.5 : 1;
      }
      w.aim = best; w.speed = w.pace * slow;
    }
    const d = w.aim - w.give, g = w.give + Math.sign(d) * Math.min(Math.abs(d), (w.aim ? 0.8 : 0.4) * dt);
    if (g !== w.give && (Math.abs(g) < Math.abs(w.give) || Math.abs(this.M.at(cx + rx * g, cz + rz * g) - w.y) < 0.12)) w.give = g;
  }

  private place(w: Walker, dt: number) {
    const l = w.side + w.give, x = w.ax + w.dx * w.s - w.dz * l, z = w.az + w.dz * w.s + w.dx * l;
    // Turn a little into a sideways step.
    const lean = Math.max(-0.35, Math.min(0.35, (w.aim - w.give) * 0.6));
    const want = headingOf(w.dx, w.dz) - lean;
    w.yaw += wrap(want - w.yaw) * (dt > 0 ? Math.min(1, dt * 4) : 1);
    w.x = x; w.z = z;
    const y = this.M.at(x, z); if (!Number.isNaN(y)) w.y = dt > 0 ? w.y + (y - w.y) * Math.min(1, dt * 8) : y;
  }

  /** The offset that takes a passer-by at (x, y, z) around anyone of ours standing in the way. */
  clear(x: number, y: number, z: number, yaw: number): number[] {
    const S = this.standing, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
    let push = 0;
    for (let q = 0; q < S.length; q += 3) {
      const ox = S[q]! - x, oz = S[q + 2]! - z;
      if (Math.abs(ox) > 3 || Math.abs(oz) > 3 || Math.abs(S[q + 1]! - y) > 1) continue;
      const f = ox * fx + oz * fz, l = ox * rx + oz * rz;
      if (Math.abs(l) > 0.9 || f < -1.2 || f > 2.5) continue;
      const w = f > 0 ? 1 - Math.max(0, (f - 0.5) / 2) : 1 + Math.min(0, (f + 0.3) / 0.9);
      const d = (l > 0 ? -(0.9 - l) : 0.9 + l) * Math.max(0, w);
      if (Math.abs(d) > Math.abs(push)) push = d;
    }
    if (push && Number.isNaN(this.M.at(x + rx * push, z + rz * push))) push = 0;
    this.out[0] = rx * push; this.out[1] = rz * push;
    return this.out;
  }
}
