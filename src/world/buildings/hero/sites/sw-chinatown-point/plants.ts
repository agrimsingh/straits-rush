// Planting on the forecourt: burgundy cordyline, clipped loropetalum and green hedges, skinned with photographic foliage.
import { Rng } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { crs, nrm, sub } from './kit';
import type { Kit } from './kit';
import { ph } from './look';

export type Shrub = 'red' | 'green';
const BODY: Record<Shrub, HeroSurface> = {
  red: ph('red', '#5a4648', { mat: 'foliage', bounce: 0.45, wear: 0, age: 0 }),
  green: ph('green', '#33552a', { mat: 'foliage', bounce: 0.45, wear: 0, age: 0 }),
};
const TI: HeroSurface = ph('ti', '#4e2c2c', { mat: 'foliage', bounce: 0.5, wear: 0, age: 0 });
const LEAF: HeroSurface = ph('leaf', '#6e3a36', { mat: 'foliage', bounce: 0.5, wear: 0, age: 0 });
const CANE: HeroSurface = { mat: 'paint', tint: '#4a4038', rough: 0.9, detail: 0, bounce: 0.4 };

/** Collects textured leaves. */
class Leaves {
  pos: Vec3[] = []; n: Vec3[] = []; uv: Vec2[] = []; idx: number[] = [];
  v(p: Vec3, n: Vec3, uv: Vec2) { this.pos.push(p); this.n.push(n); this.uv.push(uv); return this.pos.length - 1; }
  tri(a: number, b: number, c: number, both: boolean) {
    const g = crs(sub(this.pos[b], this.pos[a]), sub(this.pos[c], this.pos[a])), n = this.n[a];
    const up = g[0] * n[0] + g[1] * n[1] + g[2] * n[2] >= 0;
    if (up || both) this.idx.push(a, b, c);
    if (!up || both) this.idx.push(a, c, b);
  }
  /** Sprig of small leaves standing off the body of a hedge. `keep` false only advances `r`. */
  sprig(a: Vec3, dir: Vec3, len: number, n: Vec3, r: Rng, keep = true) {
    const u0 = r.range(0.02, 0.6), v0 = r.range(0.02, 0.6);
    if (!keep) return;
    const d = nrm(dir), s = nrm(crs(d, n)), w = len * 0.32;
    const V = (t: number, q: number) => this.v([a[0] + d[0] * len * t + s[0] * w * q, a[1] + d[1] * len * t + s[1] * w * q, a[2] + d[2] * len * t + s[2] * w * q], n, [u0 + t * len, v0 + (q + 1.5) * w]);
    // one broad tuft covers the area of a centre leaf and its two side leaves
    const i = V(0, 0);
    V(0.55, -1.45); V(1, 0); V(0.55, 1.45);
    this.tri(i, i + 1, i + 2, true); this.tri(i, i + 2, i + 3, true);
  }
  /** Arching strap leaf. `rows` are [t, width share] along its length. */
  strap(a: Vec3, az: number, len: number, rise: number, droop: number, w: number, o: Vec2 | null, rows: [number, number][]) {
    const c = Math.cos(az), s = Math.sin(az), n = nrm([c * 0.7, 0.8, s * 0.7]);
    const at = (t: number): Vec3 => { const r = len * t * (1 - rise * 0.55); return [a[0] + c * r, a[1] + len * (rise * t - droop * t * t), a[2] + s * r]; };
    const U = (u: number, t: number): Vec2 => (o ? [o[0] + u * 0.2, o[1] + t * 0.5] : [u, t]);
    const i = this.v(a, n, U(0.5, 0));
    for (const [t, k] of rows) {
      const p = at(t), y = p[1] + w * 0.2;
      this.v([p[0] - s * w * k, y, p[2] + c * w * k], n, U(0, t));
      this.v([p[0] + s * w * k, y, p[2] - c * w * k], n, U(1, t));
    }
    const tip = this.v(at(1), n, U(0.5, 1));
    this.tri(i, i + 1, i + 2, true);
    for (let j = i + 1; j + 2 < tip; j += 2) { this.tri(j, j + 2, j + 3, true); this.tri(j, j + 3, j + 1, true); }
    this.tri(tip - 2, tip, tip - 1, true);
  }
  flush(k: Kit, surf: HeroSurface) {
    if (!this.idx.length) return;
    if (this.idx.length === 6) this.idx.push(this.idx.shift()!);
    k.use(surf).m.raw(this.pos, this.n, this.uv, this.idx);
  }
}

/**
 * A continuous clipped hedge swept between two edges. `at(t, u)` gives a world plan point along (t) and across (u).
 */
export function hedge(k: Kit, kind: Shrub, at: (t: number, u: number) => Vec2, len: number, width: number, y: number, h: number, r: Rng, lean = false) {
  const n = Math.max(2, Math.round(len / (k.near ? 0.4 : 2.5)));
  // cross-section from the inner foot over the crown to the outer foot
  const prof: [number, number][] = k.near ? [[0.08, 0], [0.02, 0.3], [0, 0.62], [0.05, 0.86], [0.16, 0.98], [0.5, 1.02], [0.84, 0.98], [0.95, 0.86], [1, 0.62], [0.98, 0.3], [0.92, 0]] : [[0.05, 0], [0.02, 0.75], [0.2, 1], [0.8, 1], [0.98, 0.75], [0.95, 0]];
  const m = prof.length, pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  const ph1 = r.range(0, 6), ph2 = r.range(0, 6);
  const arc = [0];
  for (let j = 1; j < m; j++) arc.push(arc[j - 1] + Math.hypot((prof[j][0] - prof[j - 1][0]) * width, (prof[j][1] - prof[j - 1][1]) * h));
  const tufts = new Leaves();
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = t * len, A = at(t, 0), B = at(t, 1);
    const ax = B[0] - A[0], az = B[1] - A[1], al = Math.hypot(ax, az) || 1, ox = ax / al, oz = az / al;
    const end = Math.min(1, 0.7 + Math.min(s, len - s) / 1.2);
    const hh = h * end * (1 + 0.05 * Math.sin(s * 1.3 + ph1) + 0.03 * Math.sin(s * 3.7 + ph2));
    for (let j = 0; j < m; j++) {
      const [u, v] = prof[j], jit = k.near && j > 0 && j < m - 1 ? r.range(-0.035, 0.035) : 0;
      const uu = 0.5 + (u - 0.5) * (0.8 + 0.2 * end) + jit / Math.max(al, 0.5);
      const p: Vec3 = [A[0] + ax * uu, k.g + y + v * hh + jit, A[1] + az * uu];
      const side = (u - 0.5) * 2, q = nrm([ox * side, 0.1 + v * v * 1.3 - Math.abs(side) * 0.5, oz * side]);
      pos.push(p); nn.push(q); uv.push([s + ph1, arc[j] + ph2]);
      // sprigs break up the crown and the kerb side
      if (k.near && j >= 3 && j < m - 1) for (let c = 0; c < (j >= 6 ? 2 : 1); c++) {
        const dir: Vec3 = [ox * side * 0.5 + r.range(-0.8, 0.8), 0.6 + r.range(-0.5, 0.5), oz * side * 0.5 + r.range(-0.8, 0.8)];
        const o: Vec3 = [p[0] - q[0] * 0.04 - oz * r.range(-0.2, 0.2), p[1] - q[1] * 0.04 + r.range(-0.08, 0.08), p[2] - q[2] * 0.04 + ox * r.range(-0.2, 0.2)];
        // the far side of the crown and distant beds take fewer
        const keep = lean ? (i + j + c) % 2 === 0 : j >= 5 || (i + j) % 2 === 0;
        tufts.sprig(o, dir, r.range(0.14, 0.22), nrm([q[0] + r.range(-0.4, 0.4), q[1] + 0.3, q[2] + r.range(-0.4, 0.4)]), r, keep);
      }
    }
  }
  // winding from the first crown quad
  const c0 = Math.floor(m / 2), g = crs(sub(pos[c0 + 1], pos[c0]), sub(pos[m + c0], pos[c0])), flip = g[1] < 0;
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) {
    const a = i * m + j, b = a + 1, c = a + m + 1, d = a + m;
    idx.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  }
  // end caps
  for (const i of [0, n]) {
    const o = i * m, nb = (i ? i - 1 : 1) * m, out = nrm(sub(pos[o], pos[nb]));
    const base = pos.length;
    for (let j = 0; j < m; j++) { pos.push(pos[o + j]); nn.push(nrm([out[0], 0.4, out[2]])); uv.push([prof[j][0] * width, prof[j][1] * h]); }
    const gg = crs(sub(pos[base + 1], pos[base]), sub(pos[base + 2], pos[base])), fl = gg[0] * out[0] + gg[2] * out[2] < 0;
    for (let j = 1; j + 1 < m; j++) idx.push(...(fl ? [base, base + j + 1, base + j] : [base, base + j, base + j + 1]));
  }
  k.use(BODY[kind]).m.raw(pos, nn, uv, idx);
  tufts.flush(k, BODY[kind]);
}

const turned = (p: Vec2, a: number): HeroFrame => ({ o: p, t: [Math.cos(a), Math.sin(a)], n: [-Math.sin(a), Math.cos(a)], len: 1 });

const ARCH: [number, number][] = [[0.3, 1], [0.65, 0.8]], KITE: [number, number][] = [[0.42, 1.2]];

/** Cordyline: a few canes crowned with strap leaves. `lean` plants stand in distant beds. */
function tiBody(k: Kit, v: number, lean: boolean) {
  const r = new Rng(700 + v * 31), top = new Leaves(), low = new Leaves();
  const canes = 4;
  for (let c = 0; c < canes; c++) {
    const a = (c / canes) * 6.28 + r.range(0, 1), o = r.range(0.1, 0.3), h = r.range(0.95, 1.45);
    const x = Math.cos(a) * o, z = Math.sin(a) * o;
    if (!lean) k.use(CANE).rod([x * 0.5, 0, z * 0.5], [x, h, z], 0.022, 3);
    for (let i = 0; i < 16; i++) {
      const t = i / 15, az = i * 2.4 + c, y = h - 0.75 + t * 0.8;
      const hi = t > 0.6, len = r.range(0.42, 0.58), uv: Vec2 | null = hi ? null : [r.range(0, 0.55), r.range(0, 0.28)];
      // the lowest leaves sit inside the hedge
      if (i < 3 || (lean && i < 9 && i % 2)) continue;
      (hi ? top : low).strap([x, y, z], az, len, 0.55 + t * 0.5, 0.75 - t * 0.55, lean ? 0.07 : 0.065, uv, lean || i < 7 ? KITE : ARCH);
    }
  }
  top.flush(k, LEAF); low.flush(k, TI);
}

export function ti(k: Kit, p: Vec2, h: number, r: Rng, sc = 1, lean = false) {
  const v = r.int(0, 3), s = sc * r.range(0.85, 1.15);
  k.inst(`ti${v}${lean ? 'l' : ''}`, turned(p, r.range(0, 6.28)), 0, h, 0, (q) => tiBody(q, v, lean), { scale: [s, s, s] });
}
