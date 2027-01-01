// Modelling helpers for Murray Terrace. Heights are metres above ground.
import { hashStr, Rng, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroModule, HeroPlaceOpts, HeroSurface, HeroWindow } from '../../api';
import { calm, NIGHT } from './look';

export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });

export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: Pick<HeroCtx, 'm' | 'lod' | 'b'>, g?: number, seed = 1929) { this.m = c.m; this.lod = c.lod; this.g = g ?? c.b[0]?.groundY ?? 4.2; this.rng = new Rng(seed); }
  /** Reusable piece authored in LOCAL space with heights from 0. */
  mod(key: string, build: (q: Kit) => void): HeroModule { return this.m.module(key, (m) => build(new Kit({ m, lod: 0, b: [] }, 0, hashStr(key)))); }
  /** Place a module at (s, h, d), turned by `rot` radians. */
  place(mod: HeroModule, f: HeroFrame, s: number, h: number, d: number, rot = 0, sc = 1) {
    const [x, , z] = this.p(f, s, 0, d), c = Math.cos(rot), n = Math.sin(rot);
    const tx = f.t[0], tz = f.t[1], t: Vec2 = [tx * c - tz * n, tx * n + tz * c];
    this.m.place(mod, { o: [x, z], t, n: [-t[1], t[0]], len: 1 }, 0, this.g + h, 0, sc === 1 ? {} : { scale: [sc, sc, sc] });
  }
  /** Place a facade module with its own overrides. */
  put(mod: HeroModule, f: HeroFrame, s: number, h: number, d: number, o: HeroPlaceOpts = {}) { this.m.place(mod, f, s, this.g + h, d, o); }
  /** Smooth two-sided surface over a grid of points. */
  grid(P: Vec3[][], toward: Vec3, both = true) {
    const R = P.length, C = P[0].length, pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    let v = 0;
    for (let i = 0; i < R; i++) {
      let u = 0; if (i) v += Math.hypot(...sub(P[i][0], P[i - 1][0]));
      for (let j = 0; j < C; j++) {
        if (j) u += Math.hypot(...sub(P[i][j], P[i][j - 1]));
        const a = sub(P[i][Math.min(j + 1, C - 1)], P[i][Math.max(j - 1, 0)]), b = sub(P[Math.min(i + 1, R - 1)][j], P[Math.max(i - 1, 0)][j]);
        pos.push(P[i][j]); nn.push(nrm(crs(a, b))); uv.push([u, v]);
      }
    }
    const n0 = nn[C + 1] ?? nn[0], flip = n0[0] * toward[0] + n0[1] * toward[1] + n0[2] * toward[2] < 0;
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) { const a = i * C + j, b = a + C; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    const rev: number[] = []; for (let i = 0; i < idx.length; i += 3) rev.push(idx[i], idx[i + 2], idx[i + 1]);
    const inv = nn.map((q): Vec3 => [-q[0], -q[1], -q[2]]);
    if (flip) this.m.raw(pos, inv, uv, rev); else this.m.raw(pos, nn, uv, idx);
    if (both) { if (flip) this.m.raw(pos, nn, uv, idx); else this.m.raw(pos, inv, uv, rev); }
  }
  /** Smooth lathe from [r, h] pairs, bottom to top. */
  turn(x: number, z: number, prof: [number, number][], seg = 12, y0 = 0) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], N = prof.length;
    for (let i = 0; i < N; i++) {
      const a = prof[Math.max(i - 1, 0)], b = prof[Math.min(i + 1, N - 1)], [r, h] = prof[i];
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = -Math.sin(an), dr = b[0] - a[0], dh = b[1] - a[1];
        pos.push([x + c * r, this.g + y0 + h, z + s * r]); nn.push(nrm([c * dh, -dr, s * dh])); uv.push([an * r, h]);
        if (i < N - 1 && k < seg) { const q = i * (seg + 1) + k, w = q + seg + 1; idx.push(q, q + 1, w + 1, q, w + 1, w); }
      }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) {
    const o = { ...s };
    if (o.tint) o.tint = calm(o.tint);
    if (o.glow) o.glow = +(o.glow * NIGHT.glow).toFixed(3);
    this.m.use(o); return this;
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
  /** Extruded convex facade-plane polygon. */
  slab(f: HeroFrame, pts: [number, number][], d0: number, d1: number) {
    this.shape(f, pts, d1);
    if (this.far) return;
    let cs = 0, ch = 0; for (const q of pts) { cs += q[0] / pts.length; ch += q[1] / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ms = (a[0] + b[0]) / 2 - cs, mh = (a[1] + b[1]) / 2 - ch;
      this.quadT(this.p(f, a[0], a[1], d0), this.p(f, b[0], b[1], d0), this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    }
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
      this.quad(this.p(f, s0 - e0 * da, ha, da), this.p(f, s1 + e1 * da, ha, da), this.p(f, s1 + e1 * db, hb, db), this.p(f, s0 - e0 * db, hb, db));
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
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[] = [], step = 0) {
    const R = (a: number, b: number, c: number, e: number) => { if (step && this.near && Math.max(c - a, e - b) > step * 1.5) this.fine(f, a, b, c, e, d, step); else this.rect(f, a, b, c, e, d); };
    const hs = holes.filter((o) => o[2] > s0 && o[0] < s1 && o[3] > h0 && o[1] < h1);
    if (!hs.length) { R(s0, h0, s1, h1); return; }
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
      for (const q of open) R(q.a, q.y, q.b, ys[i]);
      open = next;
    }
    for (const q of open) R(q.a, q.y, q.b, h1);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: +(w.lit * NIGHT.lit).toFixed(3) }); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Lathe from [r, h] pairs. */
  lathe(x: number, z: number, prof: [number, number][], seg = 12) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [ra, ha] = prof[i], [rb, hb] = prof[i + 1];
      if (hb - ha > 1e-4) this.cyl(x, z, Math.max(ra, 0.002), ha, hb, seg, rb, i + 2 === prof.length);
      else if (rb > ra) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * rb, z + Math.sin((k / seg) * 6.2832) * rb] as Vec2), this.g + ha, true);
      else if (ra > rb) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * ra, z + Math.sin((k / seg) * 6.2832) * ra] as Vec2), this.g + ha);
    }
  }
  /** Smooth ellipsoid, optionally lumpy. */
  blob(c: Vec3, rx: number, ry: number, rz: number, seg = 8, lump = 0, rot = 0) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], rows = Math.max(3, seg >> 1), cs = Math.cos(rot), sn = Math.sin(rot);
    const jit = Array.from({ length: (rows + 1) * seg }, () => 1 + (this.rng.next() - 0.5) * lump);
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
      const th = (i / rows) * Math.PI, ph = (k / seg) * Math.PI * 2, j = i === 0 || i === rows ? 1 : jit[i * seg + (k % seg)];
      const x = Math.sin(th) * Math.cos(ph), y = -Math.cos(th), z = -Math.sin(th) * Math.sin(ph);
      const ex = x * rx * j, ez = z * rz * j, n = nrm([x / rx, y / ry, z / rz]);
      pos.push([c[0] + ex * cs - ez * sn, c[1] + y * ry * j, c[2] + ex * sn + ez * cs]); nn.push([n[0] * cs - n[2] * sn, n[1], n[0] * sn + n[2] * cs]); uv.push([(k / seg) * 6.28 * rx, (i / rows) * 3.14 * ry]);
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    this.m.raw(pos, nn, uv, idx);
  }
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
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans', vertical = false) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color: calm(color), glow: +(glow * NIGHT.sign).toFixed(3), font, weight: 700, ...(vertical ? { vertical } : {}) });
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    // LOD1 and LOD2 reuse the LOD0 lights.
    if (!this.near) return;
    this.m.light({ pos, color: calm(color, 0.1), intensity: intensity * NIGHT.light, range, ...(live ? {} : { spill: false }), ...(dir ? { dir: nrm(dir), cone } : {}), ...(live ? { live } : {}) });
  }
  /** Fixture outside an entrance that throws a pool onto the street. */
  spill(pos: Vec3, color: Hex, intensity = 1.4, range = 9, dir: Vec3 = [0, -1, 0], cone = 1.0) {
    if (this.near) this.m.light({ pos, color: calm(color, 0.1), intensity, range, dir: nrm(dir), cone });
  }
  /** Subdivided quad, so that small pools of baked light survive. Corners as in `quad`. */
  mesh(a: Vec3, b: Vec3, c: Vec3, d: Vec3, step = 0.7, uv0: Vec2 = [0, 0]) {
    const U = sub(b, a), V = sub(d, a), w = Math.hypot(...U), h = Math.hypot(...V);
    const nu = Math.max(1, Math.round(w / step)), nv = Math.max(1, Math.round(h / step)), n = nrm(crs(U, V));
    const pos: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv;
      pos.push([0, 1, 2].map((q) => (a[q] * (1 - s) + b[q] * s) * (1 - t) + (d[q] * (1 - s) + c[q] * s) * t) as Vec3); uv.push([uv0[0] + s * w, uv0[1] + t * h]);
      if (i < nu && j < nv) { const o = j * (nu + 1) + i; idx.push(o, o + 1, o + nu + 2, o, o + nu + 2, o + nu + 1); }
    }
    this.m.raw(pos, pos.map(() => n), uv, idx);
  }
  /** Subdivided rectangle in a frame. */
  fine(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, step = 0.7) { this.mesh(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), step, [s0, this.g + h0]); }
  /** Subdivided horizontal rectangle. */
  fineFloor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false, step = 0.9) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.mesh(D, C, B, A, step); else this.mesh(A, B, C, D, step);
  }
  /** Subdivided panel perpendicular to the frame. */
  fineSide(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number, step = 0.8) {
    const [p, q] = dir > 0 ? [d1, d0] : [d0, d1];
    this.mesh(this.p(f, s, h0, p), this.p(f, s, h0, q), this.p(f, s, h1, q), this.p(f, s, h1, p), step);
  }

  /** Concave polygon in the facade plane, optionally with holes. */
  fill(f: HeroFrame, pts: [number, number][], d: number, holes: [number, number][][] = [], back = false) {
    const t = triangulate(pts, holes);
    if (!t.idx.length) return;
    // triangulate winds for (x, z) seen from +y, which is clockwise in (s, h) seen from the front.
    const idx: number[] = [];
    for (let i = 0; i < t.idx.length; i += 3) idx.push(t.idx[i], t.idx[i + (back ? 1 : 2)], t.idx[i + (back ? 2 : 1)]);
    const k = back ? -1 : 1, n: Vec3 = [-f.t[1] * k, 0, f.t[0] * k];
    this.m.raw(t.pts.map((q) => this.p(f, q[0], q[1], d)), t.pts.map(() => n), t.pts.map((q) => [q[0], q[1]] as Vec2), idx);
  }
  /** Flat horizontal rectangle in a frame. */
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.quad(D, C, B, A); else this.quad(A, B, C, D);
  }
  /** Vertical panel perpendicular to the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    this.quadT(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0), [f.t[0] * dir, 0, f.t[1] * dir]);
  }
  post(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 8, r1 = r, top = true) { const [x, , z] = this.p(f, s, 0, d); this.cyl(x, z, r, h0, h1, seg, r1, top); }
  stick(f: HeroFrame, a: [number, number, number], b: [number, number, number], r: number, seg = 5) { this.rod(this.p(f, ...a), this.p(f, ...b), r, seg); }
  /** Double-sided quad in frame coordinates. */
  sheet(f: HeroFrame, a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], toward: Vec3 = [0, 1, 0]) {
    const A = this.p(f, ...a), B = this.p(f, ...b), C = this.p(f, ...c), D = this.p(f, ...d);
    this.quadT(A, B, C, D, toward);
    if (this.far) return;
    const back: Vec3 = [-toward[0], -toward[1], -toward[2]];
    if (this.near) { this.quadT(A, B, C, D, back); return; }
    // Separate the two sides at LOD1 so the shadow proxy sinks each one inward.
    const n = nrm(back), o = (q: Vec3): Vec3 => [q[0] + n[0] * 0.04, q[1] + n[1] * 0.04, q[2] + n[2] * 0.04];
    this.quadT(o(A), o(B), o(C), o(D), back);
  }
}
