// Modelling helpers for 71 Robinson Road. Heights are metres above ground.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { NIGHT } from './look';

export const OUT = SIDES.outer;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: Pick<HeroCtx, 'm' | 'lod' | 'b'>, g?: number, seed = 2026) { this.m = c.m; this.lod = c.lod; this.g = g ?? c.b[0]?.groundY ?? 4; this.rng = new Rng(seed); }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) {
    const o = { ...s };
    if (o.glow) o.glow = +(o.glow * NIGHT.glow).toFixed(3);
    this.m.use(o); return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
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
    this.m.quad(this.p(f, ...q[0], d1), this.p(f, ...q[1], d1), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1));
    if (d1 - d0 > 1e-3 && this.near) {
      const t: Vec3 = [f.t[0] * ns, nh, f.t[1] * ns];
      this.quadT(this.p(f, ...q[0], d0), this.p(f, ...q[1], d0), this.p(f, ...q[1], d1), this.p(f, ...q[0], d1), [-t[0], -t[1], -t[2]]);
      this.quadT(this.p(f, ...q[3], d0), this.p(f, ...q[2], d0), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1), t);
    }
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: +(w.lit * NIGHT.lit).toFixed(3) }); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans', stretch = 1) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color: color, glow: +(glow * NIGHT.sign).toFixed(3), font, weight: 700, ...(stretch !== 1 ? { stretch } : {}) });
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    // LOD1 and LOD2 reuse the LOD0 lights.
    if (!this.near) return;
    this.m.light({ pos, color: color, intensity: intensity * NIGHT.light, range, ...(live ? {} : { spill: false }), ...(dir ? { dir: nrm(dir), cone } : {}), ...(live ? { live } : {}) });
  }
  /** Flat horizontal rectangle in a frame. */
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.m.quad(D, C, B, A); else this.m.quad(A, B, C, D);
  }
  /** Vertical panel perpendicular to the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    this.quadT(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0), [f.t[0] * dir, 0, f.t[1] * dir]);
  }
  /** Lumpy ellipsoid. */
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
}
