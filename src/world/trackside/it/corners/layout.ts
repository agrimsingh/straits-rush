// Fits the pieces of one corner into the free ground outside it.
import type { Track } from '../../../../sim/track';
import { Xf, type V } from '../../../lookdev/stretch/dress/geo';
import { edgeAt } from '../street-b/layout';
import { backWall, boardRun, deck, deckDepth, energyWall, feather, gallery, hoarding, marshal, span, tower, tyreWall, type Plot, type Yard } from './parts';

export interface Ground {
  /** True where buildings, water or fixtures that stay leave no room. */
  solid(x: number, y: number, z: number): boolean;
  /** Distance from the driving corridor. */
  off(x: number, z: number): number;
  /** Ground height near y. */
  y(x: number, z: number, y: number): number;
  /** Distance to the nearest trunk. */
  trunk(x: number, z: number): number;
  /** True near a corner board that stays. */
  cue(x: number, z: number, r: number): boolean;
}

export const inPlot = (q: Plot, x: number, z: number, pad = 0) => {
  const dx = x - q.f.o[0], dz = z - q.f.o[2], a = dx * q.f.x[0] + dz * q.f.x[2], b = dx * q.f.z[0] + dz * q.f.z[2];
  return a > q.x0 - pad && a < q.x1 + pad && b > q.z0 - pad && b < q.z1 + pad;
};

export interface Fit { w: number; d: number; e?: number; turn?: number; slide?: number; push?: number; side?: number; trees?: number; min?: number }

export class Corner {
  log: string[] = [];
  constructor(readonly t: Track, readonly Y: Yard, readonly G: Ground, readonly s0: number, readonly s1: number, readonly side: number, readonly plate: string) {}

  p(s: number, d = 0): V { const q = this.t.pointAt(0, s, d, 0); return [q.x, q.y, q.z]; }
  out(s: number, e: number, side = this.side): V { return this.p(s, side * (edgeAt(this.t, s, side) + e)); }
  /** Station a share of the way round the corner. */
  at(u: number) { return this.s0 + (this.s1 - this.s0) * u; }

  /** Frame at `e` metres out, turned from facing the road (0) toward drivers upstream (1). */
  frame(s: number, e: number, turn = 0.5, side = this.side): Xf {
    const p = this.out(s, e, side), c = this.p(s), a = this.p(Math.min(s - 45, this.s0 - 25));
    let bx = c[0] - p[0], bz = c[2] - p[2], ax = a[0] - p[0], az = a[2] - p[2];
    const lb = Math.hypot(bx, bz) || 1, la = Math.hypot(ax, az) || 1;
    bx /= lb; bz /= lb; ax /= la; az /= la;
    p[1] = this.G.y(p[0], p[2], p[1]);
    return Xf.facing(p, bx + (ax - bx) * turn, bz + (az - bz) * turn);
  }

  free(f: Xf, w: number, d: number, o: { min?: number; trees?: number } = {}) {
    const nx = Math.max(1, Math.ceil(w / 1.5)), nz = Math.max(1, Math.ceil(d / 1.5)), min = o.min ?? 1.2, tr = o.trees ?? 0.8;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const [x, y, z] = f.p(-w / 2 + (w * i) / nx, 0, (-d * j) / nz);
      if (this.G.off(x, z) < min || this.G.solid(x, y, z)) return false;
      if (tr > 0 && this.G.trunk(x, z) < tr) return false;
      if (this.Y.plots.some((q) => inPlot(q, x, z, q.tall ? 0.4 : 0))) return false;
    }
    return true;
  }

  /** Nearest free place for a w × d footprint around station s. */
  fit(s: number, o: Fit): Xf | null {
    const slide = o.slide ?? 10, push = o.push ?? 8, e0 = o.e ?? 3, turn = o.turn ?? 0.5;
    for (let k = 0; k <= slide * 2; k += 2) {
      const ds = (k / 2) % 2 ? (k + 2) / 2 : -k / 2;
      for (let de = 0; de <= push; de += 1) for (const tn of [turn, turn * 0.5, 0]) {
        const f = this.frame(s + ds, e0 + de, tn, o.side);
        if (this.free(f, o.w, o.d, o)) return f;
        if (turn === 0) break;
      }
    }
    return null;
  }

  /** Walk `len` metres of world length along the edge from a to b. */
  each(a: number, b: number, e: number, len: number, fn: (f: Xf, L: number, i: number, n: number, s: number) => void, side = this.side) {
    const pts: [number, number][] = [[a, 0]];
    let prev = this.out(a, e, side), acc = 0;
    for (let s = a + 0.5; s <= b + 0.01; s += 0.5) { const q = this.out(s, e, side); acc += Math.hypot(q[0] - prev[0], q[2] - prev[2]); pts.push([s, acc]); prev = q; }
    const n = Math.max(1, Math.round(acc / len));
    const sAt = (d: number) => { let i = 1; while (i < pts.length - 1 && pts[i]![1] < d) i++; const [s0, d0] = pts[i - 1]!, [s1, d1] = pts[i]!; return s0 + ((s1 - s0) * (d - d0)) / Math.max(1e-6, d1 - d0); };
    for (let i = 0; i < n; i++) {
      const sa = sAt((acc * i) / n), sb = sAt((acc * (i + 1)) / n), A = this.out(sa, e, side), B = this.out(sb, e, side), c = this.p((sa + sb) / 2);
      const dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz);
      if (L < 0.5) continue;
      const m: V = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
      m[1] = this.G.y(m[0], m[2], m[1]);
      let fx = -dz / L, fz = dx / L;
      if (fx * (c[0] - m[0]) + fz * (c[2] - m[2]) < 0) { fx = -fx; fz = -fz; }
      fn(Xf.facing(m, fx, fz), L, i, n, (sa + sb) / 2);
    }
  }

  /** Deepest barrier up to `rows` that fits behind this frame. */
  private rows(f: Xf, L: number, rows: number, pitch: number) {
    for (let r = rows; r > 0; r--) {
      let ok = true;
      for (const x of [-L / 2 + 0.3, 0, L / 2 - 0.3]) {
        const [px, y, pz] = f.p(x, 0, -r * pitch), [qx, , qz] = f.p(x, 0, -0.3);
        if (this.G.solid(px, y, pz) || this.G.cue(qx, qz, 1.0) || this.G.cue(px, pz, 0.8) || this.G.trunk(px, pz) < 0.3 || this.G.off(px, pz) < 0.3 || this.Y.plots.some((q) => q.tall && inPlot(q, px, pz))) { ok = false; break; }
      }
      if (ok) return r;
    }
    return 0;
  }

  /** Stacked impact protection along the outside. */
  guard(a: number, b: number, e: number, kind: 'tyres' | 'energy' | 'mix', rows = 3, o: { wall?: number; side?: number; len?: number; n?: number } = {}) {
    const Y = this.Y;
    let n = 0;
    this.each(a, b, e, o.len ?? 4.5, (f, L, i) => {
      const k = kind === 'mix' ? (Math.floor(i / 3) % 2 ? 'tyres' : 'energy') : kind;
      const r = this.rows(f, L, rows, 0.64);
      if (!r) return;
      n++;
      if (k === 'tyres') tyreWall(Y, f, L, r, i * 7, { belt: i % 3 === 1 ? undefined : i % 2 ? 'belt0' : 'belt1', n: o.n ?? 5 });
      else energyWall(Y, f, L, r, i * 3, { board: i % 3 === 1 ? Y.brand() : undefined });
      if (o.wall !== undefined && r === rows) {
        const w = f.at(0, 0, -r * 0.64 - 0.15);
        if (this.rows(w, L, 1, 0.7)) backWall(Y, w, L, null, o.wall, false);
      }
    }, o.side);
    this.log.push(`guard${n}`);
  }

  boards(a: number, b: number, e: number, o: { y0?: number; h?: number; side?: number; keys?: string[] } = {}) {
    const keys = o.keys ?? [this.Y.brand(1), this.Y.brand(1)];
    this.each(a, b, e, 4.4, (f, L, i) => { if (this.rows(f, L, 1, 1.2)) boardRun(this.Y, f, L, keys[i % keys.length]!, o.y0 ?? 0.3, o.h ?? 1.1); }, o.side);
  }

  /** Raked deck, shrunk until it fits. */
  deck(s: number, w: number, rows: number, o: Partial<Fit> & { y0?: number; header?: boolean; key?: string; back?: string; fill?: number; stair?: number } = {}) {
    for (const [kw, kr] of [[1, 0], [0.8, 0], [0.8, 1], [0.65, 1], [0.65, 2], [0.5, 2]] as const) {
      const W = Math.max(6, w * kw), R = Math.max(3, rows - kr), st = o.stair ?? 0, y0 = o.y0 ?? 1.6, extra = st ? y0 * 1.3 : 0;
      const f0 = this.fit(s, { ...o, w: W + extra, d: deckDepth(R) + 0.3 });
      if (!f0) continue;
      const f = f0.at((-st * extra) / 2, 0, 0);
      deck(this.Y, f, { w: W, rows: R, y0, header: o.header, key: o.key, back: o.back, fill: o.fill, stair: st });
      this.log.push(`deck${Math.round(s)}:${W.toFixed(0)}x${R}`);
      return f;
    }
    this.log.push(`deck${Math.round(s)}:none`);
    return null;
  }

  gallery(s: number, w: number, o: Partial<Fit> & { y0?: number; roof?: boolean; key?: string } = {}) {
    for (const [kw, d] of [[1, 3.2], [0.8, 3.0], [0.65, 2.6], [0.5, 2.4]] as const) {
      const W = Math.max(6, w * kw), f = this.fit(s, { ...o, w: W, d: d + 0.2 });
      if (!f) continue;
      gallery(this.Y, f, W, { y0: o.y0, d, roof: o.roof, key: o.key });
      this.log.push(`gal${Math.round(s)}:${W.toFixed(0)}`);
      return f;
    }
    this.log.push(`gal${Math.round(s)}:none`);
    return null;
  }

  tower(s: number, H: number, o: Partial<Fit> & { a?: number; roof?: boolean; crew?: 'tv' | 'marshal' | 'fans'; plate?: string; key?: string; flag?: number } = {}) {
    for (const a of [o.a ?? 1.6, 1.2]) {
      const w = a * 2 + 0.6, f = this.fit(s, { turn: 0.8, ...o, w, d: w });
      if (!f) continue;
      tower(this.Y, f, H, { ...o, a });
      this.log.push(`tower${Math.round(s)}`);
      return f;
    }
    this.log.push(`tower${Math.round(s)}:none`);
    return null;
  }

  hoard(s: number, w: number, h: number, y0: number, keys: string[], o: Partial<Fit> & { aspect?: number } = {}) {
    for (const k of [1, 0.75, 0.55]) {
      const W = w * k, f = this.fit(s, { turn: 0.8, ...o, w: W + 1.2, d: 2.5 });
      if (!f) continue;
      hoarding(this.Y, f, W, h, y0, keys, { aspect: o.aspect });
      this.log.push(`hoard${Math.round(s)}:${W.toFixed(0)}`);
      return f;
    }
    this.log.push(`hoard${Math.round(s)}:none`);
    return null;
  }

  marshal(s: number, o: Partial<Fit> = {}) {
    const f = this.fit(s, { turn: 0.4, e: 2.5, ...o, w: 4.8, d: 2.2 });
    if (f) marshal(this.Y, f.at(-1.0, 0, 0), 1.6, 1);
    this.log.push(`mp${Math.round(s)}${f ? '' : ':none'}`);
  }

  flags(a: number, b: number, e: number, gap = 6, side = this.side) {
    let i = this.Y.k;
    for (let s = a; s <= b; s += gap) {
      const f = this.frame(s, e, 0.7, side);
      if (this.free(f, 0.8, 0.8, { min: 1, trees: 0.6 }) && !this.G.cue(f.o[0], f.o[2], 3)) feather(this.Y, f, i++);
    }
  }

  /** Two towers joined by a banner truss, with a deck between them. */
  gate(s: number, w: number, rows: number, H: number, o: Partial<Fit> & { y0?: number; key?: string } = {}) {
    const a = 1.4, tw = a * 2 + 0.6, D = Math.max(deckDepth(rows) + 0.3, tw);
    for (const k of [1, 0.8, 0.65]) {
      const W = w * k, f = this.fit(s, { ...o, w: W + tw * 2 + 0.4, d: D });
      if (!f) continue;
      const Y = this.Y;
      tower(Y, f.at(-W / 2 - tw / 2 - 0.2, 0, 0), H, { a, plate: this.plate, crew: 'tv' });
      tower(Y, f.at(W / 2 + tw / 2 + 0.2, 0, 0), H, { a, plate: 'tv', crew: 'fans', flag: Y.k + 1 });
      deck(Y, f.at(0, 0, -0.2), { w: W, rows, y0: o.y0 ?? 1.6, back: Y.brand(4) });
      const top = (o.y0 ?? 1.6) + (rows - 1) * 0.4;
      span(Y, f.at(0, 0, -D + 0.6), W + 1.2, Math.max(top + 2.4, H - 1.2), o.key ?? 'g0', 1.5);
      this.log.push(`gate${Math.round(s)}:${W.toFixed(0)}`);
      return f;
    }
    this.log.push(`gate${Math.round(s)}:none`);
    return this.deck(s, w, rows, o);
  }
}
