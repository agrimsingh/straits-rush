// Citywide modelled kerbside: jointed kerb stones, covered drain slabs, bed edging and tactile studs.
// Everything here goes to the fine level of the chunked LOD.
import { FULLERTON_RECT, isFitted } from '../kit/fullerton';
import { stretchSide } from '../kit/fullerton-sections';
import { clamp, hash, hashStr, lerp } from '../kit/geom';
import type { Quality } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { raceArea } from '../kit/race';
import { SURFACE_ID } from '../kit/surfaces';
import { sampleRing, ST, type Ring } from './clip';
import { COVER_TOP, hasModelledKerbs, INLET_HALF } from './drains';
import { noise, SID, STRIPED } from './emit';
import type { KerbRun, Scene } from './gen';
import { KEEP_UP, raised } from './layout';
import { G_BLOB, G_EDGE, G_RING, G_WALK } from './grime';
import { askew, block, cellUV, cover, iron, Sculpt, stud, UP, type Map3, type V } from './sculpt';
import { nearRace } from './race-side';
import { TRENCH } from './style';
import { M } from './verge';
import { F_COVERED, F_TRENCH, F_FRONT, F_SOFT, K_PAINT, topAt, type Piece } from './pieces';

/** Profile of a street kerb stone: [out, height above the top, ao, texture u]. */
const PROFILE = [[-0.018, -0.2, 0.5, -0.03], [-0.006, -0.035, 0.9, 0.11], [0.022, 0, 1, 0.16], [0.165, 0, 0.95, 0.3], [0.175, -0.03, 0.7, 0.33]];
const JOINT = [PROFILE[0], PROFILE[2], PROFILE[3]];
/** Rounder arris used on the high tiers. */
const ROUND = [[-0.02, -0.2, 0.5, -0.03], [-0.012, -0.06, 0.85, 0.09], [-0.004, -0.028, 0.95, 0.12], [0.012, -0.008, 1, 0.145], [0.034, 0, 1, 0.17], [0.165, 0, 1, 0.3], [0.178, -0.03, 0.7, 0.33]];
export const isRich = (q: Quality) => q === 'high' || q === 'ultra';
const TOP = KEEP_UP + 0.012;

/** Per-unit settling: [lift at A, lift at B, out at A, out at B, shade at A, shade at B, grime at the foot]. */
type Settle = number[];
const LEVEL: Settle = [0, 0, 0, 0, 1, 1, 0];
/** Sweep a profile between two frames [x, y, z, ox, oz], sharing vertices down each end. */
function sweep(m: MeshBuilder, prof: number[][], A: V, B: V, va: number, vb: number, lift = 0, inset = 0, dark = 1, st: Settle = LEVEL) {
  const base = m.vertexCount, n = prof.length, r0 = m.r, g0 = m.g, b0 = m.b;
  for (let i = 0; i < n; i++) {
    const [o, h, ao, u] = prof[i], p = prof[Math.max(0, i - 1)], q = prof[Math.min(n - 1, i + 1)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, no = -(q[1] - p[1]) / l, nh = (q[0] - p[0]) / l;
    const oo = o - no * inset, y = h + lift - nh * inset;
    m.ao = ao * dark;
    // splash and silt darken the foot of the face
    const d = i === 0 ? st[6] : i === 1 ? st[6] * 0.6 : i === 2 ? st[6] * 0.25 : 0;
    m.r = r0 * st[4] * (1 - d * 0.9); m.g = g0 * st[4] * (1 - d); m.b = b0 * st[4] * (1 - d * 1.15);
    m.v(A[0] + A[3] * (oo + st[2]), A[1] + y + st[0], A[2] + A[4] * (oo + st[2]), A[3] * no, nh, A[4] * no, u, va);
    m.r = r0 * st[5] * (1 - d * 0.9); m.g = g0 * st[5] * (1 - d); m.b = b0 * st[5] * (1 - d * 1.15);
    m.v(B[0] + B[3] * (oo + st[3]), B[1] + y + st[1], B[2] + B[4] * (oo + st[3]), B[3] * no, nh, B[4] * no, u, vb);
  }
  m.r = r0; m.g = g0; m.b = b0;
  // (B - A) x up points along (-dz, dx)
  const flip = -(B[2] - A[2]) * A[3] + (B[0] - A[0]) * A[4] > 0;
  for (let i = 0; i + 1 < n; i++) {
    const a = base + i * 2;
    if (flip) { m.tri(a, a + 2, a + 1); m.tri(a + 1, a + 2, a + 3); } else { m.tri(a, a + 1, a + 3); m.tri(a, a + 3, a + 2); }
  }
}

/** Jointed kerb stones over the given spans of a run. */
export function streetKerb(sc: Scene, r: KerbRun, spans: V[]) {
  const m = sc.fine!.m, painted = !!(r.k.style & K_PAINT) && STRIPED >= 0;
  // the striped texture paints 0.5 m bands once its v is stretched by 1.5
  const UNIT = painted ? 2 / 3 : 0.75, k = painted ? 1.5 : 1, J = 0.006, rich = isRich(sc.ctx.quality), prof = rich ? ROUND : PROFILE;
  const F = (u: number): V => { const t = u / r.len; return [lerp(r.ax, r.bx, t), lerp(r.ay, r.by, t) + TOP, lerp(r.az, r.bz, t), lerp(r.oax, r.obx, t), lerp(r.oaz, r.obz, t)]; };
  // photographed corners keep pale, clean concrete
  const pale = !painted && sc.mod.fitted.some((q) => q.side === r.k.edge || q.main === r.k.edge);
  const g = (0.86 + 0.16 * noise(r.ax / 5, r.az / 5, 9)) * (pale ? 1.7 : 1);
  for (const [a, b] of spans) {
    let s = a, A = F(a);
    while (s < b - 1e-3) {
      const n = Math.floor((r.s + s) / UNIT + 1e-4);
      let e = (n + 1) * UNIT - r.s;
      if (b - e < 0.1) e = b;
      const end = e >= b, B = F(end ? b : e - J);
      m.sid = painted ? STRIPED : SURFACE_ID.kerb;
      const H = (q: number) => hash(n * 13 + q, r.k.edge) - 0.5, h = hash(n, r.k.edge) - 0.5;
      // kerbs are repainted and replaced in stretches
      const lot = hash(Math.floor((r.s + s) / 9), r.k.edge + 5) - 0.5, warm = H(1) * 0.05;
      const t = painted ? 0.9 + 0.1 * (g - 0.86) + h * 0.14 + lot * 0.12 : g + h * 0.2 + lot * 0.12;
      m.r = t * (1 + warm); m.g = t; m.b = t * (0.98 - warm);
      const lift = 0.005 + h * 0.006, tilt = H(2) * 0.005, out = H(3) * 0.008, yaw = H(4) * 0.006;
      const st = [lift - tilt, lift + tilt, out - yaw, out + yaw, 1 + H(5) * 0.16, 1 + H(6) * 0.16, 0.2 + 0.25 * (H(7) + 0.5)];
      const va = (r.s + s) * k, vb = (r.s + e) * k;
      if (rich && H(8) > 0.36 && e - s > 0.4) {
        // a knocked corner on the arris
        const w = 0.05 + 0.06 * (H(9) + 0.5), atStart = H(10) < 0, q = atStart ? w : e - s - w, C = F(s + q), vc = (r.s + s + q) * k;
        const worn = prof.map((p) => (p[1] > -0.07 && p[0] < 0.05 ? [p[0] + 0.012, p[1] - (p[0] < 0.03 ? 0.01 : 0.002), p[2] * 0.9, p[3]] : p));
        const mid = [lift + tilt * ((2 * q) / (e - s) - 1), out + yaw * ((2 * q) / (e - s) - 1), lerp(st[4], st[5], q / (e - s))];
        if (atStart) { sweep(m, worn, A, C, va, vc, 0, 0, 0.95, [st[0], mid[0], st[2], mid[1], st[4], mid[2], st[6]]); sweep(m, prof, C, B, vc, vb, 0, 0, 1, [mid[0], st[1], mid[1], st[3], mid[2], st[5], st[6]]); }
        else { sweep(m, prof, A, C, va, vc, 0, 0, 1, [st[0], mid[0], st[2], mid[1], st[4], mid[2], st[6]]); sweep(m, worn, C, B, vc, vb, 0, 0, 0.95, [mid[0], st[1], mid[1], st[3], mid[2], st[5], st[6]]); }
      } else sweep(m, prof, A, B, va, vb, 0, 0, 1, st);
      if (end) break;
      A = F(e + J);
      m.sid = SURFACE_ID.concreteWeathered; m.r = m.g = m.b = 0.35;
      sweep(m, JOINT, F(e - J - 0.006), F(e + J + 0.006), 0, 0.02, 0, 0.014, 0.5);
      s = e + J;
    }
  }
  // concrete channel at the foot of the kerb, inside the kerb paint, silted unevenly
  const S = new Sculpt(m);
  const P = (u: number, o: number, h: number) => { const f = F(u); return [f[0] + f[3] * o, f[1] - TOP + h, f[2] + f[4] * o]; };
  const n = Math.max(1, Math.round(r.len / (rich ? 1.5 : 4)));
  for (let i = 0; i < n; i++) {
    const a = (r.len * i) / n, b = (r.len * (i + 1)) / n, c = P((a + b) / 2, 0, 0), t = 0.36 + 0.1 * noise(c[0] / 4, c[2] / 4, 21), w = -0.2;
    S.use(SURFACE_ID.concreteWeathered, t * 0.96, t, t * 1.06);
    S.q(P(a, w, 0.007), P(b, w, 0.007), P(b, 0, 0.004), P(a, 0, 0.004), UP, [r.s + a, 0.5, r.s + b, 0.5, r.s + b, 0.7, r.s + a, 0.7], [1, 1, 0.5, 0.5]);
  }
  // soft contact shade where kerb meets gutter
  sc.grime?.quad(G_EDGE, P(0, 0, 0), P(0, -0.45, 0), P(r.len, -0.45, 0), P(r.len, 0, 0), 0.8, r.s, r.s + r.len, 0.3);
  m.ao = 1;
}

/** Modelled access cover over a flat one. */
export function streetCover(sc: Scene, x: number, y: number, z: number, ux: number, uz: number, half: number) {
  const S = new Sculpt(sc.fine!.m);
  const P: Map3 = (u, o, h) => [x + ux * u - uz * o, y + h, z + uz * u + ux * o], R = (half + 0.1) * 1.5;
  cover(S, P, 0, half, isRich(sc.ctx.quality) ? 4 : 0);
  sc.grime?.patch(G_RING, P, -R, R, -R, R, -0.012, 0.5);
  S.m.ao = 1;
}

/** A band piece as a frame over (s along, o out). */
interface Band { s0: number; s1: number; o00: number; o01: number; o10: number; o11: number; sg: number; P: Map3 }

function bandOf(sc: Scene, p: Piece): Band | null {
  const r = p.r;
  if (r.length !== 4 * ST) return null;
  const sg = r[4] < 0 || r[ST + 4] < 0 ? -1 : 1, c = [0, 1, 2, 3].map((i) => i * ST);
  const S = (i: number) => r[i + 4] * sg;
  c.sort((i, j) => S(i) - S(j) || r[i + 6] - r[j + 6]);
  const [a, b, d, e] = c, s0 = S(a), s1 = S(d);
  if (s1 - s0 < 0.2 || Math.abs(S(b) - s0) > 1e-3 || Math.abs(S(e) - s1) > 1e-3) return null;
  const vary = sc.mod.net.varies(p.cx, p.cz);
  const Y = (i: number) => { const w = 1 - r[i + 6] / 2; return vary && w > 0 ? lerp(r[i + 2], sc.mod.net.height(r[i], r[i + 1], r[i + 2]), w) : r[i + 2]; };
  const ya = Y(a), yb = Y(b), yd = Y(d), ye = Y(e);
  const o00 = r[a + 6], o01 = r[b + 6], o10 = r[d + 6], o11 = r[e + 6];
  if (o01 - o00 < 0.05 || o11 - o10 < 0.05) return null;
  const P: Map3 = (s, o, h) => {
    const t = (s - s0) / (s1 - s0), u = (o - o00) / (o01 - o00), v = (o - o10) / (o11 - o10);
    return [lerp(lerp(r[a], r[b], u), lerp(r[d], r[e], v), t), lerp(lerp(ya, yb, u), lerp(yd, ye, v), t) + KEEP_UP + h, lerp(lerp(r[a + 1], r[b + 1], u), lerp(r[d + 1], r[e + 1], v), t)];
  };
  return { s0, s1, o00, o01, o10, o11, sg, P };
}

/** Calls `f` for each unit of length L inside [s0, s1]. */
function units(s0: number, s1: number, L: number, off: number, f: (a: number, b: number, i: number) => void) {
  for (let i = Math.floor((s0 - off) / L); i * L + off < s1; i++) {
    const a = Math.max(s0, i * L + off), b = Math.min(s1, (i + 1) * L + off);
    if (b - a > 0.08) f(a, b, i);
  }
}

const EDGE = [[-0.065, -0.02, 0.6, 0.5], [-0.05, 0.04, 1, 0.57], [0.05, 0.04, 1, 0.66], [0.065, -0.02, 0.6, 0.73]];

export function kerbside(sc: Scene, own: Piece[]) {
  const { ctx, mod } = sc, S = new Sculpt(sc.fine!.m), m = S.m, edges = ctx.city.data.edges;
  const zoned = sc.zones.cut.length + sc.zones.flat.length + sc.zones.nowalk.length > 0;
  const free = (x: number, z: number, y: number, r: number) => !zoned || !(ctx.clear.blocked('cut', x, z, r, y, y + 0.3) || ctx.clear.blocked('edges', x, z, r, y, y + 0.3) || ctx.clear.blocked('walks', x, z, r, y, y + 0.3));
  const open = (p: Piece, q: V, r = 0.3) => topAt(sc.verges, q[0], q[2], p.y) === p && !topAt(sc.roads, q[0], q[2], p.y) && free(q[0], q[2], p.y, r) && !(p.f & F_FRONT && ctx.city.buildingAt(q[0], q[2]));

  const rich = isRich(ctx.quality), area = raceArea(ctx.clear), race = rich && area?.touches(ctx.rect, 30) ? area : null;
  for (const p of own) {
    if (p.road || p.edge < 0 || p.prio >= 3000) continue;
    if (race && (p.mat === M.granite || p.mat === M.pavers) && !(p.f & ~F_FRONT) && nearRace(race, p.cx, p.cz, p.y, 24)) {
      const e = edges[p.edge], B = !isFitted(e) && e.grade === 'ground' && !sc.drops.some((d) => touches(d, p)) ? bandOf(sc, p) : null;
      if (B) {
        // individually laid slabs on the footway beside the route
        const o0 = Math.max(B.o00, B.o10) + (B.o00 < 0.1 ? 0.2 : 0.1), rows = Math.min(4, Math.floor((Math.min(B.o01, B.o11) - o0 - 0.05) / 0.6));
        for (let w = 0; w < rows; w++) units(B.s0, B.s1, 0.9, (w % 2) * 0.45, (a, b, i) => {
          const o = o0 + w * 0.6, c = B.P((a + b) / 2, o + 0.3, 0);
          if (!open(p, c, 0.5) || sc.holes!.at(c[0], c[2]).some((h) => Math.hypot(h.d.x - c[0], h.d.z - c[2]) < 1.4)) return;
          const h = hash(i * 5 + w, p.edge), t = 0.82 + 0.2 * h + 0.08 * (hash(i >> 2, p.edge + 9) - 0.5), warm = (hash(i, w + 11) - 0.5) * 0.09;
          S.use(h > 0.97 ? SURFACE_ID.graniteDark : SID[p.mat], h > 0.97 ? 1.6 : t * (1 + warm), h > 0.97 ? 1.6 : t, h > 0.97 ? 1.6 : t * (1 - warm));
          block(S, askew(B.P, (a + b) / 2, o + 0.3, i * 7 + w + p.edge, 0.004, 0.002, 0.006), a + 0.003, b - 0.003, o + 0.003, o + 0.597, 0.008 + (hash(i, w + 3) - 0.5) * 0.004, 0, 0.007, cellUV(i * 7 + w), false);
        });
      }
    }
    const R = FULLERTON_RECT;
    if (sc.grime && !(p.f & ~F_FRONT) && p.cx > R.minX && p.cx < R.maxX && p.cz > R.minZ && p.cz < R.maxZ && edges[p.edge].grade === 'ground' && !sc.drops.some((d) => touches(d, p))) {
      // faint soiling along the lines people walk on flat footways around Fullerton
      const B = bandOf(sc, p), i0 = B ? Math.max(B.o00, B.o10) : 0, i1 = B ? Math.min(B.o01, B.o11) : 0, w = i1 - i0;
      if (B && w > 1.2) {
        const n = w > 4.5 ? 2 : 1, half = Math.min(1.1, w / n / 2 - 0.05);
        for (let j = 0; j < n; j++) units(B.s0, B.s1, 3, 0, (a, b) => {
          const mid = i0 + (w * (j + 0.5)) / n, sway = Math.max(0, Math.min(0.5, w / n / 2 - half));
          const O = (s: number) => mid + (noise(s / 14, j + p.edge, 77) - 0.5) * 2 * sway, oa = O(a), ob = O(b);
          if (!open(p, B.P((a + b) / 2, mid, 0), 0.8) || !open(p, B.P(a + 0.04, oa, 0)) || !open(p, B.P(b - 0.04, ob, 0))) return;
          sc.grime!.quad(G_WALK, B.P(a, oa - half, 0), B.P(a, oa + half, 0), B.P(b, ob + half, 0), B.P(b, ob - half, 0), 0.55, a + j * 31, b + j * 31, 0.5);
        });
      }
    }
    const soft = !!(p.f & F_SOFT), slabbed = !!(p.f & F_COVERED);
    if (!(soft || slabbed) || p.f & ~(F_SOFT | F_FRONT | F_COVERED)) continue;
    const e = edges[p.edge];
    if (isFitted(e) || e.grade !== 'ground' || !hasModelledKerbs(e)) continue;
    if (sc.drops.some((d) => touches(d, p))) continue;
    const B = bandOf(sc, p);
    if (!B) continue;
    const { P } = B, seed = p.edge * 2 + (B.sg > 0 ? 1 : 0);
    const outer = (s: number) => lerp(B.o01, B.o11, (s - B.s0) / (B.s1 - B.s0));

    if (soft) {
      // precast edging between the bed and the footway
      units(B.s0, B.s1, 1, 0, (a, b, i) => {
        const mid = (a + b) / 2, o = outer(mid), c = P(mid, o, 0), beyond = P(mid, o + 0.15, 0), q = topAt(sc.verges, beyond[0], beyond[2], p.y);
        if (!q || q.f & F_SOFT || q.grp !== p.grp || !open(p, P(mid, o - 0.1, 0)) || topAt(sc.roads, beyond[0], beyond[2], p.y)) return;
        const F = (s: number): V => { const w = outer(s), A = P(s, w, 0), C = P(s, w + 1, 0); return [A[0], A[1], A[2], C[0] - A[0], C[2] - A[2]]; };
        const H = (q: number) => hash(i * 11 + q, seed) - 0.5, t = 0.9 + 0.2 * H(0), y = H(1) * 0.012;
        S.use(SURFACE_ID.concreteWeathered, t * 1.01, t, t * 0.97);
        sweep(m, EDGE, F(a + 0.006), F(b - 0.006), a, b, 0, 0, 1, [y, y + H(2) * 0.01, H(3) * 0.01, H(4) * 0.01, 1, 1 + H(5) * 0.12, 0.25]);
        if (sc.grime) { const A = F(a), C = F(b), O = (q: V, d: number) => [q[0] + q[3] * d, q[1], q[2] + q[4] * d]; sc.grime.quad(G_EDGE, O(A, 0.06), O(A, 0.36), O(C, 0.36), O(C, 0.06), 0.4, a, b, 0.8); }
      });
    } else {
      // Each street's covers come from one casting yard; later repairs break up the run.
      const yard = hash(hashStr(e.name ?? ''), 43), L = yard < 0.4 ? 0.6 : yard < 0.75 ? 0.9 : 1.2, every = Math.round(9 / L);
      const phase = Math.floor(hash(seed, 44) * every);
      units(B.s0, B.s1, L, 0, (a, b, i) => {
        const c0 = P((a + b) / 2, 0.45, 0);
        for (const { d } of sc.holes!.at(c0[0], c0[2])) {
          if (d.edge !== p.edge || d.side !== B.sg || d.s + INLET_HALF <= a || d.s - INLET_HALF >= b) continue;
          if (d.s > (a + b) / 2) b = d.s - INLET_HALF; else a = d.s + INLET_HALF;
        }
        if (b - a < 0.1) return;
        const mid = (a + b) / 2, c = P(mid, 0.45, 0);
        if (!open(p, c)) return;
        const key = i * 3 + seed * 977, H = (q: number) => hash(key, q), h = H(1), len = b - a;
        const o0 = 0.178, o1 = 0.748, J = 0.003 + 0.004 * H(2), y = COVER_TOP + (H(3) - 0.5) * 0.004;
        const Q = askew(P, mid, 0.46, key, 0, 0, 0.004);
        const flat = (u0: number, u1: number, v0: number, v1: number, up = 0.0015, ao = 0.6) => S.q(Q(u0, v0, y + up), Q(u1, v0, y + up), Q(u1, v1, y + up), Q(u0, v1, y + up), UP, [u0, v0, u1, v0, u1, v1, u0, v1], ao);
        // mortar in the joints
        S.use(SURFACE_ID.concreteWeathered, 0.42, 0.4, 0.36).q(P(a, 0.17, 0.002), P(b, 0.17, 0.002), P(b, 0.75, 0.002), P(a, 0.75, 0.002), UP, undefined, 0.7);
        if ((i + phase) % every === 0 && len > 0.5) {
          // an inspection grate seated in a cast surround
          const r = 0.06, u0 = a + r, u1 = b - r, v0 = o0 + r, v1 = o1 - r, t = 0.72 + 0.15 * h;
          S.use(SURFACE_ID.concreteWeathered, t, t, t * 0.97);
          flat(a + J, b - J, o0, v0, 0, 1); flat(a + J, b - J, v1, o1, 0, 1); flat(a + J, u0, v0, v1, 0, 1); flat(u1, b - J, v0, v1, 0, 1);
          S.use(SURFACE_ID.rubber, 0.35); flat(u0, u1, v0, v1, -0.004, 0.3);
          iron(S, 1.2, key);
          flat(u0, u1, v0, v0 + 0.03, -0.001, 1); flat(u0, u1, v1 - 0.03, v1, -0.001, 1);
          const n = Math.round((u1 - u0) / (rich ? 0.06 : 0.1)), w = rich ? 0.013 : 0.02;
          iron(S, 1.6, key);
          for (let q = 0; q < n; q++) { const u = lerp(u0 + w, u1 - w, q / (n - 1)); flat(u - w, u + w, v0 + 0.03, v1 - 0.03, -0.001, 1); }
          if (rich) flat(u0, u1, 0.453, 0.473, -0.0005, 1);
          return;
        }
        // batches share a tone; a few slabs have been replaced
        const batch = hash(Math.floor(i / 7), seed + 3), fresh = H(4) > 0.9;
        const w = (fresh ? 0.98 : 0.7 + 0.14 * batch + 0.1 * h) + 0.12 * (noise(c[0] / 5, c[2] / 5, 23) - 0.5), warm = (H(9) - 0.5) * 0.07;
        S.use(fresh || H(5) > 0.35 ? SURFACE_ID.concrete : SURFACE_ID.concreteWeathered, w * (1 + warm), w, w * (1 - warm));
        block(S, Q, a + J, b - J, o0, o1, y, 0, rich ? 0.005 : 0, [0.4 + h, 0.6 + h, len, 0.55], false);
        if (len > 0.45) {
          const kind = fresh ? 2 : yard < 0.4 ? 0 : yard < 0.75 ? 1 : 3, o = 0.46 + (H(6) - 0.5) * 0.03;
          const fill = H(7) < 0.4 ? 0.3 : 0.16;
          S.use(SURFACE_ID.concreteWeathered, fill, fill * 0.95, fill * 0.85);
          const at = (f: number) => lerp(a, b, f);
          if (kind === 0) for (const f of [0.22, 0.78]) flat(at(f) - 0.012, at(f) + 0.012, o - 0.035, o + 0.035);
          else if (kind === 1) for (const f of [0.2, 0.8]) { iron(S, 1.3, key); flat(at(f) - 0.03, at(f) + 0.03, o - 0.03, o + 0.03, 0.0015, 1); S.use(SURFACE_ID.rubber, 0.5); flat(at(f) - 0.015, at(f) + 0.015, o - 0.015, o + 0.015, 0.0025); }
          else if (kind === 2) flat(mid - 0.05, mid + 0.05, o - 0.015, o + 0.015);
          else for (const f of [0.25, 0.5, 0.75]) flat(at(f) - 0.02, at(f) + 0.02, o - 0.16, o + 0.16);
          // a hairline crack across an old slab
          if (rich && !fresh && H(8) > 0.82) {
            S.use(SURFACE_ID.concreteWeathered, 0.4);
            let u = at(0.3 + 0.4 * H(10));
            for (let q = 0; q < 4; q++) {
              const v = lerp(o0 + 0.01, o1 - 0.01, q / 4), v2 = lerp(o0 + 0.01, o1 - 0.01, (q + 1) / 4), u2 = u + (H(20 + q) - 0.5) * 0.1;
              S.q(Q(u - 0.004, v, y + 0.0015), Q(u + 0.004, v, y + 0.0015), Q(u2 + 0.004, v2, y + 0.0015), Q(u2 - 0.004, v2, y + 0.0015), UP, undefined, 0.8);
              u = u2;
            }
          }
        }
        if (sc.grime && H(12) < 0.3) sc.grime.patch(G_BLOB, Q, a - 0.1, b + 0.1, 0.15, 0.8, y, 0.4);
      });
      // soil washed over from the bed
      if (sc.grime && open(p, P((B.s0 + B.s1) / 2, 0.45, 0))) sc.grime.quad(G_EDGE, P(B.s0, 0.76, COVER_TOP), P(B.s0, 0.5, COVER_TOP), P(B.s1, 0.5, COVER_TOP), P(B.s1, 0.76, COVER_TOP), 0.45, B.s0, B.s1, 0.9);
    }
  }

  // raised studs on tactile paving
  for (const d of sc.drops) {
    if (!d.tactile || d.edge < 0 || stretchSide(edges[d.edge]) || !hasModelledKerbs(edges[d.edge])) continue;
    for (const sg of [1, -1]) {
      const k = sg > 0 ? d.kl : d.kr, X = (u: number, o: number) => d.x + d.dx * u + d.dz * sg * (k + o), Z = (u: number, o: number) => d.z + d.dz * u - d.dx * sg * (k + o);
      const H = (u: number, o: number) => {
        const x = X(u, o), z = Z(u, o), p = topAt(sc.verges, x, z, d.y);
        if (!p || topAt(sc.roads, x, z, d.y) || !free(x, z, d.y, 0.2)) return NaN;
        let b = sampleRing(p.r, x, z, 2);
        const w = 1 - sampleRing(p.r, x, z, 6) / 2;
        if (w > 0 && mod.net.varies(p.cx, p.cz)) b = lerp(b, mod.net.height(x, z, b), w);
        return b + raised(mod.lift(x, z, b));
      };
      const n = Math.max(1, Math.round(d.half * 2));
      for (let i = 0; i < n; i++) {
        const u0 = -d.half + (2 * d.half * i) / n, u1 = -d.half + (2 * d.half * (i + 1)) / n;
        const cx = X((u0 + u1) / 2, 0.6), cz = Z((u0 + u1) / 2, 0.6);
        if (!ctx.owns(cx, cz)) continue;
        const h00 = H(u0 + 0.02, 0.32), h10 = H(u1 - 0.02, 0.32), h01 = H(u0 + 0.02, 0.88), h11 = H(u1 - 0.02, 0.88);
        if (!(h00 + h10 + h01 + h11 === h00 + h10 + h01 + h11)) continue;
        // each tile fades and soils on its own
        const tt = 0.95 + 0.2 * hash(i + sg * 50, Math.round(d.x));
        S.use(SURFACE_ID.tactile, tt * 0.9, tt * 0.95, tt * 1.8);
        const cols = Math.max(1, Math.round((u1 - u0) / (rich ? 0.125 : 0.2))), lines = rich ? 5 : 3;
        for (let a = 0; a < cols; a++) for (let b = 0; b < lines; b++) {
          const u = u0 + ((a + 0.5) * (u1 - u0)) / cols, o = rich ? 0.36 + b * 0.12 : 0.4 + b * 0.2, t = clamp((u - u0) / (u1 - u0), 0, 1);
          stud(m, X(u, o), lerp(lerp(h00, h10, t), lerp(h01, h11, t), (o - 0.32) / 0.56), Z(u, o), d.dx * 0.024, d.dz * 0.024, d.dz * 0.024, -d.dx * 0.024, 0.01);
        }
      }
    }
  }
  m.ao = 1;
}

export const TRENCH_FLOOR = 0.02;

/** Walls and crossing slabs of an open drain whose floor is already sunk. */
export function openDrain(sc: Scene, p: Piece, f: Ring) {
  const S = new Sculpt(sc.em.m), n = f.length;
  for (let i = 0; i < n; i += ST) {
    const j = (i + ST) % n, ex = f[j] - f[i], ez = f[j + 1] - f[i + 1], L = Math.hypot(ex, ez);
    if (L < 0.05) continue;
    const mx = (f[i] + f[j]) / 2, mz = (f[i + 1] + f[j + 1]) / 2, ox = ez / L, oz = -ex / L;
    const q = topAt(sc.verges, mx + ox * 0.08, mz + oz * 0.08, p.y);
    if (q && q.f & F_TRENCH) continue;
    const t = 0.6 + 0.2 * noise(mx / 3, mz / 3, 24);
    S.use(SURFACE_ID.concreteWeathered, t, t, t * 0.95).q([f[i], f[i + 2] + TRENCH_FLOOR, f[i + 1]], [f[j], f[j + 2] + TRENCH_FLOOR, f[j + 1]], [f[j], f[j + 2] + KEEP_UP, f[j + 1]], [f[i], f[i + 2] + KEEP_UP, f[i + 1]], [-ox, 0, -oz], [0, 0, L, 0, L, 0.2, 0, 0.2], [0.25, 0.25, 1, 1]);
  }
  const B = f.length === p.r.length && f.every((v, i) => i % ST === 2 || v === p.r[i]) ? bandOf(sc, p) : null;
  if (B) units(B.s0, B.s1, 12, 0, (a, _b, i) => {
    const s = i * 12;
    if (a !== s || s + 1.2 > B.s1) return;
    S.use(SURFACE_ID.concrete, 0.78 + 0.2 * hash(i, p.edge));
    block(S, askew(B.P, s + 0.6, 0.57, i + p.edge, 0.02, 0.01, 0.008), s, s + 1.2, TRENCH[0] - 0.05, TRENCH[1] + 0.05, 0.01, -0.08, 0.01, [0, 0, 1.2, 0.6]);
  });
  S.m.ao = 1;
}

function touches(d: Scene['drops'][number], p: Piece) {
  if (d.b.minX > p.b.maxX || d.b.maxX < p.b.minX || d.b.minZ > p.b.maxZ || d.b.maxZ < p.b.minZ) return false;
  const w = d.half + d.flare;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.r.length; i += ST) { const u = (p.r[i] - d.x) * d.dx + (p.r[i + 1] - d.z) * d.dz; lo = Math.min(lo, u); hi = Math.max(hi, u); }
  return lo < w && hi > -w;
}
