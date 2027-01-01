/** Steps, ledges, planters and furniture the crowd's map misses, measured by tools/characters/it/footing/relief.py. Node-safe. */

/** `w` and `d` count tiles. */
export interface ReliefArea { id: string; x: number; z: number; w: number; d: number }
export interface ReliefManifest { cell: number; tile: number; datum: number; at: number; count: number; areas: ReliefArea[] }

/** Off the walkway; nobody fits here. Other values are steps above the tile's base. */
export const OUTSIDE = 0, SHUT = 255;

/**
 * `x`, `y`, `z` are where the crowd puts someone; `dx`, `lift`, `dz` are added. `tx`, `tz` is where that shift is heading,
 * and `ax`, `az` the shift at which someone standing is drawn. Walkers aim `want` to the right and `lag` ahead of (fx, fz).
 */
export interface Footing {
  dx: number; dz: number; lift: number; side: number; want: number; lag: number; think: number; still: boolean; ox: number; oz: number; seen: number; t: number; tx: number; tz: number;
  ax: number; az: number; y: number; id: number; x: number; z: number; v: number; fx: number; fz: number; dt: number;
  /** `fixed`: off the measured ground, so never moved. `file`: walking one behind another. */
  fixed: boolean; snap: boolean; file: boolean; walking: boolean; party: number; planned: number; ahead: number; from: number; most: number;
}
export const footing = (y = 0, id = 0): Footing => ({ dx: 0, dz: 0, lift: 0, side: 0, want: 0, lag: 0, think: 0, still: false, ox: NaN, oz: NaN, seen: -9, t: -9, tx: 0, tz: 0,
  ax: 0, az: 0, y, id, x: 0, z: 0, v: 1.2, fx: 0, fz: -1, dt: 0, fixed: false, snap: true, file: false, walking: false, party: -1, planned: -1, ahead: -1, from: 0, most: 80 });

const RING = [1, 0, -1, 0, 0, 1, 0, -1];
/** Smaller differences between the crowd's height and the drawn ground are left alone. */
const SLACK = 0.07;
// Inside, heights are centimetres above the datum.
const NONE = -1, BLOCK = -2;

export class Relief {
  /** Where the onlooker is, so that nobody is moved up against them. */
  ex = 1e9; ez = 1e9;
  readonly areas: ReliefArea[];
  private first: number[] = [];
  private last = 0;
  private slot = -1;
  private cell: number; private T: number; private datum: number;

  /**
   * `index` gives each tile's slot or -1. Per slot, `head` holds the base height, the lowest and the highest height
   * the crowd walks at there, and the step, all in centimetres.
   */
  constructor(m: ReliefManifest, private index: Int32Array, private head: Uint16Array, private q: Uint8Array) {
    this.areas = m.areas; this.cell = m.cell; this.T = m.tile; this.datum = m.datum;
    let o = 0;
    for (const a of m.areas) { this.first.push(o); o += a.w * a.d; }
  }

  static read(m: ReliefManifest, raw: Uint8Array) {
    const n = m.areas.reduce((s, a) => s + a.w * a.d, 0), h = m.at + n * 4, c = h + m.count * 8;
    if (raw.length < c + m.count * m.tile * m.tile) throw new Error('grounds.bin does not match its manifest');
    return new Relief(m, new Int32Array(raw.slice(m.at, h).buffer), new Uint16Array(raw.slice(h, c).buffer), raw.subarray(c));
  }

  /** Whether any measured ground lies within `r` of (x, z). */
  near(x: number, z: number, r: number) {
    const s = this.cell * this.T;
    for (const a of this.areas) if (x > a.x - r && x < a.x + a.w * s + r && z > a.z - r && z < a.z + a.d * s + r) return true;
    return false;
  }

  private at(x: number, z: number) {
    const T = this.T, c = this.cell, A = this.areas;
    for (let k = 0; k < A.length; k++) {
      const n = (this.last + k) % A.length, a = A[n]!;
      const i = Math.floor((x - a.x) / c), j = Math.floor((z - a.z) / c);
      if (i < 0 || j < 0 || i >= a.w * T || j >= a.d * T) continue;
      const ti = (i / T) | 0, tj = (j / T) | 0, s = this.index[this.first[n]! + tj * a.w + ti]!;
      if (s < 0) continue;
      const v = this.q[(s * T + j - tj * T) * T + i - ti * T]!;
      if (v === OUTSIDE) continue;
      this.last = n; this.slot = s;
      return v === SHUT ? BLOCK : this.head[s * 4]! + (v - 1) * this.head[s * 4 + 3]!;
    }
    return NONE;
  }
  private cm(y: number) { return (y - this.datum) * 100; }

  /** Whether anything is recorded for someone the crowd puts at (x, y, z). People the crowd leaves sunk in a low deck count too. */
  covers(x: number, y: number, z: number) {
    if (this.at(x, z) === NONE) return false;
    const h = this.slot * 4, c = this.cm(y);
    return c > this.head[h + 1]! - 120 && c < this.head[h + 2]! + 50;
  }
  /** Height of the drawn ground: NaN where nobody fits, -Infinity where nothing is recorded. */
  ground(x: number, z: number) { const v = this.at(x, z); return v === BLOCK ? NaN : v === NONE ? -Infinity : this.datum + v / 100; }
  /** How far to raise someone the crowd puts at height `y`, or NaN where nobody fits. */
  lift(x: number, z: number, y: number) {
    const v = this.at(x, z);
    if (v === BLOCK) return NaN;
    if (v === NONE) return 0;
    const d = (v - this.cm(y)) / 100;
    // Another storey altogether.
    if (d > 1.8 || d < -1.3) return 0;
    return Math.abs(d) > SLACK ? d : 0;
  }
  open(x: number, z: number) { return this.at(x, z) >= 0; }
  /** Whether there is room to stand with both feet on one level. */
  level(x: number, z: number) {
    const v = this.at(x, z);
    if (v < 0) return false;
    for (let k = 0; k < 8; k += 2) { const w = this.at(x + RING[k]! * 0.3, z + RING[k + 1]! * 0.3); if (w < 0 || Math.abs(w - v) > 8) return false; }
    return true;
  }
  /** Whether someone already standing here can stay. */
  private stays(x: number, z: number, v: number) {
    for (let k = 0; k < 8; k += 2) { const w = this.at(x + RING[k]! * 0.2, z + RING[k + 1]! * 0.2); if (w >= 0 && Math.abs(w - v) > 12) return false; }
    return true;
  }
  private roomy(x: number, z: number) {
    for (let k = 0; k < 8; k += 2) if (this.at(x + RING[k]! * 0.25, z + RING[k + 1]! * 0.25) === BLOCK) return false;
    return true;
  }


  /**
   * The nearest spot to stand at, written to `f`. `free` keeps people apart. Someone who has just stopped steps there from where they were.
   * `mate` is someone they stood with, whom they stay beside where they can.
   */
  settle(f: Footing, x: number, z: number, seed: number, free: (x: number, z: number) => boolean, snap = true, mate: Footing | null = null) {
    let cx = snap ? 0 : f.dx, cz = snap ? 0 : f.dz;
    if ((cx || cz) && this.at(x, z) === NONE) cx = cz = 0;
    f.tx = cx; f.tz = cz; f.still = true; f.ox = x; f.oz = z; f.want = f.lag = f.side = 0; f.file = false;
    const v = this.at(x + cx, z + cz);
    // Someone who stops aside, on another's spot, steps off it.
    const crowded = v >= 0 && (cx !== 0 || cz !== 0) && !free(x + cx, z + cz);
    if (crowded) f.tx = f.tz = 0;
    if (crowded || v === BLOCK || (v !== NONE && !this.stays(x + cx, z + cz, v))) {
      const stuck = v === BLOCK, reach = stuck ? 5 : crowded ? 2 : 1.2, from = stuck ? this.cm(f.y) : v, most = stuck ? 130 : 40;
      // Search outward from where the companion went.
      const sx = stuck && mate ? mate.tx : cx, sz = stuck && mate ? mate.tz : cz;
      search: for (let pass = 0; pass < (stuck ? 2 : 1); pass++) for (let r = sx !== cx || sz !== cz ? 0 : 0.2; r <= reach; r += r < 1 ? 0.2 : 0.3) {
        const n = r ? Math.max(8, Math.round(r * 12)) : 1;
        for (let k = 0; k < n; k++) {
          const a = seed * 6.283 + ((k & 1 ? 1 : -1) * Math.ceil(k / 2) * 6.283) / n, dx = sx + Math.cos(a) * r, dz = sz + Math.sin(a) * r;
          const w = this.at(x + dx, z + dz);
          if (w < 0 || Math.abs(w - from) > most) continue;
          if ((pass || this.level(x + dx, z + dz)) && free(x + dx, z + dz) && Math.hypot(x + dx - this.ex, z + dz - this.ez) > 3) { f.tx = dx; f.tz = dz; break search; }
        }
      }
    }
    f.ax = f.tx; f.az = f.tz;
    if (snap) {
      f.dx = f.tx; f.dz = f.tz;
      const l = this.lift(x + f.dx, z + f.dz, f.y);
      f.lift = l === l ? l : 0;
    }
  }

  /** Carries someone who stopped on to the spot chosen for them. */
  ease(f: Footing, x: number, z: number, dt: number) {
    const ex = f.tx - f.dx, ez = f.tz - f.dz, e = Math.hypot(ex, ez);
    if (e > 0) { const k = Math.min(1, dt / e); f.dx += ex * k; f.dz += ez * k; }
    const l = this.lift(x + f.dx, z + f.dz, f.y);
    if (l === l) f.lift += (l - f.lift) * Math.min(1, dt * 10);
  }

  /** How far ahead of a walker the way is shut, or -1. Also notes the heights they can step to. */
  look(f: Footing, fx: number, fz: number) {
    f.ahead = -1;
    for (let a = 0; a <= 3.2; a += 0.2) if (this.at(f.x + fx * a, f.z + fz * a) === BLOCK) { f.ahead = a; break; }
    const here = this.at(f.x + f.dx, f.z + f.dz);
    f.from = here >= 0 ? here : this.cm(f.y); f.most = here >= 0 ? 80 : 130;
    return f.ahead;
  }
  /** Whether something shut lies between a walker and their own way. */
  held(f: Footing, fx: number, fz: number) {
    if (Math.abs(f.dx) + Math.abs(f.dz) > 0.05) for (let k = 0.2; k < 1.01; k += 0.2) if (this.at(f.x + f.dx * k + fx * 0.6, f.z + f.dz * k + fz * 0.6) === BLOCK || this.at(f.x + f.dx * k, f.z + f.dz * k) === BLOCK) return true;
    return false;
  }
  private fits(f: Footing, x: number, z: number) { const w = this.at(x, z); return w >= 0 && Math.abs(w - f.from) < f.most; }
  /** Whether a walker can pass `span` metres on, shifted by (ox, oz). `loose` also accepts ground nothing is recorded for. */
  passes(f: Footing, ox: number, oz: number, fx: number, fz: number, span: number, tight: boolean, loose = false) {
    const px = f.x + ox, pz = f.z + oz;
    if (loose) {
      for (let a = 0; a <= span + 0.61; a += 0.4) { const w = this.at(px + fx * a, pz + fz * a); if (w === BLOCK || (w >= 0 && Math.abs(w - f.from) >= f.most)) return false; }
    } else if (!this.fits(f, px, pz) || !this.fits(f, px + fx * span, pz + fz * span) || !this.fits(f, px + fx * (span + 0.6), pz + fz * (span + 0.6)) || !this.fits(f, px + fx * span * 0.5, pz + fz * span * 0.5)) return false;
    return tight || (this.roomy(px + fx * span, pz + fz * span) && this.roomy(px, pz));
  }

  /** Moves a walker's footing on toward `want` to the right and `lag` ahead, in the frame (f.fx, f.fz). */
  walk(f: Footing, dt: number, snap: boolean, yields?: (f: Footing, dx: number, dz: number) => boolean) {
    const fx = f.fx, fz = f.fz, lx = -fz, lz = fx, x = f.x, z = f.z;
    const tx = lx * f.want + fx * f.lag, tz = lz * f.want + fz * f.lag;
    f.tx = tx; f.tz = tz;
    if (snap) { f.dx = tx; f.dz = tz; } else if (dt > 0 && (tx !== f.dx || tz !== f.dz)) {
      const cl = f.dx * lx + f.dz * lz, ca = f.dx * fx + f.dz * fz;
      const el = f.want - cl, ea = f.lag - ca;
      // Dropping back only slows the pace.
      const sa = Math.min(Math.abs(ea), Math.min(0.8, Math.max(0.3, f.v * 0.6)) * dt) * Math.sign(ea);
      const sl = Math.min(Math.abs(el), (f.want ? 1.6 : 0.7) * dt) * Math.sign(el);
      let nl = cl + sl, na = ca + sa;
      const open = this.at(x + f.dx, z + f.dz) !== BLOCK;
      // Wait for someone in the way, while there is time.
      if (yields && (f.ahead < 0 || f.ahead > 1.2) && yields(f, lx * nl + fx * na, lz * nl + fz * na)) {
        if (!yields(f, lx * cl + fx * na, lz * cl + fz * na)) nl = cl; else if (!yields(f, lx * nl + fx * ca, lz * nl + fz * ca)) na = ca; else { nl = cl; na = ca; }
      }
      if (open && sa && this.at(x + lx * nl + fx * na, z + lz * nl + fz * na) === BLOCK) na = ca;
      // Hurry rather than walk into it.
      if (open && this.at(x + lx * nl + fx * na, z + lz * nl + fz * na) === BLOCK) nl = cl + Math.min(Math.abs(el), Math.abs(sl) * 1.8) * Math.sign(el);
      if (nl === f.want && na === f.lag) { f.dx = tx; f.dz = tz; } else { f.dx = lx * nl + fx * na; f.dz = lz * nl + fz * na; }
    }
    let l = this.lift(x + f.dx, z + f.dz, f.y);
    if (l !== l) l = f.lift;
    else {
      // Feet reach for the next tread.
      const n = this.lift(x + f.dx + fx * 0.25, z + f.dz + fz * 0.25, f.y);
      if (n > l && n - l < 0.3) l = (l + n) / 2;
    }
    f.lift = snap ? l : f.lift + (l - f.lift) * Math.min(1, dt * 10);
  }
}
