// Builds the edge hardware of one stretch from its plan.
import { rampProfile, type Track } from '../../../../sim/track';
import { Frame, Mesh, Rng, S, UP, board, cross, brake, chevron, dot, lerp, norm, sub, unit, type Pic, type V } from './mesh';
import type { Run, Stretch } from './plan';

type Prof = [number, number][];
export interface Built { solid: Mesh[]; veil: Mesh; cues: { s: number; side: number }[] }

/** Cached centreline of a stretch. */
export class Line {
  private c: Float64Array; private n: number;
  constructor(readonly t: Track, readonly s0: number, readonly s1: number) {
    this.n = Math.ceil(s1 - s0) + 81; this.c = new Float64Array(this.n * 7);
    for (let i = 0; i < this.n; i++) {
      const s = s0 - 40 + i, a = t.pointAt(0, s, 0), b = t.pointAt(0, s, 1), l = t.locateOn(0, a.x, a.y, a.z, s);
      this.c.set([a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, l.halfWidth], i * 7);
    }
  }
  private at(s: number, k: number) { const f = Math.min(this.n - 1.001, Math.max(0, s - this.s0 + 40)), i = Math.floor(f), u = f - i; return this.c[i * 7 + k]! * (1 - u) + this.c[i * 7 + 7 + k]! * u; }
  hw(s: number) { return this.at(s, 6); }
  p(s: number, d: number, h = 0): V { return [this.at(s, 0) + this.at(s, 3) * d, this.at(s, 1) + this.at(s, 4) * d + h, this.at(s, 2) + this.at(s, 5) * d]; }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s) + e), h); }
  /** Horizontal direction out of the road. */
  dir(s: number, side: number): V { return norm([this.at(s, 3) * side, 0, this.at(s, 5) * side]); }
}

const CONC = 0xa9a59e, PALE = 0xc4c3bf, GALV = 0x868a8e, DARK = 0x1c1c1d, ORANGE = 0xc85a1c;

export function buildEdges(t: Track, st: Stretch, L: Line, ground?: (x: number, z: number) => number): Built {
  const rng = new Rng(Math.round(st.s0)), D = t.data;
  const chunks = new Map<number, Mesh>(), veil = new Mesh();
  const cues: Built['cues'] = [];
  const trussAt = (s: number) => { let k = st.truss[0]![1]; for (const [a, b] of st.truss) if (s >= a) k = b; return k; };

  // Light state of the piece being built.
  let cur = { s: 0, side: 1, y: 0, o: [0, 0, 0] as V, d: [1, 0, 0] as V, k: 1 };
  const light = (p: V, n: V) => {
    const { s, side, y, o, d, k } = cur, h = p[1] - y, e = (p[0] - o[0]) * d[0] + (p[2] - o[2]) * d[2];
    const inward = -(n[0] * d[0] + n[2] * d[2]);
    // Walls opposite the truss take the most light.
    const face = st.hostCues ? 1.1 : trussAt(s) === side ? 0.78 : 1.08;
    const swell = 0.9 + 0.12 * Math.sin(s / 3.6) + 0.06 * Math.sin(s / 13 + side);
    let f: number;
    if (side === 0) f = (0.62 + 0.5 * Math.max(n[1], 0)) * (0.75 + 0.3 * Math.min(1, Math.max(0, h / 0.4)));
    else {
      const flat = Math.sqrt(Math.max(0, 1 - n[1] * n[1]));
      const sideK = inward > 0 ? 0.62 + 0.38 * inward : 0.62 + 0.5 * inward;
      f = Math.max(n[1], 0) * 1.25 + flat * sideK * face + Math.max(-n[1], 0) * 0.2;
      f *= 0.72 + 0.33 * Math.min(1, Math.max(0, h / 1.2));
      if (h > 2.5) f *= 1 - 0.25 * Math.min(1, (h - 2.5) / 3);
      if (e > 0.9) f *= Math.max(0.3, 1 - (e - 0.9) * 0.22);
    }
    return f * swell * st.gain * k;
  };
  veil.light = light;
  const use = (s: number, side: number, k = 1) => {
    const c = Math.floor((s - st.s0) / 180);
    let g = chunks.get(c); if (!g) { chunks.set(c, (g = new Mesh())); g.light = light; }
    const o = side ? L.out(s, side, 0) : L.p(s, 0);
    cur = { s, side, y: o[1], o, d: L.dir(s, side || 1), k };
    return g;
  };

  const rides = D.wallRides.filter((w) => w.path === 0);
  const walled = (s: number, side: number) => {
    const q = t.sampleAt(0, s);
    return q.solid && (side > 0 ? q.wallL && !q.rideL : q.wallR && !q.rideR) && !rides.some((w) => w.side === side && s > w.s0 - 6 && s < w.s1 + 3);
  };
  const hops = D.ramps.filter((r) => r.path === 0 && r.width > 12 && r.s > st.s0 && r.s - r.length < st.s1);
  const rise = (s: number) => { for (const r of hops) if (s > r.s - r.length && s <= r.s) return rampProfile(r.height, (s - (r.s - r.length)) / r.length); return 0; };

  /** Sweep [out, up] along an edge. */
  const sweep = (g: Mesh, a: number, b: number, side: number, prof: Prof, ao: number[] = [], step = 4.2, lift = false) => {
    const n = Math.max(1, Math.ceil((b - a) / step - 0.01));
    const P = (s: number, q: [number, number]) => L.out(s, side, q[0], q[1] + (lift ? rise(s) : 0));
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const A = prof[k]!, B = prof[k + 1]!, l = Math.hypot(B[0] - A[0], B[1] - A[1]), k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      for (let i = 0; i < n; i++) {
        const u = a + ((b - a) * i) / n, v = a + ((b - a) * (i + 1)) / n;
        const d = L.dir((u + v) / 2, side), no = -(B[1] - A[1]), nh = B[0] - A[0];
        g.face(P(u, A), P(v, A), P(v, B), P(u, B), [d[0] * no, nh, d[2] * no], k0, k1, [u, acc, v, acc, v, acc + l, u, acc + l]);
      }
      acc += l;
    }
  };
  const cap = (g: Mesh, s: number, side: number, e0: number, e1: number, h0: number, h1: number, fwd: number, lift = false) => {
    const r = lift ? rise(s) : 0, f = sub(L.p(s + fwd, 0), L.p(s, 0));
    g.face(L.out(s, side, e0, h0 + r), L.out(s, side, e1, h0 + r), L.out(s, side, e1, h1 + r), L.out(s, side, e0, h1 + r), f, 0.6, 1);
  };
  /** Frame on the edge facing the road, rolled to follow the grade. */
  const frame = (a: number, b: number, side: number, e: number, h = 0) => {
    const p = L.out(a, side, e, h + rise(a)), q = L.out(b, side, e, h + rise(b)), m = lerp(p, q, 0.5), dd = sub(q, p), d = L.dir((a + b) / 2, side);
    let nx = -dd[2], nz = dd[0]; if (nx * d[0] + nz * d[2] > 0) { nx = -nx; nz = -nz; }
    const f = new Frame(m, nx, nz), w = Math.hypot(dd[0], dd[2]);
    return { f: f.roll((dd[1] / w) * (dot(dd, f.x) > 0 ? 1 : -1)), hw: w / 2 };
  };
  const shade = (a: number, b: number, side: number, e: number, w = 0.9, k = 0.55) => {
    veil.m(S.shade, 0, 1, k);
    const n = Math.max(1, Math.ceil((b - a) / 4));
    for (let i = 0; i < n; i++) {
      const u = a + ((b - a) * i) / n, v = a + ((b - a) * (i + 1)) / n, y = 0.09;
      veil.quad(L.out(u, side, e, y + rise(u)), L.out(v, side, e, y + rise(v)), L.out(v, side, e - w, y + rise(v)), L.out(u, side, e - w, y + rise(u)), 1, 1, [0, 0, 1, 0, 1, 1, 0, 1]);
    }
  };

  // Race cues on the outside of bends.
  const corners = D.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.s1 > st.s0 && c.s0 - 70 < st.s1);
  const cueAt: { s: number; side: number; pic: Pic; w: number; h: number }[] = [];
  const tight = !!st.hostCues;
  corners.forEach((c, ci) => {
    if (tight) return;
    const side = -c.dir, n = Math.min(5, Math.max(2, Math.round(c.length / 24)));
    for (let j = 0; j < n; j++) cueAt.push({ s: c.s0 + c.length * (0.2 + (0.65 * j) / (n - 1)), side, pic: chevron(c.dir), w: 4.2, h: 1.05 });
    // A bend that opens into a side road gets its boards on the wall that is left.
    const ok = (s: number) => walled(s - 2, side) && walled(s + 2, side);
    const mine = cueAt.slice(-n);
    if (mine.some((q) => !ok(q.s))) for (let s = c.s0 + 3; s < c.s1 + 6; s += 2) {
      if (ok(s) && !cueAt.some((q) => q.side === side && q.w > 2 && ok(q.s) && Math.abs(q.s - s) < 14)) cueAt.push({ s, side, pic: chevron(c.dir), w: 4.2, h: 1.05 });
    }
    const prev = ci ? corners[ci - 1]!.s1 : -1e9;
    for (let i = 0; i < 3; i++) { const s = c.s0 - 54 + i * 16; if (s > prev + 8) cueAt.push({ s, side, pic: brake(i), w: 1.1, h: 1.1 }); }
  });
  const live = cueAt.filter((c) => c.s > st.s0 + 3 && c.s < st.s1 - 3 && walled(c.s - 2, c.side) && walled(c.s + 2, c.side));
  const nearCue = (s: number, side: number, r = 4) => live.some((c) => c.side === side && Math.abs(c.s - s) < r + c.w / 2);


  const fenceLine = new Map<string, number>();
  const fence = (g: Mesh, a: number, b: number, side: number, e: number, y0: number, last: boolean, i: number) => {
    const H = 3.5, T = 4.05, c = 0.5;
    const P = (s: number, k: number): V => (k === 0 ? L.out(s, side, e, y0) : k === 1 ? L.out(s, side, e, H) : L.out(s, side, e - c, T));
    const steel = tight ? 0xa8acb0 : GALV, pr = tight ? 0.08 : 0.055;
    g.m(S.galv, steel);
    for (const s of last ? [a, b] : [a]) {
      // One post per block joint.
      g.bar(P(s, 0), P(s, 1), pr, 4, 0.8); g.bar(P(s, 1), P(s, 2), pr * 0.82, 4);
      const { f } = frame(s - 0.2, s + 0.2, side, e, y0);
      g.box(f, -0.16, 0, -0.1, 0.16, 0.04, 0.1);
      if (i % 6 === 2) { g.m(S.flat, 0xa8231c); g.box(f, -0.15, 2.5 - y0, 0.06, 0.15, 2.9 - y0, 0.1); g.m(S.galv, steel); }
    }
    g.bar(P(a, 2), P(b, 2), 0.028, 4); g.bar(P(a, 1), P(b, 1), 0.02, 3);
    for (const y of tight ? [1.6, 2.25, 2.9] : [1.7, 2.6]) g.bar(L.out(a, side, e - 0.06, y), L.out(b, side, e - 0.06, y), 0.012, 3);
    veil.m(S.mesh, 0x8a8d90);
    veil.quad(P(a, 0), P(b, 0), P(b, 1), P(a, 1), 1, 1, [a, y0, b, y0, b, H, a, H]);
    veil.quad(P(a, 1), P(b, 1), P(b, 2), P(a, 2), 1, 1, [a, H, b, H, b, H + 0.75, a, H + 0.75]);
  };

  /** Sweep that maps one picture over the whole run, bottom to top of the profile. */
  const mapped = (g: Mesh, a: number, b: number, side: number, prof: Prof, ao: number[] = [], step = 4.2, flip = false, v0 = 0, v1 = 1) => {
    const n = Math.max(1, Math.ceil((b - a) / step - 0.01)), d = L.dir((a + b) / 2, side);
    const fwd = (dot(cross(d, UP), sub(L.p(b, 0), L.p(a, 0))) > 0) !== flip;
    const acc = [0]; for (let k = 1; k < prof.length; k++) acc.push(acc[k - 1]! + Math.hypot(prof[k]![0] - prof[k - 1]![0], prof[k]![1] - prof[k - 1]![1]));
    const tot = acc[acc.length - 1]!, Y = (k: number) => v0 + ((v1 - v0) * acc[k]!) / tot, X = (i: number) => (fwd ? i / n : 1 - i / n);
    const P = (s: number, q: [number, number]) => L.out(s, side, q[0], q[1]);
    for (let k = 0; k < prof.length - 1; k++) {
      const A = prof[k]!, B = prof[k + 1]!, no = -(B[1] - A[1]), nh = B[0] - A[0];
      for (let i = 0; i < n; i++) {
        const u = a + ((b - a) * i) / n, v = a + ((b - a) * (i + 1)) / n;
        g.face(P(u, A), P(v, A), P(v, B), P(u, B), [d[0] * no, nh, d[2] * no], ao[k] ?? 1, ao[k + 1] ?? 1, [X(i), Y(k), X(i + 1), Y(k), X(i + 1), Y(k + 1), X(i), Y(k + 1)]);
      }
    }
  };

  /** Precast unit with forklift notches and its own photographed face. */
  const block = (g: Mesh, a: number, b: number, side: number, step: number, e = 0, top = 1.05, deep = 0.6, col = tight ? 0xc4c6c8 : CONC) => {
    const o = e + rng.r(0, 0.02), j = tight ? 0.035 : 0.02, k = tight ? rng.r(0.84, 1.1) : rng.r(0.9, 1.06), w = b - a, pic = unit(tight ? [0, 1, 3, 2, 1][rng.i(5)]! : rng.i(3)), flip = rng.f() < 0.5;
    const back = o + deep;
    g.unit(pic, col, k);
    mapped(g, a + j, b - j, side, [[o + 0.02, 0.14], [o + 0.08, 0.28], [o + 0.1, top - 0.05]], [0.75, 0.9, 1], step, flip, 0.12, 1);
    g.m(S.conc, col, k);
    sweep(g, a + j, b - j, side, [[o + 0.1, top - 0.05], [o + 0.14, top], [back - 0.16, top], [back - 0.12, top - 0.05], [back, -0.4]], [1, 1, 1, 1, 0.6], step);
    const cuts = [a + j, a + w * 0.25 - 0.17, a + w * 0.25 + 0.17, a + w * 0.75 - 0.17, a + w * 0.75 + 0.17, b - j];
    for (let i = 0; i < 5; i++) {
      if (i % 2) { g.m(S.flat, DARK); sweep(g, cuts[i]!, cuts[i + 1]!, side, [[o + 0.25, -0.2], [o + 0.25, 0.14]]); }
      else { g.m(S.conc, col, k * 0.8); sweep(g, cuts[i]!, cuts[i + 1]!, side, [[o, -0.4], [o, 0.1], [o + 0.02, 0.14]], [0.55, 0.7, 0.75]); }
    }
    g.m(S.flat, DARK); sweep(g, b - j, b + j, side, [[e + 0.08, -0.2], [e + 0.18, top - 0.05], [back - 0.14, top - 0.05], [back - 0.04, -0.2]]);
  };

  /** A picture bent along the edge, keeping its proportions. */
  const bent = (g: Mesh, a: number, b: number, side: number, e: number, y0: number, h: number, pic: Pic, k = 0.72, glow = 0) => {
    g.image(pic, k, glow);
    mapped(g, a, b, side, [[e, y0], [e, y0 + h]], [0.85, 1], 1.2);
  };
  /** Framed board on a wall face, set slightly off its neighbours. */
  const faced = (g: Mesh, a: number, b: number, side: number, e: number, y0: number, h: number, pic: Pic, step: number) => {
    const o = e + rng.r(-0.012, 0.012), y = y0 + rng.r(-0.01, 0.01);
    g.m(S.flat, 0x26272a); sweep(g, a + 0.03, b - 0.03, side, [[o + 0.12, y - 0.02], [o, y - 0.02], [o, y + h + 0.02]], [0.7, 0.8, 1], step);
    bent(g, a + 0.06, b - 0.06, side, o - 0.012, y, h, pic, rng.r(0.68, 0.78));
    g.m(S.galv, 0x74787c); sweep(g, a + 0.02, b - 0.02, side, [[o, y + h + 0.01], [o - 0.04, y + h + 0.01], [o - 0.04, y + h + 0.06], [o + 0.16, y + h + 0.06]], [], step);
  };
  const hung = (g: Mesh, a: number, b: number, side: number, e: number, pic: Pic, y0 = 1.3, h = 1.5) => {
    g.m(S.cloth, 0x2a2b2d);
    sweep(g, a, b, side, [[e + 0.02, y0 - 0.05], [e + 0.02, y0 + h + 0.05]], [], 1.5); sweep(g, a, b, side, [[e + 0.06, y0 + h + 0.05], [e + 0.06, y0 - 0.05]], [], 1.5);
    bent(g, a + 0.04, b - 0.04, side, e, y0, h, pic);
    g.m(S.galv, GALV); sweep(g, a, b, side, [[e + 0.06, y0 + h + 0.05], [e - 0.03, y0 + h + 0.05], [e - 0.03, y0 + h + 0.11], [e + 0.08, y0 + h + 0.11]], [], 1.5);
  };

  const kerb = (g: Mesh, a: number, b: number, side: number, e: number, w = 0.25) => {
    const n = Math.max(1, Math.round(b - a));
    for (let i = 0; i < n; i++) {
      g.m(S.conc, (Math.round(a) + i) % 2 ? 0x2e2e2e : 0xb4b4b0, rng.r(0.9, 1.05));
      sweep(g, a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n, side, [[e, -0.3], [e, 0.15], [e + 0.04, 0.19], [e + w, 0.19]], [0.7, 1, 1, 1]);
    }
  };
  /** Clipped shrubs as overlapping rounded clumps. */
  const shrubs = (g: Mesh, a: number, b: number, side: number, e: number, y: number, r: number, h: number, tint: number) => {
    const n = Math.max(2, Math.round((b - a) / (r * 1.1)));
    for (let i = 0; i < n; i++) {
      const s = a + ((b - a) * (i + 0.5)) / n, c = L.out(s, side, e + rng.r(-0.04, 0.04), y), R = r * rng.r(0.9, 1.15), H = h * rng.r(0.85, 1.12), rot = rng.r(0, 6);
      g.m(S.hedge, tint, rng.r(1.0, 1.35));
      const ring = (q: number, k: number): V => { const [rr, hh] = [[0.8, 0], [1, 0.5], [0.7, 0.88], [0.15, 1]][k]!; const t = rot + (q / 6) * Math.PI * 2; return [c[0] + Math.cos(t) * rr! * R, c[1] + hh! * H, c[2] + Math.sin(t) * rr! * R]; };
      const ao = [0.45, 0.8, 1, 1];
      for (let q = 0; q < 6; q++) for (let k = 0; k < 3; k++) {
        const t = rot + ((q + 0.5) / 6) * Math.PI * 2, u = s + q * R;
        g.face(ring(q, k), ring(q + 1, k), ring(q + 1, k + 1), ring(q, k + 1), [Math.cos(t), k * 0.8, Math.sin(t)], ao[k]!, ao[k + 1]!, [u, k * 0.3, u + R, k * 0.3, u + R, k * 0.3 + 0.3, u, k * 0.3 + 0.3]);
      }
    }
  };
  const beam = (g: Mesh, a: number, b: number, side: number, e: number, y: number, step: number) => {
    g.m(S.galv, 0xa4a8ac);
    sweep(g, a, b, side, [[e + 0.07, y], [e, y + 0.05], [e, y + 0.11], [e + 0.08, y + 0.17], [e, y + 0.23], [e, y + 0.29], [e + 0.07, y + 0.34]], [0.7, 1, 1, 0.55, 1, 1, 1], step);
    sweep(g, a, b, side, [[e + 0.07, y + 0.34], [e + 0.11, y + 0.17], [e + 0.07, y]], [], step);
  };

  const piece = (r: Run, side: number, s0: number, s1: number) => {
    const n = Math.max(1, Math.round((s1 - s0) / 4)), U = (s1 - s0) / n, list = r.boards ?? [];
    const pick = (l: number[], k: number) => board(l[(k + (side > 0 ? 0 : 1)) % l.length]!);
    for (let i = 0; i < n; i++) {
      const a = s0 + i * U, b = a + U, mid = (a + b) / 2, g = use(mid, side);
      const step = Math.abs(t.sampleAt(0, mid).curvature) > 0.006 || rise(mid) > 0 || rise(b + 1) > 0 ? 1.2 : 4.2;
      const grp = Math.floor(i / 6), pic = list.length ? pick(list, grp) : null;
      const gap = i % 24 === 23; // marshal gap
      let fe = 0.42, fy = 1.05;
      switch (r.kind) {
        case 'plain': case 'boards': {
          block(g, a, b, side, step);
          if (pic && gap && !tight) { g.m(S.foam, ORANGE); sweep(g, a + 0.02, b - 0.02, side, [[-0.02, 0.05], [-0.02, 1.0], [0.1, 1.08], [0.5, 1.08]], [0.7, 1, 1, 1], step); }
          else if (pic && (r.kind === 'boards' || i % (tight ? 5 : 4) < 2)) faced(g, a, b, side, 0, 0.14, 0.84, pic, step);
          shade(a, b, side, 0);
          break;
        }
        case 'impact': {
          // Two rows: grooved grey blocks in front, red behind.
          const m = Math.max(2, Math.round(U / 1.5)), w = U / m;
          const banded = r.banded && Math.floor(i / 2) % 2 === 0;
          for (let k = 0; k < m; k++) {
            const u = a + k * w + 0.025, v = u + w - 0.05, e = -0.55, yk = tight ? 0.9 : 1;
            g.m(S.foam, banded ? 0x9c2a22 : 0xb0b0ac, rng.r(0.9, 1.05));
            const body: Prof = [[e + 0.04, -0.1], [e, 0.1], [e, 0.36], [e + 0.05, 0.4], [e, 0.44], [e, 0.72], [e + 0.05, 0.76], [e, 0.8], [e, 1.06], [e + 0.08, 1.14], [e + 0.58, 1.14]];
            sweep(g, u, v, side, body.map(([x, y]) => [x, y * yk]), [0.6, 0.75, 0.95, 0.5, 0.95, 1, 0.5, 1, 1, 1, 1]);
            cap(g, u, side, e + 0.02, e + 0.58, 0, 1.1 * yk, -1); cap(g, v, side, e + 0.02, e + 0.58, 0, 1.1 * yk, 1);
            if (tight) { g.m(S.flat, DARK); sweep(g, v, v + 0.05, side, [[e + 0.15, 0], [e + 0.15, 0.98], [0.1, 1.0]]); continue; }
            g.m(S.foam, 0xa0281f, rng.r(0.9, 1.05));
            sweep(g, u, v, side, [[e + 0.6, 0.9], [e + 0.6, 1.14], [e + 0.68, 1.22], [e + 1.15, 1.22], [e + 1.2, -0.3]]);
            g.m(S.flat, DARK); sweep(g, v, v + 0.05, side, [[e + 0.15, 0], [e + 0.15, 1.08], [e + 1.1, 1.15]]);
          }
          if (pic && i % 4 < 3 && !banded) bent(g, a + 0.3, b - 0.3, side, -0.565, 0.14, (U - 0.6) / 4.2, pic);
          shade(a, b, side, -0.55, 1.1, 0.6);
          if (tight) { block(g, a, b, side, step, 0.05, 1.05, 0.6); fe = 0.5; break; }
          fe = 0.85; fy = 1.1;
          g.m(S.conc, CONC, 0.8); sweep(g, a, b, side, [[0.65, -0.4], [0.65, 1.1], [1.05, 1.1], [1.05, -0.4]], [], step);
          break;
        }
        case 'parapet': {
          const k = rng.r(0.88, 1.05), j = 0.02, face = [4, 5, 0, 4, 3, 5][i % 6]!;
          g.m(S.pale, PALE, k * 0.85); sweep(g, a + j, b - j, side, [[0, -0.4], [0, 0.05]], [0.6, 0.7], step);
          g.unit(unit(face), PALE, k);
          mapped(g, a + j, b - j, side, [[0, 0.05], [0, 0.14], [0.12, 0.32], [0.18, 0.88]], [0.7, 0.82, 0.95, 1], step, i % 2 === 1);
          g.m(S.pale, PALE, k); sweep(g, a + j, b - j, side, [[0.18, 0.88], [0.22, 0.92], [0.48, 0.92], [0.52, 0.88], [0.56, -0.6]], [1, 1, 1, 1, 0.6], step);
          g.m(S.flat, DARK); sweep(g, b - j, b + j, side, [[0.05, -0.2], [0.24, 0.88], [0.5, 0.88]]);
          // Reflector on the coping.
          if (i % 2) { g.m(S.glow, 0xffa040, 1, 1.6); sweep(g, mid - 0.08, mid + 0.08, side, [[0.165, 0.78], [0.172, 0.85]]); }
          // Grated drain along the foot.
          g.m(S.grate, 0x55585a); sweep(g, a, b, side, [[-0.3, 0.06], [0, 0.07]], [], step);
          shade(a, b, side, -0.3, 0.6, 0.4);
          if (pic && i % 10 < 5) {
            g.m(S.flat, 0x26272a); sweep(g, a + 0.1, b - 0.1, side, [[0.1, 0.18], [-0.01, 0.18], [-0.01, 0.9]], [0.7, 0.8, 1], step);
            bent(g, a + 0.13, b - 0.13, side, -0.02, 0.2, 0.68, pic, rng.r(0.68, 0.76));
            g.m(S.galv, 0x74787c); sweep(g, a + 0.1, b - 0.1, side, [[-0.01, 0.89], [-0.05, 0.89], [-0.05, 0.93], [0.2, 0.93]], [], step);
          }
          if (!r.fence) {
            g.m(S.galv, 0xb4b8bc);
            for (const s of [a, mid]) { g.bar(L.out(s, side, 0.36, 0.92), L.out(s, side, 0.36, 1.34), 0.035, 4); }
            for (const y of [1.12, 1.32]) g.bar(L.out(a, side, 0.32, y), L.out(b, side, 0.32, y), 0.035, 6);
          }
          fe = 0.38; fy = 0.92;
          break;
        }
        case 'guard': {
          // The road's own guard rail stays in front of the race wall.
          const sh = tight ? -0.22 : 0;
          kerb(g, a, b, side, -0.3 + sh, 0.2);
          g.m(S.hedge, 0x8a9070, 0.6); sweep(g, a, b, side, [[-0.1 + sh, 0.17], [0.45 + sh, 0.17]], [], step);
          block(g, a, b, side, step, 0.42 + sh, 1.1, 0.55);
          beam(g, a, b, side, 0.02 + sh, 0.46, step);
          g.m(S.galv, 0x8c9094);
          for (const s of [a, mid]) { const { f } = frame(s - 0.1, s + 0.1, side, 0.2 + sh); g.box(f, -0.06, 0.1, -0.07, 0.06, 0.84, 0.07, 0.7); }
          shade(a, b, side, -0.3 + sh, 0.7, 0.45);
          fe = 0.8 + sh; fy = 1.1;
          break;
        }
        case 'median': {
          // Striped kerb and clipped planting of the median, closed by a concrete wall.
          kerb(g, a, b, side, -0.35, 0.2);
          g.m(S.conc, 0x4a4038, 0.8); sweep(g, a, b, side, [[-0.15, 0.17], [0.5, 0.17]], [], step);
          block(g, a, b, side, step, 0.48, 1.05, 0.5);
          if (pic && i % 4 < 3) faced(g, a, b, side, 0.48, 0.22, 0.78, pic, step);
          else shrubs(g, a, b, side, 0.14, 0.15, 0.32, 0.48, r.leaf ?? 0xffffff);
          // Dark vertical-bar railing on the wall.
          g.m(S.flat, 0x22302a);
          for (const y of [1.18, 1.6]) g.bar(L.out(a, side, 0.72, y), L.out(b, side, 0.72, y), 0.022, 4);
          for (let s = a; s < b - 0.05; s += 0.3) g.bar(L.out(s, side, 0.72, 1.05), L.out(s, side, 0.72, 1.64), 0.013, 3);
          shade(a, b, side, -0.35, 0.7, 0.45);
          fe = 0.88; fy = 1.05;
          break;
        }
      }
      fenceLine.set(`${Math.floor(mid / 2)}:${side}`, fe);
      if (r.fence) fence(g, a, b, side, fe, fy, i === n - 1, i);
      // Banners in runs with gaps between, as in the photographs.
      const on = i % 8 < 6 && i % 2 === 0 && i + 1 < n;
      if (r.hang && on && !nearCue(b, side, U)) {
        const hp = pick(r.hang, Math.floor(i / 8));
        if (r.low) hung(g, a + 1.2, b + U - 1.2, side, fe - 0.14, hp, 1.3, 1.25);
        else hung(g, a + 0.6, b + U - 0.6, side, fe - 0.14, hp, 1.35, 1.55);
      }
      if (r.back) {
        // Framed hoarding behind the fence closes the open side of the bend.
        const e = 3.2, p = L.out(mid, side, e), gy = ground ? Math.min(p[1], ground(p[0], p[2])) : p[1];
        g.m(S.cloth, 0x34363a); sweep(g, a, b, side, [[e, gy - p[1] - 0.3], [e, 3.4]], [0.6, 1], 1.5);
        const hl = r.hang ?? list;
        if (hl.length && i % 2 === 0 && i + 1 < n) bent(g, a + 0.4, b + U - 0.4, side, e - 0.03, 1.5, 1.7, pick(hl, grp + 1), 0.6);
        g.m(S.galv, 0x707478); g.bar(L.out(a, side, e - 0.06, 0), L.out(a, side, e - 0.06, 3.5), 0.06, 4);
        sweep(g, a, b, side, [[e, 3.4], [e - 0.1, 3.4], [e - 0.1, 3.5], [e + 0.1, 3.5]], [], 1.5);
      }
    }
    // End caps.
    for (const [s, d] of [[s0, -1], [s1, 1]] as const) {
      const g = use(s, side); g.m(S.foam, r.kind === 'parapet' ? PALE : ORANGE);
      const e = r.kind === 'impact' ? -0.55 : r.kind === 'guard' ? (tight ? 0.2 : 0.42) : r.kind === 'median' ? 0.42 : 0;
      cap(g, s, side, e, e + 0.55, -0.3, r.kind === 'parapet' ? 0.9 : 1.03, d);
    }
  };

  for (const r of st.runs) for (const side of r.side ? [r.side] : [1, -1]) {
    let a = -1;
    for (let s = r.s0; s <= r.s1 + 1; s++) {
      const on = s <= r.s1 && walled(Math.min(s, r.s1), side);
      if (on && a < 0) a = s;
      if (!on && a >= 0) { const b = Math.min(r.s1, s - 1); if (b - a > 3) piece(r, side, a, b); a = -1; }
    }
  }

  for (const c of live) {
    const fe = fenceLine.get(`${Math.floor(c.s / 2)}:${c.side}`) ?? fenceLine.get(`${Math.floor(c.s / 2) + 1}:${c.side}`) ?? fenceLine.get(`${Math.floor(c.s / 2) - 1}:${c.side}`);
    if (fe === undefined) continue;
    const g = use(c.s, c.side, 1.25), { f } = frame(c.s - c.w / 2, c.s + c.w / 2, c.side, fe - 0.3), w = c.w / 2, y = 1.45;
    g.m(S.flat, 0x202124); g.box(f, -w - 0.06, y - 0.06, -0.1, w + 0.06, y + c.h + 0.06, 0, 1, true);
    g.image(c.pic, 0.85, 0.12); g.panel(f, -w, y, w, y + c.h, 0.012);
    if (c.w > 2) { g.m(S.glow, 0xffa020, 1, 5); g.box(f, -0.1, y + c.h + 0.06, -0.1, 0.1, y + c.h + 0.24, 0.05); }
    cues.push({ s: c.s, side: c.side });
  }

  // Grind rails become the low concrete divider of the real road, capped by a steel grinding edge.
  for (const r of D.rails) {
    if (r.path !== 0 || r.s1 < st.s0 || r.s0 > st.s1) continue;
    const len0 = r.s1 - r.s0, n = Math.round(len0 / 2.5), U = len0 / n, d = r.offset;
    const taper = (s: number) => Math.min(1, 0.55 + Math.min(s - r.s0, r.s1 - s) / 4);
    const at = (s: number, o: number, h: number) => L.p(s, d + o * taper(s), h);
    const prof: Prof = [[0.42, -0.1], [0.42, 0.1], [0.38, 0.14], [0.24, 0.15], [0.17, 0.34], [0.14, 0.37]];
    const ao = [0.6, 0.85, 1, 0.75, 1, 1];
    for (let i = 0; i < n; i++) {
      const a = r.s0 + i * U + 0.02, b = a + U - 0.04, g = use(a + U / 2, 0), m = (a + b) / 2, end = i === 0 || i === n - 1, k = rng.r(0.9, 1.06);
      for (const sd of [1, -1]) {
        const dir = L.dir(m, sd);
        for (let q = 0; q < prof.length - 1; q++) {
          const A = prof[q]!, B = prof[q + 1]!, Q = (s: number, p: [number, number]) => at(s, sd * p[0], p[1]);
          const to: V = [dir[0] * (B[1] - A[1]), A[0] - B[0], dir[2] * (B[1] - A[1])];
          if (q === 3 || q === 0) {
            if (end) g.image(unit(7), 0.8); else g.unit(unit(6), 0xb4b0aa, k);
            g.face(Q(a, A), Q(b, A), Q(b, B), Q(a, B), to, ao[q]!, ao[q + 1]!, q === 3 ? [0, 0.3, 1, 0.3, 1, 1, 0, 1] : [0, 0, 1, 0, 1, 0.3, 0, 0.3]);
          } else { g.m(S.conc, 0xb0ada8, k); g.face(Q(a, A), Q(b, A), Q(b, B), Q(a, B), to, ao[q]!, ao[q + 1]!, [a, q, b, q, b, q + 0.15, a, q + 0.15]); }
        }
        // A lit strip set into the steel cap carries the traversal cue.
        g.m(S.glow, 0x7a58e8, 1, 1.1);
        g.face(at(m - 0.6, sd * 0.103, 0.385), at(m + 0.6, sd * 0.103, 0.385), at(m + 0.6, sd * 0.094, 0.412), at(m - 0.6, sd * 0.094, 0.412), dir);
        veil.m(S.shade, 0, 1, 0.55);
        veil.quad(at(a, sd * 0.4, 0.07), at(b + 0.04, sd * 0.4, 0.07), at(b + 0.04, sd * 1.0, 0.07), at(a, sd * 1.0, 0.07), 1, 1, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
      g.m(S.conc, 0xb0ada8, k); g.face(at(a, -0.14, 0.37), at(b, -0.14, 0.37), at(b, 0.14, 0.37), at(a, 0.14, 0.37), UP);
      g.m(S.flat, DARK); g.face(at(b, -0.3, 0.1), at(b + 0.04, -0.3, 0.1), at(b + 0.04, 0.3, 0.1), at(b, 0.3, 0.1), UP);
      g.face(at(b, -0.12, 0.33), at(b + 0.04, -0.12, 0.33), at(b + 0.04, 0.12, 0.33), at(b, 0.12, 0.33), UP);
      // Flat steel cap.
      g.m(S.galv, 0xb4b8bc);
      const c0 = a - 0.02, c1 = b + 0.02;
      g.face(at(c0, -0.08, 0.43), at(c1, -0.08, 0.43), at(c1, 0.08, 0.43), at(c0, 0.08, 0.43), UP, 1, 1, [c0, 0, c1, 0, c1, 0.16, c0, 0.16]);
      for (const sd of [1, -1]) g.face(at(c0, sd * 0.1, 0.37), at(c1, sd * 0.1, 0.37), at(c1, sd * 0.08, 0.43), at(c0, sd * 0.08, 0.43), L.dir(m, sd), 0.7, 1);
      g.m(S.glow, 0x7a58e8, 1, 0.8); g.face(at(m - 0.6, -0.018, 0.436), at(m + 0.6, -0.018, 0.436), at(m + 0.6, 0.018, 0.436), at(m - 0.6, 0.018, 0.436), UP);
      if (end) {
        const s = i === 0 ? a : b, to = sub(L.p(i === 0 ? s - 1 : s + 1, 0), L.p(s, 0));
        g.image(unit(7), 0.8);
        g.face(at(s, -0.42, -0.05), at(s, 0.42, -0.05), at(s, 0.42, 0.14), at(s, -0.42, 0.14), to, 0.8, 1, [0, 0, 0.4, 0, 0.4, 0.5, 0, 0.5]);
        g.face(at(s, -0.24, 0.14), at(s, 0.24, 0.14), at(s, 0.15, 0.4), at(s, -0.15, 0.4), to, 1, 1, [0, 0, 0.3, 0, 0.3, 1, 0, 1]);
        if (i === 0) {
          // Entry beacon on the nose.
          const p = at(s + 0.5, 0, 0.43), up = (h: number): V => [p[0], p[1] + h, p[2]];
          g.m(S.flat, DARK); g.bar(p, up(0.06), 0.1, 8);
          g.m(S.glow, 0x7a58e8, 1, 1.6); g.bar(up(0.06), up(0.16), 0.08, 8, 1, 0.06); g.bar(up(0.16), up(0.19), 0.06, 8, 1, 0.01);
        }
        g.m(S.glow, 0x7a58e8, 1, 1.2); const q = s + (i === 0 ? -0.01 : 0.01);
        g.face(at(q, -0.1, 0.37), at(q, 0.1, 0.37), at(q, 0.08, 0.44), at(q, -0.08, 0.44), to);
      }
    }
  }
  return { solid: [...chunks.values()], veil, cues };
}
