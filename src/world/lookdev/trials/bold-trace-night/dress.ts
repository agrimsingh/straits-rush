// Dressing for the traced stretch: notched precast barriers, worn boards and a dense floodlight rig.
import { G, Rng, Xf, add, len, lerp, scaleHex, sub, type V } from '../../stretch/dress/geo';
import { Circuit, FLOOD } from '../fixtures/circuit';
import { T, aim, fixture } from '../fixtures/light';
import { MEDIAN, STAND, type Side } from '../fixtures/plan';

/** Surface ids beyond the fixtures set. */
export const K = { wall: 30, board: 31, galv: 32, kerb: 33, walk: 34, foam: 35 } as const;
/** Where the main truss stands. */
export const TRUSS = { side: 1, e: 1.8, h: 10 };

/** One floodlight head as the bake sees it. */
export interface Lamp { p: V; dir: V; w: number }

export class Traced extends Circuit {
  // Filled while the base constructor runs, so no initialisers here.
  declare lamps: Lamp[];
  declare own: Rng;

  private get held() { return (this as unknown as { posts: [number, number, number][] }).posts; }
  private get r() { return (this.own ??= new Rng(1100)); }

  override barrier({ side, s0, s1 }: Side) {
    const R = this.R, r = this.r, n = Math.round((s1 - s0) / 4), L = (s1 - s0) / n;
    const corners = R.corners().filter((c) => -c.dir === side);
    let board = r.i(8), left = 0, plain = false;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * L, b = a + L, g = this.at(a);
      if (left-- <= 0) { board += 1 + r.i(5); left = 1 + r.i(3); plain = r.p(0.14); }
      const o = r.r(0, 0.025), j = 0.015;
      const col = scaleHex(0x8f8b84, r.r(0.86, 1.06));
      g.m(K.wall, col, 0, 0.85);
      // Body above the foot.
      this.sweep(g, a + j, b - j, side, [[o + 0.02, 0.16], [o + 0.1, 0.3], [o + 0.13, 0.97], [o + 0.16, 1.0], [o + 0.44, 1.0], [o + 0.47, 0.97], [o + 0.56, 0.3], [o + 0.62, -0.3]]);
      // Foot with two forklift notches.
      const cuts = [a + j, a + L * 0.25 - 0.16, a + L * 0.25 + 0.16, a + L * 0.75 - 0.16, a + L * 0.75 + 0.16, b - j];
      for (let k = 0; k < 5; k++) {
        if (k % 2) {
          g.m(K.wall, 0x3a3835, 0, 0.9); this.sweep(g, cuts[k], cuts[k + 1], side, [[o + 0.3, -0.1], [o + 0.3, 0.13]]);
          g.m(K.wall, col, 0, 0.85); this.sweep(g, cuts[k], cuts[k + 1], side, [[o, 0.12], [o + 0.02, 0.16]]);
        } else this.sweep(g, cuts[k], cuts[k + 1], side, [[o, -0.3], [o, 0.12], [o + 0.02, 0.16]]);
      }
      g.m(T.paint, 0x1a1a1a, 0, 0.9);
      this.sweep(g, b - j, b + j, side, [[0.08, -0.1], [0.2, 0.96], [0.45, 0.94], [0.58, -0.1]]);

      const p = R.out(a, side, o + 0.1), q = R.out(b, side, o + 0.1), m = lerp(p, q, 0.5), c = R.p((a + b) / 2, 0), dd = sub(q, p);
      let nx = -dd[2], nz = dd[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
      const h = len(dd) / 2 - 0.07;
      g.in(Xf.facing(m, nx, nz).tilt(0, 0.3, 0, -0.045).roll(0, 0, 0, r.r(-0.004, 0.004)), () => {
        if (plain) {
          g.m(K.wall, i % 2 ? 0x7c2c26 : 0xa8a49c, 0, 0.8).panel(-h, 0.03, h, 0.64, 0.006);
        } else {
          g.m(T.paint, 0x2c2c2c, 0, 0.6).bx(-h, 0.0, -0.04, h, 0.66, 0.018, 32);
          g.img(this.img(board), 0, K.board, scaleHex(0xc4c2bc, r.r(0.94, 1.03))).par = 0.6;
          g.panel(-h + 0.015, 0.015, h - 0.015, 0.645, 0.022);
          // Fixing bolts.
          g.m(K.galv, 0x6a6c6e, 0, 0.5);
          for (const x of [-h + 0.12, 0, h - 0.12]) for (const y of [0.07, 0.59]) g.panel(x - 0.018, y - 0.018, x + 0.018, y + 0.018, 0.026);
        }
      });
      // Energy-absorbing blocks outside the corner.
      if (corners.some((c) => a > c.s0 - 6 && a < c.s1)) {
        for (let k = 0; k < 3; k++) {
          const u0 = a + (k * L) / 3 + 0.02, u1 = a + ((k + 1) * L) / 3 - 0.02;
          g.m(K.foam, Math.floor(a / 8) % 2 ? 0x8e2a24 : 0x9a9a96, 0, 0.6);
          this.sweep(g, u0, u1, side, [[-0.55, 0], [-0.58, 0.3], [-0.55, 0.34], [-0.58, 0.38], [-0.58, 0.66], [-0.55, 0.7], [-0.58, 0.74], [-0.57, 1.0], [-0.5, 1.06], [0.1, 1.06]]);
          const cap = (u: number): V[] => [R.out(u, side, -0.57, 0), R.out(u, side, 0.1, 0), R.out(u, side, 0.1, 1.05), R.out(u, side, -0.57, 1.05)];
          for (const u of [u0, u1]) { const [p0, p1, p2, p3] = cap(u); g.quadW(p0, p1, p2, p3); g.quadW(p3, p2, p1, p0); }
        }
      }
      const post = (s: number, k: number): V => (k === 0 ? R.out(s, side, 0.38, 1.0) : k === 1 ? R.out(s, side, 0.38, 3.6) : R.out(s, side, -0.4, 4.3));
      g.m(K.galv, 0x8a8e92, 0, 0.5);
      g.barW(post(a, 0), post(a, 1), 0.09, 0.12); g.barW(post(a, 1), post(a, 2), 0.09, 0.11);
      if (i === n - 1) { g.barW(post(b, 0), post(b, 1), 0.09, 0.12); g.barW(post(b, 1), post(b, 2), 0.09, 0.11); }
      for (const y of [1.5, 2.25, 3.0, 3.55]) g.tubeW([R.out(a, side, 0.31, y), R.out(b, side, 0.31, y)], 0.012, 3);
      g.tubeW([post(a, 2), post(b, 2)], 0.025, 4);
      this.fence.quadW(post(a, 0), post(b, 0), post(b, 1), post(a, 1), 1, 1, [a, 1, b, 1, b, 3.6, a, 3.6]);
      this.fence.quadW(post(a, 1), post(b, 1), post(b, 2), post(a, 2), 1, 1, [a, 3.6, b, 3.6, b, 4.7, a, 4.7]);
    }
  }

  private lamp(g: G, p: V, to: V, w: number) {
    const d = aim(p, to);
    g.in(this.look(p, d), () => {
      g.m(T.paint, 0x2a2c2e, 0, 0.5).bx(-0.37, -0.3, -0.14, 0.37, 0.3, 0);
      g.m(T.glow, FLOOD, 24).panel(-0.26, -0.2, 0.26, 0.2, 0.01);
    });
    (this.lamps ??= []).push({ p: add(p, d, 0.25), dir: d, w });
    this.halos.push({ p: add(p, d, 0.2), c: [1, 0.97, 0.93], k: 0.3, size: 1.6 });
  }

  /** A continuous truss on each side: lamps every 4 m on the main side and every 6 m opposite. */
  override truss() {
    const R = this.R;
    for (const side of [TRUSS.side, -TRUSS.side]) {
      const main = side === TRUSS.side, E = main ? TRUSS.e : STAND + 0.6, H = TRUSS.h, pitch = main ? 4 : 6, w = main ? 1 : 1.35;
      const top = (s: number) => R.out(s, side, E, H);
      const n = Math.round((R.s1 - R.s0) / 32), span = (R.s1 - R.s0) / n;
      for (let i = 0; i < n; i++) {
        const a = R.s0 + i * span;
        for (let k = 0; k < 4; k++) this.lattice(this.at(a), top(a + (k * span) / 4), top(a + ((k + 1) * span) / 4), 0.3);
        const u = a + (main ? 2 : 14), f = this.foot(u, side, E), g = this.at(u);
        g.m(K.galv, 0x7c8084, 0, 0.55); g.tubeW([f, top(u)], 0.2, 8);
        g.in(Xf.yaw(f, 0), () => g.m(K.wall, 0x807c76, 0, 0.85).box(0, -0.3, 0, 1.0, 0.9, 1.0));
        this.held.push([u, side, E]);
      }
      let group: Lamp[] = [];
      const flush = () => {
        if (!group.length) return;
        const c = group[group.length >> 1];
        this.lights.push(fixture(c.p, FLOOD, 450, 38, { cone: 1.2, inner: 0.6, size: 1.0, leak: 0.05, flood: true, dir: c.dir }));
        group = [];
      };
      for (let s = R.s0 + pitch / 2, k = 0; s < R.s1; s += pitch, k++) {
        const hw = R.hw(s), p = R.out(s, side, E - 0.75, H - 0.45), g = this.at(s);
        // Heads alternate between the near and far half of the road.
        const across = main ? [0.1, -0.8, -0.3, -1.1][k % 4] : [0.0, -0.7, -0.3, -1.0][k % 4];
        g.m(K.galv, 0x707478, 0, 0.5).barW(R.out(s, side, E - 0.2, H - 0.2), p, 0.06);
        this.lamp(g, p, R.p(s + (k % 2 ? 1.5 : -1.5), side * hw * across), w);
        group.push(this.lamps[this.lamps.length - 1]);
        if (group.length === (main ? 6 : 4)) flush();
      }
      flush();
    }
  }

  override gantry(s: number, i: number) {
    super.gantry(s, i);
    // The back of the gantry carries boards too.
    const R = this.R, g = this.at(s), f = this.toward(s, R.p(s, 0), 2), X = R.hw(s) + 1.2, H = 7.4, BW = 6.6, n = Math.max(1, Math.floor((2 * X - 1) / BW));
    g.in(f, () => { for (let k = 0; k < n; k++) { const x0 = (-n * BW) / 2 + k * BW; g.img(this.img(k + 3), 0, K.board, 0xb0b0b0).par = 0.6; g.back(x0 + 0.04, H - 0.66, x0 + BW - 0.04, H + 0.66, 0.31); } });
  }

  override median(m: Side) {
    super.median(m);
    // Fill the row of trees along the median.
    for (let s = m.s0 + 12; s < m.s1 - 4; s += this.r.r(11, 14)) {
      const p = this.foot(s, m.side, (STAND + MEDIAN) / 2 - 0.2);
      if (this.R.vista(s, m.side) || this.held.some(([ps, sd]) => sd === m.side && Math.abs(ps - s) < 3)) continue;
      if (this.plants.some((q) => Math.hypot(q.position[0] - p[0], q.position[2] - p[2]) < 8) || this.R.ground.tree(p[0], p[2], 3)) continue;
      this.plants.push({ species: this.r.pick(['mahogany', 'tembusu', 'angsana']), position: p, height: this.r.r(8.5, 10.5) });
    }
  }

  /** Paved standing strip behind the barriers and raised kerbs through the corner. */
  extras() {
    const R = this.R;
    for (const w of R.walls) for (let s = w.s0; s < w.s1 - 0.01; s += 4) {
      const e = Math.min(w.s1, s + 4), mid = (s + e) / 2;
      if (this.inMedian(mid, w.side)) continue;
      const width = Math.min(5, R.free(mid, w.side));
      if (width < 1.5) continue;
      const g = this.at(s), y = (q: number) => R.footY(q, w.side);
      g.m(K.walk, 0x6a6762, 0, 0.85);
      this.sweep(g, s, e, w.side, [[0.6, 0.04], [width, 0.04], [width, -0.4]], [], y);
    }
    for (const c of R.corners()) {
      const a = Math.max(R.s0, c.s0 + 4), b = Math.min(R.s1, c.s1);
      for (let s = a, i = 0; s < b - 0.01; s += 1.5, i++) {
        const g = this.at(s);
        g.m(K.kerb, i % 2 ? 0xa09c94 : 0x8c2620, 0, 0.7);
        this.sweep(g, s, Math.min(b, s + 1.5), c.dir, [[-1.3, 0.04], [-0.7, 0.1], [-0.1, 0.13], [0, 0.13]]);
      }
    }
  }
}
