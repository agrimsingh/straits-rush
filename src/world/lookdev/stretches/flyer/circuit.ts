// Circuit dressing, floodlighting and roadside planting along the surveyed run.
import { G, Rng, Xf, add, cross, len, lerp, norm, scaleHex, sub, type Buf, type Rect, type V } from '../../stretch/dress/geo';
import type { Fan } from './crowd';
import { Growth, LEAF } from './growth';
import { ROAD_E, T, aim, fixture, level, type Fixture } from './light';
import { FADE, GANTRIES, TRUSS_SIDE } from './plan';
import { LIFT, type Run, type Side } from './run';

export const FLOOD = 0xf6f8ff;
const TRUSS_E = 1.6, TRUSS_H = 10, SPAN = 24, BANK_K = 450, RANGE = 40;
const BEAM = { cone: 1.2, inner: 0.6, size: 1.0, leak: 0.05, flood: true };
/** Width of the paved strip behind the barrier. */
export const WALK = 4.2;
/** Where lane arrows are painted. */
const ARROWS = [3972, 4090, 4148, 4272, 4322];

export interface Halo { p: V; c: V; k: number; size: number }
export interface Trunk { p: V; s: number; h: number; palm: boolean }

export class Circuit {
  rng = new Rng(17);
  chunks = new Map<number, G>();
  fence = new G(); road = new G(); fade = new G();
  lights: Fixture[] = []; halos: Halo[] = [];
  fans: Fan[] = [];
  grow: Growth;
  /** Index ranges of each grown tree, so a later layer can clear ground. */
  grown: { p: V; wood: Buf; w: [number, number]; l: [number, number] }[] = [];
  private posts: [number, number, number][] = [];

  constructor(readonly R: Run, readonly rects: Record<string, Rect[]>, readonly hi: boolean, trees: Trunk[]) {
    this.grow = new Growth(new Rng(23), hi);
    this.surface();
    for (const w of R.walls) this.barrier(w);
    this.rig(TRUSS_SIDE);
    this.balance();
    GANTRIES.forEach((s, i) => this.gantry(s, i));
    this.corners();
    for (const w of R.walls) { this.verge(w); this.crowd(w); }
    for (const t of trees) {
      const g = this.at(t.s), w0 = g.b.ni, l0 = this.grow.g.b.ni;
      if (t.palm) this.grow.palm(g, t.p, Math.min(t.h, 10));
      else { const h = Math.min(t.h, 13) * this.rng.r(0.85, 1); this.grow.tree(g, t.p, h, h * 0.4, this.rng.p(0.5)); }
      this.grown.push({ p: t.p, wood: g.b, w: [w0, g.b.ni], l: [l0, this.grow.g.b.ni] });
    }
  }

  at(s: number) { const k = Math.floor((s - this.R.s0) / (this.hi ? 140 : 420)); let g = this.chunks.get(k); if (!g) this.chunks.set(k, (g = new G())); return g; }
  img(i: number, kind = 'board'): Rect { const r = this.rects[kind]; return r[((i % r.length) + r.length) % r.length]; }
  foot(s: number, side: number, e: number, h = 0): V { const p = this.R.out(s, side, e); p[1] = this.R.footY(s, side) + h; return p; }
  face(s: number, side: number, e: number, p = this.foot(s, side, e)) { const c = this.R.p(s, 0); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); }
  toward(s: number, p: V, back = 30) { const c = this.R.p(s - back, 0); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); }
  look(p: V, dir: V) { const x = norm(cross(Math.abs(dir[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0], dir)); return new Xf(x, cross(dir, x), dir, p); }
  light(l: Fixture, halo = 0) { this.lights.push(l); if (halo) this.halos.push({ p: l.p, c: l.c, k: halo, size: 2.4 }); }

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
    const R = this.R;
    const strip = (g: G, a: number, b: number, from: (hw: number) => number = (hw) => hw + 0.1, to: (hw: number) => number = (hw) => -hw - 0.1) => {
      const N = 10, n = Math.ceil((b - a) / 2.5), base = g.b.n;
      for (let i = 0; i <= n; i++) {
        const s = a + ((b - a) * i) / n, hw = R.hw(s), q = R.t.sampleAt(0, s), nrm: V = [q.normal.x, q.normal.y, q.normal.z];
        g.fill = [hw, R.t.lineOffset(0, s), ARROWS.reduce((m, x) => (Math.abs(x - s) < Math.abs(m - s) ? x : m))]; g.recv = 0;
        for (let j = 0; j <= N; j++) { const d = from(hw) + ((to(hw) - from(hw)) * j) / N; g.vw(R.p(s, d, LIFT), nrm, d, s); }
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) { const v = base + i * (N + 1) + j; g.quadIdx(v, v + 1, v + N + 2, v + N + 1); }
    };
    strip(this.fade, R.s0, R.s0 + FADE); strip(this.fade, R.s1 - FADE, R.s1);
    // Leave openings for the kit's boost pads, which sit lower than this surface.
    let s = R.s0 + FADE;
    for (const p of R.pads) {
      strip(this.road, s, p.s0);
      strip(this.road, p.s0, p.s1, undefined, () => p.d1); strip(this.road, p.s0, p.s1, () => p.d0);
      s = p.s1;
    }
    strip(this.road, s, R.s1 - FADE);
  }

  barrier({ side, s0, s1 }: Side) {
    const R = this.R, r = this.rng, n = Math.round((s1 - s0) / 4), L = (s1 - s0) / n;
    let board = r.i(12), left = 0, style = 0;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * L, b = a + L, g = this.at(a);
      if (left-- <= 0) { board += 1 + r.i(5); left = 1 + r.i(3); style = r.p(0.1) ? 1 : r.p(0.06) ? 2 : 0; }
      g.m(T.concrete, scaleHex(0x9c9a95, r.r(0.92, 1.03)), 0, 0.8);
      this.sweep(g, a + 0.012, b - 0.012, side, [[0, -0.3], [0, 0.14], [0.1, 0.3], [0.14, 0.96], [0.18, 1.0], [0.46, 1.0], [0.5, 0.96], [0.56, 0.3], [0.62, -0.3]], [0.6, 0.8, 0.9, 1, 1, 1, 1, 0.9, 0.6]);
      g.m(T.paint, 0x222222);
      this.sweep(g, b - 0.012, b + 0.012, side, [[0.03, 0], [0.2, 0.97], [0.5, 0.9], [0.6, 0]]);
      const p = R.out(a, side, 0.1), q = R.out(b, side, 0.1), m = lerp(p, q, 0.5), c = R.p((a + b) / 2, 0), dd = sub(q, p);
      let nx = -dd[2], nz = dd[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
      const h = len(dd) / 2 - 0.03;
      g.in(Xf.facing(m, nx, nz).tilt(0, 0.3, 0, -0.06), () => {
        if (style) g.m(T.concrete, i % 2 ? (style === 1 ? 0x9a2a24 : 0xb85a20) : 0x9c9a94, 0, 0.7).bx(-h, 0.02, -0.06, h, 0.66, 0.012, 32, 0.85);
        else {
          g.m(T.paint, 0x2a2a2a, 0, 0.5).bx(-h, -0.04, -0.06, h, 0.68, 0.02, 32);
          g.img(this.img(board), 0, T.pic, 0xc8c8c8).par = 0.6;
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

  /** Height a lamp may stand at near s, staying under any deck. */
  mastH(s: number, want: number) { return Math.max(5, Math.min(want, this.R.headroom(s, s, 8) - 3)); }

  rig(side: number) {
    const R = this.R, top = (s: number) => R.out(s, side, TRUSS_E, TRUSS_H);
    for (let s = R.s0 + 2; s < R.s1 - 6; s += SPAN) {
      const e = Math.min(R.s1 - 2, s + SPAN), g = this.at(s), u = s + SPAN / 4, f = s + (SPAN * 3) / 4;
      if (R.headroom(s, e) === Infinity && R.walled(s, side) && R.walled(e, side)) {
        // Follow the bend in shorter pieces so the truss stays behind the wall.
        const k = Math.abs(R.t.sampleAt(0, s + SPAN / 2).curvature) > 0.01 ? 2 : 1;
        for (let i = 0; i < k; i++) {
          const a = s + ((e - s) * i) / k, b = s + ((e - s) * (i + 1)) / k;
          this.lattice(g, top(a), top(b), 0.3);
          for (const v of b >= R.s1 - 6 || R.headroom(b, b + SPAN) < Infinity ? [a, b] : [a]) {
            const ft = this.foot(v, side, TRUSS_E);
            this.lattice(g, ft, top(v), 0.22);
            g.in(Xf.yaw(ft, 0), () => g.m(T.concrete, 0x8a8884).box(0, -0.3, 0, 0.9, 0.8, 0.9));
            this.posts.push([v, side, TRUSS_E]);
          }
        }
        const p = R.out(u, side, TRUSS_E - 0.6, TRUSS_H - 0.6), to = R.p(u + 1, -side * R.hw(u) * 0.35);
        g.m(T.metal, 0x777777).barW(R.out(u - 1.4, side, TRUSS_E - 0.5, TRUSS_H - 0.35), R.out(u + 1.4, side, TRUSS_E - 0.5, TRUSS_H - 0.35), 0.08);
        for (const o of [-0.9, 0, 0.9]) this.head(g, R.out(u + o, side, TRUSS_E - 0.6, TRUSS_H - 0.65), R.p(u + o - 3, -side * R.hw(u) * 0.35 + o * 3), 0.75, 0.5);
        this.light(fixture(add(p, aim(p, to), 0.5), FLOOD, BANK_K, RANGE, { ...BEAM, dir: aim(p, to) }), 0.6);
      } else if (u < R.s1 - 3) this.mast(u, side);
      if (f < R.s1 - 3) this.mast(f, -side);
    }
  }
  mast(s: number, o: number) {
    const R = this.R, e = Math.max(1.2, Math.min(3.6, R.free(s, o) - 0.5)), H = this.mastH(s, this.R.headroom(s, s, 20) < Infinity ? 8 : 11), g = this.at(s);
    this.lattice(g, this.foot(s, o, e), R.out(s, o, e, H), 0.2);
    this.posts.push([s, o, e]);
    const p = R.out(s, o, e - 0.6, H), to = R.p(s - 1, -o * R.hw(s) * 0.35);
    g.m(T.metal, 0x777777).barW(R.out(s - 1.3, o, e - 0.4, H), R.out(s + 1.3, o, e - 0.4, H), 0.1);
    for (const d of [-0.9, 0, 0.9]) this.head(g, R.out(s + d, o, e - 0.6, H), R.p(s - 4 + d * 4, -o * R.hw(s) * 0.35), 0.75, 0.5);
    this.light(fixture(add(p, aim(p, to), 0.6), FLOOD, BANK_K, RANGE, { ...BEAM, dir: aim(p, to) }), 0.6);
  }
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
        g.m(T.paint, 0x1c1c1e).bx(x0, H - 0.62, 0.32, x0 + BW, H + 0.62, 0.45);
        g.img(this.img(k % 2 ? 8 : 2 + i), 0, T.pic, 0xd0d0d0).par = 0.6; g.panel(x0 + 0.04, H - 0.58, x0 + BW - 0.04, H + 0.58, 0.46);
        g.m(T.metal, 0x666666).bar([x0 + BW / 2, H + 0.62, 0.4], [x0 + BW / 2, H + 1.3, 2.2], 0.05);
      }
    });
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + k * BW + BW / 2, to = f.p(x, H - 0.2, 0.4), q = this.head(g, f.p(x, H + 1.25, 2.2), to, 0.5, 0.25);
      this.light(fixture(q, FLOOD, 8, 7, { dir: aim(q, to), cone: 1.1, inner: 0.6, size: 0.3 }));
    }
  }

  /** Chevrons outside each corner, braking boards before it and a marshal post after it. */
  corners() {
    const R = this.R;
    for (const c of R.corners()) {
      const side = -c.dir, m = c.dir;
      for (let s = Math.max(c.s0, R.s0 + 2); s < Math.min(c.s1, R.s1 - 2); s += 8) {
        const g = this.at(s);
        g.in(this.toward(s, R.out(s, side, 0.2, 1.05)), () => {
          g.m(T.paint, 0x1a1a1a, 0, 0.6).bx(-1.36, -0.06, -0.08, 1.36, 1.16, -0.005);
          g.m(T.paint, 0xb8b6b0, 0, 0.6).panel(-1.3, 0, 1.3, 1.1, 0);
          g.m(T.paint, 0xa01c18, 0, 0.6);
          for (const x of [-0.75, 0.05, 0.85]) for (const y0 of [0.1, 1.0]) {
            const Q: V[] = [[m * (x - 0.35), 0.55, 0.01], [m * x, y0, 0.01], [m * (x + 0.3), y0, 0.01], [m * (x - 0.05), 0.55, 0.01]];
            if ((m > 0) === (y0 < 0.55)) g.quad(Q[0], Q[1], Q[2], Q[3]); else g.quad(Q[3], Q[2], Q[1], Q[0]);
          }
        });
      }
      [0, 1, 2].forEach((i) => {
        const s = c.s0 - 44 + i * 16;
        if (s < R.s0 + 2 || s > R.s1 - 2) return;
        const g = this.at(s);
        g.in(this.toward(s, R.out(s, side, 0.25, 1.0)), () => {
          g.m(T.paint, 0x1a1a1a, 0, 0.6).bx(-0.64, 0.06, -0.06, 0.64, 1.04, 0);
          g.img(this.img(i, 'brake'), 0, T.pic, 0xd0d0d0).par = 0.6; g.panel(-0.6, 0.1, 0.6, 1.0, 0.01);
        });
      });
      const s = c.s1 + 6;
      if (s < R.s1 - 4) {
        const g = this.at(s);
        g.in(this.toward(s, R.out(s, side, 0.25, 1.0)), () => {
          g.m(T.paint, 0x1a1a1a, 0, 0.6).bx(-1.05, 0.06, -0.06, 1.05, 0.94, 0);
          g.img(this.img(0, 'marshal'), 0, T.pic, 0xd0d0d0).par = 0.6; g.panel(-1, 0.1, 1, 0.9, 0.01);
          g.m(T.paint, 0x151515, 0, 0.6).bx(-0.45, 2.2, -0.15, 0.45, 3.1, 0);
          g.img(this.img(0, 'signal'), 2.5, T.pic, 0x404040).par = 0.5; g.panel(-0.4, 2.25, 0.4, 3.05, 0.01);
        });
      }
    }
  }

  /** Paved footway, crowd rail and clipped hedges with flowering shrubs, as along Raffles Avenue. */
  verge({ side, s0, s1 }: Side) {
    const R = this.R, r = this.rng, y = (s: number) => R.footY(s, side);
    for (let s = s0; s < s1 - 0.01; s += 4) {
      const e = Math.min(s1, s + 4), g = this.at(s), w = Math.min(WALK, R.free(s, side) - 0.2);
      if (w < 1.2) continue;
      g.m(T.pave, 0x8a847c, 0, 0.9); this.sweep(g, s, e, side, [[0.55, 0], [w, 0], [w, -0.8]], [0.7, 1, 0.6], y);
      if (w < WALK) continue;
      // Galvanised crowd rail.
      const P = (u: number, h: number) => this.foot(u, side, WALK - 0.1, h);
      g.m(T.metal, 0xa0a4a8, 0, 0.5);
      for (const h of [0.2, 1.1]) g.barW(P(s, h), P(e, h), 0.04);
      for (let u = s; u < e - 0.01; u += this.hi ? 0.25 : 1) g.barW(P(u, 0.2), P(u, 1.1), 0.025);
      if (R.free(s, side) < WALK + 1.6) continue;
      const gap = Math.floor(s / 4) % 9 === 4;
      if (gap) continue;
      const h0 = WALK + 0.3, h1 = h0 + 1.0, hh = side < 0 ? 1.15 : 0.9;
      g.m(T.hedge, 0x3e5228, 0, 0.95);
      this.sweep(g, s, e, side, [[h0, -0.6], [h0, hh - 0.15], [h0 + 0.15, hh], [h1 - 0.15, hh], [h1, hh - 0.15], [h1, -0.6]], [0.5, 1, 1, 1, 1, 0.5], y);
      for (const [u, d] of [[s, -1], [e, 1]]) {
        const A = this.foot(u, side, h0, -0.6), B = this.foot(u, side, h1, -0.6), C = this.foot(u, side, h1, hh - 0.1), D = this.foot(u, side, h0, hh - 0.1);
        if (d * side > 0) g.quadW(A, B, C, D); else g.quadW(B, A, D, C);
      }
      for (let u = s + 0.5; u < e; u += this.hi ? 1.3 : 2.6) {
        const c = this.foot(u + r.r(-0.3, 0.3), side, h0 + 0.5, hh - 0.05), t = this.grow.tone(1.0);
        this.grow.tuft(LEAF.broad + r.i(4), c, [r.r(-1, 1), r.r(0.2, 0.8), r.r(-1, 1)], 0.5, this.foot(u, side, h0 + 0.5, 0.2), t, 1);
      }
      if (r.p(0.5) && R.free(s, side) > WALK + 3.5) this.grow.shrub(this.foot(s + 2, side, h1 + 1.2, -0.15), r.r(1.2, 1.8));
    }
  }

  crowd({ side, s0, s1 }: Side) {
    const r = this.rng, R = this.R;
    const fan = (s: number, e: number, row: number, keen: number) => {
      if (e > Math.min(WALK - 0.4, R.free(s, side) - 0.4) || this.posts.some(([ps, sd, pe]) => sd === side && Math.abs(ps - s) < 0.8 && Math.abs(pe - e) < 0.8)) return;
      const p = this.foot(s, side, e), c = R.p(s - (row ? 10 : 4), 0);
      this.fans.push({ p, face: Math.atan2(c[0] - p[0], c[2] - p[2]) + r.r(-0.45, 0.45), row, keen: Math.max(0, Math.min(1, keen + r.r(-0.3, 0.3))) });
    };
    for (let s = s0 + 1.5; s < s1 - 2;) {
      const bend = R.corners().some((c) => s > c.s0 - 50 && s < c.s1 + 10), n = (bend ? 6 : 5) + r.i(8), keen = r.r(0.3, 0.7);
      let u = s;
      for (let k = 0; k < n && u < s1 - 1; k++) {
        fan(u, r.r(1.0, 1.25), 0, keen);
        if (r.p(0.8)) fan(u + r.r(0, 0.5), r.r(1.7, 2.2), 1, keen);
        if (r.p(bend ? 0.75 : 0.65)) fan(u + r.r(-0.2, 0.3), r.r(2.5, 3.0), 2, keen);
        if (r.p(bend ? 0.5 : 0.3)) fan(u + r.r(0, 0.4), r.r(3.2, 3.7), 3, keen);
        u += bend ? r.r(0.6, 0.78) : r.r(0.65, 0.95);
      }
      s = u + (bend ? r.r(1, 3) : r.r(1.5, 4));
    }
  }
}
