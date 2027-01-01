// Modelling helpers for the Pan Pacific cluster. Heights passed to Kit are metres above ground.
import { HeroMesh, SIDES, at, frameOn } from '../../../buildings/hero/api';
import type { HeroFrame, HeroMat, HeroSign, HeroSurface, HeroWindow } from '../../../buildings/hero/api';
import { orient } from '../../../buildings/core/geom';
import type { Hex, Vec2, Vec3 } from '../../../buildings/core/types';

/** Night irradiance falling on a surface point. `h` is metres above ground. */
export type Wash = (x: number, h: number, z: number, nx: number, ny: number, nz: number) => Vec3;
export interface Surf extends HeroSurface {
  flood?: Wash;
  /** Longest edge before a face is split to carry the wash. */
  split?: number;
}

export interface Win extends HeroWindow {
  /** Night light colour, in place of `kelvin`. */
  light?: Hex;
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<Surf> = {}): Surf => ({ mat, tint, wear: 0.12, ...o });
export const hash = (a: number, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
/** Picks exactly `share` of the rooms [column, floor] to light, gathered into short runs `gx` wide and `gy` tall.
 *  Each room has `sub` windows that tend to switch together; `skip` keeps a window dark. Returns a test on window column and floor. */
export function occupancy(rooms: Vec2[], share: number, seed: number, gx = 1, gy = 2, sub = 1, gather = 0.4, skip?: (c: number, f: number) => boolean) {
  const all: [number, number][] = [];
  for (const [c, f] of rooms) {
    const g = Math.floor((f + Math.floor(hash(c, seed, 1) * gy)) / gy), q = Math.floor((c + Math.floor(hash(f, seed, 5) * gx)) / gx);
    const s = gather * hash(q, g, seed + 2.2) + (1 - gather) * hash(c, f, seed + 3.3);
    for (let k = 0; k < sub; k++) { const a = c * sub + k; all.push([s + (sub > 1 ? 0.45 : 0.2) * hash(a, f, seed + 4.4) - (skip?.(a, f) ? 9 : 0), a * 1000 + f]); }
  }
  all.sort((a, b) => b[0] - a[0]);
  const on = new Set(all.slice(0, Math.round(share * all.length)).map((r) => r[1]));
  return (c: number, f: number) => on.has(c * 1000 + f);
}
export const lin = (h: Hex): Vec3 => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as Vec3;
export const mix3 = (a: Vec3, ka: number, b: Vec3 = [0, 0, 0], kb = 0): Vec3 => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];

/** A plan frame: u along `dir`, v a quarter turn clockwise seen from above. */
export class Plan {
  readonly u: Vec2; readonly v: Vec2;
  constructor(readonly o: Vec2, dir: Vec2) {
    const l = Math.hypot(dir[0], dir[1]); this.u = [dir[0] / l, dir[1] / l]; this.v = [-this.u[1], this.u[0]];
  }
  p(u: number, v: number): Vec2 { return [this.o[0] + this.u[0] * u + this.v[0] * v, this.o[1] + this.u[1] * u + this.v[1] * v]; }
  q(x: number, z: number): Vec2 { const dx = x - this.o[0], dz = z - this.o[1]; return [dx * this.u[0] + dz * this.u[1], dx * this.v[0] + dz * this.v[1]]; }
  ring(pts: Vec2[]): Vec2[] { return orient(pts.map(([u, v]) => this.p(u, v))); }
  box(u0: number, v0: number, u1: number, v1: number): Vec2[] { return this.ring([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
  /** Facade frame from a to b, left to right seen from outside. */
  f(a: Vec2, b: Vec2): HeroFrame { return frameOn(this.p(...a), this.p(...b)); }
}

export const edges = (r: Vec2[]): HeroFrame[] => { const o = orient(r); return o.map((a, i) => frameOn(a, o[(i + 1) % o.length])); };

export class Kit {
  readonly m = new HeroMesh();
  private ids = new Map<Wash, number>();
  private cur: Surf = S('concrete', '#888888');
  constructor(readonly lod: 0 | 1 | 2, readonly g = 4) {}
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: Surf) {
    this.cur = s;
    const { flood, split: _split, ...plain } = s;
    if (flood) {
      let id = this.ids.get(flood); if (id === undefined) this.ids.set(flood, (id = this.ids.size));
      this.m.use({ ...plain, flood, floodId: id } as Surf);
    } else this.m.use(plain);
    return this;
  }
  P(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
    if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
    const st = this.cur.split;
    if (st) {
      const k = this.lod === 2 ? st * 2.5 : this.lod === 1 ? st * 1.4 : st;
      const nu = Math.max(1, Math.round((s1 - s0) / k)), nv = Math.max(1, Math.round((h1 - h0) / k));
      if (nu * nv > 1) { this.grid(f, s0, h0, s1, h1, d, nu, nv); return; }
    }
    this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d);
  }
  private grid(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, nu: number, nv: number) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = s0 + ((s1 - s0) * i) / nu, h = h0 + ((h1 - h0) * j) / nv;
      pos.push(this.P(f, s, h, d)); nrm.push([f.n[0], 0, f.n[1]]); uv.push([s, h]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
    this.m.raw(pos, nrm, uv, idx);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
    this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.quad(this.up(a), this.up(b), this.up(c), this.up(d)); }
  private up(p: Vec3): Vec3 { return [p[0], p[1] + this.g, p[2]]; }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(orient(r), this.g + h, down); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) {
    for (const f of edges(r)) this.rect(f, 0, h0, f.len, h1);
    if (top) this.cap(r, h1); if (bottom) this.cap(r, h0, true);
  }
  /** Box in plan coordinates. */
  block(pl: Plan, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, top = true, bottom = false) { this.prism(pl.box(u0, v0, u1, v1), h0, h1, top, bottom); }
  cyl(c: Vec2, r: number, h0: number, h1: number, seg = 16, r1 = r, top = true) { this.m.cyl(c[0], c[1], r, this.g + h0, this.g + h1, seg, r1, top); }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: Win) {
    if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
    this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w);
  }
  /** A cell grid of `nx` × `ny` rooms whose lit rooms are chosen by `on`. Pieces crop the one grid, so the daytime glazing is unchanged. */
  rooms(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: Win, nx: number, ny: number, on: (i: number, j: number) => boolean) {
    const done = Array.from({ length: ny }, () => Array<boolean>(nx).fill(false));
    const sx = (i: number) => s0 + ((s1 - s0) * i) / nx, hy = (j: number) => h0 + ((h1 - h0) * j) / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (done[j][i]) continue;
      const lit = on(i, j); let e = i + 1;
      while (e < nx && !done[j][e] && on(e, j) === lit) e++;
      let q = j + 1;
      const same = (r: number) => { for (let c = i; c < e; c++) if (done[r][c] || on(c, r) !== lit) return false; return true; };
      while (q < ny && same(q)) q++;
      for (let r = j; r < q; r++) for (let c = i; c < e; c++) done[r][c] = true;
      this.pane(f, sx(i), hy(j), sx(e), hy(q), d, { ...w, litShare: lit ? 1 : 0, crop: [i / nx, j / ny, e / nx, q / ny] });
    }
  }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: Omit<HeroSign, 'quad'>) { this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, o); }
  /** Lettering centred on s, sized to its text. */
  label(f: HeroFrame, s: number, h: number, maxW: number, maxH: number, d: number, o: Omit<HeroSign, 'quad'>) {
    const per = o.font === 'serif' ? 1.0 : 0.85, n = [...o.text].reduce((t, ch) => t + (ch === ' ' || /[I1.,]/.test(ch) ? 0.45 : per), 0);
    const cap = Math.min(maxH, maxW / n), w = cap * n;
    this.sign(f, s - w / 2, h, s + w / 2, h + cap, d + [0, 0.6, 1.5][this.lod], o);
  }
  /** Sloped quad between two plan edges at different heights. a->b runs left to right seen from outside. */
  slope(a: Vec2, b: Vec2, h0: number, c: Vec2, d: Vec2, h1: number) { this.quad([a[0], h0, a[1]], [b[0], h0, b[1]], [c[0], h1, c[1]], [d[0], h1, d[1]]); }
  /** Beam between two points, square section. */
  beam(a: Vec3, b: Vec3, w: number) {
    const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, t = d.map((x) => x / l) as Vec3;
    let s: Vec3 = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [-t[2], 0, t[0]]; const sl = Math.hypot(...s); s = s.map((x) => (x / sl) * w * 0.5) as Vec3;
    const u: Vec3 = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
    const C = (p: Vec3, i: number, j: number): Vec3 => [p[0] + s[0] * i + u[0] * j, p[1] + s[1] * i + u[1] * j, p[2] + s[2] * i + u[2] * j];
    const k = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) { const [p, q] = k[i], [r, o] = k[(i + 1) % 4]; this.quad(C(a, p, q), C(a, r, o), C(b, r, o), C(b, p, q)); }
  }
}
export { SIDES };
