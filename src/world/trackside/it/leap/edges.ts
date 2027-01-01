// Impact barriers laid along the lines the kit's own barriers followed.
import { UP, add, cross, dot, len, lerp, mul, norm, shade, sub, type Mat, type V3 } from '../../geo';
import type { Cell } from '../../textures';
import { K, type B } from './kit';

/** A polyline along a track edge with its outward direction. */
export class Line {
  acc: number[] = [0];
  constructor(readonly pts: V3[], readonly out: V3[]) {
    for (let i = 1; i < pts.length; i++) this.acc.push(this.acc[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
  }
  get length() { return this.acc[this.acc.length - 1]!; }
  private find(d: number): [number, number] {
    let i = 0;
    while (i < this.pts.length - 2 && this.acc[i + 1]! < d) i++;
    return [i, Math.max(0, Math.min(1, (d - this.acc[i]!) / Math.max(1e-6, this.acc[i + 1]! - this.acc[i]!)))];
  }
  o(d: number): V3 { const [i, t] = this.find(d); return norm(add(mul(this.out[i]!, 1 - t), this.out[i + 1]!, t)); }
  at(d: number, e = 0, h = 0): V3 {
    const [i, t] = this.find(d), a = this.pts[i]!, b = this.pts[i + 1]!, o = this.o(d);
    return [lerp(a[0], b[0], t) + o[0] * e, lerp(a[1], b[1], t) + h, lerp(a[2], b[2], t) + o[2] * e];
  }
  /** Whether a viewer on the track reads along increasing d. */
  get forward() { return dot(cross(this.out[0]!, UP), sub(this.pts[1]!, this.pts[0]!)) > 0; }
  /** The stretch between two distances. */
  slice(a: number, b: number): Line {
    const P = [this.at(a)], O = [this.o(a)];
    this.acc.forEach((d, i) => { if (d > a + 0.05 && d < b - 0.05) { P.push(this.pts[i]!); O.push(this.out[i]!); } });
    P.push(this.at(b)); O.push(this.o(b));
    return new Line(P, O);
  }
  samples(step: number, e = 0, h = 0): V3[] {
    const n = Math.max(1, Math.ceil(this.length / step));
    return Array.from({ length: n + 1 }, (_, i) => this.at((i / n) * this.length, e, h));
  }
}

export type Prof = [number, number][];

/** Extrude a profile between two distances, with its ends drawn in by `bev`. uv.y is height. */
export function unit(b: B, l: Line, d0: number, d1: number, prof: Prof, m: Mat | Mat[], ao: number[], bev = 0, caps = true, v0 = 0) {
  const g = b.g, mid = (prof[0]![0] + prof[prof.length - 1]![0]) / 2;
  const rings: [number, number][] = bev > 0 ? [[d0, bev], [d0 + bev * 1.5, 0], [d1 - bev * 1.5, 0], [d1, bev]] : [[d0, 0], [d1, 0]];
  const P = (r: number, k: number) => { const [d, e] = rings[r]!, [o, h] = prof[k]!; return l.at(d, o + (o < mid ? e : -e), h > 0.05 ? h - e * 0.6 : h); };
  const out = l.o((d0 + d1) / 2), fwd = norm(sub(l.at(d1), l.at(d0)));
  const flip = dot(cross(fwd, UP), out) > 0;
  for (let k = 0; k < prof.length - 1; k++) {
    const mm = Array.isArray(m) ? m[k]! : m;
    const dx = prof[k + 1]![0] - prof[k]![0], dy = prof[k + 1]![1] - prof[k]![1], n = Math.hypot(dx, dy) || 1;
    const N = norm(add(mul(out, -dy / n), UP, dx / n));
    const flat = Math.abs(dx) > Math.abs(dy);
    const base = g.count;
    rings.forEach(([d, e], r) => {
      const s = e > 0 ? 0.75 : 1;
      for (const q of [k, k + 1]) g.vert(P(r, q), N, v0 + d, flat ? prof[q]![0] + 2 : prof[q]![1], mm, ao[q]! * s);
    });
    for (let r = 0; r < rings.length - 1; r++) {
      const i = base + r * 2;
      // Winding: along then across.
      if (flip) g.idx.push(i, i + 1, i + 3, i, i + 3, i + 2); else g.idx.push(i, i + 2, i + 3, i, i + 3, i + 1);
    }
  }
  if (!caps) return;
  const mm = Array.isArray(m) ? m[0]! : m;
  for (const r of [0, rings.length - 1]) {
    const n = mul(fwd, r ? 1 : -1), c = l.at(rings[r]![0], mid, 0.3);
    for (let k = 0; k < prof.length - 1; k++) b.tri(c, P(r, k), P(r, k + 1), n, mm, 0.75);
  }
}

/** Grooved front of an energy block. */
function grooved(h: number, d: number, e = 0): { p: Prof; ao: number[] } {
  const p: Prof = [[e, -0.05], [e, 0.16]], ao = [0.5, 0.85];
  for (const y of [0.34, 0.6, 0.86]) {
    const c = (y * h) / 1.2;
    p.push([e, c - 0.05], [e + 0.05, c - 0.02], [e + 0.05, c + 0.02], [e, c + 0.05]); ao.push(1, 0.4, 0.4, 1);
  }
  p.push([e, h - 0.1], [e + 0.08, h], [e + d - 0.08, h], [e + d, h - 0.1], [e + d, -0.05]); ao.push(1, 1, 1, 0.95, 0.6);
  return { p, ao };
}
const plain = (h: number, d: number, e = 0): { p: Prof; ao: number[] } => ({ p: [[e, -0.05], [e, h - 0.08], [e + 0.07, h], [e + d - 0.07, h], [e + d, h - 0.08], [e + d, -0.05]], ao: [0.55, 1, 1, 1, 0.95, 0.6] });

export interface EdgeOpts {
  h?: number; d?: number;
  /** Second row of backing blocks. */
  back?: number;
  a?: number; c?: number;
  /** Blocks per colour. */
  group?: number;
  /** Share of each cycle in the second colour, in blocks. */
  alt?: number;
  /** Board index for runs of printed panels; -1 none. */
  boards?: number;
  every?: number;
  foot?: number;
  seed?: number;
}

function footing(b: B, l: Line, d: number, k = 1) {
  b.strip(l.samples(4, 0), l.samples(4, -1.1), k);
  b.strip(l.samples(4, d), l.samples(4, d + 0.9), k * 0.8);
}

/** Printed panels on the track face of a run. */
export function panels(b: B, l: Line, d0: number, d1: number, e: number, y0: number, y1: number, cell: Cell, n = 1) {
  const fwd = l.forward;
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n;
    const A = fwd ? lerp(d0, d1, u0) : lerp(d1, d0, u0), C = fwd ? lerp(d0, d1, u1) : lerp(d1, d0, u1);
    b.printQ(l.at(A, e, y0), l.at(C, e, y0), l.at(C, e, y1), l.at(A, e, y1), cell, 0.3, [u0, u1]);
  }
}

/** Moulded energy-absorbing blocks, each with its own slight offset. */
export function blocks(b: B, l: Line, o: EdgeOpts = {}) {
  const h = o.h ?? 1.15, d = o.d ?? 0.58, back = o.back ?? 0, A = o.a ?? b.k.blockA, C = o.c ?? b.k.blockB, grp = o.group ?? 3;
  const n = Math.max(1, Math.round(l.length / 1.5)), w = l.length / n, seed = o.seed ?? 0;
  const alt = o.alt ?? grp, tone = (i: number) => ((i + seed) % (grp + alt) >= grp ? C : A);
  const every = o.every ?? 0, span = 3;
  const boarded = (i: number) => every > 0 && (o.boards ?? -1) >= 0 && (i + seed) % every < span && i - ((i + seed) % every) >= 0 && i - ((i + seed) % every) + span <= n;
  footing(b, l, d + back);
  if (!b.fine) {
    const step = Math.max(1, Math.min(grp, alt));
    for (let i = 0; i < n; i += step) {
      const j = Math.min(n, i + step), col = tone(i), s = plain(h, d);
      unit(b, l, i * w, j * w, s.p, K.block(col, 0.26), s.ao, 0, i === 0 || j === n);
      if (back) { const q = plain(h + 0.08, back, d); unit(b, l, i * w, j * w, q.p, K.block(C), q.ao, 0, false); }
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const r = b.R(), col = i === 0 || i === n - 1 ? C : tone(i);
    const hh = h - r * 0.025, e = r * 0.02, m = shade(K.block(col), 0.92 + b.R() * 0.12);
    b.use(0, 0, r * 9);
    const s = boarded(i) ? plain(hh, d, 0.01) : grooved(hh, d, e);
    unit(b, l, i * w + 0.015, (i + 1) * w - 0.015, s.p, m, s.ao, 0.05);
    // Holding straps over the top.
    if (i % 2 === 0) {
      const c = (i + 0.5) * w, st = K.rubber(0x303030);
      b.quad(l.at(c - 0.03, 0.08, hh + 0.008), l.at(c + 0.03, 0.08, hh + 0.008), l.at(c + 0.03, d - 0.08, hh + 0.008), l.at(c - 0.03, d - 0.08, hh + 0.008), UP, st);
      if (!boarded(i)) b.quad(l.at(c - 0.03, e - 0.008, 0.05), l.at(c + 0.03, e - 0.008, 0.05), l.at(c + 0.03, e - 0.008, hh - 0.1), l.at(c - 0.03, e - 0.008, hh - 0.1), mul(l.o(c), -1), st);
    }
    if (back) { const q = plain(h + 0.08 - b.R() * 0.03, back - 0.02, d + 0.02); unit(b, l, i * w + 0.02, (i + 1) * w - 0.02, q.p, shade(K.block(C), 0.85 + b.R() * 0.15), q.ao, 0.05); }
    if (boarded(i) && (i + seed) % every === 0) {
      const cell = b.art.boards[(o.boards! + Math.floor((i + seed) / every)) % b.art.boards.length]!;
      panels(b, l, i * w + 0.06, (i + span) * w - 0.06, -0.005, 0.14, h - 0.12, cell, span);
    }
  }
  b.use();
}

/** Precast concrete units faced with sponsor boards. */
export function wall(b: B, l: Line, o: EdgeOpts = {}) {
  const h = o.h ?? 1.05, d = o.d ?? 0.6, seed = o.seed ?? 0;
  const n = Math.max(1, Math.round(l.length / 4)), w = l.length / n;
  const p: Prof = [[0, -0.2], [0, 0.14], [0.08, 0.24], [0.08, h - 0.04], [0.12, h], [0.36, h], [0.4, h - 0.05], [d, 0.2], [d, -0.2]];
  const ao = [0.5, 0.8, 0.9, 1, 1, 1, 1, 0.8, 0.5];
  footing(b, l, d);
  const conc = K.concrete(o.a ?? 0xb4b1a8, w);
  for (let i = 0; i < n; i++) {
    const a = i * w, c = a + w;
    if (b.fine) unit(b, l, a + 0.01, c - 0.01, p, shade(conc, 0.94 + b.R() * 0.1), ao, 0.015, i === 0 || i === n - 1);
    else unit(b, l, a, c, [[0, -0.2], [0.08, 0.24], [0.08, h], [0.4, h], [d, -0.2]], conc, [0.6, 0.9, 1, 1, 0.6], 0, false);
    if (b.fine) for (const f of [0.25, 0.75]) {
      const x = a + w * f;
      b.quad(l.at(x - 0.16, -0.005, -0.02), l.at(x + 0.16, -0.005, -0.02), l.at(x + 0.16, -0.005, 0.1), l.at(x - 0.16, -0.005, 0.1), mul(l.o(x), -1), K.hole);
    }
    if ((o.boards ?? 0) >= 0) {
      const idx = ((o.boards ?? 0) + Math.floor((i + seed) / (o.group ?? 3))) % b.art.boards.length;
      const y0 = 0.26, y1 = h - 0.06;
      b.quad(l.at(a + 0.03, 0.06, y0 - 0.02), l.at(c - 0.03, 0.06, y0 - 0.02), l.at(c - 0.03, 0.06, y1 + 0.02), l.at(a + 0.03, 0.06, y1 + 0.02), mul(l.o(a + w / 2), -1), K.coat(b.art.tones[idx]!, 0.7));
      panels(b, l, a + 0.05, c - 0.05, 0.05, y0, y1, b.art.boards[idx]!);
    }
  }
  // Orange caps close each run.
  for (const x of [0, l.length - 0.3]) unit(b, l, x, x + 0.3, [[-0.02, -0.1], [-0.02, h], [0.42, h + 0.03], [d + 0.02, -0.1]], K.block(0xd8681e), [0.6, 1, 1, 0.6]);
}

/** Steel guard rail on posts over a low kerb, the bridge form of the circuit barrier. */
export function guard(b: B, l: Line, o: EdgeOpts = {}) {
  const h = o.h ?? 1.0, seed = o.seed ?? 0, n = Math.max(1, Math.round(l.length / 2)), w = l.length / n;
  const kerb: Prof = [[0, -0.1], [0, 0.22], [0.06, 0.28], [0.5, 0.28], [0.5, -0.1]];
  footing(b, l, 0.5, 0.8);
  const step = b.fine ? 1 : 3;
  for (let i = 0; i < n; i += step) {
    const a = i * w, c = Math.min(n, i + step) * w;
    unit(b, l, a, c, kerb, K.concrete(0xa6a39b, 2), [0.5, 0.9, 1, 1, 0.6], 0, i === 0 || i + step >= n);
    // W-beam.
    const y = h - 0.3;
    const wb: Prof = b.fine ? [[0.1, y - 0.16], [0.04, y - 0.1], [0.04, y - 0.05], [0.1, y], [0.04, y + 0.05], [0.04, y + 0.1], [0.1, y + 0.16], [0.12, y + 0.16]] : [[0.05, y - 0.16], [0.05, y + 0.16], [0.12, y + 0.16]];
    unit(b, l, a, c, wb, b.k.galv, b.fine ? [0.7, 1, 1, 0.5, 1, 1, 0.9, 0.9] : [0.8, 1, 1], 0, false);
    b.quad(l.at(a, 0.12, y - 0.16), l.at(c, 0.12, y - 0.16), l.at(c, 0.12, y + 0.16), l.at(a, 0.12, y + 0.16), l.o(a), shade(b.k.galv, 0.7));
    b.t(l.at(a, 0.3, h + 0.1), l.at(c, 0.3, h + 0.1), 0.04, b.k.galv, 5);
  }
  for (let i = 0; i <= n; i++) {
    if (!b.fine && i % 2) continue;
    const x = Math.min(l.length - 0.06, Math.max(0.06, i * w));
    b.bar(l.at(x, 0.3, 0.25), l.at(x, 0.3, h + 0.1), 0.1, 0.14, b.k.galv);
    if (b.fine) b.bar(l.at(x, 0.12, h - 0.3), l.at(x, 0.26, h - 0.3), 0.12, 0.2, b.k.iron);
  }
  if ((o.boards ?? -1) >= 0) for (let i = (seed % 4); i + 2 <= n; i += o.every ?? 6) {
    const a = i * w + 0.1, c = (i + 2) * w - 0.1, idx = (o.boards! + i / 2) % b.art.boards.length | 0;
    for (let k = 0; k < 2; k++) {
      const p = lerp(a, c, k / 2), q = lerp(a, c, (k + 1) / 2);
      b.quad(l.at(p, 0.02, 0.32), l.at(q, 0.02, 0.32), l.at(q, 0.02, h + 0.12), l.at(p, 0.02, h + 0.12), mul(l.o(p), -1), K.coat(b.art.tones[idx]!, 0.7));
      b.quad(l.at(p, 0.03, 0.32), l.at(q, 0.03, 0.32), l.at(q, 0.03, h + 0.12), l.at(p, 0.03, h + 0.12), l.o(p), K.coat(0x6a6c6e, 0.7));
    }
    panels(b, l, a, c, 0.01, 0.32, h + 0.12, b.art.boards[idx]!, 2);
  }
}

/** Debris fence behind a barrier, its top bent toward the track. */
export function fence(b: B, l: Line, e: number, y0: number, H = 3.4, bend = 0.6) {
  const n = Math.max(1, Math.round(l.length / 4)), w = l.length / n, post = b.k.galv;
  for (let i = 0; i <= n; i++) {
    const x = i * w;
    b.bar(l.at(x, e, y0 - 0.2), l.at(x, e, H), 0.08, 0.1, post);
    if (bend) b.bar(l.at(x, e, H), l.at(x, e - bend, H + bend), 0.07, 0.08, post);
  }
  for (let i = 0; i < n; i++) {
    const a = i * w, c = a + w;
    b.mesh(l.at(a, e - 0.06, y0), l.at(c, e - 0.06, y0), l.at(c, e - 0.06, H), l.at(a, e - 0.06, H), 0, [0.22, 0.23, 0.24]);
    if (bend) b.mesh(l.at(a, e - 0.06, H), l.at(c, e - 0.06, H), l.at(c, e - bend, H + bend), l.at(a, e - bend, H + bend), 0, [0.22, 0.23, 0.24]);
    b.t(l.at(a, e - bend, H + bend), l.at(c, e - bend, H + bend), 0.03, post, 4);
    if (b.fine) for (const y of [y0 + 0.5, y0 + 1.2, H]) b.g.tube(l.at(a, e - 0.07, y), l.at(c, e - 0.07, y), 0.012, 0.012, b.k.iron, 3);
  }
}

/** Low padded kerb for the rooftop: a ballasted base, a moulded cushion and an open rail above. */
export function cushion(b: B, l: Line, o: EdgeOpts = {}) {
  const h = o.h ?? 0.75, d = o.d ?? 0.5, A = o.a ?? b.k.blockA, C = o.c ?? b.k.blockB, grp = o.group ?? 4, seed = o.seed ?? 0;
  const n = Math.max(1, Math.round(l.length / 2)), w = l.length / n;
  footing(b, l, d, 0.9);
  const alt = o.alt ?? grp, step = b.fine ? 1 : Math.min(grp, alt);
  for (let i = 0; i < n; i += step) {
    const j = Math.min(n, i + step), col = (i + seed) % (grp + alt) >= grp ? C : A, r = b.R();
    const base: Prof = [[0.04, -0.05], [0.04, 0.12], [d, 0.12], [d, -0.05]];
    unit(b, l, i * w, j * w, base, K.rubber(0x2c2c2d), [0.6, 0.9, 0.9, 0.6], 0, false);
    b.use(0, 0, r * 9);
    const p: Prof = b.fine
      ? [[0.02, 0.1], [0, 0.18], [0, h * 0.5], [0.04, h * 0.54], [0.04, h * 0.58], [0, h * 0.62], [0, h - 0.1], [0.08, h], [d - 0.1, h], [d - 0.04, h - 0.1], [d - 0.04, 0.1]]
      : [[0, 0.1], [0, h - 0.08], [0.08, h], [d - 0.05, h], [d - 0.05, 0.1]];
    const ao = b.fine ? [0.6, 0.8, 1, 0.45, 0.45, 1, 1, 1, 1, 0.95, 0.6] : [0.7, 1, 1, 1, 0.6];
    unit(b, l, i * w + (b.fine ? 0.02 : 0), j * w - (b.fine ? 0.02 : 0), p, shade(K.block(col), b.fine ? 0.93 + r * 0.1 : 1), ao, b.fine ? 0.04 : 0, b.fine || i === 0 || j === n);
    if (b.fine && (o.boards ?? -1) >= 0 && (i + seed) % (o.every ?? 8) === 0 && i + 2 <= n) {
      const idx = (o.boards! + Math.floor(i / (o.every ?? 8))) % b.art.boards.length;
      panels(b, l, i * w + 0.15, (i + 2) * w - 0.15, -0.012, 0.16, h - 0.1, b.art.boards[idx]!, 2);
    }
  }
  b.use();
}
