// What stands beside the route, zone by zone.
import { lineOf, resolvePlant, type ResolvedPlant } from '../../../vegetation/core/api';
import { M, S, Xf, add, len, lerp, norm, scaleHex, sub, up, type Buf, type G, type V } from '../../stretch/dress/geo';
import { Ranges, chevronCell, wanted, type Cue } from '../../../trackside/it/circuit-b/record';
import type { Layer, Site } from '../../stretch/dress/site';
import { sweep } from '../../stretch/dress/trackside';
import type { Fitting } from './light';
import { SPAN } from './plan';

export interface Ground {
  /** Height of the city surface. */
  y(x: number, z: number, ref: number): number;
  road(x: number, z: number, ref: number): boolean;
  blocked(x: number, z: number, r: number): boolean;
}

const STEEL = 0x80858a, WARM = 0xffdcb4, LED = 0xfff0e0;
/** Where the fitted carriageway of Esplanade Drive has settled. */
export const DRIVE0 = 640;

type Run = [number, number, number];
/** Stretches lined with spectators. */
const CROWD: Run[] = [[482, 524, -1], [530, 574, 1], [584, 606, -1], [612, 668, -1], [662, 738, 1], [746, 778, -1]];
const crowdAt = (s: number, side: number) => CROWD.some(([a, b, k]) => k === side && s >= a && s < b);
/** [from, to, side] of painted corner kerbs. */
const KERBS: Run[] = [[480, 512, 1], [500, 526, -1], [548, 574, -1], [566, 590, 1], [620, 652, 1], [646, 662, -1]];

export class Layout {
  fittings: Fitting[] = [];
  plants: ResolvedPlant[] = [];
  private taken: [number, number, number][] = [];
  /** Edge hardware and cues another system may swap at runtime. */
  readonly swap = wanted() ? new Ranges<Buf>(() => [...this.site.chunks.values()].map((c) => c.g.b)) : null;
  readonly cues: Cue[] = [];
  private edge(draw: () => void) { if (this.swap) this.swap.during(draw); else draw(); }
  constructor(readonly site: Site, readonly gr: Ground) {}
  get R() { return this.site.route; }

  pen(s: number, l: Layer) { this.site.at(s); return this.site.g(l); }
  /** Point beside the route resting on whichever surface is higher. */
  at(s: number, side: number, e: number, h = 0): V {
    const p = this.R.out(s, side, e);
    p[1] = Math.max(p[1], Math.min(p[1] + 0.6, this.gr.y(p[0], p[2], p[1]))) + h;
    return p;
  }
  face(s: number, side: number, e: number, h = 0) { const f = this.R.face(s, side, e); f.o = this.at(s, side, e, h); return f; }
  /** Frame facing drivers `back` metres upstream. */
  toward(s: number, side: number, e: number, back = 30, h = 0) { const p = this.at(s, side, e, h), c = this.R.p(s - back, 0); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); }
  free(p: V, r: number) { return !this.gr.blocked(p[0], p[2], r) && !this.taken.some(([x, z, q]) => Math.hypot(x - p[0], z - p[2]) < r + q); }
  take(p: V, r: number) { this.taken.push([p[0], p[2], r]); }
  plant(species: string, p: V, height?: number, crown?: number) { this.plants.push(resolvePlant({ species, position: p, height, crown })); }
  row(species: string, a: number, b: number, side: number, e: number, h: number, scale = 1) {
    const pts: V[] = []; for (let s = a; s < b; s += 3) pts.push(this.at(s, side, e, h)); pts.push(this.at(b, side, e, h));
    this.plants.push(...lineOf(species, pts, { scale: [scale, scale], flip: side < 0 }));
  }
  /** Module frame between a and b: x along the edge, +z to the road. */
  mod(a: number, b: number, side: number, e: number): [Xf, number] {
    const p = this.R.out(a, side, e), q = this.R.out(b, side, e), m = lerp(p, q, 0.5), c = this.R.p((a + b) / 2, 0), d = sub(q, p);
    let nx = -d[2], nz = d[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
    return [Xf.facing(m, nx, nz), len([d[0], 0, d[2]])];
  }
  each(a: number, b: number, step: number, fn: (u: number, v: number, i: number) => void) {
    const n = Math.max(1, Math.round((b - a) / step));
    for (let i = 0; i < n; i++) fn(a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n, i);
  }
  /** Ground strip following the terrain. */
  apron(g: G, a: number, b: number, side: number, e0: number, e1: (s: number) => number, h: number, step = 3) {
    this.each(a, b, step, (u, v) => {
      const w0 = e1(u), w1 = e1(v); if (w0 <= e0 + 0.05 && w1 <= e0 + 0.05) return;
      const A = this.at(u, side, e0, h), B = this.at(v, side, e0, h), C = this.at(v, side, Math.max(e0, w1), h), D = this.at(u, side, Math.max(e0, w0), h);
      if (side > 0) g.quadW(A, B, C, D, 1, 1, [u, e0, v, e0, v, w1, u, w0]); else g.quadW(B, A, D, C, 1, 1, [v, e0, u, e0, u, w0, v, w1]);
    });
  }

  // ---------------------------------------------------------------- edges

  kerb(a: number, b: number, side: number, bw = true) {
    const r = this.site.rng;
    this.each(a, b, 1, (u, v, i) => {
      const g = this.pen(u, 'barrier');
      g.m(M.concrete, bw ? (i % 2 ? scaleHex(0x2c2c2c, r.r(0.9, 1.2)) : scaleHex(0xc9c7c0, r.r(0.88, 1.02))) : scaleHex(0x8d8a84, r.r(0.9, 1.05)), 0, 0.85);
      sweep(this.site, g, u + 0.006, v - 0.006, side, [[0, -0.3], [0, 0.14], [0.025, 0.17], [0.2, 0.17]], 1, [0.6, 1, 1, 1]);
    });
  }

  /** Low painted kerb blocks on the corners. */
  raceKerb(a: number, b: number, side: number) {
    this.each(a, b, 1.5, (u, v, i) => {
      const g = this.pen(u, 'ground'), k = Math.min(1, (u - a + 1.5) / 4.5, (b - u) / 4.5);
      g.m(M.paint, i % 2 ? 0xcfcac2 : 0xa32a26, 0, 0.7);
      const w = -1.1 * k;
      sweep(this.site, g, u, v, side, [[w, 0.02], [w * 0.55, 0.065], [0.05, 0.075]], 1.5);
    });
  }

  /** Galvanised crowd barrier modules, some carrying a printed banner. */
  crowdRail(a: number, b: number, side: number, e = 0.45, y = 0, banner = 3) { this.edge(() => {
    this.each(a, b, 2.4, (u, v, i) => {
      const g = this.pen(u, 'barrier'), [f, w] = this.mod(u, v, side, e), h = w / 2 - 0.03; g.f = f;
      g.metal(STEEL, 0.45);
      g.bx(-h, y + 1.05, -0.02, h, y + 1.09, 0.02, 0); g.bx(-h, y + 0.15, -0.02, h, y + 0.19, 0.02, 0);
      for (const x of [-h, h]) { g.bx(x - 0.02, y, -0.02, x + 0.02, y + 1.09, 0.02, 12); g.bx(x - 0.02, y, -0.3, x + 0.02, y + 0.03, 0.3, 8); }
      const grp = Math.floor((u + (side > 0 ? 0 : 7)) / 9.6);
      if (banner && grp % banner === 0 && i % 4 < 2) {
        g.img(this.site.img('race', grp + (side > 0 ? 0 : 3)), 0.12, S.atlas, 0xc4c4c4).panel(-h + 0.05, y + 0.5, h - 0.05, y + 0.94, 0.03);
        g.m(M.fabric, 0x2a2c30).bx(-h + 0.05, y + 0.5, 0.02, h - 0.05, y + 0.94, 0.028, 16);
      } else {
        const st = this.site.hi ? 0.16 : 0.3;
        for (let x = -h + st; x < h - 0.05; x += st) g.bx(x - 0.012, y + 0.19, -0.012, x + 0.012, y + 1.05, 0.012, 12 | (this.site.hi ? 0 : 32));
      }
    });
  }); }

  /** Precast plinth with an open steel rail: the event edge where the route crosses open road. */
  plinth(a: number, b: number, side: number) { this.edge(() => {
    this.each(a, b, 3, (u, v, i) => {
      const g = this.pen(u, 'barrier');
      g.m(M.concrete, scaleHex(0x9a978f, this.site.rng.r(0.9, 1.05)), 0, 0.85);
      sweep(this.site, g, u + 0.01, v - 0.01, side, [[0, -0.3], [0.02, 0.12], [0.1, 0.42], [0.36, 0.42], [0.44, 0.12], [0.46, -0.3]], 3, [0.55, 0.8, 1, 1, 0.8, 0.6]);
      const [f, w] = this.mod(u, v, side, 0.23), h = w / 2; g.f = f;
      g.metal(STEEL, 0.45).bx(-h, 0.42, -0.04, -h + 0.08, 1.05, 0.04, 8);
      g.bx(-h, 0.98, -0.03, h, 1.05, 0.03, 3); g.bx(-h, 0.7, -0.025, h, 0.75, 0.025, 3);
      if (i % 2 === 0) g.glow(0xffb040, 2.5).bx(-h + 0.01, 1.05, -0.03, -h + 0.07, 1.12, 0.03, 8);
    });
  }); }

  /** Dark raised planter with a clipped hedge, as on the Esplanade forecourt. */
  planter(a: number, b: number, side: number, e = 0.3) {
    const g = this.pen(a, 'barrier'), D = 1.3, H = 0.45;
    g.m(M.granite, 0x4a4c4e, 0, 0.6);
    sweep(this.site, g, a, b, side, [[e, -0.3], [e, H], [e + 0.12, H], [e + 0.12, H - 0.08]], 2, [0.6, 1, 1, 0.8]);
    sweep(this.site, g, a, b, side, [[e + D - 0.12, H - 0.08], [e + D - 0.12, H], [e + D, H], [e + D, -0.3]], 2);
    for (const s of [a, b]) {
      const P = (o: number, y: number) => this.R.out(s, side, e + o, y);
      g.quadW(P(0, -0.3), P(D, -0.3), P(D, H), P(0, H)); g.quadW(P(D, -0.3), P(0, -0.3), P(0, H), P(D, H));
    }
    g.m(M.soil, 0x3b3028); sweep(this.site, g, a, b, side, [[e + 0.1, H - 0.06], [e + D - 0.1, H - 0.06]], 2);
    // Recessed strip light under the lip.
    g.glow(WARM, 2.2); sweep(this.site, g, a + 0.3, b - 0.3, side, [[e - 0.01, 0.06], [e - 0.01, 0.1]], 2);
    for (let s = a + 0.7; s < b - 0.5; s += 0.9) this.plant('hero-shrub', this.R.out(s, side, e + D / 2, H - 0.1), this.site.rng.r(0.75, 0.95), 1.4);
    const m = (a + b) / 2;
    this.fittings.push({ p: this.R.out(m, side, e - 0.6, 0.5), to: this.R.out(m, side, -2.5), lux: 0.35, hex: WARM, range: 7, cone: 1.3 });
  }

  /** The bridge's own edge: a pale upstand carrying two steel rails. */
  parapet(a: number, b: number, side: number) { this.edge(() => {
    const cap = this.pen(a, 'barrier'); cap.f = this.R.across(a + 0.2, side * (this.R.edge(a, side) + 0.25));
    cap.m(M.concrete, 0xb4b2ac, 0, 0.8).cbox(0, -0.6, 0, 0.6, 1.75, 0.6, 0.04, 0.7);
    this.each(a, b, 12, (u, v) => {
      const g = this.pen(u, 'barrier');
      g.m(M.concrete, 0xb4b2ac, 0, 0.8);
      sweep(this.site, g, u, v, side, [[0, -0.6], [0, 0.15], [0.12, 0.2], [0.16, 0.62], [0.42, 0.62], [0.46, -0.6]], 3, [0.6, 0.85, 1, 1, 1, 0.7]);
      g.metal(0xb4b8ba, 0.4);
      for (const y of [0.86, 1.1]) { const pts: V[] = []; this.each(u, v, 4, (p) => pts.push(this.R.out(p, side, 0.3, y))); pts.push(this.R.out(v, side, 0.3, y)); g.tubeW(pts, 0.04, 6); }
      this.each(u, v, 2.4, (p) => { g.f = this.R.face(p, side, 0.3); g.bx(-0.04, 0.6, -0.04, 0.04, 1.12, 0.04, 8); });
    });
  }); }

  // ---------------------------------------------------------------- furniture

  chevron(s: number, side: number, left: boolean) { this.cues.push({ s, side, cell: chevronCell(left ? 1 : -1) }); this.edge(() => {
    const g = this.pen(s, 'signs'); g.f = this.toward(s, side, 1.0, 28); this.take(g.f.o, 1.3);
    g.metal(0x80858a, 0.5); for (const x of [-0.8, 0.8]) g.bx(x - 0.035, -0.3, -0.1, x + 0.035, 2.0, -0.03, 8);
    g.flat(0x55585c).bx(-1.22, 1.2, -0.03, 1.22, 2.04, 0, 0);
    g.img(this.site.img(left ? 'chevL' : 'chevR', 0), 0.45, S.atlas, 0xd8d8d8).panel(-1.2, 1.22, 1.2, 2.02, 0.006);
    for (const x of [-1.05, 1.05]) { g.flat(0x222222).box(x, 2.04, -0.02, 0.16, 0.06, 0.12); g.glow(0xffa020, 5).ball(x, 2.16, -0.02, 0.08, 6); }
  }); }

  banner(g: G, x: number, y: number, i: number) {
    g.metal(0x70757a, 0.5); g.bx(Math.min(0, x), y - 0.03, -0.02, Math.max(0, x), y + 0.01, 0.02, 0); g.bx(Math.min(0, x), y + 2.4, -0.02, Math.max(0, x), y + 2.44, 0.02, 0);
    const x0 = Math.min(x * 0.15, x), x1 = Math.max(x * 0.15, x);
    g.img(this.site.img('flag', i), 0.25, S.atlas, 0xc8c8c8).quad2([x0, y, 0], [x1, y, 0], [x1, y + 2.4, 0], [x0, y + 2.4, 0]);
  }

  /** The tall swept lamp column of Esplanade Drive. */
  arcLamp(s: number, side: number, e: number, i: number, sign?: string) {
    const g = this.pen(s, 'overhead'); g.f = this.face(s, side, e); this.take(g.f.o, 0.6);
    const pts: V[] = [[0, -0.4, 0]];
    const n = this.site.hi ? 12 : 7;
    for (let k = 0; k <= n; k++) { const t = (k / n) * 1.75; pts.push([0, 6.2 + Math.sin(t) * 4.6, (1 - Math.cos(t)) * 3.6]); }
    g.metal(0x8e9398, 0.45).tube(pts, (t) => 0.13 - 0.08 * t, 8);
    g.cyl(0, -0.3, 0, 0.17, 1.0, 8, 0.15);
    const tip = pts[pts.length - 1];
    g.flat(0x55595e, 0.5).box(0, tip[1] - 0.1, tip[2] + 0.35, 0.32, 0.1, 0.8, 0);
    g.glow(LED, 14).bx(-0.13, tip[1] - 0.14, tip[2], 0.13, tip[1] - 0.1, tip[2] + 0.7, 4);
    const head = g.f.p(0, tip[1] - 0.3, tip[2] + 0.35);
    this.fittings.push({ p: head, to: this.R.p(s, side * 2.5), lux: 1.9, hex: LED, range: 30, cone: 0.72, live: true, key: true });
    g.in(g.f.at(0, 0, 0, side > 0 ? Math.PI / 2 : -Math.PI / 2), () => {
      if (sign === 'stop') { g.metal(0x777777).disc(0, 2.6, 0.15, 0.36, 16, -1); g.img(this.site.img('stop', 0), 0.1).disc(0, 2.6, 0.16, 0.36, 16); }
      else if (sign) { g.flat(0x666666).bx(-0.3, 4.2, 0.14, 0.3, 5.2, 0.16, 0); g.img(this.site.img(sign, 0), 0.2).panel(-0.3, 4.2, 0.3, 5.2, 0.165); }
      else this.banner(g, side > 0 ? 1.05 : -1.05, 3.2, i);
    });
  }

  /** One-sided lighting truss of the night circuit. */
  truss(a: number, b: number, side: number, e = 1.3) {
    const H = 9.5, tops: V[] = [], at: number[] = [];
    this.each(a, b, 18, (u, v, i) => { if (!i) at.push(u); at.push(v); });
    at.forEach((s, i) => {
      const g = this.pen(s, 'overhead'), base = this.at(s, side, e), top = this.R.out(s, side, e, H); tops.push(top);
      g.f = Xf.facing(base, 0, 1); this.take(base, 0.7);
      g.m(M.concrete, 0x8a8884).cbox(0, -0.4, 0, 0.9, 0.9, 0.9, 0.04, 0.7);
      g.metal(0x8a8e92, 0.5);
      const h = top[1] - base[1];
      const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], st = this.site.hi ? 0.9 : 1.3;
      for (const [x, z] of C) g.bx(x * 0.18 - 0.03, 0.5, z * 0.18 - 0.03, x * 0.18 + 0.03, h, z * 0.18 + 0.03, 12);
      for (let y = 0.5; y < h - 0.8; y += st) for (let c = 0; c < 4; c++) { const A = C[c], B = C[(c + 1) % 4]; g.bar([A[0] * 0.18, y, A[1] * 0.18], [B[0] * 0.18, y + st, B[1] * 0.18], 0.03); }
      g.f = this.toward(s, side, e, 60); this.banner(g, side > 0 ? 1.2 : -1.2, 3.4, i);
    });
    for (let i = 0; i + 1 < tops.length; i++) {
      const A = tops[i], B = tops[i + 1], s = (at[i] + at[i + 1]) / 2, g = this.pen(s, 'overhead');
      const d = norm(sub(B, A)), c = this.R.p(s, 0, H); let n: V = norm([-d[2], 0, d[0]]);
      const mid = lerp(A, B, 0.5); if (n[0] * (c[0] - mid[0]) + n[2] * (c[2] - mid[2]) < 0) n = [-n[0], 0, -n[2]];
      g.metal(0x8a8e92, 0.5);
      const C = [add(A, n, 0.2), add(A, n, -0.2), up(add(A, n, -0.2), -0.4), up(add(A, n, 0.2), -0.4)], D = sub(B, A);
      for (const q of C) g.barW(q, add(q, D), 0.05);
      const m = Math.round(len(D) / (this.site.hi ? 0.8 : 1.2));
      for (let k = 0; k < m; k++) for (const [p, q] of this.site.hi ? [[0, 3], [1, 2], [0, 1]] : [[0, 3], [1, 2]]) g.barW(add(C[k % 2 ? p : q], D, k / m), add(C[k % 2 ? q : p], D, (k + 1) / m), 0.03);
      const lamps = Math.max(3, Math.round(len(D) / 3));
      for (let k = 0; k < lamps; k++) {
        const p = add(lerp(A, B, (k + 0.5) / lamps), n, 0.4);
        g.f = Xf.facing(up(p, -0.35), n[0], n[2]).tilt(0, 0, 0, 0.75);
        g.flat(0x3a3d42, 0.5).bx(-0.3, -0.22, -0.12, 0.3, 0.22, 0, 0);
        g.glow(LED, 10).panel(-0.26, -0.18, 0.26, 0.18, 0.01);
      }
      this.fittings.push({ p: add(mid, n, 0.8), to: this.R.p(s, -side * 1.0), lux: 1.15, hex: LED, range: 32, cone: 1.0, live: true, key: true });
    }
  }

  /** Slim forecourt column with a warm downlight. */
  courtLamp(s: number, side: number, e: number) {
    const g = this.pen(s, 'overhead'); g.f = this.face(s, side, e); this.take(g.f.o, 0.5);
    g.metal(0x4a4c50, 0.5).cyl(0, -0.3, 0, 0.09, 6.8, 8, 0.07);
    g.box(0, 6.4, 0.4, 0.22, 0.12, 1.1, 0);
    g.glow(WARM, 12).bx(-0.09, 6.36, 0.3, 0.09, 6.4, 0.9, 4);
    this.fittings.push({ p: g.f.p(0, 6.2, 0.7), to: this.R.p(s, side * 3.5), lux: 1.1, hex: WARM, range: 22, cone: 1.15, live: true, key: true });
  }

  gantry(s: number) {
    const g = this.pen(s, 'overhead'), R = this.R; g.f = R.across(s);
    const X = R.edge(s, 1) + 1.2, H = 7.2;
    for (const k of [-1, 1]) this.take(g.f.p(k * X, 0, 0), 1.2);
    const beam = (a: V, b: V, n: V, m: V) => {
      g.metal(0xa8acb0, 0.45);
      const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], n, i * 0.25), m, j * 0.25));
      for (const c of C) g.bar(add(a, c), add(b, c), 0.06);
      const L = Math.floor(len(sub(b, a)) / (this.site.hi ? 0.7 : 1.1));
      for (let i = 0; i < L; i++) for (let k = 0; k < 4; k++) g.bar(add(lerp(a, b, i / L), C[k]), add(lerp(a, b, (i + 1) / L), C[(k + 1) % 4]), 0.025);
    };
    for (const k of [-1, 1]) { beam([k * X, 0, 0], [k * X, H + 0.3, 0], [1, 0, 0], [0, 0, 1]); g.m(M.concrete, 0x8a8884).cbox(k * X, -0.5, 0, 1.1, 1.1, 1.1, 0.05); }
    beam([-X, H, 0], [X, H, 0], [0, 1, 0], [0, 0, 1]);
    const w = 5.6;
    g.flat(0x1c1e22).bx(-w - 0.05, H - 0.75, 0.28, w + 0.05, H + 0.75, 0.34, 0);
    g.img(this.site.img('gantry', 0), 0.5, S.atlas, 0xc8c8c8).panel(-w, H - 0.7, w, H + 0.7, 0.35);
    for (let x = -6; x <= 6; x += 3) { g.glow(LED, 12).bx(x - 0.25, H - 0.34, -0.15, x + 0.25, H - 0.28, 0.15, 4); }
    this.fittings.push({ p: R.p(s, 0, H - 0.5), to: R.p(s, 0), lux: 0.7, hex: LED, range: 20, cone: 1.2, live: true });
  }

  /** Terracotta pot or dark square tub with a shrub, as on the median. */
  pot(s: number, side: number, e: number, i: number) {
    const g = this.pen(s, 'props'), r = this.site.rng; g.f = this.face(s, side, e, 0.15);
    const tub = i % 5 === 3, k = r.r(0.9, 1.1);
    if (tub) { g.m(M.concrete, 0x3a3a3c, 0, 0.7).cbox(0, 0, 0, 0.85, 0.75, 0.85, 0.03, 0.6); g.m(M.soil, 0x3b3028).box(0, 0.75, 0, 0.72, 0.01, 0.72); }
    else {
      g.m(M['terracotta-floor'], scaleHex(0x9a5a40, r.r(0.85, 1.1)), 0, 0.85).lathe(0, 0, 0, [[0.28 * k, 0], [0.42 * k, 0.5 * k], [0.46 * k, 0.52 * k], [0.46 * k, 0.62 * k], [0.4 * k, 0.62 * k]], 12, { ao: (t) => 0.55 + 0.45 * t });
      g.m(M.soil, 0x3b3028).cyl(0, 0.58 * k, 0, 0.41 * k, 0.02, 10);
    }
    this.site.blob(g.f, 0, 0, 0.8, 0.8, 0.4);
    const top = g.f.p(0, tub ? 0.72 : 0.56 * k, 0);
    if (tub) this.plant('frangipani', top, 2.6, 2.2);
    else this.plant(['ixora', 'hero-shrub', 'ixora', 'hibiscus'][i % 4], top, r.r(0.8, 1.15), r.r(1.0, 1.3));
  }

  roadSign(s: number, side: number, e: number) {
    const g = this.pen(s, 'signs'); g.f = this.toward(s, side, e, 60); this.take(g.f.o, 1.6);
    g.metal(0x8a8e92, 0.5); for (const x of [-1, 1]) g.cyl(x, -0.3, -0.1, 0.06, 4.6, 8);
    g.flat(0x77797c).bx(-1.6, 2.6, -0.04, 1.6, 4.52, 0, 0);
    g.img(this.site.img('sign', 0), 0.25, S.atlas, 0xc8c8c8).panel(-1.6, 2.6, 1.6, 4.52, 0.006);
  }

  marshal(s: number, side: number, e: number) {
    const g = this.pen(s, 'props'); g.f = this.face(s, side, e); this.take(g.f.o, 1.6);
    g.m(M.paint, 0xd8d6d0).cbox(0, -0.4, 0, 2.0, 1.5, 1.4, 0.04, 0.7);
    g.m(M.paint, 0xd8701c).panel(-1, 0.55, 1, 0.85, 0.705);
    g.metal(0x888888); for (const x of [-0.95, 0.95]) g.rod([x, 1.1, -0.6], [x, 3.2, -0.6], 0.04, 5);
    g.m(M.paint, 0xd8701c).bx(-1.15, 3.2, -0.85, 1.15, 3.28, 0.85, 0);
    g.flat(0x151515).box(1.3, 1.6, 0.5, 0.7, 0.7, 0.12, 0); g.metal(0x888888).rod([1.3, 0, 0.45], [1.3, 1.6, 0.45], 0.04, 5);
    g.glow(0x30e060, 3).panel(1.02, 1.67, 1.58, 2.23, 0.565);
    for (let k = 0; k < 2; k++) g.gloss(0xb01818).cyl(-1.3 - k * 0.25, 0, 0.4, 0.09, 0.55, 8);
    this.site.person(g.f, -1.9, 0.9, 0, 'work', { style: 'staff' });
  }

  /** Low temporary bleacher on scaffold. */
  bleacher(s: number, side: number, e: number, w: number, rows: number) {
    const g = this.pen(s, 'facade'), r = this.site.rng, h = w / 2; g.f = this.face(s, side, e);
    for (let x = -h; x <= h; x += 3) for (const z of [0, -rows * 0.8]) this.take(g.f.p(x, 0, z), 1.8);
    for (let k = 0; k < rows; k++) {
      const y = 0.5 + k * 0.4, z = -k * 0.8;
      g.m(M.aluminium, 0x8e9296, 0, 0.6).bx(-h, y - 0.06, z - 0.8, h, y, z, 0, 0.7);
      g.m(M.paint, 0x2c3e58).bx(-h, y - 0.4, z - 0.03, h, y - 0.06, z, 8 | 4, 0.6);
      g.gloss(k % 2 ? 0x2f4a6e : 0x8a3a34).bx(-h + 0.1, y + 0.36, z - 0.72, h - 0.1, y + 0.42, z - 0.4, 0);
      for (let x = -h + 0.5; x < h - 0.4; x += 0.6) this.site.person(g.f.at(0, y, 0), x, z - 0.5, r.r(-0.25, 0.25), 'sit', { seat: 0.42, style: 'spectator' });
    }
    const back = -rows * 0.8, top = 0.5 + (rows - 1) * 0.4;
    g.metal(STEEL, 0.5);
    for (let x = -h; x <= h + 0.01; x += w / 4) { g.rod([x, -0.5, back], [x, top + 1.1, back], 0.04, 5); g.rod([x, -0.5, 0], [x, 0.5, 0], 0.04, 5); }
    g.rod([-h, top + 1.1, back], [h, top + 1.1, back], 0.03, 5);
    for (const x of [-h, h]) g.rod([x, 1.5, 0], [x, top + 1.1, back], 0.03, 5);
    g.m(M.fabric, 0x2c3e58).bx(-h, -0.4, back - 0.05, h, top + 1.0, back, 0);
    for (let x = -h; x < h - 1; x += w / 3) g.img(this.site.img('race', Math.round(x)), 0.15, S.atlas, 0xc4c4c4).panel(x + 0.05, top + 0.1, x + w / 3 - 0.05, top + 0.1 + (w / 3) / 5.33, back + 0.01);
    this.fittings.push({ p: g.f.p(0, 6, 5), to: g.f.p(0, 1.5, -1.5), lux: 0.5, hex: LED, range: 16, cone: 1.1, live: true });
  }

  crowd(a: number, b: number, side: number, e: number, h = 0) {
    const r = this.site.rng;
    // The crowds service breaks these rows into loose groups.
    for (let row = 0; row < 2; row++) for (let s = a + row * 0.3; s < b; s += row ? 0.85 : 0.65) {
      if (row === 1 && r.p(0.35)) continue;
      const f = this.face(s, side, e + row * 0.75 + r.r(0, 0.2), h);
      if (this.taken.some(([x, z, q]) => Math.hypot(x - f.o[0], z - f.o[2]) < q * 0.8)) continue;
      this.site.person(f, 0, 0, r.r(-0.3, 0.3), r.pick(['cheer', 'cheer', 'clap', 'watch', 'photo']));
    }
  }

  /** The grind rail on the bridge approach, as a steel tube on posts. */
  rail() {
    for (const rl of this.R.t.data.rails) {
      if (rl.path !== 0 || rl.s0 < SPAN.s0 || rl.s0 > SPAN.s1) continue;
      const pts: V[] = [];
      rl.points.forEach((p, i) => { const s = rl.s0 + ((rl.s1 - rl.s0) * i) / (rl.points.length - 1); if (s <= SPAN.s1 + 2.5) pts.push([p.x, p.y - 0.08, p.z]); });
      if (pts.length < 2) continue;
      const g = this.pen(rl.s0, 'barrier');
      g.metal(0xb8bcc0, 0.3).tubeW(pts, 0.11, 10, true);
      for (let i = 0; i < pts.length; i += 2) { const p = pts[i], y = this.R.p(rl.s0 + i * 2.4, rl.offset)[1]; g.f = Xf.facing([p[0], y, p[2]], 0, 1); g.metal(0x55585c, 0.5).cyl(0, -0.1, 0, 0.06, p[1] - y, 6, 0.06, false); g.cyl(0, 0, 0, 0.16, 0.06, 8); }
      g.f = new Xf(); g.glow(0x9a90e0, 3).ball(pts[0][0], pts[0][1], pts[0][2], 0.15, 8);
    }
  }

  // ---------------------------------------------------------------- assembly

  build() {
    const { s0, s1, court, drive, bridge } = SPAN;
    for (const [a, b, side] of KERBS) this.raceKerb(a, b, side);

    // Cues first, so later content keeps clear of them.
    for (const s of [486, 500, 514]) this.chevron(s, -1, true);
    for (const s of [552, 566]) this.chevron(s, 1, false);
    for (const s of [624, 638, 652]) this.chevron(s, -1, true);
    this.chevron(518, 1, true);
    this.gantry(668); this.gantry(776);
    this.marshal(582, -1, 2.6); this.marshal(690, 1, 4.6);
    this.roadSign(724, 1, 4.2);

    this.truss(484, 596, 1, 2.2);
    this.truss(602, 662, 1, 1.3);
    for (const s of [530, 556, 580]) this.courtLamp(s, -1, 2.4);
    [684, 712, 740, 770].forEach((s, i) => this.arcLamp(s, 1, s > bridge ? 1.0 : 1.1, i, i === 2 ? 'stop' : i === 3 ? 'buslane' : undefined));
    [698, 726, 756].forEach((s, i) => this.arcLamp(s, -1, s > bridge ? 1.0 : 1.5, i + 1));

    for (const side of [1, -1]) {
      // Raffles Avenue.
      this.plinth(s0, court + 6, side);
      // Forecourt.
      const end = side > 0 ? drive + 6 : drive - 8;
      for (let s = court + 6; s < end - 1;) {
        const c = crowdAt(s + 1, side); let e = s + 2;
        while (e < end && crowdAt(e + 1, side) === c && e - s < 14) e += 2;
        e = Math.min(e, end);
        const g = this.pen(s, 'ground'); g.m(M.granite, 0x7d7a75, 0, 0.8);
        this.apron(g, s, e, side, -0.05, () => (c ? 4.5 : 3.5), 0.04);
        if (c || e - s < 6) this.crowdRail(s, e, side, 0.4, 0.03);
        else { this.plinthLow(s, e, side); this.planter(s + 1.5, e - 1.5, side); }
        s = e;
      }
      // Crossing onto Esplanade Drive.
      this.plinth(end, DRIVE0, side);
      if (side < 0) this.crowdRail(end + 14, DRIVE0, side, 0.9);
      this.parapet(bridge, s1, side);
      // Event boards fixed to the parapet rails.
      this.edge(() => this.each(bridge + 2, s1 - 2, 3.2, (u, v, i) => {
        if (side < 0 && i % 3 === 2) return;
        const g = this.pen(u, 'barrier'), [f, w] = this.mod(u, v, side, 0.24), h = w / 2 - 0.03; g.f = f;
        g.flat(0x2a2c30).bx(-h, 0.6, -0.03, h, 1.2, 0, 16);
        g.img(this.site.img('race', Math.floor(i / 3) * 2 + (side > 0 ? 0 : 1)), 0.2, S.atlas, 0xc4c4c4).panel(-h, 0.6, h, 1.2, 0.004);
      }));
    }

    // Left of the drive: kerb, footway, planted bed filling the strip of old carriageway.
    this.kerb(DRIVE0, bridge, 1);
    const fill: number[] = [];
    for (let s = DRIVE0; s <= bridge; s += 2) {
      let e = 3; for (; e < 13; e += 1) { const p = this.R.out(s, 1, e); if (!this.gr.road(p[0], p[2], p[1])) break; }
      fill.push(Math.max(4.5, Math.min(e + 0.5, 4.5 + (s - DRIVE0) * 0.6)));
    }
    const sm = fill.map((_, i) => { let t = 0, n = 0; for (let k = -3; k <= 3; k++) { const v = fill[i + k]; if (v !== undefined) { t += v; n++; } } return t / n; });
    const W = (s: number) => sm[Math.max(0, Math.min(sm.length - 1, Math.round((s - DRIVE0) / 2)))];
    this.each(DRIVE0, bridge, 20, (a, b) => {
      const g = this.pen(a, 'ground');
      g.m(M.paving, 0x9a958c, 0, 0.85); this.apron(g, a, b, 1, 0.18, () => 3.4, 0.15);
      g.m(M.foliage, 0x4c5a34, 0, 0.95); this.apron(g, a, b, 1, 3.4, W, 0.15);
      const k = this.pen(a, 'barrier'); k.m(M.concrete, 0x8d8a84, 0, 0.85);
      this.each(a, b, 3, (u, v) => k.quadW(this.at(v, 1, W(v), -0.5), this.at(u, 1, W(u), -0.5), this.at(u, 1, W(u), 0.16), this.at(v, 1, W(v), 0.16)));
    });
    this.crowdRail(DRIVE0, bridge, 1, 0.4, 0.15, 2);
    for (let s = DRIVE0 + 4; s < bridge - 6; s += 12) {
      if (Math.abs(s + 5 - 668) < 7 || Math.abs(s + 5 - 690) < 7 || Math.abs(s + 5 - 724) < 7) continue;
      this.row('hedge-low', s, s + 9, 1, 3.9, 0.12);
      if (W(s + 5) > 7) this.row('bed-layered', s, s + 8, 1, 5.8, 0.12);
    }
    for (const [s, sp, h] of [[676, 'young-street-tree', 10], [702, 'young-street-tree', 11], [716, 'young-street-tree', 12], [734, 'young-street-tree', 10]] as const) {
      const p = this.at(s, 1, Math.min(W(s) - 1, 7.5), 0.1); if (this.free(p, 1)) this.plant(sp, p, h);
    }

    // Right of the drive: the median with spaced planters.
    this.kerb(DRIVE0, bridge, -1);
    this.each(DRIVE0, bridge, 20, (a, b) => {
      const g = this.pen(a, 'ground'); g.m(M.concrete, 0x77736c, 0, 0.9); this.apron(g, a, b, -1, 0.18, () => 2.4, 0.15);
      const k = this.pen(a, 'barrier'); k.m(M.concrete, 0x8d8a84, 0, 0.85); sweep(this.site, k, a, b, -1, [[2.4, 0.16], [2.45, -0.4]], 4);
    });
    this.crowdRail(DRIVE0, 668, -1, 0.4, 0.15);
    this.each(668, 740, 2.3, (u, _v, i) => { const p = this.R.out(u + 1, -1, 1.2); if (!this.taken.some(([x, z]) => Math.hypot(x - p[0], z - p[2]) < 1.3)) this.pot(u + 1, -1, 1.2, i); });

    // Bougainvillea behind the left parapet.
    for (let s = bridge + 1; s < s1; s += 1.6) this.plant('bougainvillea', this.R.out(s, 1, 1.3, -0.3), 1.3, 1.9);

    // Forecourt planting behind the edge.
    for (const [s, side, e] of [[520, 1, 6], [540, -1, 6], [566, -1, 7], [590, 1, 6]] as const) {
      const p = this.at(s, side, e); if (!this.free(p, 2) || this.gr.road(p[0], p[2], p[1])) continue;
      this.plant(side > 0 ? 'frangipani' : 'bucida', p, 6);
      this.fittings.push({ p: up(this.at(s, side, e - 1.2), 0.3), to: up(p, 4), lux: 0.8, hex: WARM, range: 10, cone: 0.8, live: this.site.hi });
    }

    this.bleacher(562, 1, 4.6, 15, 5);
    for (const [a, b, side] of CROWD) {
      const onDrive = a >= 660 && a < bridge;
      this.crowd(a, b, side, (a >= 612 && a < 660) || a > bridge ? 1.6 : 1.1, onDrive ? 0.15 : 0.03);
    }
    this.rail();
  }

  /** Flush granite edge course. */
  plinthLow(a: number, b: number, side: number) {
    const g = this.pen(a, 'barrier'); g.m(M.granite, 0x55565a, 0, 0.7);
    sweep(this.site, g, a, b, side, [[0, -0.3], [0, 0.1], [0.3, 0.1], [0.3, -0.1]], 2, [0.6, 1, 1, 1]);
  }
}
