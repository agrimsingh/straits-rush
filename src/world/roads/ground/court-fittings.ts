import { inPoly, rng, segDist } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { occupied } from '../kit/occupied';
import { raceArea } from '../kit/race';
import type { SurfaceName } from '../kit/surfaces';
import { garden, type Garden } from './beds';
import { centres, courtSurface, GREEN, isRect, mastsAlong, MULTI, SPORT, toWorld, type Court } from './courts';
import { coverIndex, type CoverInfo } from './cover';
import type { Layout } from './layout';
import { bar, CHANNEL, face } from './surf';
import type { TileGround } from './terrain';

/** See-through mesh and netting; see court-net.ts. */
export const NETTING = 'ground:net:flat';
const CHAIN = 0, WELDED = 1, NET = 2, GOAL_NET = 3, CLEAR = 4;

const FENCE = 0x34463c, CLUB_FENCE = 0x2b3a31, GREY = 0x9a9fa3, WHITE = 0xf2f0ea, CANVAS = 0x80b49c, DARK = 0x3a3d3e;

type V3 = [number, number, number];
/** The vegetation renderer also takes polygon clearances. */
type Clearing = { polygon: [number, number][]; affects: 'medians'; clearGrass: boolean; margin: number };
/** Receives the triangles spent on each kind of fitting. */
export type Tally = (part: string, tris: number) => void;

/** Draws fittings in the frame of one court: u along play, v across, h above the ground. */
class Yard {
  readonly m: MeshBuilder; readonly fine: MeshBuilder; readonly net: MeshBuilder;
  readonly hl: number; readonly hw: number;
  private heading: number;

  constructor(readonly ctx: TileCtx, readonly G: TileGround, readonly q: Court, readonly g: Garden, readonly rich: boolean, readonly far: boolean,
    readonly free: Test, readonly open: Test, readonly other: (u: number, v: number) => boolean, private tally?: Tally) {
    this.m = ctx.mesh('solid'); this.fine = ctx.mesh(far ? 'solid' : 'solid:near'); this.net = ctx.mesh(NETTING);
    this.hl = q.f.hl + q.apron - 0.1; this.hw = q.f.hw + q.apron - 0.1;
    this.heading = Math.atan2(-q.f.dz, q.f.dx);
  }
  P(u: number, v: number, h = 0): V3 { const [x, z] = toWorld(this.q.f, u, v); return [x, this.G.y(x, z) + h, z]; }
  own(u: number, v: number) { const [x, z] = toWorld(this.q.f, u, v); return this.ctx.owns(x, z); }
  dir(u: number, v: number) { const f = this.q.f; return [u * f.dx - v * f.dz, u * f.dz + v * f.dx]; }

  part(name: string, draw: () => void) {
    if (!this.tally) return draw();
    const set = [...new Set([this.m, this.fine, this.net, this.ctx.mesh(CHANNEL)])], sum = () => set.reduce((s, b) => s + b.triCount, 0), t = sum();
    draw(); this.tally(name, sum() - t);
  }

  /** Box between frame coordinates, standing on the ground at its centre. */
  box(b: MeshBuilder, u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, bottom = false) {
    const [x, y, z] = this.P((u0 + u1) / 2, (v0 + v1) / 2);
    b.place(x, y, z, this.heading).box(0, h0, 0, Math.abs(u1 - u0), h1 - h0, Math.abs(v1 - v0), bottom); b.reset();
  }
  post(b: MeshBuilder, u: number, v: number, r: number, h: number, h0 = -0.1) {
    const [x, y, z] = this.P(u, v);
    if (this.rich && b === this.m) b.cyl(x, y + h0, z, r, r, h - h0, 6, true);
    else this.box(b, u - r, u + r, v - r, v + r, h0, h);
  }
  rod(b: MeshBuilder, a: V3, e: V3, r: number) {
    if (this.rich) b.tube(a, e, r, r, 5); else bar(b, a, e, r * 2, r * 2, 3);
  }
  /** Two-sided upright strip. */
  strip(b: MeshBuilder, a: V3, e: V3, a0: number, a1: number, e0 = a0, e1 = a1) {
    const A = [a[0], a[1] + a0, a[2]], B = [e[0], e[1] + e0, e[2]], C = [e[0], e[1] + e1, e[2]], D = [a[0], a[1] + a1, a[2]];
    const nx = -(e[2] - a[2]), nz = e[0] - a[0];
    face(b, A, B, C, D, nx, 0, nz); face(b, A, B, C, D, -nx, 0, -nz);
  }
  /** One double-sided panel of netting; corners run bottom a, bottom e, top e, top a. */
  web(kind: number, tint: number, c: V3[], uv: number[]) {
    this.net.use(kind, tint, 1, this.q.lit ? 1 : 0);
    const [a, b, d] = c;
    face(this.net, a, b, d, c[3], (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]), uv);
  }
  panel(kind: number, tint: number, a: V3, e: V3, a0: number, a1: number, e0 = a0, e1 = a1, s0 = 0) {
    const s1 = s0 + Math.hypot(e[0] - a[0], e[2] - a[2]);
    this.web(kind, tint, [[a[0], a[1] + a0, a[2]], [e[0], e[1] + e0, e[2]], [e[0], e[1] + e1, e[2]], [a[0], a[1] + a1, a[2]]], [s0, a0, s1, e0, s1, e1, s0, a1]);
  }
  use(b: MeshBuilder, s: SurfaceName, tint = 0xffffff, ao = 1) { return b.use(s, tint, ao); }

  // ---- shared fittings

  fence(o: { H: (end: boolean, side: number) => number; post: number; kind: number; wire: number; gate: number; skirt?: (side: number) => number }) {
    const { hl, hw, m, far } = this;
    // sides: 0 -u, 1 +u, 2 +v, 3 -v
    const sides = [[-hl, -hw, -hl, hw], [hl, hw, hl, -hw], [-hl, hw, hl, hw], [hl, -hw, -hl, -hw]];
    sides.forEach(([u0, v0, u1, v1], si) => {
      const end = si < 2, len = Math.hypot(u1 - u0, v1 - v0), N = Math.max(1, Math.round(len / 3)), H = o.H(end, si), seg = len / N;
      const U = (t: number) => u0 + ((u1 - u0) * t) / N, V = (t: number) => v0 + ((v1 - v0) * t) / N;
      const ou = end ? Math.sign(u0) * 1.5 : 0, ov = end ? 0 : Math.sign(v0) * 1.5;
      const ok = (i: number) => {
        if (i < 0 || i >= N || (si === o.gate && i === Math.floor(N / 2))) return false;
        const mid = this.P(U(i + 0.5), V(i + 0.5));
        return this.open(mid, 1.2) && this.free(this.P(U(i), V(i))) && this.free(this.P(U(i + 1), V(i + 1))) && !(si % 2 === 1 && !this.q.site && this.other(U(i + 0.5) + ou, V(i + 0.5) + ov));
      };
      let i = 0;
      while (i < N) {
        if (!ok(i) || !this.own(U(i + 0.5), V(i + 0.5))) { i++; continue; }
        let j = i;
        while (ok(j + 1) && this.own(U(j + 1.5), V(j + 1.5)) && j - i < 3) j++;
        const a = this.P(U(i), V(i)), e = this.P(U(j + 1), V(j + 1));
        this.panel(o.kind, o.wire, a, e, 0.06, H, 0.06, H, i * seg);
        this.use(m, 'paintedMetal', o.post);
        for (let k = i; k <= j; k += far ? 2 : 1) this.post(m, U(k), V(k), far ? 0.06 : 0.045, H + 0.04);
        if (!far && !ok(j + 1)) this.post(m, U(j + 1), V(j + 1), 0.045, H + 0.04);
        if (!far) {
          this.strip(m, a, e, H - 0.04, H);
          if (this.rich) this.strip(m, a, e, 0.04, 0.08);
          const sk = o.skirt?.(si) ?? 0;
          if (sk) { this.use(m, 'paintWorn', 0x2a3a30, 0.85); this.strip(m, a, e, 0.1, sk); }
        }
        i = j + 1;
      }
    });
  }

  /** Net across the court at u, dipping toward its centre. */
  courtNet(cu: number, cv: number, ext: number, top: number, drop: number, sag: number, post: number) {
    const a = this.P(cu, cv - ext), e = this.P(cu, cv + ext);
    if (!this.free(a) || !this.free(e)) return;
    const { m } = this, N = this.rich ? 10 : 6, ground = drop >= top - 0.1;
    this.use(m, 'paintedMetal', post);
    this.post(m, cu, cv - ext, 0.05, top + 0.04); this.post(m, cu, cv + ext, 0.05, top + 0.04);
    const at = (i: number) => { const t = (i / N) * 2 - 1, h = top - sag * (1 - t * t); return { p: this.P(cu, cv + t * ext), h, lo: ground ? 0.03 : h - drop, s: (t + 1) * ext }; };
    for (let i = 0; i < N; i++) {
      const A = at(i), B = at(i + 1);
      this.use(m, 'paint', WHITE); this.strip(m, A.p, B.p, A.h - 0.07, A.h, B.h - 0.07, B.h);
      this.panel(NET, 0x1e2020, A.p, B.p, A.lo, A.h - 0.07, B.lo, B.h - 0.07, A.s);
    }
    if (ground) { this.use(m, 'paint', WHITE); this.strip(m, this.P(cu, cv - 0.03), this.P(cu, cv + 0.03), 0.02, top - sag); }
  }

  hoop(cu: number, cv: number, s: number, hl: number, clear: boolean) {
    const { m, fine } = this, rim = cu + s * (hl - 1.2), board = rim + s * 0.4, back = Math.min(Math.abs(cu + s * (hl + 1.2)), this.hl - 0.3) * s;
    if (!this.free(this.P(back, cv))) return;
    this.use(m, 'paintedMetal', clear ? GREY : 0x56687a);
    this.post(m, back, cv, 0.09, 3.7);
    this.rod(m, this.P(back, cv, 3.6), this.P(board, cv, 3.6), 0.06);
    this.rod(m, this.P(back, cv, 2.9), this.P(board, cv, 3.25), 0.04);
    const a = this.P(board, cv - 0.9), e = this.P(board, cv + 0.9);
    if (clear) {
      this.panel(CLEAR, 0x8a949a, a, e, 2.9, 3.95);
      this.use(m, 'paint', WHITE);
      this.strip(m, a, e, 2.9, 2.97); this.strip(m, a, e, 3.88, 3.95);
      for (const d of [-0.9, 0.83]) this.strip(m, this.P(board, cv + d), this.P(board, cv + d + 0.07), 2.9, 3.95);
    } else { this.use(m, 'paint', WHITE); this.box(m, board, board + s * 0.04, cv - 0.9, cv + 0.9, 2.9, 3.95, true); }
    this.use(m, 'paint', clear ? WHITE : 0x2a2a2a);
    const f = board - s * 0.015, T = (v: number) => this.P(f, cv + v);
    this.strip(m, T(-0.3), T(0.3), 3.05, 3.11); this.strip(m, T(-0.3), T(0.3), 3.45, 3.51);
    for (const d of [-0.3, 0.24]) this.strip(m, T(d), T(d + 0.06), 3.05, 3.51);
    this.use(fine, 'paint', 0xe0601c);
    const R = (i: number, r = 0.23, h = 3.05) => this.P(rim + Math.cos((i / 10) * 6.2832) * r, cv + Math.sin((i / 10) * 6.2832) * r, h);
    for (let i = 0; i < 10; i++) {
      bar(fine, R(i), R(i + 1), 0.035, 0.035, 3);
      this.web(GOAL_NET, 0xe8e8e4, [R(i, 0.15, 2.62), R(i + 1, 0.15, 2.62), R(i + 1), R(i)], [0, 0, 0.3, 0, 0.45, 0.9, 0, 0.9]);
    }
  }

  goal(cu: number, cv: number, s: number, hl: number, tint = WHITE) {
    const { m } = this, u = cu + s * hl, d = Math.max(0.5, Math.min(1, this.hl - Math.abs(u) - 0.1));
    const A = (v: number, h: number, k = 0) => this.P(u + s * d * k, cv + v, h);
    if (!this.free(A(-1.5, 0, 1)) || !this.free(A(1.5, 0, 1))) return;
    this.use(m, 'paint', tint);
    for (const v of [-1.5, 1.5]) {
      this.post(m, u, cv + v, 0.045, 2.04);
      this.rod(m, A(v, 2, 0), A(v, 2, 0.7), 0.03); this.rod(m, A(v, 2, 0.7), A(v, 0.03, 1), 0.03); this.rod(m, A(v, 0.03, 0), A(v, 0.03, 1), 0.03);
      this.web(GOAL_NET, 0xd8d8d4, [A(v, 0), A(v, 0, 1), A(v, 2, 0.7), A(v, 2)], [0, 0, d, 0, d * 0.7, 2, 0, 2]);
    }
    this.rod(m, A(-1.5, 2), A(1.5, 2), 0.045);
    this.web(GOAL_NET, 0xd8d8d4, [A(-1.5, 0, 1), A(1.5, 0, 1), A(1.5, 2, 0.7), A(-1.5, 2, 0.7)], [0, 0, 3, 0, 3, 2, 0, 2]);
    this.web(GOAL_NET, 0xd8d8d4, [A(-1.5, 2), A(1.5, 2), A(1.5, 2, 0.7), A(-1.5, 2, 0.7)], [0, 0, 3, 0, 3, 0.7, 0, 0.7]);
  }

  /** Floodlight mast at (u, v) aimed toward iv. Its light stays on the lamp heads, where the renderer draws a halo. */
  mast(u: number, v: number, iv: number, o: { H?: number; tint?: number; heads?: number } = {}) {
    const p = this.P(u, v);
    if (!this.own(u, v) || !this.open(p, 0.6)) return;
    const { m } = this, H = o.H ?? 10, n = o.heads ?? 2, half = n * 0.36;
    this.use(m, 'paintedMetal', o.tint ?? 0xc8cac8);
    m.cyl(p[0], p[1] - 0.2, p[2], 0.14, 0.08, H + 0.2, this.rich ? 10 : 6, false);
    if (this.far) return;
    if (this.rich) { this.use(m, 'concrete'); m.cyl(p[0], p[1] - 0.2, p[2], 0.3, 0.28, 0.45, 8); this.use(m, 'paintedMetal', o.tint ?? 0xc8cac8); }
    bar(m, this.P(u - half, v, H), this.P(u + half, v, H), 0.08, 0.08);
    const [nx, nz] = this.dir(0, iv);
    for (let i = 0; i < n; i++) {
      const c = u + (i - (n - 1) / 2) * 0.72;
      this.use(m, 'paintedMetal', 0x4a4e50); this.box(m, c - 0.3, c + 0.3, v - 0.14, v + 0.14, H + 0.04, H + 0.5, true);
      m.use('nightGlow', 0x8a8884, 1, 12);
      const F = (d: number, h: number, k: number) => this.P(c + d, v + iv * k, H + h);
      face(m, F(-0.24, 0.1, 0.16), F(0.24, 0.1, 0.16), F(0.24, 0.44, 0.16), F(-0.24, 0.44, 0.16), nx, 0, nz);
      face(m, F(-0.26, 0.02, -0.1), F(0.26, 0.02, -0.1), F(0.26, 0.02, 0.12), F(-0.26, 0.02, 0.12), 0, -1, 0);
    }
    const L = this.P(u, v + iv * 0.3, H + 0.25);
    this.ctx.light({ x: L[0], y: L[1], z: L[2], color: 0xfff4e0, intensity: 1, radius: 18, kind: 'street' });
  }

  hedge(u0: number, v0: number, u1: number, v1: number, species = 'hedge-low') {
    const N = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / 3));
    let run: V3[] = [];
    const flush = () => { if (run.length > 1) this.g.lines.push({ species, points: run, opts: { seed: 666 } }); run = []; };
    for (let i = 0; i < N; i++) {
      const at = (t: number) => [u0 + ((u1 - u0) * t) / N, v0 + ((v1 - v0) * t) / N] as const;
      const mid = at(i + 0.5);
      if (this.own(...mid) && this.open(this.P(...mid), 0.6)) { if (!run.length) run.push(this.P(...at(i))); run.push(this.P(...at(i + 1))); } else flush();
    }
    flush();
  }

  // ---- club furniture

  umbrella(u: number, v: number, base = 0, turn = 0) {
    if (!this.own(u, v)) return;
    const { m } = this, [x, y, z] = this.P(u, v, base), R = 1.55, rim = y + 2.2, top = y + 2.9, N = 8;
    if (!this.far) { this.use(m, 'paintedMetal', 0xd8d8d4); m.cyl(x, y, z, 0.035, 0.03, 2.7, 5, false); }
    const E = (i: number, r = R, h = rim): V3 => { const t = turn + (i / N) * Math.PI * 2; return [x + Math.cos(t) * r, h, z + Math.sin(t) * r]; };
    const apex: V3 = [x, top, z];
    for (let i = 0; i < N; i++) {
      const a = E(i), b = E(i + 1), mid = E(i + 0.5, R * 0.9, rim + 0.07);
      const ox = (a[0] + b[0]) / 2 - x, oz = (a[2] + b[2]) / 2 - z;
      this.use(m, 'court', CANVAS, i % 2 ? 0.92 : 1);
      if (this.rich) {
        const ma = E(i, R * 0.5, rim + 0.4), mb = E(i + 1, R * 0.5, rim + 0.4);
        face(m, a, mid, ma, ma, ox, 3, oz); face(m, mid, b, mb, ma, ox, 3, oz); face(m, ma, mb, apex, apex, ox, 3, oz);
      } else face(m, a, b, apex, apex, ox, 3, oz);
      if (!this.far) { this.use(m, 'court', CANVAS, 0.6); const dn = (p: V3): V3 => [p[0], p[1] - 0.03, p[2]]; face(m, dn(a), dn(b), dn(apex), dn(apex), -ox, -3, -oz); }
    }
  }

  /** Slatted bench centred at (u, v) running along v (or u), its back on side `back`. */
  bench(u: number, v: number, back: number, base = 0, alongU = false, len = 1.8) {
    if (this.far || !this.own(u, v)) return;
    const b = this.fine;
    const B = (a0: number, a1: number, c0: number, c1: number, h0: number, h1: number) => alongU ? this.box(b, u + a0, u + a1, v + c0 * back, v + c1 * back, base + h0, base + h1) : this.box(b, u + c0 * back, u + c1 * back, v + a0, v + a1, base + h0, base + h1);
    const l = len / 2;
    this.use(b, 'paintedMetal', DARK);
    for (const s of [-l + 0.15, l - 0.15]) { B(s - 0.03, s + 0.03, -0.2, 0.2, 0, 0.42); B(s - 0.03, s + 0.03, 0.18, 0.24, 0.42, 0.85); }
    this.use(b, 'paintedMetal', 0x4a4c4c);
    B(-l, l, -0.24, 0.22, 0.42, 0.47); B(-l, l, 0.2, 0.25, 0.58, 0.85);
  }

  /** Open frame holding a rink's scoreboard. */
  scoreboard(u: number, v: number, base: number) {
    if (this.far || !this.own(u, v)) return;
    const b = this.fine;
    this.use(b, 'paintedMetal', 0x2e3030);
    for (const d of [-0.4, 0.4]) this.box(b, u - 0.03, u + 0.03, v + d - 0.03, v + d + 0.03, base, base + 1.9);
    this.box(b, u - 0.04, u + 0.04, v - 0.43, v + 0.43, base + 1.84, base + 1.92);
    this.box(b, u - 0.03, u + 0.03, v - 0.4, v + 0.4, base + 1.05, base + 1.4);
    this.box(b, u - 0.25, u + 0.25, v - 0.43, v + 0.43, base, base + 0.05);
  }
}

function generic(Y: Yard) {
  const { q } = Y, S = SPORT[q.sport], dux = q.site === 'duxton', post = dux ? GREY : FENCE;
  if (S.fence && isRect(q.ci, q.f)) Y.part('fences', () => Y.fence({ H: (end) => (end || q.sport !== 0 ? S.fence : 3), post, kind: dux || q.sport !== 0 ? WELDED : CHAIN, wire: dux ? 0x70767a : q.sport !== 0 ? 0x5c6264 : 0x2e3a33, gate: 2 }));
  if (!Y.far) for (const [cu, cv] of centres(q)) {
    if (!Y.own(cu, cv) || !Y.free(Y.P(cu, cv), 1)) continue;
    fittings(Y, cu, cv, post);
  }
  if (q.lit) Y.part('masts', () => { for (const s of [-1, 1]) for (const t of mastsAlong(q)) Y.mast(t * Y.hl, s * (Y.hw + 0.5), -s); });
}

function fittings(Y: Yard, cu: number, cv: number, post: number) {
  const { q } = Y, S = SPORT[q.sport], hl = S.hl * q.k, hw = S.hw * q.k;
  if (q.sport === 0) Y.part('nets', () => Y.courtNet(cu, cv, hw + 0.9, 1.07, 1.07, 0.16, post));
  else if (q.sport === 3) Y.part('nets', () => Y.courtNet(cu, cv, hw + 0.6, 2.43, 1, 0.05, post));
  else if (q.sport === 4) Y.part('nets', () => Y.courtNet(cu, cv, hw + 0.3, 1.55, 0.76, 0.03, post));
  else if (q.sport === 1) Y.part('hoops', () => { for (const s of [-1, 1]) Y.hoop(cu, cv, s, hl, q.site === 'duxton'); });
  else Y.part('goals', () => { for (const s of [-1, 1]) Y.goal(cu, cv, s, hl); });
}

/** Singapore Cricket Club tennis courts. */
function clubTennis(Y: Yard) {
  const { hl, hw, m } = Y;
  Y.part('fences', () => Y.fence({ H: (end) => (end ? 3.8 : 3.2), post: CLUB_FENCE, kind: CHAIN, wire: 0x26302b, gate: 2, skirt: (si) => (si === 1 ? 2.2 : 0) }));
  if (!Y.far) for (const [cu, cv] of centres(Y.q)) if (Y.own(cu, cv)) fittings(Y, cu, cv, CLUB_FENCE);
  Y.part('masts', () => { for (const s of [-1, 1]) for (const t of mastsAlong(Y.q)) Y.mast(t * hl, s * (hw + 0.4), -s, { H: 11, tint: 0xe4e4e0, heads: 3 }); });
  // long green canopy over the spectators on the Padang side
  Y.part('canopy', () => {
    if (!Y.own(0, -hw - 2.2)) return;
    const v0 = -hw - 0.9, v1 = -hw - 4.1, L = 11, N = 6;
    for (let i = 0; i <= N; i++) {
      const u = -L + (2 * L * i) / N;
      Y.use(m, 'paintedMetal', CLUB_FENCE);
      if (!Y.far) { Y.post(m, u, v0 - 0.2, 0.06, 3.1); Y.post(m, u, v1 + 0.2, 0.06, 2.7); }
      if (i === N) break;
      const e = u + (2 * L) / N, A = Y.P(u, v0, 3.15), B = Y.P(e, v0, 3.15), C = Y.P(e, v1, 2.72), D = Y.P(u, v1, 2.72);
      Y.use(m, 'court', CANVAS, i % 2 ? 0.9 : 1); face(m, A, B, C, D, 0, 1, 0);
      Y.use(m, 'court', CANVAS, 0.55); face(m, A, B, C, D, 0, -1, 0);
      Y.use(m, 'court', CANVAS, 0.8);
      Y.strip(m, Y.P(u, v0), Y.P(e, v0), 2.9, 3.15); Y.strip(m, Y.P(u, v1), Y.P(e, v1), 2.47, 2.72);
      if (!Y.far) {
        Y.use(m, 'paintedMetal', CLUB_FENCE); bar(m, Y.P(u, v0 - 0.2, 3.05), Y.P(u, v1 + 0.2, 2.68), 0.08, 0.1);
        Y.bench(u + L / N, v1 + 1, -1, 0, true, 2.6);
      }
    }
    if (!Y.far) { Y.use(m, 'concrete', 0xd8d0c4); Y.box(m, -L, L, v1 + 0.1, v0 - 0.1, -0.1, 0.06); }
  });
}

/** Singapore Cricket Club multi-purpose court. */
function clubMulti(Y: Yard) {
  const { hl, hw } = Y;
  Y.part('fences', () => Y.fence({ H: () => SPORT[MULTI].fence, post: CLUB_FENCE, kind: CHAIN, wire: 0x26302b, gate: 2 }));
  if (!Y.far && Y.own(0, 0)) fittings(Y, 0, 0, CLUB_FENCE);
  Y.part('masts', () => { for (const s of [-1, 1]) for (const t of mastsAlong(Y.q)) Y.mast(t * hl, s * (hw + 0.4), -s, { H: 11, tint: 0xe4e4e0, heads: 3 }); });
  Y.part('umbrellas', () => {
    for (let i = 0; i < 6; i++) {
      const v = -12.5 + i * 5;
      Y.umbrella(-hl + 1.7, v, 0, i * 0.4);
      Y.bench(-hl + 0.8, v + 0.6, -1);
    }
  });
  if (!Y.far) Y.hedge(-hl - 0.7, -hw, -hl - 0.7, hw);
}

/** Singapore Cricket Club bowling green. */
function clubGreen(Y: Yard) {
  const { q, m, ctx } = Y, { hl, hw, bank, rise } = GREEN;
  const u0 = -hl + bank[0], u1 = hl - bank[1], v0 = -hw + bank[2], v1 = hw - bank[3];
  if (Y.own(0, 0)) {
    Y.part('green surround', () => {
      const g = ctx.mesh(CHANNEL), y = Y.P(0, 0)[1];
      courtSurface(g, q, 0);
      const Q = (u: number, v: number, h: number): V3 => { const [x, z] = toWorld(q.f, u, v); return [x, y + h, z]; };
      const top = (a: number, b: number, c: number, d: number) => {
        // sample the surround just outside the ditch so rounding never paints turf on it
        const iu = (u: number) => (u === u0 ? u - 0.02 : u === u1 ? u + 0.02 : u), iv = (v: number) => (v === v0 ? v - 0.02 : v === v1 ? v + 0.02 : v);
        face(g, Q(a, c, rise), Q(b, c, rise), Q(b, d, rise), Q(a, d, rise), 0, 1, 0, [iu(a), iv(c), iu(b), iv(c), iu(b), iv(d), iu(a), iv(d)]);
      };
      top(-hl, u0, -hw, hw); top(u1, hl, -hw, hw); top(u0, u1, -hw, v0); top(u0, u1, v1, hw);
      const wall = (a: number, c: number, b: number, d: number, nu: number, nv: number, mesh = m) => {
        const [nx, nz] = Y.dir(nu, nv), k = GREEN.ditch / 2;
        face(mesh, Q(a, c, -0.1), Q(b, d, -0.1), Q(b, d, rise), Q(a, c, rise), nx, 0, nz, [a + nu * k, c + nv * k, b + nu * k, d + nv * k, b + nu * k, d + nv * k, a + nu * k, c + nv * k]);
      };
      // the bank's inner face is lined like the ditch
      wall(u0, v0, u0, v1, 1, 0, g); wall(u1, v0, u1, v1, -1, 0, g); wall(u0, v0, u1, v0, 0, 1, g); wall(u0, v1, u1, v1, 0, -1, g);
      Y.use(m, 'concrete');
      wall(-hl, -hw, -hl, hw, -1, 0); wall(hl, -hw, hl, hw, 1, 0); wall(-hl, -hw, hl, -hw, 0, -1); wall(-hl, hw, hl, hw, 0, 1);
    });
  }
  Y.part('masts', () => { for (const s of [-1, 1]) for (const t of mastsAlong(q)) Y.mast(t * Y.hl, s * (hw + 0.3), -s, { H: 11, tint: 0xb4b8ba, heads: 3 }); });
  Y.part('umbrellas', () => {
    const r = rng(666);
    for (let i = 0; i < 6; i++) {
      const v = -8.6 + i * 4.3;
      Y.umbrella(-hl + 1.3, v, rise, r() * 0.8);
      Y.bench(-hl + 0.75, v + 0.3, -1, rise);
      if (i < 5) Y.scoreboard(-hl + 0.9, v + 2.15, rise);
    }
  });
  Y.part('store', () => {
    if (!Y.own(-hl + 1.4, -hw + 2.6)) return;
    Y.use(m, 'paintedMetal', 0x3d5a4c); Y.box(m, -hl + 0.5, -hl + 2.3, -hw + 1.4, -hw + 3.8, rise, rise + 1.5);
    Y.use(m, 'paintedMetal', 0x4a6a5a); Y.box(m, -hl + 0.4, -hl + 2.4, -hw + 1.3, -hw + 3.9, rise + 1.5, rise + 1.62, true);
  });
  if (!Y.far) {
    const o = 0.75;
    Y.hedge(-hl - o, -hw - o, -hl - o, hw + o);
    Y.hedge(-hl, -hw - o, hl, -hw - o);
    Y.hedge(-hl, hw + o, hl - 6, hw + o);
    Y.hedge(hl - 3, hw + o, hl, hw + o);
  }
}

const SITES = { 'club-tennis': clubTennis, 'club-multi': clubMulti, 'club-green': clubGreen, duxton: generic };

type Test = (p: number[], r?: number) => boolean;

/** Where fittings may stand. */
function room(ctx: TileCtx, L: Layout, G: TileGround, onRoad: (x: number, z: number) => boolean) {
  const { city, clear } = ctx, race = raceArea(clear);
  const free: Test = (p, r = 0.4) => {
    const [x, y, z] = p;
    if (!L.land(x, z) || G.inHole(x, z) || city.buildingAt(x, z) || onRoad(x, z)) return false;
    if (!clear.empty && (clear.blocked('props', x, z, r, y, y + 4) || clear.blocked('edges', x, z, r, y, y + 2) || clear.blocked('cut', x, z, r))) return false;
    return !race || race.heightAt(x, z, y, 4) === null;
  };
  const around = (q: Court): Test => {
    // photographed sites keep their known layout; only real obstructions stop them
    if (q.site) return (p) => free(p, 0.4);
    const walks = city.walksIn(q.ci.bb, 6).filter((w) => w.grade === 'ground' && w.owner !== 'none');
    const onWalk = (x: number, z: number) => walks.some((w) => { for (let i = 0; i + 5 < w.pts.length; i += 3) if (segDist(x, z, w.pts[i], w.pts[i + 2], w.pts[i + 3], w.pts[i + 5]) < (w.width || 2) / 2 + 0.5) return true; return false; });
    return (p, r = 0.8) => free(p, 0.4) && !onWalk(p[0], p[2]) && !occupied(city, p[0], p[2], r);
  };
  return { free, around };
}

/** Whether a court's surface takes the floodlight wash: only where at least one of its masts can stand. */
export function floodlit(ctx: TileCtx, L: Layout, G: TileGround, onRoad: (x: number, z: number) => boolean) {
  let R: ReturnType<typeof room> | null = null;
  return (q: Court) => {
    if (!q.lit || ctx.quality === 'low') return false;
    if (q.site) return true;
    const open = (R ??= room(ctx, L, G, onRoad)).around(q), hl = q.f.hl + q.apron - 0.1, hw = q.f.hw + q.apron - 0.1;
    return [-1, 1].some((s) => mastsAlong(q).some((t) => { const [x, z] = toWorld(q.f, t * hl, s * (hw + 0.5)); return open([x, ctx.city.ground(x, z), z], 0.6); }));
  };
}

/** Fencing, nets, goals and floodlight masts around the courts of a tile. */
export function buildCourtFittings(ctx: TileCtx, L: Layout, G: TileGround, courts: Map<CoverInfo, Court>, onRoad: (x: number, z: number) => boolean, tally?: Tally) {
  if (ctx.lod > 1 || ctx.quality === 'low') return;
  const { city, clear } = ctx, rich = ctx.lod === 0 && (ctx.quality === 'high' || ctx.quality === 'ultra'), far = ctx.lod > 0;
  const idx = coverIndex(city), g = garden(), bare: Clearing[] = [], { free, around } = room(ctx, L, G, onRoad);
  for (const c of city.coverIn(ctx.rect, 6)) {
    const q = courts.get(idx.get(c)!);
    if (!q || clear.isReplaced(c.geo)) continue;
    const { f } = q;
    if (city.buildingAt(f.cx, f.cz) && inPoly(c, f.cx, f.cz)) continue;
    const open = around(q);
    const other = (u: number, v: number) => city.coverAt(...toWorld(f, u, v)).some((o) => o !== c && courts.has(idx.get(o)!));
    if (!far && isRect(q.ci, f) && ctx.owns(f.cx, f.cz)) {
      // lawn grass stops at the edge of the playing surface; 'medians' spares the hedges planted alongside
      const a = f.hl + q.apron, b = f.hw + q.apron;
      bare.push({ polygon: [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => toWorld(f, u, v)), affects: 'medians', clearGrass: true, margin: 0 });
    }
    (q.site ? SITES[q.site] : generic)(new Yard(ctx, G, q, g, rich, far, free, open, other, tally));
  }
  if (g.lines.length || bare.length) ctx.plant({ lines: g.lines, clearances: bare as unknown as Planting['clearances'] });
}
