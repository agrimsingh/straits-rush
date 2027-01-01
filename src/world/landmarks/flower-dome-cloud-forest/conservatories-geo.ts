// Remodelled night structure: continuous chamfered girders, paired struts down the legs and a space truss over the Flower Dome.
import { ringCentroid, surface, type MeshBuilder, type Surface, type Vec3 } from '../_kit/kit';
import { GEO } from './conservatories-geo-look';
import { geoDomes, type GeoDome } from './conservatories-geo-shape';
import { CM_FIXED } from './conservatories-mat';
import { cmGraze } from './conservatories-mat-geo';
import { F } from './foliage';
import { CM, M } from './mats';
import { add, cross, dot, len, norm, skin, sub, type V3 } from './mesh';
import { FD_DOOR, TRACK, mix, sat, type Arch, type Chord } from './shape';

export const geoSurface = (mode: number, k = 0): Surface => surface({ color: 0xffffff, wet: 0, uber: F.mid.uber, params: [0, 0, 0, mode, k], bake: false });
const STRUT = geoSurface(14);
export const GEO_SOLID = geoSurface(15);

const ch = { k: 0 };
const CH = { glow: CM_FIXED, phase: () => ch.k, ao: 1 };
/** Write one night-layer vertex carrying level k. */
export function geoVert(b: MeshBuilder, p: Vec3, n: Vec3, u: number, v: number, k: number) {
  ch.k = k;
  return b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
}
export const geoShade = (b: MeshBuilder, fn: () => void, tint?: readonly [number, number, number]) => b.shade(tint ? { ...CH, tint } : CH, fn);
/** Quad wound to face along n. */
export function geoQuad(b: MeshBuilder, i: readonly number[], p: readonly Vec3[], n: Vec3) {
  if (dot(cross(sub(p[1], p[0]), sub(p[2], p[0])), n) >= 0) { b.tri(i[0], i[1], i[2]); b.tri(i[0], i[2], i[3]); }
  else { b.tri(i[0], i[2], i[1]); b.tri(i[0], i[3], i[2]); }
}
/** Triangular tube from p to q with levels k0 and k1. Call inside geoShade. */
export function geoTube(b: MeshBuilder, s: Surface, p: Vec3, q: Vec3, r: number, k0: number, k1 = k0) {
  const t = norm(sub(q, p));
  const x = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = cross(t, x);
  b.begin(s);
  const ids: number[] = [], P: V3[] = [], N: V3[] = [];
  for (let i = 0; i < 3; i++) {
    const an = i * 2.0944, n = add(add([0, 0, 0], x, Math.cos(an)), y, Math.sin(an));
    const a = add(p, n, r), c = add(q, n, r);
    N.push(n); P.push(a, c);
    ids.push(geoVert(b, a, n, i, 0, k0), geoVert(b, c, n, i, 1, k1));
  }
  for (let i = 0; i < 3; i++) {
    const A = i * 2, B = ((i + 1) % 3) * 2;
    geoQuad(b, [ids[A], ids[B], ids[B + 1], ids[A + 1]], [P[A], P[B], P[B + 1]], add(N[i], N[(i + 1) % 3]));
  }
}

type St = Arch['pts'][number];
function resample(run: Arch['pts'], n: number) {
  const cum = [0];
  for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i].s - run[i - 1].s, run[i].y - run[i - 1].y));
  const L = cum[cum.length - 1], out: St[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (k < run.length - 2 && cum[k + 1] < s) k++;
    const a = run[k], c = run[k + 1], f = sat((s - cum[k]) / (cum[k + 1] - cum[k] || 1));
    out.push({ s: mix(a.s, c.s, f), y: mix(a.y, c.y, f), hd: mix(a.hd, c.hd, f), t: mix(a.t, c.t, f), gapS: mix(a.gapS, c.gapS, f), gapY: mix(a.gapY, c.gapY, f) });
  }
  return { out, L };
}

function buildArch(b: MeshBuilder, D: GeoDome, a: Arch) {
  const lod = b.lod, c = a.c, isFD = D.spec.id === 'fd', A = D.spec.a;
  const side0: V3 = [-c.d[1], 0, c.d[0]];
  const side = norm(add(side0, [0, 1, 0], -a.lean));
  // The main fitting lights the web that faces oncoming traffic.
  const foot = D.on(c, a.pts[a.pts.length - 1].s, 0), td = TRACK.dir(TRACK.locate(foot[0], foot[2]).s);
  const key = side0[0] * -td[0] + side0[2] * -td[1] >= 0 ? 1 : -1;
  const full = resample(a.pts, 4).L;
  const n = Math.max(4, Math.round(full / b.pick(3.2, 9)));
  const { out } = resample(a.pts, n);
  const P = out.map((q) => D.onArch(a, q.s, q.y));
  const T = P.map((_, i) => norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)])));
  const U0 = T.map((t): V3 => norm(cross(t, side)));
  const sgn = U0[n >> 1][1] < 0 ? -1 : 1;
  const U = U0.map((u): V3 => [u[0] * sgn, u[1] * sgn, u[2] * sgn]);
  const hw = out.map((q) => (b.pick(0.5, 0.52) + 0.08 * q.t) * GEO.wide * mix(0.85, 1, sat((a.k - 0.8) / 0.2)));
  const hd = out.map((q) => q.hd * b.pick(1.0, 1.08));
  const along = [0];
  for (let i = 1; i <= n; i++) along.push(along[i - 1] + len(sub(P[i], P[i - 1])));
  const L = along[n], id = (isFD ? 0 : 100) + a.i;
  const girder = geoSurface(13, Math.round(L * 10) / 10);

  // [x0, y0, x1, y1, face, u0, u1]; the lower corners are cut back in a deep chamfer.
  const faces: number[][] = lod ? [[-1, -1, 1, -1, 0, 0, 2], [-0.9, 1, 0.9, 1, 3, 0, 2]] : [[-0.55, -1, 0.55, -1, 0, 0.5, 1.5], [-0.9, 1, 0.9, 1, 3, 0, 2]];
  for (const sg of [1, -1]) {
    const k = sg === key;
    if (lod) { faces.push([sg, -1, sg * 0.9, 1, k ? 1 : 2, 0, 2]); continue; }
    faces.push([sg * 0.55, -1, sg, -0.6, k ? 4 : 5, 0, 2], [sg, -0.6, sg * 0.9, 1, k ? 1 : 2, 0.4, 2]);
  }
  const at = (i: number, x: number, y: number) => add(add(P[i], side, x * hw[i]), U[i], y * hd[i]);
  geoShade(b, () => {
    b.begin(girder);
    for (const [x0, y0, x1, y1, face, u0, u1] of faces) {
      const base = (id * 8 + face) * 16;
      let I0 = -1, I1 = -1, p0: V3 = [0, 0, 0], p1: V3 = [0, 0, 0];
      for (let i = 0; i <= n; i++) {
        let nn = norm(add(add([0, 0, 0], side, (y1 - y0) * hd[i]), U[i], -(x1 - x0) * hw[i]));
        const mid = add(add([0, 0, 0], side, (x0 + x1) * 0.5), U[i], (y0 + y1) * 0.5);
        if (dot(nn, mid) < 0) nn = [-nn[0], -nn[1], -nn[2]];
        const q0 = at(i, x0, y0), q1 = at(i, x1, y1);
        const i0 = geoVert(b, q0, nn, base + u0, along[i], 0), i1 = geoVert(b, q1, nn, base + u1, along[i], 0);
        if (i) geoQuad(b, [I0, I1, i1, i0], [p0, p1, q1], nn);
        I0 = i0; I1 = i1; p0 = q0; p1 = q1;
      }
    }
  });

  // Struts between soffit and glazing.
  const m = Math.max(4, Math.round(full / (lod ? 9 : isFD ? GEO.pitch * 0.75 : GEO.pitch)));
  const S = resample(a.pts, m).out;
  interface Tie { top: V3; foot: V3; gap: number; t: number; g: number; dir: V3; tan: V3 }
  const ties: (Tie | null)[] = S.map((q, i) => {
    const d = (full * i) / m, north = d > full / 2;
    const top = D.onArch(a, q.s, q.y), ft = D.onArch(a, q.gapS, q.gapY);
    const dir = norm(sub(ft, top)), soffit = add(top, dir, q.hd * 0.9), gap = len(sub(ft, soffit));
    if (q.t < 0.1 || ft[1] < (north ? (isFD ? 7 : 5.5) : 5) || gap > (isFD ? 7 : 6.5) || gap < 0.6) return null;
    if (north && dir[1] < -0.6 && q.t > A + 0.2) return null;
    if (isFD && Math.hypot(ft[0] - FD_DOOR[0], ft[2] - FD_DOOR[1]) < 9) return null;
    const o = S[Math.min(m, i + 1)], w = S[Math.max(0, i - 1)];
    const tan = norm(sub(D.onArch(a, o.s, o.y), D.onArch(a, w.s, w.y)));
    return { top: soffit, foot: ft, gap, t: q.t, g: cmGraze(d, full - d), dir, tan };
  });
  const land = (q: Tie, o: number, s = 0): V3 => {
    let e = add(add(q.foot, side0, o), q.tan, s);
    if (q.dir[1] < -0.6) { const h = D.heightAt(e[0], e[2]); if (h > 2) e = [e[0], h, e[2]]; }
    return e;
  };
  const bar = (p: Vec3, q: Vec3, r: number, g: number) => geoTube(b, STRUT, p, q, r, g);
  geoShade(b, () => ties.forEach((q, i) => {
    if (!q) return;
    const next = ties[i + 1], nose = q.t > A - 0.15;
    if (lod) { if (q.t > A - 0.3) bar(q.top, q.foot, 0.17, q.g); return; }
    if (q.t < A - 0.3) { bar(q.top, q.foot, 0.12, q.g); if (next) bar(q.top, next.foot, 0.09, q.g * 0.8); return; }
    if (isFD) {
      // Space truss: each node on the soffit splays to four on the glazing.
      const spread = Math.min(1.5, 0.6 + q.gap * 0.4);
      for (const sg of [-1, 1]) {
        bar(add(q.top, side, sg * 0.2), land(q, sg * spread), 0.085, q.g);
        if (next && nose) bar(add(q.top, side, sg * 0.2), land(next, sg * spread), 0.07, q.g * 0.8);
      }
      if (!nose && next) bar(q.top, next.foot, 0.08, q.g * 0.8);
      return;
    }
    // Cloud Forest: a splayed pair of tubes rising slightly from the soffit to the glazing.
    const spread = Math.min(1.2, 0.5 + q.gap * 0.25), rake = -Math.min(1.0, q.gap * 0.3);
    for (const sg of [-1, 1]) bar(add(q.top, side, sg * 0.2), land(q, sg * spread, rake), 0.1, q.g);
    if (next && q.t > A - 0.15 && q.t < A + 0.15) bar(q.top, next.foot, 0.08, q.g * 0.85);
  }));
}

/** Arches and struts of both domes for the night layer. */
export function buildGeoArches(b: MeshBuilder) {
  const { fd, cf } = geoDomes();
  for (const D of [fd, cf]) for (const a of D.arches) buildArch(b, D, a);
}

const nightGlass = (s: Surface) => surface({ ...s.spec, params: [0, s.spec.params?.[1] ?? 0, 2] });
export const GEO_GLASS = { fd: nightGlass(M.glass), cf: nightGlass(CM.glassCF) };

const CELL_U = 2.5, CELL_V = 1.75;
/** Chord fractions at which pane rows fall, shared by every bay so rows run on across the shell. */
function paneRows(D: GeoDome): number[] {
  const c = D.makeChord(Math.round(D.bays / 2)), N = 600, cum = [0];
  let prev = D.on(c, 0, D.yOn(c, 0));
  for (let j = 1; j <= N; j++) { const t = j / N, p = D.on(c, t * c.L, D.yOn(c, t)); cum.push(cum[j - 1] + len(sub(p, prev))); prev = p; }
  const L = cum[N], n = Math.round(L / CELL_V), out = [0];
  let k = 0;
  for (let i = 1; i < n; i++) {
    const s = (L * i) / n;
    while (cum[k + 1] < s) k++;
    out.push((k + (s - cum[k]) / (cum[k + 1] - cum[k] || 1)) / N);
  }
  out.push(1);
  return out;
}

/** Closed glazing laid out on the remodelled bays, shown only by the night layer. */
export function buildGeoGlass(b: MeshBuilder) {
  const { fd, cf } = geoDomes();
  for (const D of [fd, cf]) {
    const isFD = D.spec.id === 'fd', G = isFD ? GEO_GLASS.fd : GEO_GLASS.cf, ctr = ringCentroid(D.ring);
    const out = (p: Vec3): V3 => [p[0] - ctr[0], p[1] + 4, p[2] - ctr[1]];
    const rows = paneRows(D), nr = rows.length - 1, idx: number[] = [];
    for (let j = 0; j < nr; j += b.pick(2, 4)) idx.push(j);
    idx.push(nr);
    const grid = (s0: number, s1: number, nu: number) => Array.from({ length: nu + 1 }, (_, i) => { const c: Chord = D.makeChord(mix(s0, s1, i / nu)); return idx.map((j) => D.on(c, rows[j] * c.L, D.yOn(c, rows[j]))); });
    b.shade({ glow: 0, phase: 0 }, () => {
      for (let s0 = 0; s0 < D.bays; s0++) {
        const nu = b.pick(3, 1), u0 = 500 * (9 + (isFD ? 200 : 0)), v0 = 1000 * (s0 + 3);
        skin(b, G, grid(s0, s0 + 1, nu), { uv: (i, j) => [(i / nu) * 4 * CELL_U + u0, idx[j] * CELL_V + v0], outward: out });
      }
      for (const east of [true, false]) {
        const s0 = east ? -D.capE + 0.06 : D.bays, s1 = east ? 0 : D.bays + D.capW - 0.06, nu = b.pick(8, 4);
        const Q = grid(s0, s1, nu), w = len(sub(D.at(s0, 0.6), D.at(s1, 0.6)));
        const U = Math.max(2, Math.round(w / 5)) * 5;
        skin(b, G, Q, { uv: (i, j) => [(i / nu) * U, idx[j] * CELL_V + 1000], outward: out });
      }
    });
  }
}
