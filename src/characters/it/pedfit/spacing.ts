/** Keeps people apart when some of them step out of what the crowd's map misses. Node-safe. */
import { footing, type Footing, type Relief } from './relief';
import { rnd } from './scenes';

/** How close two people may come, and how far ahead walkers look for one another. */
const GAP = 0.62, SOON = 1.8;
const LAGS = [0, -0.9, 0.9, -1.8, 1.8, -2.7];

const off = (f: Footing) => Math.abs(f.still ? f.ax : f.tx) + Math.abs(f.still ? f.az : f.tz) > 0.05;

/** Closest approach of two people over the next `span` seconds. */
function closest(rx: number, rz: number, wx: number, wz: number, span: number) {
  const ww = wx * wx + wz * wz, t = ww > 1e-4 ? Math.min(span, Math.max(0, -(rx * wx + rz * wz) / ww)) : 0;
  return Math.hypot(rx + wx * t, rz + wz * t);
}

/** Side of the cells people are bucketed in, and the number of buckets. */
const CELL = 8, BUCKETS = 1024;
const bucket = (i: number, j: number) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (BUCKETS - 1);

export class Footings {
  private all = new Map<number, Footing>();
  private live: Footing[] = [];
  private party: Footing[] = [];
  private others: Footing[] = [];
  private head = new Int32Array(BUCKETS).fill(-1);
  private next = new Int32Array(1024);
  /** People near the one being considered. */
  private around: Footing[] = [];
  private aroundOf: Footing | null = null;
  private time = 0; private frame = 0;
  private apart: Footing | null = null;
  private fx = 0; private fz = -1;
  /** Result of `seek`. */
  private best = 0; private lag = 0; private hit = 0;

  constructor(private R: Relief) {}

  clear() { this.all.clear(); this.live.length = 0; }
  /** The footing of someone moved this frame. */
  get(id: number) { const f = this.all.get(id); return f && !f.fixed && f.seen === this.frame ? f : null; }

  begin(time: number) {
    this.time = time; this.frame++; this.live.length = 0;
    if ((this.frame & 255) === 0) for (const [k, f] of this.all) if (this.frame - f.seen > 900) this.all.delete(k);
  }

  /** Notes someone nearby. `fixed` people stay where they are. */
  add(id: number, x: number, y: number, z: number, h: number, v: number, walking: boolean, fixed = false) {
    let f = this.all.get(id);
    if (!f) this.all.set(id, (f = footing(y, id)));
    const gap = this.time - f.t;
    f.snap = gap > 0.5 || gap < 0;
    // Someone still aside when they leave the measured ground walks back to their own way, and eases aside again on return.
    f.fixed = fixed || (!this.R.covers(x, y, z) && (f.snap || !walking || Math.abs(f.dx) + Math.abs(f.dz) + Math.abs(f.lift) < 0.02));
    f.x = x; f.y = y; f.z = z; f.walking = walking; f.v = walking ? v : 0;
    f.fx = -Math.sin(h); f.fz = -Math.cos(h);
    if (f.fixed) {
      f.dx = f.dz = f.tx = f.tz = f.ax = f.az = f.lift = f.want = f.lag = f.side = f.think = 0;
      f.still = !walking; f.ox = x; f.oz = z; f.t = walking && !fixed ? this.time : -9; f.party = -1; f.file = false;
    } else {
      f.dt = f.snap ? 0 : Math.min(gap, 0.1);
      f.t = this.time;
      if (walking && f.still) { f.still = false; f.think = 0; f.side = 0; f.want = f.lag = 0; f.file = false; f.tx = f.dx; f.tz = f.dz; }
    }
    f.seen = this.frame;
    this.live.push(f);
    return f;
  }

  private spaced = (x: number, z: number) => {
    const me = this.apart!;
    for (const o of this.live) {
      if (o === me || o.walking || Math.abs(o.y - me.y) > 1.5) continue;
      const known = o.still, ex = o.x + (known ? o.ax : 0) - x, ez = o.z + (known ? o.az : 0) - z;
      if (ex * ex + ez * ez < 0.5) return false;
    }
    return true;
  };
  /** Whether nobody standing has been moved onto (x, z). */
  vacant(x: number, z: number, mine: (Footing | null)[]) {
    for (const o of this.live) if (!o.walking && o.still && off(o) && Math.abs(o.x + o.ax - x) < 0.7 && Math.abs(o.z + o.az - z) < 0.7 && !mine.includes(o)) return false;
    return true;
  }

  private bucketAll() {
    const L = this.live;
    if (this.next.length < L.length) this.next = new Int32Array(L.length * 2);
    this.head.fill(-1); this.aroundOf = null;
    for (let k = L.length - 1; k >= 0; k--) {
      const f = L[k]!, h = bucket(Math.floor(f.x / CELL), Math.floor(f.z / CELL));
      this.next[k] = this.head[h]!; this.head[h] = k;
    }
  }
  /** Everyone whose crowd position lies within `r` (at most CELL) of `f` on both axes and 1.5 m in height. */
  private near(f: Footing, r: number) {
    const A = this.around, L = this.live;
    A.length = 0;
    for (let i = Math.floor((f.x - r) / CELL), i1 = Math.floor((f.x + r) / CELL); i <= i1; i++) for (let j = Math.floor((f.z - r) / CELL), j1 = Math.floor((f.z + r) / CELL); j <= j1; j++) {
      for (let k = this.head[bucket(i, j)]!; k >= 0; k = this.next[k]!) {
        const o = L[k]!;
        if (Math.abs(o.x - f.x) > r || Math.abs(o.z - f.z) > r || Math.abs(o.y - f.y) > 1.5) continue;
        // Two cells may share a bucket.
        if (Math.floor(o.x / CELL) === i && Math.floor(o.z / CELL) === j) A.push(o);
      }
    }
    return A;
  }

  /** Places everyone noted since `begin`. */
  end() {
    const R = this.R;
    this.bucketAll();
    for (const f of this.live) {
      if (f.fixed || f.walking) continue;
      if (!f.still || Math.abs(f.ox - f.x) + Math.abs(f.oz - f.z) > 0.4) {
        this.apart = f;
        let mate: Footing | null = null;
        if (Number.isNaN(R.ground(f.x, f.z))) for (const o of this.live) if (o !== f && o.still && !o.walking && (o.tx || o.tz) && (o.x - f.x) ** 2 + (o.z - f.z) ** 2 < 2.5) { mate = o; break; }
        R.settle(f, f.x, f.z, rnd(f.id, 61), this.spaced, f.snap, mate);
      }
      if (f.dt > 0) R.ease(f, f.x, f.z, f.dt);
    }
    for (const f of this.live) {
      if (f.fixed || !f.walking || f.planned === this.frame) continue;
      f.think -= f.dt;
      if (f.snap || f.think <= 0) this.plan(f);
    }
    this.aroundOf = null;
    for (const f of this.live) if (!f.fixed && f.walking) R.walk(f, f.dt, f.snap, this.yields);
  }

  /** Whether shifting `f` by (dx, dz) crowds someone. */
  private yields = (f: Footing, dx: number, dz: number) => {
    if (this.aroundOf !== f) { this.near(f, 6); this.aroundOf = f; }
    for (const o of this.around) {
      if (o === f) continue;
      const rx = o.x + (o.still ? o.ax : o.dx) - f.x, rz = o.z + (o.still ? o.az : o.dz) - f.z;
      const d = (rx - dx) ** 2 + (rz - dz) ** 2;
      if (d < 0.3 && d < (rx - f.dx) ** 2 + (rz - f.dz) ** 2 && d < (o.x - f.x) ** 2 + (o.z - f.z) ** 2) return true;
    }
    return false;
  };

  private plan(f: Footing) {
    const P = this.party, O = this.others, R = this.R;
    P.length = 0; O.length = 0; P.push(f);
    for (let a = 0; a < P.length && P.length < 5; a++) {
      const m = P[a]!;
      for (const o of this.live) {
        if (o.fixed || !o.walking || Math.abs(o.x - m.x) > 2.2 || Math.abs(o.z - m.z) > 2.2 || o.planned === this.frame) continue;
        const r = o.party >= 0 && o.party === m.party ? 2.2 : 1.5;
        if ((o.x - m.x) ** 2 + (o.z - m.z) ** 2 > r * r || o.fx * m.fx + o.fz * m.fz < 0.85 || Math.abs(o.v - m.v) > 0.7 || Math.abs(o.y - m.y) > 1 || P.includes(o)) continue;
        P.push(o);
        if (P.length === 5) break;
      }
    }
    let L = f;
    for (const m of P) if (m.id < L.id) L = m;
    const fx = (this.fx = L.fx), fz = (this.fz = L.fz), lx = -fz, lz = fx;
    let ahead = -1, held = false, side = 0, moved = false;
    // Parties think on different frames.
    const next = L.snap ? 0.1 + rnd(L.id, 62) * 0.2 : 0.2;
    for (const m of P) {
      m.fx = fx; m.fz = fz; m.party = L.id; m.planned = this.frame; m.think = next;
      if (m.snap) { m.dx = m.dz = m.want = m.lag = m.side = 0; m.file = false; }
      const a = R.look(m, fx, fz);
      if (a >= 0 && (ahead < 0 || a < ahead)) ahead = a;
      if (!side) side = m.side;
      if (off(m) || Math.abs(m.dx) + Math.abs(m.dz) > 0.05) moved = true;
    }
    if (ahead < 0) for (const m of P) if (R.held(m, fx, fz)) { held = true; break; }
    if (held) { for (const m of P) this.aim(m, m.want, m.lag); return; }
    for (const o of this.near(L, 7)) {
      if (o.party === L.id && o.planned === this.frame && o.walking) continue;
      if (ahead >= 0 || moved || off(o)) O.push(o);
    }

    if (ahead < 0) {
      let want = 0;
      if (O.length && this.clashAll(0) > 0) {
        // Step round someone who was moved into the way.
        let cost = this.clashAll(0) * 4;
        for (let r = 0.3; r <= 1.5; r += 0.3) for (let s = -1; s <= 1; s += 2) {
          const c = r * 0.5 + Math.abs(s * r - L.want) * 0.3 + this.clashAll(s * r) * 4;
          if (c < cost && P.every((m) => R.passes(m, lx * s * r, lz * s * r, fx, fz, 1.6, false, true))) { cost = c; want = s * r; }
        }
      }
      for (const m of P) { this.aim(m, want, 0); m.side = 0; m.file = false; }
      return;
    }

    const span = Math.max(...P.map((m) => m.ahead));
    const cost = this.seek(P, span, side, false);
    const want = this.best, hit = this.hit;
    if (P.length > 1 && (cost === Infinity || hit > 0.1 || Math.abs(want) > 2 || L.file)) {
      // No room abreast, or only far aside: go one behind another.
      // Whoever is in front, or has least to cross, goes first.
      const rank = (m: Footing) => (m.x * fx + m.z * fz) * 2 + (m.file ? m.lag * 3 : m.ahead < 0 ? 1 : 0);
      P.sort((a, b) => rank(b) - rank(a));
      const was = P.map((m) => m.want), lag = P.map((m) => m.lag), n = O.length;
      let lean = side, sum = 0, ok = true;
      for (const m of P) {
        const c = this.seek([m], m.ahead >= 0 ? m.ahead : span, lean, true);
        if (c === Infinity) { ok = false; break; }
        sum += c / P.length;
        this.aim(m, this.best, this.lag);
        if (!lean) lean = Math.sign(this.best);
        O.push(m);
      }
      O.length = n;
      if (ok && sum + (L.file ? 0.2 : 0.9) < cost) {
        for (const m of P) { m.file = true; m.side = lean; }
        return;
      }
      P.forEach((m, k) => { m.want = was[k]!; m.lag = lag[k]!; });
    }
    if (cost === Infinity) { for (const m of P) this.aim(m, m.want, m.lag); return; }
    for (const m of P) { this.aim(m, want, 0); m.side = Math.sign(want); m.file = false; }
  }

  private aim(m: Footing, want: number, lag: number) {
    m.want = want; m.lag = lag;
    m.tx = -this.fz * want + this.fx * lag; m.tz = this.fx * want + this.fz * lag;
  }

  /** The cheapest shift that takes everyone in `M` past what lies ahead. */
  private seek(M: Footing[], span: number, side: number, file: boolean) {
    const R = this.R, fx = this.fx, fz = this.fz, lx = -fz, lz = fx, L = M[0]!;
    const cur = L.dx * lx + L.dz * lz;
    let cost = Infinity;
    this.best = L.want; this.lag = L.lag; this.hit = 0;
    const tryAt = (o: number, base: number, tight: boolean) => {
      const n = file ? LAGS.length : 1;
      let known = -1;
      for (let k = 0; k < n; k++) {
        const g = LAGS[k]!;
        let c = base + (file ? Math.abs(g) * 0.5 + Math.abs(g - L.lag) * 0.4 + Math.abs(o - L.want) * 0.3 : 0);
        if (c >= cost) continue;
        if (known < 0) {
          known = 1;
          for (const m of M) {
            if (!o && m.ahead < 0) continue;
            if (!R.passes(m, lx * o, lz * o, fx, fz, m.ahead >= 0 ? m.ahead : span, tight, m.ahead < 0)) { known = 0; break; }
          }
        }
        if (!known) return;
        let hit = 0;
        if (this.others.length) for (const m of M) hit += this.clash(m, lx * o + fx * g, lz * o + fz * g);
        c += hit * 4;
        if (c >= cost) continue;
        if (g && !R.passes(L, lx * o + fx * Math.min(g, 0), lz * o + fz * Math.min(g, 0), fx, fz, Math.abs(g) + span, true, true)) continue;
        cost = c; this.best = o; this.lag = g; this.hit = hit;
      }
    };
    for (let pass = 0; pass < 2 && cost === Infinity; pass++) {
      if (file && L.ahead < 0) tryAt(0, 0, true);
      for (let r = 0.3; r <= 4.5; r += 0.3) for (let s = -1; s <= 1; s += 2) {
        const px = L.x + lx * s * r, pz = L.z + lz * s * r;
        // Keep to the side already taken.
        const c = r + (side && s !== side ? 3 : 0) + Math.abs(s * r - cur) * 0.3 + Math.max(0, 5 - Math.hypot(px - R.ex, pz - R.ez));
        if (c < cost) tryAt(s * r, c, pass === 1);
      }
    }
    return cost;
  }

  private clashAll(o: number) {
    let s = 0;
    for (const m of this.party) s += this.clash(m, -this.fz * o, this.fx * o);
    return s;
  }

  /** How badly `m`, shifted by (ox, oz), runs into the others. Spacing the crowd chose itself is left alone. */
  private clash(m: Footing, ox: number, oz: number) {
    const mine = Math.abs(ox) + Math.abs(oz) > 0.05, vx = m.fx * m.v, vz = m.fz * m.v;
    let s = 0;
    for (const o of this.others) {
      if (!mine && !off(o)) continue;
      const rx = o.x - m.x, rz = o.z - m.z, wx = o.fx * o.v - vx, wz = o.fz * o.v - vz;
      const d = closest(rx + (o.still ? o.ax : o.tx) - ox, rz + (o.still ? o.az : o.tz) - oz, wx, wz, SOON);
      if (d >= GAP) continue;
      const need = Math.min(GAP, closest(rx, rz, wx, wz, SOON));
      if (d < need) s += (need - d) / GAP;
    }
    return s;
  }
}
