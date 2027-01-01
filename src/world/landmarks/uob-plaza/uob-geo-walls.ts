// Wall emitter for the remodelled towers: fitted bays, per-face uplight and modelled reveals.
import { ringEdges, type Edge, type MeshBuilder, type Ring, type Surface, type Vec3 } from '../_kit/kit';
import type { Wall } from './uob-geo-shade';

export interface Run {
  e: Edge; t0: number; t1: number; y0: number; y1: number;
  /** bays fitted between t0 and t1, and the index of the first */
  bays: number; first?: number;
  /** uplight gain and metres from the fitting at distance t */
  k?: number; ph?: (t: number) => number;
  /** occlusion at each end */
  c0?: number; c1?: number;
  /** offset outward from the edge */
  o?: number;
}

export const isAxis = (e: Edge) => Math.abs(e.n[0]) > 0.99 || Math.abs(e.n[1]) > 0.99;
export const mid = (e: Edge) => (t: number) => t - e.len / 2;

/** Concavity at the start of each edge. */
export function creases(list: Edge[]) {
  return list.map((e, i) => {
    const p = list[(i + list.length - 1) % list.length];
    const d1 = [p.n[1], -p.n[0]], d2 = [e.n[1], -e.n[0]];
    return Math.min(1, Math.max(0, d1[0] * d2[1] - d1[1] * d2[0]) * 1.3);
  });
}
export function eachEdge(r: Ring, fn: (e: Edge, c0: number, c1: number, i: number) => void, k = 0.35) {
  const list = ringEdges(r), c = creases(list);
  list.forEach((e, i) => fn(e, c[i] * k, c[(i + 1) % list.length] * k, i));
}

function frame(r: Run) {
  const { e } = r, dx = (e.b[0] - e.a[0]) / e.len, dz = (e.b[1] - e.a[1]) / e.len, o0 = r.o ?? 0;
  return { dx, dz, P: (t: number, o: number): [number, number] => [e.a[0] + dx * t + e.n[0] * (o + o0), e.a[1] + dz * t + e.n[1] * (o + o0)] };
}

/** One flat run. `cw` is the nominal bay width of the surface. */
export function run(b: MeshBuilder, s: Surface, r: Run, cw = s.cell[0]) {
  const { e, t0, t1, y0, y1 } = r;
  if (t1 - t0 < 0.01 || y1 - y0 < 0.01) return;
  const { P } = frame(r), sc = (r.bays * cw) / (t1 - t0), u0 = (r.first ?? 0) * cw;
  const c0 = r.c0 ?? 0, c1 = r.c1 ?? 0, ts = [t0];
  if (b.lod < 2 && t1 - t0 > 7) { if (c0 > 0) ts.push(t0 + 3); if (c1 > 0) ts.push(t1 - 3); }
  ts.push(t1);
  let ao = 1, ph = 0;
  b.shade({ ao: () => ao, glow: r.k ?? 1, phase: () => ph }, () => {
    b.begin(s);
    let a = -1, c = -1;
    for (const t of ts) {
      const [x, z] = P(t, 0);
      ao = 1 - c0 * Math.max(0, 1 - (t - t0) / 3) - c1 * Math.max(0, 1 - (t1 - t) / 3);
      ph = r.ph ? r.ph(t) : t - e.len / 2;
      const u = u0 + (t - t0) * sc;
      const p = b.vert(x, y0, z, e.n[0], 0, e.n[1], u, y0), q = b.vert(x, y1, z, e.n[0], 0, e.n[1], u, y1);
      if (a >= 0) { b.tri(a, p, q); b.tri(a, q, c); }
      a = p; c = q;
    }
  });
}

/** Plain stone around a ring. */
export function band(b: MeshBuilder, s: Surface, r: Ring, y0: number, y1: number, k = 0.3) {
  for (const e of ringEdges(r)) run(b, s, { e, t0: 0, t1: e.len, y0, y1, bays: e.len / 3, k }, 3);
}

/** Punched wall. Up to `deep` metres the stone stands `d` proud of the glass with real reveals. */
export function wall(b: MeshBuilder, w: Wall, r: Run, deep = 0, d = 0.3) {
  const ch = w.cell[1], cw = w.cell[0];
  const lo = (w.centre - w.fill[1] / 2) * ch, hi = (w.centre + w.fill[1] / 2) * ch;
  let top = r.y0;
  if (deep > r.y0) top = deep >= r.y1 ? r.y1 : Math.min(r.y1, Math.round((deep - w.shift) / ch) * ch + w.shift);
  const rows: [number, number][] = [];
  for (let k = Math.floor((r.y0 - w.shift) / ch); k * ch + w.shift < top; k++) {
    const a = k * ch + w.shift + lo, c = k * ch + w.shift + hi;
    if (a >= r.y0 - 0.01 && c <= top + 0.01) rows.push([a, c]);
  }
  if (!rows.length || r.t1 - r.t0 < 1.2) { run(b, w.s, r); return; }
  if (top < r.y1) run(b, w.s, { ...r, y0: top });
  const R = { ...r, y1: top };
  run(b, w.glass, R);
  const { e } = r, { dx, dz, P } = frame(r);
  const bw = (r.t1 - r.t0) / r.bays, ox = (bw * (1 - w.fill[0])) / 2, sc = cw / bw, u0 = (r.first ?? 0) * cw;
  const U = (t: number) => u0 + (t - r.t0) * sc;
  let ph = 0, ao = 1;
  const c0 = r.c0 ?? 0, c1 = r.c1 ?? 0;
  const V = (t: number, y: number, o: number, n: Vec3, k = 1) => {
    ph = r.ph ? r.ph(t) : t - e.len / 2;
    ao = k * (1 - c0 * Math.max(0, 1 - (t - r.t0) / 3) - c1 * Math.max(0, 1 - (r.t1 - t) / 3));
    const [x, z] = P(t, o);
    // unfold reveals so their texture coordinates are not degenerate
    return b.vert(x, y, z, n[0], n[1], n[2], U(t) + (n === Rt || n === Lf ? o : 0), y + (n === Up || n === D ? o : 0));
  };
  const Q = (p: number, q: number, s: number, t: number) => { b.tri(p, q, s); b.tri(p, s, t); };
  const N: Vec3 = [e.n[0], 0, e.n[1]], Rt: Vec3 = [dx, 0, dz], Lf: Vec3 = [-dx, 0, -dz], Up: Vec3 = [0, 1, 0], D: Vec3 = [0, -1, 0];
  b.shade({ glow: r.k ?? 1, phase: () => ph, ao: () => ao }, () => {
    b.begin(w.skin);
    const skin = (ta: number, tb: number, ya: number, yb: number) => { if (yb - ya > 0.01 && tb - ta > 0.01) Q(V(ta, ya, d, N), V(tb, ya, d, N), V(tb, yb, d, N), V(ta, yb, d, N)); };
    let prev = r.y0;
    for (const [a, c] of rows) {
      skin(r.t0, r.t1, prev, a); prev = c;
      skin(r.t0, r.t0 + ox, a, c);
      for (let i = 1; i < r.bays; i++) skin(r.t0 + i * bw - ox, r.t0 + i * bw + ox, a, c);
      skin(r.t1 - ox, r.t1, a, c);
    }
    skin(r.t0, r.t1, prev, top);
    b.begin(w.jamb);
    for (const [a, c] of rows) {
      for (let i = 0; i < r.bays; i++) {
        const ta = r.t0 + i * bw + ox, tb = r.t0 + (i + 1) * bw - ox;
        Q(V(ta, a, d, Rt), V(ta, a, 0, Rt, 0.7), V(ta, c, 0, Rt, 0.7), V(ta, c, d, Rt));
        Q(V(tb, a, 0, Lf, 0.7), V(tb, a, d, Lf), V(tb, c, d, Lf), V(tb, c, 0, Lf, 0.7));
        Q(V(ta, a, d, Up), V(tb, a, d, Up), V(tb, a, 0, Up, 0.8), V(ta, a, 0, Up, 0.8));
        Q(V(ta, c, 0, D, 0.6), V(tb, c, 0, D, 0.6), V(tb, c, d, D), V(ta, c, d, D));
      }
    }
    Q(V(r.t0, r.y0, 0, Lf), V(r.t0, r.y0, d, Lf), V(r.t0, top, d, Lf), V(r.t0, top, 0, Lf));
    Q(V(r.t1, r.y0, d, Rt), V(r.t1, r.y0, 0, Rt), V(r.t1, top, 0, Rt), V(r.t1, top, d, Rt));
    Q(V(r.t0, top, d, Up), V(r.t1, top, d, Up), V(r.t1, top, 0, Up), V(r.t0, top, 0, Up));
    Q(V(r.t0, r.y0, 0, D), V(r.t1, r.y0, 0, D), V(r.t1, r.y0, d, D), V(r.t0, r.y0, d, D));
  });
}
