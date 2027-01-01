// Road decks, parapets, retaining walls and piers.
import { frameAt, hash, hashStr, inRect } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import type { Junction, RoadEdge } from '../kit/types';
import { P, PA, type Deck, type Model, type Sta, type Support } from './model';
import { block, column, quad, ribbon, taper, type V3 } from './shape';

export interface Build { ctx: TileCtx; M: Model; m: MeshBuilder; near: MeshBuilder; lod: number; fine: boolean; drapes: { species: string; points: [number, number, number][]; opts?: { flip?: boolean; seed?: number; scale?: [number, number] } }[]; plants: { species: string; position: [number, number, number]; height?: number }[]; /** custom body and parapets for named bridges */ custom?: Custom }
export interface Custom { body(b: Build, d: Deck): void; parapet(b: Build, d: Deck, r: Sta[], q: number): void; support(b: Build, d: Deck, u: Support): void; median?(b: Build, d: Deck, r: Sta[], q: number): void; bare?(s: Sta): boolean }
export type Rib = [V3, V3];

export const ownSeg = (ctx: TileCtx, a: { x: number; z: number }, b: { x: number; z: number }) => ctx.owns((a.x + b.x) / 2, (a.z + b.z) / 2);
export const SG = [1, -1];
export function touches(ctx: TileCtx, pts: number[], pad: number) {
  for (let i = 0; i < pts.length; i += 3) if (inRect(ctx.rect, pts[i], pts[i + 2], pad)) return true;
  return false;
}

/** Contiguous runs of owned segments whose predicate holds for both ends. */
export function runs<T extends { x: number; z: number }>(ctx: TileCtx, sta: T[], ok: (a: T, b: T, i: number) => boolean, each: (r: T[], i0: number) => void) {
  let a = -1;
  for (let i = 0; i + 1 <= sta.length; i++) {
    const good = i + 1 < sta.length && ownSeg(ctx, sta[i], sta[i + 1]) && ok(sta[i], sta[i + 1], i);
    if (good && a < 0) a = i;
    if (!good && a >= 0) { each(sta.slice(a, i + 1), a); a = -1; }
  }
}

/** Drop interior stations that add little. */
export function thin<T extends Sta>(r: T[], maxLen: number, tol = 0.08): T[] {
  if (r.length < 3) return r;
  const out = [r[0]];
  let a = 0;
  for (let i = 2; i < r.length; i++) {
    const A = r[a], B = r[i], L = B.s - A.s;
    let keep = L > maxLen;
    for (let k = a + 1; k < i && !keep; k++) {
      const C = r[k], t = (C.s - A.s) / (L || 1);
      keep = Math.abs(A.x + (B.x - A.x) * t - C.x) + Math.abs(A.z + (B.z - A.z) * t - C.z) + Math.abs(A.y + (B.y - A.y) * t - C.y) > tol;
      for (const q of [0, 1]) if (!keep && A.side[q] && (Math.abs(A.side[q].o + (B.side[q].o - A.side[q].o) * t - C.side[q].o) > tol * 2 || (C.side[q].join < 0) !== (A.side[q].join < 0))) keep = true;
    }
    if (keep) { a = i - 1; out.push(r[a]); }
  }
  out.push(r[r.length - 1]);
  return out;
}

export const open = (s: Sta, q: number) => s.side[q].join < 0;
export const cutAt = (b: Build, s: Sta) => !b.ctx.clear.empty && b.ctx.clear.blocked('cut', s.x, s.z, 0, s.y - 1, s.y + 1);
export const noPara = (b: Build, s: Sta, q: number) => {
  if (b.ctx.clear.empty) return false;
  const p = P(s, SG[q] * s.side[q].o);
  return b.ctx.clear.blocked('edges', p[0], p[2], 0, s.y, s.y + 1.2) || b.ctx.clear.blocked('props', p[0], p[2], 0, s.y + 0.2, s.y + 1.2);
};

/** Something standing in the strip between kerb and outer edge must go. */
export const noEdge = (b: Build, s: Sta, q: number) => {
  if (b.ctx.clear.empty) return false;
  const sd = s.side[q];
  for (const o of [sd.k + 0.2, (sd.k + sd.o) / 2, sd.o]) {
    const p = P(s, SG[q] * o);
    if (b.ctx.clear.blocked('edges', p[0], p[2], 0.3, s.y, s.y + 1.2) || b.ctx.clear.blocked('props', p[0], p[2], 0.3, s.y + 0.2, s.y + 1.2)) return true;
  }
  return false;
};

/** Outer lateral offset including the parapet zone. */
export const outer = (s: Sta, q: number) => (open(s, q) ? s.side[q].o + 0.45 : s.side[q].o + 0.02);

export function drawDeck(b: Build, e: RoadEdge) {
  const { ctx, M, m, lod } = b;
  if (!M.hasDeck(e)) return;
  if (!touches(ctx, e.pts, 12)) return;
  const d = M.deck(e), maxLen = [14, 30, 80][lod], tol = [0.06, 0.2, 0.8][lod];
  const live = (s: Sta) => !cutAt(b, s);

  if (d.filled) {
    for (const q of [0, 1]) {
      const sg = SG[q];
      runs(ctx, d.sta, (s, t) => live(s) && open(s, q) && open(t, q) && Math.max(s.y - s.g, t.y - t.g) > 0.12, (r0) => {
        const r = thin(r0, maxLen, tol), o = (s: Sta) => sg * outer(s, q);
        const foot = (s: Sta) => { const p = P(s, o(s)); return Math.min(s.y, ctx.city.ground(p[0], p[2])) - 0.5; };
        m.use('concreteWeathered');
        ribbon(m, r, (i) => [PA(r[i], o(r[i]), foot(r[i])), P(r[i], o(r[i]), r[i].side[q].top)], sg, 0, 0.6, 0.95);
        m.use('concrete');
        ribbon(m, r, (i) => [P(r[i], sg * (r[i].side[q].o - 0.05), r[i].side[q].top - 0.03), P(r[i], o(r[i]), r[i].side[q].top)], 0, 1);
        // pilasters
        let last = r0[0].s;
        if (lod === 0) for (const s of r0) if (s !== r0[0] && s.s - last >= 12 && s.y - s.g > 1.5) {
          last = s.s;
          const p = P(s, o(s) + sg * 0.05);
          m.use('concrete');
          block(m, p[0], p[2], s.dx, s.dz, 0.35, 0.12, foot(s), p[1] + s.side[q].top, 0, 0.6);
        }
      });
      runs(ctx, d.sta, (s, t) => live(s) && open(s, q) && open(t, q) && Math.min(s.y - s.g, t.y - t.g) > 0.7 && !noPara(b, s, q), (r0) => parapet(b, d, thin(r0, maxLen, tol), q));
      // retaining between two levels
      runs(ctx, d.sta, (s, t) => live(s) && !open(s, q) && !open(t, q) && (s.side[q].dy < -0.3 || t.side[q].dy < -0.3), (r0) => {
        const r = thin(r0, maxLen, tol * 2), o = (s: Sta) => sg * s.side[q].o;
        m.use('concreteWeathered');
        ribbon(m, r, (i) => [P(r[i], o(r[i]), r[i].side[q].dy * 2 - 0.4), P(r[i], o(r[i]), -0.04)], sg, 0, 0.65, 1);
        m.use('concrete');
        ribbon(m, r, (i) => [P(r[i], sg * Math.min(r[i].side[q].k - 0.1, r[i].side[q].o), -0.06), P(r[i], o(r[i]), -0.04)], 0, 1);
      });
    }
    return;
  }

  // superstructure
  const cu = d.style !== 'lta' ? b.custom : undefined;
  if (cu) cu.body(b, d); else runs(ctx, d.sta, (s) => live(s), (r0) => girder(b, d, thin(r0, maxLen, tol)));
  for (const end of d.axis ? [] : [0, d.sta.length - 1]) {
    const s = d.sta[end];
    if (!ctx.owns(s.x, s.z) || cutAt(b, s) || lod === 2) continue;
    const t = ctx.city.through(e, end > 0);
    if (t && t.grade === 'elevated' && Math.abs(t.width - e.width) < 0.5) continue;
    const dir = end ? 1 : -1, l = outer(s, 0), r = -outer(s, 1);
    m.use('concrete', 0xffffff, 0.7);
    quad(m, P(s, r, -0.4), P(s, l, -0.4), P(s, l, -0.05), P(s, r, -0.05), s.dx * dir, 0, s.dz * dir);
    quad(m, P(s, r * 0.7, -d.depth), P(s, l * 0.7, -d.depth), P(s, l * 0.8, -0.38), P(s, r * 0.8, -0.38), s.dx * dir, 0, s.dz * dir);
  }

  const key = hash(hashStr(d.st?.name ?? e.name ?? e.geo[0] ?? ''));
  const planted = (d.style === 'lta' && key < 0.7 && e.length > 40) || (d.style === 'sheares' && e.length > 150 && e.pts[2] > -1300);
  for (const q of [0, 1]) {
    const sg = SG[q];
    runs(ctx, d.sta, (s, t) => live(s) && open(s, q) && open(t, q) && !noPara(b, s, q) && (s.wet || t.wet || Math.max(s.y - s.g, t.y - t.g) > 0.6), (r0) => {
      if (cu) cu.parapet(b, d, r0, q); else parapet(b, d, thin(r0, maxLen, tol), q);
    });
    if (cu?.median) runs(ctx, d.sta, (s, t) => live(s) && !open(s, q) && !open(t, q) && s.side[q].o - s.side[q].k > 0.45 && t.side[q].o - t.side[q].k > 0.45 && !noEdge(b, s, q) && !noEdge(b, t, q), (r0) => cu.median!(b, d, r0, q));
    runs(ctx, d.sta, (s, t) => live(s) && s.side[q].pave && t.side[q].pave, (r0) => {
      const r = thin(r0, maxLen, tol);
      m.use('concrete');
      ribbon(m, r, (i) => [P(r[i], sg * (r[i].side[q].k - 0.02), r[i].side[q].top - 0.01), P(r[i], sg * r[i].side[q].o, r[i].side[q].top - 0.01)], 0, 1);
      m.use('kerb');
      ribbon(m, r, (i) => [P(r[i], sg * (r[i].side[q].k - 0.02), -0.03), P(r[i], sg * (r[i].side[q].k - 0.02), r[i].side[q].top - 0.01)], -sg, 0);
    });
  }
  if (planted && lod < 2) planters(b, d);
  for (const sup of M.supports(e)) if (ctx.owns(sup.x, sup.z)) {
    if (cu && sup.kind === 'pier' && !supBlocked(b, sup)) cu.support(b, d, sup); else drawSupport(b, sup);
  }
}

/** Box girder with cantilevered wings. Joined sides run flat to the meeting line. */
export function girder(b: Build, d: Deck, r: Sta[], tint = 0xffffff) {
  const { m, lod } = b, D = d.depth;
  const at = (f: (s: Sta) => Rib) => (i: number) => f(r[i]);
  const top = (s: Sta, q: number) => (open(s, q) ? s.side[q].top - 0.03 : -0.12 + s.side[q].dy);
  const L = (s: Sta, q: number, inset = 0) => SG[q] * (outer(s, q) - inset);
  // infill under the carriageway closes any gap or merge wedge
  m.use('concrete', 0xd8d8d4);
  if (lod < 2) ribbon(m, r, at((s) => [P(s, L(s, 1), Math.min(-0.08, -0.08 + s.side[1].dy)), P(s, L(s, 0), Math.min(-0.08, -0.08 + s.side[0].dy))]), 0, 1);
  if (lod === 2) {
    m.use('concrete', tint, 0.8);
    ribbon(m, r, at((s) => [P(s, L(s, 0), top(s, 0)), P(s, L(s, 0), -0.8)]), 1, 0);
    ribbon(m, r, at((s) => [P(s, L(s, 1), top(s, 1)), P(s, L(s, 1), -0.8)]), -1, 0);
    ribbon(m, r, at((s) => [P(s, L(s, 0), -0.8), P(s, L(s, 1), -0.8)]), 0, -1, 0.55, 0.55);
    return;
  }
  const wing = (s: Sta, q: number) => (open(s, q) ? Math.min(2.6, outer(s, q) * 0.28) : 0);
  const slope = (s: Sta, q: number) => (open(s, q) ? D * 0.4 : 0);
  const low = (s: Sta, q: number) => -D + (open(s, q) ? 0 : s.side[q].dy);
  m.use('concrete', tint);
  for (const q of [0, 1]) {
    const sg = SG[q], mid = (s: Sta) => (open(s, q) ? -0.38 : -D + s.side[q].dy + 0.02);
    ribbon(m, r, at((s) => [P(s, L(s, q), top(s, q)), P(s, L(s, q), Math.min(mid(s), top(s, q) - 0.1))]), sg, 0);
    if (lod === 0) {
      ribbon(m, r, at((s) => [P(s, L(s, q), mid(s)), P(s, L(s, q, wing(s, q)), Math.min(mid(s), top(s, q) - 0.1) - (open(s, q) ? 0.17 : 0))]), 0, -1, 0.8, 0.5);
      ribbon(m, r, at((s) => [P(s, L(s, q, wing(s, q)), Math.min(mid(s) - (open(s, q) ? 0.17 : 0), top(s, q) - 0.1)), P(s, L(s, q, wing(s, q) + slope(s, q)), low(s, q))]), sg, -0.3, 0.55, 0.85);
    } else ribbon(m, r, at((s) => [P(s, L(s, q), mid(s)), P(s, L(s, q, wing(s, q) + slope(s, q)), low(s, q))]), sg * 0.5, -1, 0.7, 0.6);
  }
  ribbon(m, r, at((s) => [P(s, L(s, 0, wing(s, 0) + slope(s, 0)), low(s, 0)), P(s, L(s, 1, wing(s, 1) + slope(s, 1)), low(s, 1))]), 0, -1, 0.6, 0.6);
}

/** Constant-section profile along one side; profile is [outward from o, up from top]. Drawn outside the paving. */
export function profile(m: MeshBuilder, r: Sta[], q: number, prof: [number, number, number][], ao = 1, shift?: (s: Sta) => number) {
  const sg = SG[q], base = (s: Sta) => s.side[q].o + (shift ? shift(s) : 0);
  for (let k = 0; k + 1 < prof.length; k++) {
    const [a0, y0, ao0] = prof[k], [a1, y1, ao1] = prof[k + 1];
    ribbon(m, r, (i) => [P(r[i], sg * (base(r[i]) + a0), r[i].side[q].top + y0), P(r[i], sg * (base(r[i]) + a1), r[i].side[q].top + y1)], -sg * (y1 - y0), a1 - a0, ao0 * ao, ao1 * ao, k * 0.7);
  }
}

/** Frames spaced evenly along a run, with the interpolated outer offset. */
export function along(r: Sta[], q: number, step: number, each: (s: Sta, o: number, k: number, n: number) => void) {
  const s0 = r[0].s, L = r[r.length - 1].s - s0, n = Math.max(1, Math.round(L / step));
  let i = 0;
  for (let k = 0; k <= n; k++) {
    const s = s0 + (L * k) / n;
    while (i < r.length - 2 && r[i + 1].s < s) i++;
    const A = r[i], B = r[i + 1], t = Math.min(1, Math.max(0, (s - A.s) / (B.s - A.s || 1))), mx = (u: number, v: number) => u + (v - u) * t;
    const st: Sta = { ...A, x: mx(A.x, B.x), y: mx(A.y, B.y) + mx(A.side[q].top, B.side[q].top), z: mx(A.z, B.z), lx: mx(A.lx, B.lx), lz: mx(A.lz, B.lz), s };
    each(st, mx(A.side[q].o, B.side[q].o), k, n);
  }
}

const JERSEY: [number, number, number][] = [[0, -0.08, 0.65], [0.02, 0.1, 0.75], [0.18, 0.35, 0.9], [0.24, 0.95, 1], [0.45, 0.95, 1], [0.45, -0.08, 0.9]];
const JERSEY1: [number, number, number][] = [[0.1, -0.08, 0.7], [0.24, 0.95, 1], [0.45, 0.95, 1], [0.45, -0.08, 0.9]];

export function parapet(b: Build, d: Deck, r: Sta[], q: number) {
  const { m, lod } = b;
  if (lod === 2) return;
  m.use('concrete');
  if (r[0].side[q].walk && r[r.length >> 1].side[q].walk && lod === 0) {
    profile(m, r, q, [[0, -0.08, 0.7], [0, 0.35, 1], [0.45, 0.35, 1], [0.45, -0.08, 0.9]]);
    railing(b, r, q, 0.22, 0.35, 1.15, 0xc4c8c8);
    return;
  }
  profile(m, r, q, lod === 0 ? JERSEY : JERSEY1);
  if (r[r.length >> 1].side[q].walk || d.e.kind === 'motorway' || d.e.kind === 'trunk' || d.style !== 'lta') {
    // crash rail on the barrier
    m.use('steel');
    profile(m, r, q, [[0.3, 1.12, 0.8], [0.3, 1.22, 1], [0.4, 1.22, 1], [0.4, 1.12, 1]]);
    if (lod === 0 && b.fine) posts(b.near, r, q, 0.35, 3, 0.94, 1.13, 0.05, 0x808488);
  }
}

/** Short vertical posts along a side. */
export function posts(m: MeshBuilder, r: Sta[], q: number, out: number, step: number, y0: number, y1: number, w: number, tint = 0xffffff, surf: 'steel' | 'paint' | 'concrete' = 'paint') {
  m.use(surf, tint);
  along(r, q, step, (s, o, k) => {
    if (k === 0 && s.s > 0.1) return;
    const p = P(s, SG[q] * (o + out));
    block(m, p[0], p[2], s.dx, s.dz, w, w, p[1] + y0, p[1] + y1, 0);
  });
}

export function railing(b: Build, r: Sta[], q: number, out: number, y0: number, y1: number, tint: number) {
  b.m.use('paint', tint);
  profile(b.m, r, q, [[out - 0.04, y1 - 0.08, 0.8], [out - 0.04, y1, 1], [out + 0.04, y1, 1], [out + 0.04, y1 - 0.08, 1]]);
  for (const y of [y0 + (y1 - y0) * 0.35, y0 + (y1 - y0) * 0.65]) profile(b.near, r, q, [[out - 0.02, y, 1], [out - 0.02, y + 0.04, 1], [out + 0.02, y + 0.04, 1], [out + 0.02, y, 1]]);
  posts(b.near, r, q, out, b.fine ? 2.2 : 4, y0, y1 - 0.05, 0.04, tint);
}

/** Cantilever planter troughs with bougainvillea, in bays. */
function planters(b: Build, d: Deck) {
  const { m, ctx } = b;
  for (const q of [0, 1]) {
    const sg = SG[q];
    runs(ctx, d.sta, (s, t) => open(s, q) && open(t, q) && s.y - s.g > 4.5 && t.y - t.g > 4.5 && !s.wet && !s.side[q].walk && !(d.style === 'sheares' && b.custom?.bare?.(s)) && !cutAt(b, s) && !noPara(b, s, q) && ((s.s + 5) % 60) > 10, (r0) => {
      if (r0[r0.length - 1].s - r0[0].s < 10) return;
      const r = thin(r0, 30, 0.15);
      if (b.lod === 0) {
        m.use('concrete');
        profile(m, r, q, [[1.05, 0.7, 1], [1.15, 0.7, 1], [1.05, -0.2, 0.8], [0.45, -0.4, 0.6]]);
        m.use('hedge', 0xd0c0c0);
        profile(m, r, q, [[0.45, 0.75, 0.8], [0.75, 0.95, 1], [1.05, 0.72, 0.8]]);
        for (const [s, dir] of [[r[0], -1], [r[r.length - 1], 1]] as [Sta, number][]) {
          m.use('concrete');
          quad(m, P(s, sg * (s.side[q].o + 0.45), -0.4), P(s, sg * (s.side[q].o + 1.05), -0.2), P(s, sg * (s.side[q].o + 1.15), 0.7), P(s, sg * (s.side[q].o + 0.45), 0.72), s.dx * dir, 0, s.dz * dir);
        }
      }
      b.drapes.push({ species: 'bougainvillea-drape', points: r.map((s) => P(s, sg * (s.side[q].o + (b.lod ? 0.6 : 1.15)), 0.72) as [number, number, number]), opts: { flip: sg < 0, seed: Math.round(r[0].x * 7 + r[0].z) } });
    });
  }
}

function supBlocked(b: Build, u: Support) {
  const c = b.ctx.clear, cx = u.x + u.dz * u.shafts[0], cz = u.z - u.dx * u.shafts[0];
  return !c.empty && (c.blocked('cut', u.x, u.z, 1, u.y1 - 1, u.y1 + 2) || c.blocked('props', cx, cz, u.shaft, u.y0, u.y1));
}

export function drawSupport(b: Build, u: Support) {
  const { m, ctx, lod } = b;
  const cx = u.x + u.dz * u.shafts[0], cz = u.z - u.dx * u.shafts[0];
  if (supBlocked(b, u)) return;
  const H = u.y1 - u.y0;
  if (u.kind === 'abutment') {
    if (lod === 2 && H < 4) return;
    m.use('concreteWeathered');
    block(m, u.x, u.z, u.dx, u.dz, u.thick, u.head, u.y0, u.y1, 1, 0.55);
    return;
  }
  const at = (o: number) => [u.x + u.dz * o, u.z - u.dx * o];
  const c0 = u.shafts.length > 1 ? 0 : u.shafts[0], hc = c0 * 0.4, [hx, hz] = at(hc);
  const head = Math.max(u.shaft, u.head - Math.abs(hc));
  const hh = Math.min(1.6, H * 0.3 + 0.4);
  m.use('concrete');
  if (lod === 2) {
    block(m, cx, cz, u.dx, u.dz, u.thick, u.shafts.length > 1 ? u.shafts[0] : u.shaft, u.y0, u.y1, 0, 0.7);
    return;
  }
  for (const o of u.shafts) {
    const [x, z] = at(o);
    let y0 = u.y0;
    if (u.wet && lod === 0) {
      const w = ctx.city.data.waterY;
      m.use('seawallAlgae');
      block(m, x, z, u.dx, u.dz, u.thick + 0.3, u.shaft + 0.3, u.y0, w + 0.5, 1, 0.7);
      y0 = w + 0.4; m.use('concrete');
    }
    if (!u.wet && u.shaft <= 1.15 && lod === 0) column(m, x, z, Math.min(u.shaft, u.thick + 0.3), y0, u.y1 - hh * 0.6, 12, undefined, 0.6);
    else block(m, x, z, u.dx, u.dz, u.thick, u.shaft, y0, u.y1 - hh * 0.6, 0, 0.6);
  }
  const neck = u.shafts.length > 1 ? Math.abs(u.shafts[0]) + u.shaft : u.shaft;
  m.use('concrete', 0xffffff, 0.75);
  taper(m, hx, hz, u.dx, u.dz, u.thick, Math.min(head, neck), u.y1 - hh, u.thick * 1.05, u.shafts.length > 1 ? u.head : head, u.y1 - hh * 0.35, 2);
  block(m, hx, hz, u.dx, u.dz, u.thick * 1.05, u.shafts.length > 1 ? u.head : head, u.y1 - hh * 0.35, u.y1 + 0.15, 0, 0.65);
}

/** Slab under raised junctions. */
export function drawJunction(b: Build, j: Junction) {
  const { ctx, m, M } = b, city = ctx.city;
  if (!ctx.owns(j.x, j.z)) return;
  const arms = j.arms.map((a) => city.edge(a.edge));
  const e = arms.find((a) => a.grade === 'elevated' && M.hasDeck(a));
  if (!e || (!j.inner.length && j.kind === 'merge')) return;
  const st = M.structure(e);
  if (st && ctx.clear.skipped(st)) return;
  if (ctx.clear.blocked('cut', j.x, j.z, 2, j.y - 1, j.y + 1)) return;
  let ring = j.outline;
  if (!ring || ring.length < 6) {
    const pts: [number, number][] = [];
    for (const a of j.arms) { const f = frameAt(city.edge(a.edge).pts, city.edge(a.edge).cum, a.s), h = city.edge(a.edge).width / 2; for (const l of [-h, h]) pts.push([f.x + f.dz * l, f.z - f.dx * l]); }
    ring = pts.sort((p, q) => Math.atan2(p[1] - j.z, p[0] - j.x) - Math.atan2(q[1] - j.z, q[0] - j.x)).flat();
  }
  const y = j.y - 0.15, D = Math.min(1, M.depthOf(e));
  m.use('concrete', 0xffffff, 0.6);
  m.poly(ring, y - D, true);
  m.prism(ring, y - D, y, false);
  m.use('asphaltWorn');
  m.poly(ring, y);
}
