// Modelling helpers. Heights passed here are metres above ground.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import '../../sculpt/api';
import '../../reflections';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

/** Facade frame between two world points, left to right seen from outside. */
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(a, b);
/** World plan point at (s, d) of a frame. */
export const Q = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const N3 = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const T3 = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });

export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Mean glow mask of each tile below and above a split height, for LOD2, which drops masks. */
const MASK: Record<string, [number, number]> = { gable: [0.69, 0.26], side: [0.72, 0.31], front: [0.57, 0.57], arch: [0.45, 0.45], signs: [0.53, 0.53] };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: Pick<HeroCtx, 'm' | 'lod'> & { b?: HeroCtx['b'] }, g?: number) { this.m = c.m; this.lod = c.lod; this.g = g ?? c.b?.[0]?.groundY ?? 5; }
  /** Quad in the facade plane cut from a 'uv' tile. */
  mrect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, map: Hole) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.mapped(f, [[s0, h0], [s1, h0], [s1, h1], [s0, h1]], d, map);
  }
  /** Quad showing the part [u0, v0, u1, v1] of a 'uv' tile, v upward. */
  cell(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, [u0, v0, u1, v1]: Hole) {
    const w = (s1 - s0) / (u1 - u0), h = (h1 - h0) / (v1 - v0), x = s0 - u0 * w, y = h0 - v0 * h;
    this.mrect(f, s0, h0, s1, h1, d, [x, y, x + w, y + h]);
  }
  /** Any quad (bottom-left, bottom-right, top-right, top-left) with its own UVs. */
  uvq(a: Vec3, b: Vec3, c: Vec3, d: Vec3, [u0, v0, u1, v1]: Hole) {
    const n = nrm(crs(sub(b, a), sub(d, a)));
    this.m.raw([a, b, c, d], [n, n, n, n], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 2, 0, 0, 2, 3]);
  }
  /** Extrude an open convex [d, h] profile across s0..s1. The closing edge is left out. */
  extrude(f: HeroFrame, s0: number, s1: number, prof: [number, number][], caps = true) {
    let cd = 0, ch = 0; for (const q of prof) { cd += q[0] / prof.length; ch += q[1] / prof.length; }
    for (let i = 0; i + 1 < prof.length; i++) {
      const [da, ha] = prof[i], [db, hb] = prof[i + 1], od = (da + db) / 2 - cd;
      this.quadT(this.p(f, s0, ha, da), this.p(f, s1, ha, da), this.p(f, s1, hb, db), this.p(f, s0, hb, db), [f.n[0] * od, (ha + hb) / 2 - ch, f.n[1] * od]);
    }
    if (caps) for (const [s, k] of [[s0, -1], [s1, 1]] as const) this.polyT(prof.map(([d, h]) => this.p(f, s, h, d)), T3(f, k));
  }
  /** Soft contact shadow on a floor. */
  contact(f: HeroFrame, s: number, d: number, h: number, rs: number, rd: number, k = 0.6) {
    if (!this.near) return;
    this.use({ mat: 'glass-clear', contact: [k, 0.4] });
    this.quad(this.p(f, s - rs, h + 0.012, d + rd), this.p(f, s + rs, h + 0.012, d + rd), this.p(f, s + rs, h + 0.012, d - rd), this.p(f, s - rs, h + 0.012, d - rd));
  }
  /** Vertical side face of an opening at s, facing +t (dir 1) or -t. */
  jamb(f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
    this.quadT(this.p(f, s, h0, d1), this.p(f, s, h0, d0), this.p(f, s, h1, d0), this.p(f, s, h1, d1), T3(f, dir));
  }
  /** Horizontal face in a frame. */
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface, upper = false) {
    if (!this.far || !s.glow) { this.m.use(s); return this; }
    // LOD2 has neither glow masks nor washes, so it takes their mean.
    const q = typeof s.sculpt === 'string' ? MASK[s.sculpt] : undefined;
    this.m.use({ ...s, glow: +(s.glow * (q ? q[upper ? 1 : 0] : s.wash ? 0.5 : 1)).toFixed(4), wash: undefined, sculpt: undefined });
    return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.quad(a, b, c, d); }
  /** Quad facing `toward`. */
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    const n = crs(sub(b, a), sub(d, a));
    if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  polyT(pts: Vec3[], toward: Vec3) {
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    this.m.poly(n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? pts.slice().reverse() : pts);
  }
  /** Convex polygon in the facade plane. */
  shape(f: HeroFrame, pts: [number, number][], d: number) { this.polyT(pts.map(([s, h]) => this.p(f, s, h, d)), [f.n[0], 0, f.n[1]]); }
  /** Convex facade-plane polygon cut from a 'uv' tile stretched over [s0, h0, s1, h1]. */
  mapped(f: HeroFrame, pts: [number, number][], d: number, [s0, h0, s1, h1]: Hole) {
    const q = pts.slice(); let a = 0;
    for (let i = 0; i < q.length; i++) { const A = q[i], B = q[(i + 1) % q.length]; a += A[0] * B[1] - B[0] * A[1]; }
    if (Math.abs(a) < 1e-5) return;
    if (a < 0) q.reverse();
    const idx: number[] = []; for (let i = 1; i + 1 < q.length; i++) idx.push(0, i, i + 1);
    // a lone quad would be stretched over the whole tile
    if (idx.length === 6) idx.push(idx.shift()!);
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    this.m.raw(q.map(([s, h]) => this.p(f, s, h, d)), q.map(() => n), q.map(([s, h]) => [(s - s0) / (s1 - s0), (h - h0) / (h1 - h0)] as Vec2), idx);
  }
  /** Box with a chamfered top and bottom front edge. */
  ledge(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.03) {
    if (!this.near) { this.box(f, s0, h0, d0, s1, h1, d1, OUTB); return; }
    const P = (s: number, h: number, d: number) => this.p(f, s, h, d), q: [number, number][] = [[d0, h0], [d1 - b, h0], [d1, h0 + b], [d1, h1 - b], [d1 - b, h1], [d0, h1]];
    for (let i = 0; i + 1 < q.length; i++) this.quad(P(s0, q[i][1], q[i][0]), P(s1, q[i][1], q[i][0]), P(s1, q[i + 1][1], q[i + 1][0]), P(s0, q[i + 1][1], q[i + 1][0]));
    this.polyT(q.map(([d, h]) => P(s0, h, d)), [-f.t[0], 0, -f.t[1]]); this.polyT(q.map(([d, h]) => P(s1, h, d)), [f.t[0], 0, f.t[1]]);
  }
  /** Straight bar in the facade plane. */
  bar(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, w: number, d0: number, d1: number) {
    if (Math.abs(s0 - s1) < 1e-4) { this.box(f, s0 - w / 2, Math.min(h0, h1), d0, s0 + w / 2, Math.max(h0, h1), d1, 13); return; }
    if (Math.abs(h0 - h1) < 1e-4) { this.box(f, Math.min(s0, s1), h0 - w / 2, d0, Math.max(s0, s1), h0 + w / 2, d1, 49); return; }
    const l = Math.hypot(s1 - s0, h1 - h0), ns = (-(h1 - h0) / l) * w / 2, nh = ((s1 - s0) / l) * w / 2;
    const q: [number, number][] = [[s0 - ns, h0 - nh], [s1 - ns, h1 - nh], [s1 + ns, h1 + nh], [s0 + ns, h0 + nh]];
    this.quad(this.p(f, ...q[0], d1), this.p(f, ...q[1], d1), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1));
    if (d1 - d0 > 1e-3 && this.near) {
      const t: Vec3 = [f.t[0] * ns, nh, f.t[1] * ns];
      this.quadT(this.p(f, ...q[0], d0), this.p(f, ...q[1], d0), this.p(f, ...q[1], d1), this.p(f, ...q[0], d1), [-t[0], -t[1], -t[2]]);
      this.quadT(this.p(f, ...q[3], d0), this.p(f, ...q[2], d0), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1), t);
    }
  }
  /** Box with chamfered vertical front edges. */
  bevel(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.08, sides: number = OUT) {
    if (!this.near || d1 - d0 < b * 1.5) { this.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
    this.box(f, s0, h0, d0, s1, h1, d1 - b, 12);
    this.rect(f, s0 + b, h0, s1 - b, h1, d1);
    this.quad(this.p(f, s0, h0, d1 - b), this.p(f, s0 + b, h0, d1), this.p(f, s0 + b, h1, d1), this.p(f, s0, h1, d1 - b));
    this.quad(this.p(f, s1 - b, h0, d1), this.p(f, s1, h0, d1 - b), this.p(f, s1, h1, d1 - b), this.p(f, s1 - b, h1, d1));
    const r = (h: number) => [this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1 - b), this.p(f, s1 - b, h, d1), this.p(f, s0 + b, h, d1), this.p(f, s0, h, d1 - b)];
    if (sides & 16) this.polyT(r(h1), [0, 1, 0]);
    if (sides & 32) this.polyT(r(h0), [0, -1, 0]);
  }
  /** Swept moulding along a frame. Profile is [d, h] from bottom to top. Ends extend by `e`. */
  mould(f: HeroFrame, s0: number, s1: number, prof: [number, number][], e0 = 0, e1 = 0) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [da, ha] = prof[i], [db, hb] = prof[i + 1];
      if (Math.abs(da - db) + Math.abs(ha - hb) < 1e-4) continue;
      const i0 = this.m.nrm.length;
      this.quad(this.p(f, s0 - e0 * da, ha, da), this.p(f, s1 + e1 * da, ha, da), this.p(f, s1 + e1 * db, hb, db), this.p(f, s0 - e0 * db, hb, db));
      // thin chamfers shade closer to the wall so they don't break into dashes at a distance
      if (Math.hypot(db - da, hb - ha) < 0.2 && da + db > 0.001) for (let k = i0; k < this.m.nrm.length; k += 3) {
        const N = this.m.nrm, q = nrm([N[k] * 0.4 + f.n[0], N[k + 1] * 0.4, N[k + 2] * 0.4 + f.n[1]]);
        N[k] = q[0]; N[k + 1] = q[1]; N[k + 2] = q[2];
      }
    }
    if (this.near) for (const [s, e, k] of [[s0, e0, -1], [s1, e1, 1]] as const) {
      if (e !== 0) continue;
      for (let i = 0; i + 1 < prof.length; i++) {
        const [da, ha] = prof[i], [db, hb] = prof[i + 1], back = Math.min(0, prof[0][0], prof[prof.length - 1][0]);
        if (Math.abs(hb - ha) < 1e-4) continue;
        this.quadT(this.p(f, s, ha, back), this.p(f, s, ha, da), this.p(f, s, hb, db), this.p(f, s, hb, back), [f.t[0] * k, 0, f.t[1] * k]);
      }
    }
  }
  /** Wall with rectangular openings left empty. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[] = []) {
    const hs = holes.filter((o) => o[2] > s0 && o[0] < s1 && o[3] > h0 && o[1] < h1);
    if (!hs.length) { this.rect(f, s0, h0, s1, h1, d); return; }
    const ys = [...new Set([h0, h1, ...hs.flatMap((o) => [o[1], o[3]])].filter((y) => y >= h0 && y <= h1).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
    let open: { a: number; b: number; y: number }[] = [];
    for (let i = 0; i + 1 < ys.length; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2, cut = hs.filter((o) => o[1] < mid && o[3] > mid).sort((a, b) => a[0] - b[0]);
      const spans: [number, number][] = []; let x = s0;
      for (const o of cut) { if (o[0] > x + 1e-3) spans.push([x, o[0]]); x = Math.max(x, o[2]); }
      if (s1 > x + 1e-3) spans.push([x, s1]);
      const next: typeof open = [];
      for (const [a, b] of spans) {
        const j = open.findIndex((q) => Math.abs(q.a - a) < 1e-3 && Math.abs(q.b - b) < 1e-3);
        if (j >= 0) next.push(open.splice(j, 1)[0]); else next.push({ a, b, y: ys[i] });
      }
      for (const q of open) this.rect(f, q.a, q.y, q.b, ys[i], d);
      open = next;
    }
    for (const q of open) this.rect(f, q.a, q.y, q.b, h1, d);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Round rod between two points. */
  rod(a: Vec3, b: Vec3, r: number, seg = 6) {
    const t = nrm(sub(b, a)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], len = Math.hypot(...sub(b, a));
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      pos.push([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], [b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r]); nn.push(n, n); uv.push([an * r, 0], [an * r, len]);
      if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    if (this.far) return;
    this.m.light({ pos, color, intensity, range, ...(dir ? { dir: nrm(dir), cone } : {}), ...(live && this.near ? { live } : { spill: false }) });
  }
  /** Fixture outside an entrance whose light spills onto the street. */
  spill(pos: Vec3, color: Hex, intensity = 1.4, range = 12) {
    if (this.near) this.m.light({ pos, color, intensity, range });
  }
}

/** Wall under a top profile [[s, h], ...] rising in s, from h0 up. With `map` it is cut from a 'uv' tile. */
export function profileWall(k: Kit, f: HeroFrame, top: [number, number][], h0: number, d: number, map?: Hole) {
  for (let i = 0; i + 1 < top.length; i++) {
    const [a, ha] = top[i], [b, hb] = top[i + 1];
    if (b - a < 1e-3) continue;
    const q: [number, number][] = [[a, h0], [b, h0], [b, hb], [a, ha]];
    if (map) k.mapped(f, q, d, map); else k.shape(f, q, d);
  }
}
/** Wall with openings cut from a 'uv' tile. */
export function mappedWall(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[], map: Hole) {
  const xs = [...new Set([s0, s1, ...holes.flatMap((o) => [o[0], o[2]])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], c = (a + b) / 2;
    let y = h0;
    for (const o of holes.filter((o) => o[0] < c && o[2] > c).sort((p, q) => p[1] - q[1])) { k.mrect(f, a, y, b, o[1], d, map); y = o[3]; }
    k.mrect(f, a, y, b, h1, d, map);
  }
}
/** Planar roof slope across a frame from eave (d0, h0) up to (d1, h1). */
export function slope(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, h0: number, d1: number, h1: number) {
  k.quadT(k.p(f, s0, h0, d0), k.p(f, s1, h0, d0), k.p(f, s1, h1, d1), k.p(f, s0, h1, d1), [0, 1, 0]);
}
/** Smooth ellipsoid in a frame. */
export function blob(k: Kit, f: HeroFrame, s: number, h: number, d: number, rs: number, rh: number, rd: number, n = 10, m = 6) {
  const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, b = (j / m - 0.5) * Math.PI, x = Math.cos(b) * Math.cos(a), y = Math.sin(b), z = Math.cos(b) * Math.sin(a);
    pos.push(k.p(f, s + x * rs, h + y * rh, d + z * rd));
    nn.push(nrm([f.t[0] * x / rs + f.n[0] * z / rd, y / rh, f.t[1] * x / rs + f.n[1] * z / rd])); uv.push([a * rs, b * rh]);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const q = j * (n + 1) + i, r = q + n + 1;
    for (const t of [[q, r, r + 1], [q, r + 1, q + 1]]) {
      const g = crs(sub(pos[t[1]], pos[t[0]]), sub(pos[t[2]], pos[t[0]])), o = nn[t[0]];
      idx.push(...(g[0] * o[0] + g[1] * o[1] + g[2] * o[2] >= 0 ? t : [t[0], t[2], t[1]]));
    }
  }
  k.m.raw(pos, nn, uv, idx);
}
