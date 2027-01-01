// Benjamin Sheares Bridge where the race route passes beneath it: smooth pale concrete, deep edge girders
// around a grid of beams, and pairs of V frames splayed along the span and floodlit from their feet.
import { clamp, hash, lerp } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import { along, open, outer, profile, SG, thin, type Build } from './decks';
import { P, type Deck, type Sta, type Support } from './model';
import { routeDist } from './routes';
import { block, card, litQuad, pipe, quad, ribbon, strut, type V3 } from './shape';
import { COFFER, COFFER_M, cofferV, LAMP, lit, PLAIN, FOOTING, SHED, SODIUM, VIADUCT } from './wash';

/** The stretch over the Flyer loop and the water crossing beside Bayfront Bridge are seen from below. */
export const seenBelow = (x: number, z: number) => x > 850 && x < 1200 && z > -1150 && z < -200 && routeDist(x, z) < 110;
/** The crossing over the water, seen side-on from Bayfront Bridge. */
export const overWater = (x: number, z: number) => z > -640 && seenBelow(x, z);

const SLAB = 0.5, WING = 1.0, BEAM = 0.35, GIRDER = 0.75;
const upper = (b: Build) => b.ctx.quality === 'high' || b.ctx.quality === 'ultra';
const pale = (w: MeshBuilder, g = 0, gain = 0.86) => lit(w, 'paint', SODIUM, VIADUCT, 0xf2efe8, g, gain);

const wing = (s: Sta, q: number) => (open(s, q) ? Math.min(lerp(WING, 1.8, clamp((s.z + 660) / 40, 0, 1)), s.side[q].k * 0.25) : 0);
/** Lateral extent of the beam grid. */
const edge = (s: Sta, q: number) => SG[q] * (open(s, q) ? outer(s, q) - wing(s, q) : s.side[q].o + 0.02);
const drop = (s: Sta, q: number) => (open(s, q) ? 0 : Math.min(0, s.side[q].dy));

function section(r: Sta[], s: number): Sta {
  let i = 0;
  while (i < r.length - 2 && r[i + 1].s < s) i++;
  const A = r[i], B = r[i + 1], t = clamp((s - A.s) / (B.s - A.s || 1), 0, 1);
  const side = [0, 1].map((q) => ({ ...A.side[q], o: lerp(A.side[q].o, B.side[q].o, t), k: lerp(A.side[q].k, B.side[q].k, t), dy: lerp(A.side[q].dy, B.side[q].dy, t) })) as Sta['side'];
  return { ...A, x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), z: lerp(A.z, B.z, t), lx: lerp(A.lx, B.lx, t), lz: lerp(A.lz, B.lz, t), s, side };
}

const stands = (b: Build, u: Support) => {
  const c = b.ctx.clear;
  return u.kind === 'pier' && (c.empty || !c.blocked('props', u.x + u.dz * u.shafts[0], u.z - u.dx * u.shafts[0], u.shaft, u.y0, u.y1));
};
const slabHalf = (rise: number) => splay(rise) + 1.6;
/** Half spread of the leg heads along the span. */
const splay = (rise: number) => clamp(rise * 0.5, 3, 9);
const footY = (b: Build, u: Support) => (u.wet ? b.ctx.city.data.waterY + 1.8 : u.y0 + 0.5);
const framed = (u: Support) => u.y1 - u.y0 >= 6 && u.e.width >= 6;

/** Coffered underside of one run of deck. */
export function viaductBody(b: Build, d: Deck, w: MeshBuilder, r0: Sta[]) {
  const D = d.depth, hi = upper(b), sups = b.M.supports(d.e).filter((u) => stands(b, u));
  const r = thin(r0, hi ? 8 : 20, hi ? 0.08 : 0.18);
  // floodlight from the foot of each pier
  const g = (s: number) => { let m = 60; for (const u of sups) m = Math.min(m, Math.abs(u.s - s)); return 0.06 + 0.85 * Math.max(0, 1 - m / 22) ** 2; };
  const G = r.map((s) => g(s.s)), gl = (a: number, c = a) => (i: number): [number, number] => [G[i] * a, G[i] * c];
  const mid = r[r.length >> 1];
  const shed = (gain: number) => lit(w, 'paint', SODIUM, SHED, 0xf2efe8, 0, gain);
  const tables = sups.filter(framed).map((u) => [u.s, slabHalf(u.y1 - footY(b, u))]);

  for (const q of [0, 1]) {
    const sg = SG[q], O = (s: Sta) => sg * outer(s, q);
    if (r.every((s) => open(s, q))) {
      // drip lip along the fascia, shading the band beneath it
      const top = (s: Sta) => s.side[q].top - 0.03, L = (s: Sta) => O(s) + sg * 0.14;
      shed(0.88);
      ribbon(w, r, (i) => [P(r[i], L(r[i]), -0.2), P(r[i], L(r[i]), top(r[i]))], sg, 0, 1, 1, 0, gl(0.35, 0.2), (i) => [top(r[i]) + 0.2, 0]);
      shed(0.86);
      ribbon(w, r, (i) => [P(r[i], L(r[i]), -0.2), P(r[i], O(r[i]) - sg * 0.04, -0.2)], 0, -1, 0.7, 0.35, 1, gl(0.5));
      ribbon(w, r, (i) => [P(r[i], O(r[i]) - sg * 0.04, -0.45), P(r[i], O(r[i]) - sg * 0.04, -0.2)], sg, 0, 0.85, 0.45, 1, gl(0.5, 0.3));
      if (hi) ribbon(w, r, (i) => [P(r[i], O(r[i]) - sg * 0.02, top(r[i])), P(r[i], L(r[i]), top(r[i]))], 0, 1);
      ribbon(w, r, (i) => [P(r[i], O(r[i]) - sg * 0.04, -0.45), P(r[i], edge(r[i], q), -SLAB)], sg * 0.2, -1, 0.95, 0.5, 1, gl(0.95, 0.65));
    } else {
      shed(0.86);
      ribbon(w, r, (i) => [P(r[i], O(r[i]), -0.45 + drop(r[i], q)), P(r[i], O(r[i]), open(r[i], q) ? r[i].side[q].top - 0.03 : -0.1 + drop(r[i], q))], sg, 0, 0.95, 1, 1, gl(0.4, 0.2));
      ribbon(w, r, (i) => [P(r[i], O(r[i]), -0.45 + drop(r[i], q)), P(r[i], edge(r[i], q), -SLAB + drop(r[i], q))], sg * 0.2, -1, 0.95, 0.6, 1, gl(0.9, 0.7));
    }
  }

  const span = edge(mid, 0) - edge(mid, 1), n = clamp(Math.round(span / 5.5), 1, 4);
  const half = (k: number) => ((k === 0 && open(mid, 1)) || (k === n && open(mid, 0)) ? GIRDER : BEAM);
  const at = (s: Sta, k: number) => lerp(edge(s, 1) + half(0), edge(s, 0) - half(n), k / n);
  const H = D - SLAB, F = Math.min(0.4, H * 0.3), C = Math.min(0.3, H * 0.25); // haunch and lower chamfer
  // soffit of each coffer, occluded toward the beams around it
  lit(w, 'paint', SODIUM, COFFER, 0xf2efe8, 0, 0.62);
  for (let k = 0; k < n; k++) {
    const a = (s: Sta) => at(s, k) + half(k), c = (s: Sta) => at(s, k + 1) - half(k + 1), v = cofferV(c(mid) - a(mid));
    ribbon(w, r, (i) => [P(r[i], a(r[i]), -SLAB), P(r[i], c(r[i]), -SLAB)], 0, -1, 0.6, 0.6, 0, gl(0.3), () => v);
  }
  for (let k = 0; k <= n; k++) {
    const t = half(k);
    const isOut = (sg: number) => t === GIRDER && (k === 0) === (sg < 0);
    const foot = (sg: number) => t - (isOut(sg) ? C : 0.08);
    shed(0.82 + 0.08 * hash(k, d.e.id));
    ribbon(w, r, (i) => [P(r[i], at(r[i], k) - foot(-1), -D), P(r[i], at(r[i], k) + foot(1), -D)], 0, -1, 0.9, 0.9, k, gl(1));
    for (const sg of SG) {
      const face = (o0: number, y0: number, o1: number, y1: number, a0: number, a1: number, g0: number, g1: number) =>
        ribbon(w, r, (i) => [P(r[i], at(r[i], k) + sg * (t + o0), y0), P(r[i], at(r[i], k) + sg * (t + o1), y1)], sg, -0.3, a0, a1, 0, gl(g0, g1), () => [-SLAB - y0, -SLAB - y1]);
      if (isOut(sg)) {
        // chamfered foot and a battered web
        face(-C, -D, -0.12, -D + C, 0.95, 1, 1.1, 1.1);
        face(-0.12, -D + C, 0, -SLAB, 1, 0.6, 1.05, 0.8);
      } else if ((k === 0 && sg < 0) || (k === n && sg > 0)) {
        // faces a neighbouring deck, hidden unless the two run at different heights
        if (hi || r.some((s) => Math.abs(s.side[k ? 0 : 1].dy) > 0.2 || open(s, k ? 0 : 1))) face(-0.08, -D, 0.08, -SLAB, 0.7, 0.3, 0.85, 0.3);
      } else if (hi) {
        face(-0.08, -D, 0.06, -SLAB - F, 0.85, 0.45, 0.9, 0.5);
        face(0.06, -SLAB - F, 0.06 + F, -SLAB, 0.45, 0.25, 0.5, 0.3);
      } else face(-0.08, -D, 0.2, -SLAB, 0.85, 0.3, 0.9, 0.35);
    }
  }

  const s0 = r[0].s, s1 = r[r.length - 1].s;
  const local = (s: Sta) => (l: number, h: number, f: number) => { const p = P(s, l, h); return [p[0] + s.dx * f, p[1], p[2] + s.dz * f]; };
  const four = (v: number) => [v, v, v, v];
  // a broad solid slab fills the grid over each pier
  shed(0.88);
  for (const [c, L] of tables) {
    const a0 = Math.max(s0, c - L), a1 = Math.min(s1, c + L);
    if (a1 - a0 < 0.2) continue;
    const m = Math.max(1, Math.ceil((a1 - a0) / 8)), T = Array.from({ length: m + 1 }, (_, i) => section(r, lerp(a0, a1, i / m)));
    const y = -D - 0.06, tl = (s: Sta) => g(s.s) * 0.75;
    ribbon(w, T, (i) => [P(T[i], edge(T[i], 1) + 0.1, y), P(T[i], edge(T[i], 0) - 0.1, y)], 0, -1, 0.95, 0.95, 0, (i) => [tl(T[i]), tl(T[i])]);
    for (const [s, f] of [[T[0], -1], [T[m], 1]] as [Sta, number][]) {
      if (Math.abs(Math.abs(s.s - c) - L) > 0.01) continue;
      const Q = local(s), l0 = edge(s, 1) + 0.1, l1 = edge(s, 0) - 0.1, v = g(s.s);
      litQuad(w, [Q(l0, y, 0), Q(l1, y, 0), Q(l1, -SLAB, -f * 0.5), Q(l0, -SLAB, -f * 0.5)], [v * 0.8, v * 0.8, v * 0.4, v * 0.4], s.dx * f, -0.3, s.dz * f, [0.9, 0.9, 0.35, 0.35]);
    }
  }
  // cross beams on a fixed pitch, so they line up across tiles
  for (let u = Math.ceil(s0 / COFFER_M) * COFFER_M; u < s1; u += COFFER_M) {
    if (tables.some(([c, L]) => Math.abs(u - c) < L + 2.5)) continue;
    const s = section(r, u), a = at(s, 0), c = at(s, n), L = g(u), t = 0.3, y = -D + 0.12, Q = local(s);
    shed(0.78 + 0.1 * hash(u, d.e.id));
    litQuad(w, [Q(a, y, -t), Q(c, y, -t), Q(c, y, t), Q(a, y, t)], four(L), 0, -1, 0, four(0.85));
    for (const f of SG) {
      const top = hi ? -SLAB - F : -SLAB, sp = t * (hi ? 1.5 : 2);
      litQuad(w, [Q(a, y, f * t), Q(c, y, f * t), Q(c, top, f * sp), Q(a, top, f * sp)], [L * 0.8, L * 0.8, L * 0.35, L * 0.35], s.dx * f, -0.2, s.dz * f, [0.85, 0.85, hi ? 0.45 : 0.3, hi ? 0.45 : 0.3]);
      if (hi) litQuad(w, [Q(a, top, f * sp), Q(c, top, f * sp), Q(c, -SLAB, f * 0.85), Q(a, -SLAB, f * 0.85)], [L * 0.35, L * 0.35, L * 0.3, L * 0.3], s.dx * f, -1, s.dz * f, [0.45, 0.45, 0.25, 0.25]);
    }
  }
  // tapered brackets carry the edge wing, two to a bay
  shed(0.95);
  const pitch = COFFER_M / 2;
  for (let u = Math.ceil(s0 / pitch) * pitch; u < s1; u += pitch) {
    const s = section(r, u), L = g(u), Q = local(s), t = 0.28, lo = -D + C + 0.05;
    for (const q of [0, 1]) {
      if (!open(s, q)) continue;
      const sg = SG[q], i0 = edge(s, q) - sg * 0.2, o0 = sg * (outer(s, q) - 0.15), k0 = i0 + sg * 0.35;
      for (const f of SG) litQuad(w, [Q(i0, lo, f * t), Q(k0, lo, f * t), Q(o0, -0.44, f * t), Q(i0, -SLAB + 0.02, f * t)], [L, L, L * 0.8, L * 0.7], s.dx * f, 0, s.dz * f, [0.9, 1, 0.95, 0.75]);
      litQuad(w, [Q(k0, lo, -t), Q(o0, -0.44, -t), Q(o0, -0.44, t), Q(k0, lo, t)], four(L * 1.1), s.lx * sg, -0.5, s.lz * sg, [0.95, 0.9, 0.9, 0.95]);
      litQuad(w, [Q(i0, lo, -t), Q(k0, lo, -t), Q(k0, lo, t), Q(i0, lo, t)], four(L), 0, -1, 0, four(0.9));
    }
  }
}

/** Low kerb under an open metal railing. */
export function viaductParapet(b: Build, w: MeshBuilder, r0: Sta[], q: number) {
  if (b.lod === 2) return;
  const r = thin(r0, b.lod ? 30 : 20, b.lod ? 0.2 : 0.1), hi = upper(b);
  lit(w, 'paint', SODIUM, SHED, 0xf2efe8, 0.1, 0.86);
  profile(w, r, q, hi || b.lod ? [[0, -0.08, 0.85], [0.05, 0.35, 1], [0.45, 0.35, 1], [0.45, -0.08, 0.95]] : [[0.05, 0.35, 1], [0.45, 0.35, 1], [0.45, -0.08, 0.95]]);
  lit(w, 'paintedMetal', SODIUM, PLAIN, 0xb4b8ba, 0.1);
  for (const y of b.lod ? [1.1] : [0.75, 1.15]) profile(w, r, q, hi || b.lod ? [[0.2, y - 0.08, 0.8], [0.2, y, 1], [0.3, y, 1], [0.3, y - 0.08, 0.9]] : [[0.25, y - 0.09, 0.85], [0.25, y, 1], [0.25, y - 0.09, 0.85]]);
  if (b.lod) return;
  along(r, q, hi ? 2.5 : 4, (s, o, k, n) => {
    if (k === n) return;
    const p = P(s, SG[q] * (o + 0.25));
    if (hi) block(w, p[0], p[2], s.dx, s.dz, 0.06, 0.06, p[1] + 0.35, p[1] + 1.12, 0);
    else card(w, [p[0] - s.dx * 0.07, p[1] + 0.35, p[2] - s.dz * 0.07], [p[0] + s.dx * 0.07, p[1] + 0.35, p[2] + s.dz * 0.07], 0.77);
  });
}

/**
 * Two V frames splayed along the span, proportioned from photographs. As shares of the height above the footing:
 * leg centres 0.26 out at the foot and 0.5 at the head, leg width 0.14 at the tie and 0.06 at the head,
 * the arch crown at 0.2 and the top of the tie at 0.32.
 */
export function viaductPier(b: Build, d: Deck, w: MeshBuilder, u: Support) {
  const { ctx, lod } = b, hi = upper(b);
  const at = (o: number, y: number, a = 0): V3 => [u.x + u.dz * o + u.dx * a, y, u.z - u.dx * o + u.dz * a];
  const c = u.shafts[0], ground = footY(b, u), top = u.y1 + 0.15, rise = u.y1 - ground;
  const sec = section(d.sta, u.s);
  const reach = Math.min(Math.abs(edge(sec, 0) - c), Math.abs(edge(sec, 1) - c)) - GIRDER;
  const S = clamp(rise, 6, 18); // scale of the section
  const w0 = 0.07 * S, w1 = 0.03 * S, deep = clamp(0.045 * S, 0.4, 0.7);
  let foot = 0.26 * S, gap = clamp(reach, 1.6, 4.2);
  const clear = (f: number, g: number) => ctx.clear.empty || [-f - w0, 0, f + w0].every((a) => SG.every((sg) => { const q = at(c + sg * (g + deep), 0, a); return !ctx.clear.blocked('props', q[0], q[2], 0.2, ground, ground + 5); }));
  // tuck in beside a race corridor
  if (!clear(foot, gap)) {
    if (clear(foot * 0.75, gap)) foot *= 0.75;
    else { gap = Math.max(1.2, Math.min(gap, u.shaft - deep)); if (!clear(foot, gap)) foot = clear(foot * 0.7, gap) ? foot * 0.7 : 1.3; }
  }

  const crown = ground + 0.2 * S, arch = Math.min(0.04 * S, foot * 0.25), knee = crown - arch, tie = ground + 0.32 * S;
  const head = Math.max(foot + 1.5, splay(rise));
  const lean = 0.02 * S;
  const up = (y: number) => clamp((y - tie) / (top - tie), 0, 1);
  const x = (y: number) => (y < tie ? foot + lean * clamp((tie - y) / (tie - ground), 0, 1) : lerp(foot, head, up(y)));
  const hw = (y: number) => (y < tie ? w0 * 0.95 : lerp(w0, w1, up(y)));
  const thick = (y: number) => deep * lerp(1, 0.85, up(y));
  // brightest just above the fitting, falling away up the leg
  const glow = (y: number) => 0.2 + 0.95 * Math.exp(-Math.max(0, y - ground - 1) / (rise * 0.25));
  const tone = 0.84 + 0.06 * hash(Math.round(u.x), Math.round(u.z));
  const four = (v: number) => [v, v, v, v];

  const p = at(c, 0);
  if (u.wet) {
    const la = foot + w0 + lean + 1.3, lw = gap + deep + 1.5;
    lit(w, 'paint', SODIUM, FOOTING, 0xe6e2da, 0.08, 0.85);
    if (lod) block(w, p[0], p[2], u.dx, u.dz, la, lw, u.y0, ground, 1, 0.8);
    else {
      block(w, p[0], p[2], u.dx, u.dz, la, lw, u.y0, ground - 0.25, 0, 0.8);
      strut(w, at(c, ground - 0.25), at(c, ground), u.dx, u.dz, la, lw, la - 0.25, lw - 0.25, 0.15, 0.3, 0.95, 1);
      litQuad(w, [at(c - lw + 0.25, ground, -la + 0.25), at(c + lw - 0.25, ground, -la + 0.25), at(c + lw - 0.25, ground, la - 0.25), at(c - lw + 0.25, ground, la - 0.25)], four(0.3), 0, 1, 0, four(0.95));
      // dark fenders on the long faces
      lit(w, 'paint', SODIUM, PLAIN, 0x2a2c2e, 0.05);
      for (const f of SG) for (const a of hi ? [-0.5, 0.5] : [0]) {
        const q = at(c + f * (lw + 0.08), 0, a * la);
        block(w, q[0], q[2], u.dx, u.dz, 0.7, 0.1, ground - 0.75, ground - 0.5, 3);
      }
    }
  }
  pale(w, 0, tone);
  const base = u.wet ? ground : u.y0;
  const cuts = lod ? [base, tie, top] : [base, tie, lerp(tie, top, 0.4), top];
  for (const side of SG) {
    const o = c + side * gap;
    for (const sg of SG) {
      // section ring of one leg at height y
      const ring = (y: number) => {
        const m = sg * x(y), h = hw(y), T = thick(y), e = lod ? 0 : Math.min(0.1, h * 0.25);
        const pts = lod ? [[-T, -h], [T, -h], [T, h], [-T, h]] : [[-T, -h + e], [-T + e, -h], [T - e, -h], [T, -h + e], [T, h - e], [T - e, h], [-T + e, h], [-T, h - e]];
        return pts.map(([s, q]) => at(o + s, y, m + q));
      };
      const rings = cuts.map(ring);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const A = rings[k], B = rings[k + 1], y0 = cuts[k], y1 = cuts[k + 1], g0 = glow(y0), g1 = glow(y1);
        const o0 = k ? 1 : 0.65, o1 = k === cuts.length - 2 ? 0.85 : 1, C0 = at(o, y0, sg * x(y0));
        const len = Math.hypot(y1 - y0, x(y1) - x(y0)), u0 = (y0 - ground) * 1.08;
        for (let i = 0; i < A.length; i++) {
          const j = (i + 1) % A.length, broad = lod ? i & 1 : i === 3 || i === 7, f = broad ? 1 : lod || i & 1 ? 0.45 : 0.75;
          const wd = Math.hypot(A[i][0] - A[j][0], A[i][2] - A[j][2]);
          litQuad(w, [A[i], A[j], B[j], B[i]], [g0 * f, g0 * f, g1 * f, g1 * f], (A[i][0] + A[j][0]) / 2 - C0[0], 0, (A[i][2] + A[j][2]) / 2 - C0[2], [o0, o0, o1, o1], [u0, 0, u0, wd, u0 + len, wd, u0 + len, 0]);
        }
      }
      // yellow pier marker on the outer face
      if (!lod && (u.wet || hi) && (sg > 0 || hi)) {
        const y = tie + 0.06 * S, f = o + side * (thick(y) + 0.03), e = Math.min(0.28, hw(y) * 0.5);
        lit(w, 'paint', SODIUM, PLAIN, 0xe8b020, 0.7);
        const m0 = sg * x(y), m1 = sg * x(y + 1.1);
        quad(w, at(f, y, m0 - e), at(f, y, m0 + e), at(f, y + 1.1, m1 + e), at(f, y + 1.1, m1 - e), u.dz * side, 0, -u.dx * side);
        pale(w, 0, tone);
      }
      // drain pipe down the inner edge
      if (hi && !lod && sg > 0) {
        lit(w, 'paintedMetal', SODIUM, PLAIN, 0x8c8e8c, 0.4);
        pipe(w, [top, tie + 0.3].map((y) => at(o, y, x(y) - hw(y) - 0.1)), () => 0.08, 6);
        pale(w, 0, tone);
      }
    }
    // the tie, with a shallow arch over the opening beneath it
    const t = deep * (lod ? 0.95 : 0.9), segs = lod ? 1 : hi ? 8 : 5, inner = foot - w0 * 0.8;
    const under = (a: number) => (lod ? crown - arch / 2 : knee + arch * (1 - clamp(Math.abs(a) / inner, 0, 1) ** 2));
    const occ = (a: number) => (lod ? 0.95 : lerp(0.8, 1, clamp((inner - Math.abs(a)) / 1.2, 0, 1)));
    const stop = (i: number) => (lod ? lerp(-foot, foot, i) : i === 0 ? -foot : i === segs + 2 ? foot : lerp(-inner, inner, (i - 1) / segs));
    for (let i = 0; i < (lod ? 1 : segs + 2); i++) {
      const a0 = stop(i), a1 = stop(i + 1), y0 = under(a0), y1 = under(a1), o0 = occ(a0), o1 = occ(a1);
      for (const f of SG) litQuad(w, [at(o + f * t, y0, a0), at(o + f * t, y1, a1), at(o + f * t, tie, a1), at(o + f * t, tie, a0)], [glow(y0), glow(y1), glow(tie), glow(tie)], u.dz * f, 0, -u.dx * f, [o0, o1, o1, o0], [y0 - ground, a0, y1 - ground, a1, tie - ground, a1, tie - ground, a0]);
      litQuad(w, [at(o - t, y0, a0), at(o + t, y0, a0), at(o + t, y1, a1), at(o - t, y1, a1)], [glow(y0) * 0.6, glow(y0) * 0.6, glow(y1) * 0.6, glow(y1) * 0.6], 0, -1, 0, four(0.6), [0.5, 0, 0.5, 1, 0.6, 1, 0.6, 0]);
    }
    if (!lod) litQuad(w, [at(o - t, tie, -foot), at(o + t, tie, -foot), at(o + t, tie, foot), at(o - t, tie, foot)], four(glow(tie)), 0, 1, 0);
  }
  if (lod) return;
  for (const sg of hi ? SG : [1]) {
    const q = at(c + sg * (gap + deep + 0.7), 0, foot);
    lit(w, 'paint', SODIUM, PLAIN, 0x3a3c3e);
    block(w, q[0], q[2], u.dx, u.dz, 0.3, 0.25, ground - (u.wet ? 0 : 0.3), ground + 0.4, 1);
    lit(w, 'paint', SODIUM, LAMP, 0xffffff, 4);
    block(w, q[0], q[2], u.dx, u.dz, 0.22, 0.18, ground + 0.4, ground + 0.46, 1);
  }
  // below high, twin decks share the light of the one whose western edge is open
  if (hi || open(sec, sec.lx < 0 ? 0 : 1)) ctx.light({ x: p[0], y: ground + 3, z: p[2], color: 0xffd898, intensity: hi ? 1 : 1.3, radius: hi ? 14 : 18, kind: 'arcade' });
}
