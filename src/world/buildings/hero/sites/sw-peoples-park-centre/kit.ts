// Modelling helpers for People's Park Centre. Heights are metres above ground.
import type { Vec2, Vec3 } from '../../../core/types';
import { at, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

const NIGHT = 0.8;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) {
    const o = { ...s };
    if (o.glow && !o.indoor) o.glow = +(o.glow * NIGHT).toFixed(3);
    this.m.use(o); return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: +(w.lit * NIGHT).toFixed(3) }); }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(r, this.g + h, down, []); }
  /** Flat horizontal rectangle in a frame. */
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.m.quad(D, C, B, A); else this.m.quad(A, B, C, D);
  }
  /** Vertical panel perpendicular to the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    const a = this.p(f, s, h0, d0), b = this.p(f, s, h0, d1), c = this.p(f, s, h1, d1), d = this.p(f, s, h1, d0);
    const n = crs(sub(b, a), sub(d, a));
    if ((n[0] * f.t[0] + n[2] * f.t[1]) * dir < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  /** Quad with explicit UVs. */
  uvq(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv: Vec2[]) {
    const n = nrm(crs(sub(b, a), sub(d, a)));
    this.m.raw([a, b, c, d], [n, n, n, n], uv, [1, 2, 3, 1, 3, 0]);
  }
}
