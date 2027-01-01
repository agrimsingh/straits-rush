// Circuit dressing and floodlighting generated from a surveyed run of route.
import type { CrowdSpot } from '../../../crowds/api';
import { G, Rng, Xf, add, cross, len, lerp, norm, scaleHex, sub, type Rect, type V } from '../../stretch/dress/geo';
import type { Plant } from '../../stretch/dress/site';
import { T, aim, fixture, level, type Fixture } from './light';
import { LIFT, MEDIAN, STAND, type Run, type Side } from './plan';

export const FLOOD = 0xf6f8ff;
const TRUSS_E = 1.6, TRUSS_H = 10, SPAN = 24;
/** Mean irradiance the floodlights are levelled to on the road. */
export const ROAD_E = 2.4;
const BANK_K = 450, RANGE = 38;
const BEAM = { cone: 1.2, inner: 0.6, size: 1.0, leak: 0.05, flood: true };

export interface Halo { p: V; c: V; k: number; size: number }

export class Circuit {
  rng = new Rng(7);
  chunks = new Map<number, G>();
  fence = new G(); road = new G();
  lights: Fixture[] = []; halos: Halo[] = [];
  fans: CrowdSpot[] = []; plants: Plant[] = [];
  medians: Side[];
  private posts: [number, number, number][] = [];

  constructor(readonly R: Run, readonly rects: Record<string, Rect[]>, readonly hi: boolean) {
    this.medians = [...R.medians(1), ...R.medians(-1)];
    this.surface();
    for (const w of R.walls) this.barrier(w);
    this.truss(R.trussSide());
    this.balance();
    R.gantries().forEach((s, i) => this.gantry(s, i));
    for (const m of this.medians) this.median(m);
    this.corners();
    this.closures();
    for (const w of R.walls) this.crowd(w);
  }

  /** Pen for the chunk around s. */
  at(s: number) { const k = Math.floor((s - this.R.s0) / (this.hi ? 130 : 260)); let g = this.chunks.get(k); if (!g) this.chunks.set(k, (g = new G())); return g; }
  img(i: number): Rect { const r = this.rects.board; return r[((i % r.length) + r.length) % r.length]; }
  inMedian(s: number, side: number) { return this.medians.some((m) => m.side === side && s > m.s0 && s < m.s1); }
  foot(s: number, side: number, e: number, h = 0): V { const p = this.R.out(s, side, e); p[1] = this.R.footY(s, side) + (this.inMedian(s, side) ? 0.15 : 0) + h; return p; }
  face(s: number, side: number, e: number, p = this.foot(s, side, e)) { const c = this.R.p(s, 0); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); }
  /** Frame facing drivers coming up the road. */
  toward(s: number, p: V, back = 30) { const c = this.R.p(s - back, 0); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); }
  look(p: V, dir: V) { const x = norm(cross(Math.abs(dir[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0], dir)); return new Xf(x, cross(dir, x), dir, p); }
  light(l: Fixture, halo = 0) { this.lights.push(l); if (halo) this.halos.push({ p: l.p, c: l.c, k: halo, size: 2.6 }); }

  head(g: G, p: V, to: V, w = 0.6, h = 0.4) {
    const d = aim(p, to);
    g.in(this.look(p, d), () => {
      g.m(T.paint, 0x3a3c3e, 0, 0.5).bx(-w / 2 - 0.04, -h / 2 - 0.04, -0.22, w / 2 + 0.04, h / 2 + 0.04, 0);
      g.m(T.glow, FLOOD, 50).panel(-w / 2, -h / 2, w / 2, h / 2, 0.01);
    });
    return add(p, d, 0.3);
  }
  lattice(g: G, a: V, b: V, r = 0.25) {
    const d = norm(sub(b, a)), n = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), m = cross(d, n);
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], n, i * r), m, j * r));
    g.m(T.metal, 0xb4b8bc, 0, 0.45);
    for (const c of C) g.tubeW([add(a, c), add(b, c)], 0.035, 4);
    const L = Math.max(1, Math.round(len(sub(b, a)) / (r * (this.hi ? 2.6 : 4))));
    for (let i = 0; i < L; i++) for (let k = 0; k < 4; k += this.hi ? 1 : 2) g.tubeW([add(lerp(a, b, i / L), C[k]), add(lerp(a, b, (i + 1) / L), C[(k + 1) % 4])], 0.016, 3);
  }
  /** Sweep a profile of [out, up] along one edge. */
  sweep(g: G, s0: number, s1: number, side: number, prof: [number, number][], ao: number[] = [], base?: (s: number) => number) {
    const R = this.R, n = Math.max(1, Math.ceil((s1 - s0) / 4));
    const P = (s: number, o: number, h: number): V => { const p = R.out(s, side, o, h); if (base) p[1] = base(s) + h; return p; };
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, h0] = prof[k], [o1, h1] = prof[k + 1], l = Math.hypot(o1 - o0, h1 - h0), k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      for (let i = 0; i < n; i++) {
        const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
        if (side > 0) g.quadW(P(a, o0, h0), P(b, o0, h0), P(b, o1, h1), P(a, o1, h1), k0, k1, [a, acc, b, acc, b, acc + l, a, acc + l]);
        else g.quadW(P(b, o0, h0), P(a, o0, h0), P(a, o1, h1), P(b, o1, h1), k0, k1, [b, acc, a, acc, a, acc + l, b, acc + l]);
      }
      acc += l;
    }
  }

  surface() {
    const g = this.road, R = this.R, N = 10;
    if (R.kitRoad) return;
    const strip = (a: number, b: number, step: number, ramp: boolean) => {
      if (b - a < 0.01) return;
      const n = Math.ceil((b - a) / step), base = g.b.n;
      for (let i = 0; i <= n; i++) {
        const s = a + ((b - a) * i) / n, hw = R.hw(s), q = R.t.sampleAt(0, s);
        let nrm: V = [q.normal.x, q.normal.y, q.normal.z];
        if (ramp) { const k = (R.rise(Math.min(s + 0.25, b)) - R.rise(Math.max(s - 0.25, a))) / 0.5; nrm = norm([nrm[0] - q.tangent.x * k, 1, nrm[2] - q.tangent.z * k]); }
        g.fill = [hw, R.t.lineOffset(0, s), ramp ? 1 : 0]; g.recv = R.over(s) ? 1 : 0;
        for (let j = 0; j <= N; j++) { const d = (1 - (2 * j) / N) * (hw + 0.1); g.vw(R.p(s, d, LIFT + (ramp ? R.rise(s) : 0)), nrm, d, s); }
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) { const v = base + i * (N + 1) + j; g.quadIdx(v, v + 1, v + N + 2, v + N + 1); }
    };
    let s = R.s0 - R.meet[0];
    for (const h of [...R.hops].sort((x, y) => x.s0 - y.s0)) {
      strip(s, h.s0, 2.5, false); strip(h.s0, h.s1, 0.75, true); s = h.s1;
      const w = this.at(h.s1), hw = R.hw(h.s1), st = hw / 9;
      for (let i = 0; i < 18; i++) {
        const d = -hw + i * st;
        w.m(T.paint, i % 2 ? 0x1c1c1c : 0xc8a020, 0, 0.5).quadW(R.p(h.s1, d), R.p(h.s1, d + st), R.p(h.s1, d + st, h.h + LIFT), R.p(h.s1, d, h.h + LIFT));
      }
    }
    strip(s, R.s1 + R.meet[1], 2.5, false);
  }

  barrier({ side, s0, s1 }: Side) {
    const R = this.R, r = this.rng, n = Math.round((s1 - s0) / 4), L = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * L, b = a + L, g = this.at(a);
      g.m(T.concrete, scaleHex(0x9c9a95, r.r(0.93, 1.03)), 0, 0.75);
      this.sweep(g, a + 0.012, b - 0.012, side, [[0, -0.3], [0, 0.14], [0.1, 0.3], [0.14, 0.96], [0.18, 1.0], [0.46, 1.0], [0.5, 0.96], [0.56, 0.3], [0.62, -0.3]], [0.6, 0.8, 0.9, 1, 1, 1, 1, 0.9, 0.6]);
      g.m(T.paint, 0x222222);
      this.sweep(g, b - 0.012, b + 0.012, side, [[0.03, 0], [0.2, 0.97], [0.5, 0.9], [0.6, 0]]);
      const run = Math.floor(a / 16), board = run * 3 + (side > 0 ? 0 : 5);
      const p = R.out(a, side, 0.1), q = R.out(b, side, 0.1), m = lerp(p, q, 0.5), c = R.p((a + b) / 2, 0), dd = sub(q, p);
      let nx = -dd[2], nz = dd[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
      const h = len(dd) / 2 - 0.03;
      g.in(Xf.facing(m, nx, nz).tilt(0, 0.3, 0, -0.06), () => {
        if (run % 8 === 3) g.m(T.paint, i % 2 ? 0x8a2420 : 0x9a9892, 0, 0.6).bx(-h, 0.02, -0.06, h, 0.66, 0.012, 32, 0.85);
        else {
          g.m(T.paint, 0x2a2a2a, 0, 0.5).bx(-h, -0.04, -0.06, h, 0.68, 0.02, 32);
          g.img(this.img(board), 0, T.pic, 0xc8c8c8).par = 0.55;
          g.panel(-h + 0.02, -0.02, h - 0.02, 0.66, 0.024, 0.9, 1);
        }
      });
      const post = (s: number, k: number): V => (k === 0 ? R.out(s, side, 0.36, 1.0) : k === 1 ? R.out(s, side, 0.36, 3.6) : R.out(s, side, -0.5, 4.3));
      g.m(T.metal, 0x8c9094, 0, 0.5);
      g.barW(post(a, 0), post(a, 1), 0.1, 0.14); g.barW(post(a, 1), post(a, 2), 0.1, 0.12);
      if (i === n - 1) { g.barW(post(b, 0), post(b, 1), 0.1, 0.14); g.barW(post(b, 1), post(b, 2), 0.1, 0.12); }
      for (const y of this.hi ? [1.6, 2.6] : [2.2]) g.tubeW([R.out(a, side, 0.3, y), R.out(b, side, 0.3, y)], 0.012, 3);
      g.tubeW([post(a, 2), post(b, 2)], 0.03, 4);
      this.fence.quadW(post(a, 0), post(b, 0), post(b, 1), post(a, 1), 1, 1, [a, 1, b, 1, b, 3.6, a, 3.6]);
      this.fence.quadW(post(a, 1), post(b, 1), post(b, 2), post(a, 2), 1, 1, [a, 3.6, b, 3.6, b, 4.7, a, 4.7]);
    }
  }

  /** Standing strip, planted median with a black-and-white kerb, railing and trees beside a parallel carriageway. */
  median({ side, s0, s1 }: Side) {
    const R = this.R, r = this.rng, y = (s: number) => R.footY(s, side);
    const P = (s: number, e: number, h: number): V => { const p = R.out(s, side, e); p[1] = y(s) + h; return p; };
    for (let s = s0; s < s1 - 0.01; s += 1) {
      const g = this.at(s);
      g.m(T.paint, Math.floor(s) % 2 ? 0x1e1e1e : 0xb4b4b0, 0, 0.7);
      this.sweep(g, s, Math.min(s1, s + 1), side, [[MEDIAN - 0.25, 0.15], [MEDIAN, 0.15], [MEDIAN, -0.4]], [], y);
    }
    for (let s = s0; s < s1 - 0.01; s += 8) {
      const e = Math.min(s1, s + 8), g = this.at(s), rail = MEDIAN - 0.5;
      g.m(T.worn, 0x6e6c68, 0, 0.85); this.sweep(g, s, e, side, [[0.6, 0.15], [STAND, 0.15]], [0.7, 1], y);
      g.m(T.grass, 0x4c5a34, 0, 0.95); this.sweep(g, s, e, side, [[STAND, 0.15], [MEDIAN - 0.25, 0.15]], [], y);
      g.m(T.paint, 0x1f3a2c, 0, 0.5);
      for (const h of [0.4, 1.15]) g.barW(P(s, rail, h), P(e, rail, h), 0.04);
      for (let u = s; u < e - 0.01; u += this.hi ? 0.5 : 1) g.barW(P(u, rail, 0.15), P(u, rail, 1.2), 0.03);
    }
    for (const s of [s0, s1]) {
      const g = this.at(s); g.m(T.paint, 0x8a8a86);
      g.quadW(P(s, 0.6, -0.4), P(s, MEDIAN, -0.4), P(s, MEDIAN, 0.15), P(s, 0.6, 0.15));
      g.quadW(P(s, MEDIAN, -0.4), P(s, 0.6, -0.4), P(s, 0.6, 0.15), P(s, MEDIAN, 0.15));
    }
    for (let s = s0 + 5; s < s1 - 4; s += r.r(13, 16)) {
      if (this.posts.some(([ps, sd]) => sd === side && Math.abs(ps - s) < 3)) s += 6;
      if (s > s1 - 3) break;
      const p = this.foot(s, side, (STAND + MEDIAN) / 2 - 0.2);
      if (R.ground.tree(p[0], p[2], 3)) continue;
      const tree = { species: r.pick(['mahogany', 'tembusu', 'angsana']), position: p, height: r.r(8.5, 10.5) };
      if (!R.vista(s, side)) this.plants.push(tree);
    }
  }

  truss(side: number) {
    const R = this.R;
    const top = (s: number) => R.out(s, side, TRUSS_E, TRUSS_H);
    const mast = (s: number) => s < R.s1 - 4 && !R.ride(s, -side) && R.walled(s, -side);
    for (let s = R.s0 + 2; s < R.s1 - 6; s += SPAN) {
      const e = Math.min(R.s1 - 2, s + SPAN), g = this.at(s);
      if (R.ride(s, side) || R.ride(e, side)) continue;
      this.lattice(g, top(s), top(e), 0.3);
      for (const u of e >= R.s1 - 6 ? [s, e] : [s]) {
        const f = this.foot(u, side, TRUSS_E);
        this.lattice(g, f, top(u), 0.22);
        g.in(Xf.yaw(f, 0), () => g.m(T.concrete, 0x8a8884).box(0, -0.3, 0, 0.9, 0.8, 0.9));
        this.posts.push([u, side, TRUSS_E]);
      }
      if (s + SPAN / 4 < e) this.bank(g, s + SPAN / 4, side, -0.35);
      // Fill in from the truss where no mast can stand opposite.
      const f = s + (SPAN * 3) / 4;
      if (f < e && !mast(f)) this.bank(g, f, side, -0.6);
    }
    // Masts opposite, staggered with the truss banks, fill the far lanes and light the wall under the truss.
    const o = -side;
    for (let s = R.s0 + 2 + (SPAN * 3) / 4; s < R.s1 - 4; s += SPAN) {
      if (!mast(s)) continue;
      const e = Math.max(1.2, Math.min(this.inMedian(s, o) ? STAND + 0.7 : 3.4, R.free(s, o) - 0.5)), H = 11, g = this.at(s);
      const base = this.foot(s, o, e);
      this.lattice(g, base, R.out(s, o, e, H), 0.2);
      this.posts.push([s, o, e]);
      const p = R.out(s, o, e - 0.6, H), to = R.p(s - 1, side * R.hw(s) * 0.35);
      g.m(T.metal, 0x777777).barW(R.out(s - 1.3, o, e - 0.4, H), R.out(s + 1.3, o, e - 0.4, H), 0.1);
      for (const d of [-0.9, 0, 0.9]) this.head(g, R.out(s + d, o, e - 0.6, H), R.p(s - 4 + d * 4, side * R.hw(s) * 0.35), 0.75, 0.5);
      this.light(fixture(add(p, aim(p, to), 0.6), FLOOD, BANK_K, RANGE, { ...BEAM, dir: aim(p, to) }), 0.7);
    }
  }

  bank(g: G, u: number, side: number, across: number) {
    const R = this.R, hw = R.hw(u), p = R.out(u, side, TRUSS_E - 0.6, TRUSS_H - 0.6), to = R.p(u + 1, side * hw * across);
    g.m(T.metal, 0x777777).barW(R.out(u - 1.4, side, TRUSS_E - 0.5, TRUSS_H - 0.35), R.out(u + 1.4, side, TRUSS_E - 0.5, TRUSS_H - 0.35), 0.08);
    for (const o of [-0.9, 0, 0.9]) this.head(g, R.out(u + o, side, TRUSS_E - 0.6, TRUSS_H - 0.65), R.p(u + o - 3, side * hw * across + o * 3), 0.75, 0.5);
    this.light(fixture(add(p, aim(p, to), 0.5), FLOOD, BANK_K, RANGE, { ...BEAM, dir: aim(p, to) }), 0.7);
  }

  /** Level the floods along the run. */
  balance() {
    const R = this.R, samples: V[] = [];
    for (let s = R.s0 + 4; s < R.s1 - 2; s += 3) for (const f of [-0.7, -0.35, 0, 0.35, 0.7]) samples.push(R.p(s, f * R.hw(s)));
    level(this.lights.filter((l) => l.flood), samples, ROAD_E);
  }

  gantry(s: number, i: number) {
    const R = this.R, g = this.at(s), f = this.toward(s, R.p(s, 0), 2), X = R.hw(s) + 1.2, H = 7.4;
    for (const sx of [-1, 1]) {
      this.lattice(g, f.p(sx * X, -0.3, 0), f.p(sx * X, H + 0.3, 0), 0.3);
      g.in(f, () => g.m(T.concrete, 0x8a8884).box(sx * X, -0.3, 0, 1.1, 1.0, 1.1));
      this.posts.push([s, sx > 0 ? -1 : 1, 1.2]);
    }
    this.lattice(g, f.p(-X, H, 0), f.p(X, H, 0), 0.3);
    const BW = 6.6, n = Math.max(1, Math.floor((2 * X - 1) / BW)), W = n * BW;
    g.in(f, () => {
      for (let k = 0; k < n; k++) {
        const x0 = -W / 2 + k * BW;
        g.m(T.paint, 0x1c1c1e).bx(x0, H - 0.7, 0.32, x0 + BW, H + 0.7, 0.45);
        g.img(this.img(k % 2 ? 6 : [4, 0, 2][i % 3]), 0, T.pic, 0xd0d0d0).par = 0.5; g.panel(x0 + 0.04, H - 0.66, x0 + BW - 0.04, H + 0.66, 0.46);
        g.m(T.metal, 0x666666).bar([x0 + BW / 2, H + 0.7, 0.4], [x0 + BW / 2, H + 1.3, 2.2], 0.05);
      }
    });
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + k * BW + BW / 2, to = f.p(x, H - 0.2, 0.4), q = this.head(g, f.p(x, H + 1.25, 2.2), to, 0.5, 0.25);
      this.light(fixture(q, FLOOD, 8, 7, { dir: aim(q, to), cone: 1.1, inner: 0.6, size: 0.3 }));
    }
  }

  /** Board of three chevrons; `m` > 0 points left. */
  chevron(g: G, f: Xf, m: number, ground = 0xb8b6b0, arrow = 0xa01c18) {
    g.in(f, () => {
      g.m(T.paint, ground, 0, 0.5).bx(-1.3, 0, -0.06, 1.3, 1.1, 0);
      g.m(T.paint, arrow, 0, 0.5);
      for (const x of [-0.75, 0.05, 0.85]) for (const y0 of [0.1, 1.0]) {
        const Q: V[] = [[m * (x - 0.35), 0.55, 0.01], [m * x, y0, 0.01], [m * (x + 0.3), y0, 0.01], [m * (x - 0.05), 0.55, 0.01]];
        if ((m > 0) === (y0 < 0.55)) g.quad(Q[0], Q[1], Q[2], Q[3]); else g.quad(Q[3], Q[2], Q[1], Q[0]);
      }
    });
  }

  /** A raised chevron board where the kit had closed a side street, pointing back to the road. */
  closures() {
    const R = this.R;
    for (const { s, side } of R.closures) {
      if (!R.walled(s, side) || R.corners().some((c) => -c.dir === side && s > c.s0 - 4 && s < c.s1 + 4)) continue;
      const g = this.at(s), f = this.toward(s, R.out(s, side, 0.1, 1.1), 25).at(0, 0, 0, 0, 1.25);
      g.in(f, () => {
        g.m(T.paint, 0x1a1b1d, 0, 0.6).bx(-1.4, -0.08, -0.12, 1.4, 1.18, -0.06);
        g.m(T.metal, 0x8c9094, 0, 0.5);
        for (const x of [-0.9, 0.9]) g.bar([x, -0.2, -0.14], [x, 1.0, -0.14], 0.07);
      });
      this.chevron(g, f, -side, 0xa01c18, 0xc4c2bc);
    }
  }

  /** Chevrons outside each corner and braking boards before it. */
  corners() {
    const R = this.R;
    for (const c of R.corners()) {
      const side = -c.dir, m = c.dir;
      for (let s = Math.max(c.s0, R.s0 + 2); s < Math.min(c.s1, R.s1 - 2); s += 6) {
        if (!R.walled(s, side)) continue;
        this.chevron(this.at(s), this.toward(s, R.out(s, side, 0.2, 1.05)), m);
      }
      [3, 2, 1].forEach((n, i) => {
        const s = c.s0 - 48 + i * 16;
        if (s < R.s0 + 2 || s > R.s1 - 2 || !R.walled(s, side)) return;
        const g = this.at(s);
        g.in(this.toward(s, R.out(s, side, 0.25, 1.0)), () => {
          g.m(T.paint, 0xc0beb8, 0, 0.5).bx(-0.7, 0.1, -0.06, 0.7, 1.0, 0);
          g.m(T.paint, 0x151515);
          for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.38; g.panel(x - 0.1, 0.22, x + 0.1, 0.88, 0.01); }
        });
      });
    }
  }

  crowd({ side, s0, s1 }: Side) {
    const r = this.rng, R = this.R, toward = side > 0 ? -0.4 : 0.4;
    const fan = (s: number, e: number) => {
      const lim = this.inMedian(s, side) ? STAND - 0.15 : Math.min(4.5, R.free(s, side) - 0.3);
      if (e > lim || this.posts.some(([ps, sd, pe]) => sd === side && Math.abs(ps - s) < 0.8 && Math.abs(pe - e) < 0.8)) return;
      const f = this.face(s, side, e), [x, y, z] = f.o;
      this.fans.push({ pos: { x, y, z }, heading: f.heading(toward + r.r(-0.5, 0.5)), pose: r.pick(['cheer', 'clap', 'watch', 'photo', 'cheer', 'clap', 'watch', 'talk', 'phone']) });
    };
    for (let s = s0 + 1.5; s < s1 - 2;) {
      const bend = R.corners().some((c) => s > c.s0 - 40 && s < c.s1 + 10), n = (bend ? 8 : 3) + r.i(9), rows = bend ? 3 : 2 + r.i(2);
      let u = s;
      for (let k = 0; k < n && u < s1 - 1; k++) {
        fan(u, r.r(1.05, 1.35));
        if (r.p(0.9)) fan(u + r.r(0, 0.5), r.r(1.75, 2.3));
        if (rows > 2 && r.p(0.85)) fan(u + r.r(-0.2, 0.3), r.r(2.6, 3.2));
        if (bend) fan(u + r.r(0, 0.4), r.r(3.4, 4.1));
        u += bend ? r.r(0.62, 0.8) : r.r(0.66, 0.95);
      }
      s = u + (bend ? r.r(0.6, 1.5) : this.inMedian(u, side) ? r.r(1.5, 4.5) : r.r(1, 3));
    }
  }
}
