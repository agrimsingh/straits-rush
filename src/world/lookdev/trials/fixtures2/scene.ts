// Circuit dressing and fixtures laid out from the plan. The real buildings, trees and verges stay as they are.
import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import { G, Rng, Xf, add, cross, len, lerp, norm, scaleHex, sub, type Rect, type V } from '../../stretch/dress/geo';
import { Route, Site } from '../../stretch/dress/site';
import { sweep } from '../../stretch/dress/trackside';
import { Rig, T, aim, fixture, type Fixture } from './light';
import type { Bank, Plan, Post, Side } from './plan';

/** Metres inside each end over which the fence steps down and the crowd thins. */
const TAPER = 16;
/** Mean irradiance the floodlights are balanced to on the road. */
export const ROAD_E = 3.2;
const FLOOD = 0xfbf9f6, WARM = 0xffc890;
const CHUNK = 100;

export interface Halo { p: V; c: V; k: number; size: number }

export class Scene {
  readonly R: Route; readonly site: Site; readonly rng: Rng;
  readonly chunks = new Map<number, G>();
  readonly fence = new G();
  lights: Fixture[] = [];
  /** Fixtures handed to the engine for karts, people, trees and the ground beside the road. */
  live: Fixture[] = [];
  halos: Halo[] = [];
  fans: CrowdSpot[] = [];
  rig!: Rig;
  private g = new G();
  private quiet: [number, number, number][] = [];

  constructor(readonly t: Track, readonly P: Plan, rects: Record<string, Rect[]>, readonly hi: boolean) {
    this.R = new Route(t, P.s0, P.s1); this.site = new Site(this.R, rects, hi); this.rng = new Rng(Math.round(P.s0));
    for (const side of [1, -1] as Side[]) this.barrier(side);
    this.cues(); this.truss(); for (const s of P.gantries) this.gantry(s);
    this.balance();
    this.verges();
    this.rig = new Rig(this.lights, P);
    for (const side of [1, -1] as Side[]) this.crowd(side);
  }

  private use(s: number) {
    const k = this.hi ? Math.floor((s - this.P.s0) / CHUNK) : 0;
    let g = this.chunks.get(k); if (!g) this.chunks.set(k, (g = new G()));
    g.f = new Xf(); g.ao = 1; return (this.g = g);
  }
  private light(l: Fixture, live = false, halo = 0) {
    this.lights.push(l); if (live) this.live.push(l);
    if (halo) this.halos.push({ p: l.p, c: l.c, k: halo, size: 1.0 + (l.size ?? 0.2) * 2.2 });
    return l;
  }
  private look(p: V, dir: V) { const x = norm(cross(Math.abs(dir[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0], dir)); return new Xf(x, cross(dir, x), dir, p); }
  private head(p: V, to: V, w = 0.6, h = 0.4, em = 40) {
    const g = this.g, d = aim(p, to);
    g.in(this.look(p, d), () => {
      g.m(T.paint, 0x3a3c3e, 0, 0.5).bx(-w / 2 - 0.04, -h / 2 - 0.04, -0.2, w / 2 + 0.04, h / 2 + 0.04, 0, 16);
      if (this.hi) g.bx(-w / 2, h / 2 + 0.02, 0, w / 2, h / 2 + 0.05, 0.14);
      g.m(T.glow, FLOOD, em).panel(-w / 2, -h / 2, w / 2, h / 2, 0.01);
    });
    return add(p, d, 0.3);
  }
  private lattice(a: V, b: V, r = 0.25) {
    const g = this.g, d = norm(sub(b, a)), n = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), m = cross(d, n);
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], n, i * r), m, j * r));
    g.m(T.metal, 0xb4b8bc, 0, 0.4);
    const L = len(sub(b, a)), segs = Math.max(1, Math.ceil(L / 6));
    for (const c of C) g.tubeW(Array.from({ length: segs + 1 }, (_, i) => add(lerp(a, b, i / segs), c)), 0.035, this.hi ? 4 : 3);
    const N = Math.max(1, Math.round(L / (r * (this.hi ? 2.6 : 3.6))));
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
      if (!this.hi && k === 3) continue;
      g.tubeW([add(lerp(a, b, i / N), C[k]), add(lerp(a, b, (i + 1) / N), C[(k + 1) % 4])], 0.016, 3);
    }
  }

  // ---------- barrier and fence ----------
  /** 0 at either end of the stretch, 1 past the taper. */
  private taper(s: number) { return Math.max(0, Math.min(1, Math.min(s - this.P.s0, this.P.s1 - s) / TAPER)); }
  private barrier(side: Side) {
    const P = this.P, r = this.rng, n = Math.round((P.s1 - P.s0) / 4), L = (P.s1 - P.s0) / n;
    const prof: [number, number][] = this.hi ? [[0, -0.3], [0, 0.14], [0.1, 0.3], [0.14, 0.96], [0.18, 1.0], [0.46, 1.0], [0.5, 0.96], [0.54, 0.3], [0.62, 0.14], [0.62, -0.3]]
      : [[0, -0.3], [0, 0.14], [0.1, 0.3], [0.16, 1.0], [0.48, 1.0], [0.62, -0.3]];
    const ao = this.hi ? [0.5, 0.7, 0.85, 1, 1, 1, 1, 0.85, 0.7, 0.5] : [0.5, 0.7, 0.85, 1, 1, 0.5];
    for (let i = 0; i < n; i++) {
      const a = P.s0 + i * L, b = a + L, q = P.at(a + L / 2);
      if (!q.wall[side > 0 ? 0 : 1]) continue;
      const g = this.use(a), bend = Math.abs(q.k) > 0.008 || Math.abs(P.hw(a) - P.hw(b)) > 0.02, step = bend ? 1.4 : 4.1;
      g.m(T.concrete, scaleHex(0x8e8a84, r.r(0.86, 1.06)), 0, 0.8);
      sweep(this.site, g, a + 0.025, b - 0.025, side, prof, step, ao);
      g.m(T.paint, 0x1a1a1a);
      sweep(this.site, g, b - 0.03, b + 0.03, side, [[0.01, 0], [0.01, 0.14], [0.11, 0.3], [0.15, 0.96], [0.185, 0.99], [0.455, 0.99], [0.5, 0.9], [0.6, 0]], 1);
      // Sponsor boards in runs of two or three; impact padding on the outside of bends.
      const run = Math.floor((i * 2) / 5), board = (run * 3 + (side > 0 ? 0 : 5)) % 8, plain = run % 7 === 3;
      const impact = P.corners.some((c) => -c.dir === side && a > c.s0 - 4 && b < c.s1 + 4);
      const p = P.out(a, side, 0.1), e = P.out(b, side, 0.1), m = lerp(p, e, 0.5), c = P.p((a + b) / 2, 0), dd = sub(e, p);
      let nx = -dd[2], nz = dd[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
      const h = len(dd) / 2 - 0.03;
      if (impact) {
        const f = Xf.facing(m, nx, nz);
        g.in(f, () => { for (let k = 0; k < 2; k++) g.m(T.paint, (i + k) % 2 ? 0x8e2420 : 0xa8a49c, 0, 0.8).cbox((k - 0.5) * h, 0, 0.1, h - 0.04, 0.95, 0.3, 0.04, 0.7); });
      } else {
        const f0 = Xf.facing(m, nx, nz), slope = (dd[1] / (2 * h + 0.06)) * (dd[0] * f0.x[0] + dd[2] * f0.x[2] > 0 ? 1 : -1);
        g.in(f0.roll(0, 0, 0, slope).tilt(0, 0.3, bend ? 0.08 : 0, -0.06), () => {
        if (plain) g.m(T.paint, i % 2 ? 0x8a2420 : 0xb8b4ac, 0, 0.6).bx(-h, 0.02, -0.06, h, 0.66, 0.012, 32, 0.8);
        else {
          g.m(T.paint, 0x2a2a2a, 0, 0.5).bx(-h, 0.0, -0.14, h, 0.68, 0.02, 32 | 16);
          g.img(this.site.img('board', board), 0.06, T.pic, scaleHex(0xc8c8c8, r.r(0.95, 1.02))).par = 0.5;
          g.panel(-h + 0.02, 0.02, h - 0.02, 0.66, 0.024, 0.85, 1);
        }
      });
      }
      // The catch fence steps down to meet the kit's lower dressing.
      const H = (s: number) => 1.9 + 1.7 * this.taper(s), A = (s: number) => 0.25 + 0.75 * this.taper(s);
      const post = (s: number, k: number): V => (k === 0 ? P.out(s, side, 0.36, 1.0) : k === 1 ? P.out(s, side, 0.36, H(s)) : P.out(s, side, 0.36 - 0.86 * A(s), H(s) + 0.7 * A(s)));
      g.m(T.metal, 0x6e7276, 0, 0.5);
      g.barW(post(a, 0), post(a, 1), 0.1, 0.14); g.barW(post(a, 1), post(a, 2), 0.1, 0.12);
      if (this.hi) {
        g.barW(P.out(a, side, 0.36, 0.98), P.out(a, side, 0.36, 1.06), 0.24, 0.3);
        for (const y of [1.5, 2.3, 3.1]) if (y < Math.min(H(a), H(b))) g.tubeW([P.out(a, side, 0.3, y), P.out(b, side, 0.3, y)], 0.012, 3);
      }
      g.tubeW([post(a, 2), post(b, 2)], 0.03, 3);
      this.fence.quadW(post(a, 0), post(b, 0), post(b, 1), post(a, 1), 1, 1, [a, 1, b, 1, b, H(b), a, H(a)]);
      this.fence.quadW(post(a, 1), post(b, 1), post(b, 2), post(a, 2), 1, 1, [a, H(a), b, H(b), b, H(b) + 1.1 * A(b), a, H(a) + 1.1 * A(a)]);
    }
  }

  /** Chevrons on the outside of each bend and braking boards before it. */
  private cues() {
    const P = this.P;
    const facing = (s: number, side: number, e: number, h: number) => { const p = P.out(s, side, e, h), c = P.p(s - 30, 0); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); };
    P.corners.forEach((c, ci) => {
      if (c.turnDeg < 30) return;
      const side = -c.dir, n = Math.max(3, Math.round(c.length / 9)), sg = c.dir;
      for (let i = 0; i < n; i++) {
        const s = c.s0 + c.length * (0.15 + (0.75 * i) / (n - 1)), g = this.use(s);
        this.quiet.push([s - 1.2, s + 1.2, side]);
        g.in(facing(s, side, 0.1, 1.15), () => {
          g.m(T.paint, 0xb8b4aa, 0.12, 0.5).bx(-1.3, 0, -0.06, 1.3, 1.1, 0);
          g.m(T.paint, 0xa01c18, 0.3, 0.5);
          for (const x of [-0.8, 0, 0.8]) {
            const X = (v: number) => x + v * sg, Q = (A: V, B: V, C: V, D: V) => (sg > 0 ? g.quad(A, B, C, D) : g.quad(B, A, D, C));
            Q([X(-0.35), 0.55, 0.01], [X(0), 0.1, 0.01], [X(0.3), 0.1, 0.01], [X(-0.05), 0.55, 0.01]);
            Q([X(-0.35), 0.55, 0.01], [X(-0.05), 0.55, 0.01], [X(0.3), 1.0, 0.01], [X(0), 1.0, 0.01]);
          }
          g.m(T.glow, 0xffa020, 8).ball(0, 1.2, 0, 0.09, 6);
        });
      }
      const prev = ci ? P.corners[ci - 1].s1 : P.s0;
      [3, 2, 1].forEach((k, i) => {
        const s = c.s0 - 50 + i * 16;
        if (s < prev + 10 || P.gantries.some((q) => Math.abs(q - s) < 4)) return;
        const g = this.use(s);
        g.in(facing(s, side, 0.15, 1.0), () => {
          g.m(T.paint, 0xc0bcb4, 0.1, 0.5).bx(-0.7, 0.1, -0.06, 0.7, 1.0, 0);
          g.m(T.paint, 0x151515);
          for (let j = 0; j < k; j++) { const x = (j - (k - 1) / 2) * 0.38; g.panel(x - 0.1, 0.22, x + 0.1, 0.88, 0.01); }
        });
      });
    });
  }

  // ---------- floodlighting ----------
  private footing(p: Post) {
    const g = this.use(p.s);
    this.lattice(p.base, p.top, 0.24);
    if (p.hung) {
      g.m(T.metal, 0x777777).barW(add(p.base, [0, -0.1, 0]), this.P.out(p.s, p.side, -2, -0.6), 0.2);
      g.barW(add(p.base, [0, -0.1, 0]), this.P.out(p.s, p.side, -1.5, -2.2), 0.14);
    } else g.in(Xf.yaw(p.base, 0), () => g.m(T.concrete, 0x8a867e).cbox(0, -0.3, 0, 1.1, 0.8, 1.1, 0.05));
  }
  private bank(b: Bank, i: number) {
    const P = this.P, g = this.use(b.s), hw = P.hw(b.s), q = P.at(b.s), inward: V = [-q.l[0] * b.side, 0, -q.l[2] * b.side];
    const vary = [1, 0.94, 1.04, 0.97][i % 4];
    if (b.kind === 'bracket') {
      const to = P.p(b.s + 1, 0), p = this.head(b.p, to, 0.8, 0.5);
      this.light(fixture(b.s, p, FLOOD, 600, 34, { dir: aim(p, to), cone: 0.95, inner: 0.45, size: 1, flood: true }), true, 0.4);
      return;
    }
    const mast = b.kind === 'mast', c = add(add(b.p, inward, 0.6), [0, mast ? 0 : -0.5, 0]);
    const to = P.p(b.s + (mast ? -2 : 1.5), -b.side * hw * (mast ? 0.25 : 0.15));
    g.m(T.metal, 0x777777).barW(add(c, b.along, -1.3), add(c, b.along, 1.3), 0.09);
    g.barW(b.p, c, 0.09);
    for (const o of [-0.9, 0, 0.9]) for (const y of mast && this.hi ? [-0.3, 0.3] : [-0.1]) this.head(add(add(c, b.along, o), [0, y, 0]), P.p(b.s + o * 3, -b.side * hw * 0.25), 0.62, 0.42);
    const p = add(c, aim(c, to), 0.5);
    this.light(fixture(b.s, p, FLOOD, (mast ? 520 : 700) * vary, 34, { dir: aim(p, to), cone: mast ? 0.8 : 0.95, inner: mast ? 0.35 : 0.45, size: 1.0, leak: 0.015, flood: true }), i % 2 === 0 || mast, 0.45);
  }
  private truss() {
    for (const p of this.P.posts) this.footing(p);
    for (const sp of this.P.spans) { this.use(sp.a.s); this.lattice(sp.a.top, sp.b.top, 0.3); }
    this.P.banks.forEach((b, i) => this.bank(b, i));
  }
  private gantry(s: number) {
    const g = this.use(s), P = this.P, f = this.R.across(s), hw = P.hw(s), X = hw + 1.4, H = 7.4;
    for (const sx of [-1, 1]) {
      const side = sx > 0 ? -1 : 1, foot = f.p(sx * X, 0, 0), y = Math.min(0, P.floor(P.out(s, side, 1.4)) - foot[1]);
      this.lattice(f.p(sx * X, y - 0.2, 0), f.p(sx * X, H + 0.3, 0), 0.3);
      g.in(f, () => g.m(T.concrete, 0x8a867e).cbox(sx * X, y - 0.3, 0, 1.2, 0.9, 1.2, 0.05));
    }
    this.lattice(f.p(-X, H, 0), f.p(X, H, 0), 0.3);
    const n = Math.max(2, Math.round((hw * 2 - 1) / 5.6)), W = (hw * 2 - 1.2) / n, seed = Math.round(s);
    const mid = (k: number) => -((n - 1) / 2 - k) * W;
    g.in(f, () => {
      for (let k = 0; k < n; k++) {
        const x0 = mid(k) - W / 2;
        g.m(T.paint, 0x1c1c1e).bx(x0, H - 0.7, 0.32, x0 + W, H + 0.7, 0.45);
        g.img(this.site.img('board', seed + (k % 2) * 3), 0.25, T.pic, 0xd0d0d0).par = 0.5; g.panel(x0 + 0.04, H - 0.66, x0 + W - 0.04, H + 0.66, 0.46);
        g.m(T.metal, 0x666666).bar([mid(k), H + 0.7, 0.4], [mid(k), H + 1.3, 2.2], 0.05);
      }
    });
    for (let k = 0; k < n; k++) {
      const x = mid(k), to = f.p(x, H - 0.2, 0.4), q = this.head(f.p(x, H + 1.25, 2.2), to, 0.5, 0.25, 16);
      this.light(fixture(s, q, FLOOD, 16, 9, { dir: aim(q, to), cone: 1.1, inner: 0.6, size: 0.3 }));
      const b = f.p(x, 0, 2.5), c = this.head(f.p(x, H - 0.5, -0.1), b, 0.7, 0.4);
      this.light(fixture(s, c, FLOOD, 260, 26, { dir: aim(c, b), cone: 0.95, inner: 0.45, size: 0.6, flood: true }), k === 1, 0.4);
    }
  }

  /** Trim every floodlight so the road receives the same mean level along the whole stretch. */
  private balance() {
    const P = this.P, floods = this.lights.filter((l) => l.flood), o: V = [0, 0, 0];
    for (let it = 0; it < 4; it++) {
      const rig = new Rig(floods, P), acc = new Map<Fixture, [number, number]>();
      for (let s = P.s0 + 4; s < P.s1 - 4; s += 4) for (const u of [-0.7, 0, 0.7]) {
        const p = P.p(s, u * P.hw(s));
        rig.eval(p[0], p[1], p[2], 0, 1, 0, o);
        const want = Math.min(2, Math.max(0.5, ROAD_E / Math.max(o[1], 0.2)));
        for (const f of rig.list) {
          if (Math.abs(f.l.s - s) > f.l.range) continue;
          const e = rig.one(f, p[0], p[1], p[2]); if (e <= 0) continue;
          const a = acc.get(f.l) ?? [0, 0]; a[0] += e * want; a[1] += e; acc.set(f.l, a);
        }
      }
      for (const [l, [a, b]] of acc) l.k = Math.min(3000, Math.max(60, l.k * (a / b)));
    }
  }

  /** Warm spill from the real frontages and uplights on the real trees. */
  private verges() {
    const P = this.P;
    P.fronts.forEach((f, i) => {
      const [nx, nz] = f.n, p: V = [f.p[0] + nx * 1.5, f.p[1] + 3.2, f.p[2] + nz * 1.5];
      this.light(fixture(f.s, p, WARM, 70, 22, { dir: norm([nx, -0.45, nz]), cone: 1.4, inner: 0.6, size: 2, leak: 0 }), i % 3 === 0);
    });
    for (const a of P.anchors) {
      if (a.kind !== 'light') continue;
      const l = P.loc(a.pos[0], a.pos[2]); if (!l) continue;
      this.light(fixture(l.s, [a.pos[0], a.pos[1], a.pos[2]], a.color ?? WARM, 120, 30, { size: 2 }));
    }
    const last: Record<number, number> = { 1: -1e9, [-1]: -1e9 };
    for (const tr of P.trees) {
      if (tr.s - last[tr.side] < 14 || tr.e < 3) continue;
      last[tr.side] = tr.s;
      const q = P.at(tr.s), k = tr.t, o = k.radius + 0.5, p: V = [k.x - q.l[0] * tr.side * o, k.y, k.z - q.l[2] * tr.side * o];
      if (P.busy(p[0], p[2], 0.3)) continue;
      const g = this.use(tr.s);
      g.in(Xf.yaw(p, 0), () => { g.m(T.metal, 0x333333).cyl(0, -0.1, 0, 0.13, 0.25, 6); g.m(T.glow, WARM, 10).cyl(0, 0.15, 0, 0.09, 0.01, 6); });
      this.live.push(fixture(tr.s, add(p, [0, 0.5, 0]), 0xffd8a8, 160, 16, { dir: norm([q.l[0] * tr.side * 0.2, 1, q.l[2] * tr.side * 0.2]), cone: 0.8, inner: 0.3, size: 0.2 }));
    }
  }

  // ---------- spectators ----------
  private crowd(side: Side) {
    const P = this.P, r = this.rng, toward = side > 0 ? -0.35 : 0.35;
    const FRONT = ['cheer', 'clap', 'lean', 'watch', 'photo', 'cheer', 'clap', 'phone', 'watch'], BACK = ['cheer', 'watch', 'clap', 'talk', 'photo', 'drink', 'look', 'cheer', 'selfie', 'hold'];
    const fan = (s: number, e: number, front: boolean) => {
      if (e > P.free(s, side) - 0.6 || (this.taper(s) < 0.7 && r.p(0.7 - this.taper(s)))) return;
      const p = P.out(s, side, e), y = P.floor(p);
      // Beside a low deck people watch from the street below.
      if (y - p[1] > 0.8 || p[1] - y > (P.at(s).deck ? 4 : 0.8) || P.busy(p[0], p[2], 0.3) || P.trunk(p[0], p[2], 0.6)) return;
      const f = this.R.face(s, side, e);
      this.fans.push({ pos: { x: p[0], y, z: p[2] }, heading: f.heading(toward + r.r(-0.5, 0.5)), pose: r.pick(front ? FRONT : BACK), style: r.pick(['spectator', 'spectator', 'spectator', 'tourist', 'nightlife', 'mixed', 'family']) });
    };
    for (let s = P.s0 + 2; s < P.s1 - 3;) {
      if (P.gathered(s)) { s += 4; continue; }
      const k = P.draw(s, side), n = 2 + r.i(Math.round(4 + k * 10)), depth = k > 0.7 ? 3 + r.i(2) : k > 0.5 ? 2 + r.i(2) : 1 + r.i(3);
      let u = s;
      for (let j = 0; j < n && u < P.s1 - 2 && !P.gathered(u); j++) {
        const hidden = this.quiet.some(([a, b, sd]) => sd === side && u > a && u < b);
        if (!hidden) fan(u, r.r(1.05, 1.4), true);
        for (let row = 1; row < depth; row++) if (r.p(0.95 - row * 0.06)) fan(u + r.r(-0.2, 0.4), 1.2 + row * 0.75 + r.r(-0.12, 0.15), false);
        u += r.r(0.62, 1.0);
      }
      const gap = r.r(0.5, 1.8) + (1 - k) * r.r(0, 4.5);
      if (gap > 3 && r.p(0.25)) { const p = P.out(u + 1.2, side, 1.3), y = P.floor(p); if (Math.abs(y - p[1]) < 0.8 && !P.busy(p[0], p[2], 0.3)) this.fans.push({ pos: { x: p[0], y, z: p[2] }, heading: this.R.face(u, side, 1.3).heading(toward), pose: 'work', style: 'staff' }); }
      s = u + gap;
    }
  }
}
