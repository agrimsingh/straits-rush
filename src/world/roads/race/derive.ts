import type * as THREE from 'three';
import { trackOf } from '../../../sim/track/adapter';
import type { RoutePoint, TrackRuntime } from '../../../sim/trackTypes';
import { bbox, Grid, headingOf, inRing } from '../kit/geom';
import { ROW, type RaceRibbon } from './spec';

/** Asphalt kept beyond the shoulder, under the barriers. */
export const MARGIN = 0.7;
/** Clearance between the asphalt and the track paint above it. */
export const UNDER_PAINT = 0.03;
const LIFT = 0.03;

/** The part of the trackside kit this reads. */
export interface PaintSource { layers: Record<string, THREE.Object3D[]> }

interface Sec { x: number; y: number; z: number; h: number; slope: number; hw: number; shL: number; shR: number; s: number; curv: number; road: boolean; paved: boolean; deck: boolean; solid: boolean }
interface Route { secs: Sec[]; closed: boolean; length: number; branch: boolean }

interface Tri { p: ArrayLike<number>; uv: ArrayLike<number> | null; col: ArrayLike<number> | null; mat: ArrayLike<number> | null; a: number; b: number; c: number }

/** What trackside drew at one point of its road layer. */
export interface KitHit { y: number; tarmac: boolean; color: [number, number, number] | null }
/** Trackside surface ids of tarmac: asphalt, worn, deck and runoff. */
const TARMAC = new Set([0, 1, 2, 9]);

/** Spatial index of the paint-only overlay the trackside kit built. */
export class Paint {
  private grid = new Grid<Tri>(16);
  count = 0;
  constructor(src: PaintSource, layer = 'overlay') {
    for (const o of src.layers[layer] ?? []) {
      const g = (o as THREE.Mesh).geometry, p = g?.getAttribute('position')?.array, ix = g?.index?.array;
      if (!p || !ix) continue;
      const uv = g.getAttribute('aUv')?.array ?? null, col = g.getAttribute('color')?.array ?? null, mat = g.getAttribute('aMat')?.array ?? null;
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i], b = ix[i + 1], c = ix[i + 2];
        const xs = [p[a * 3], p[b * 3], p[c * 3]], zs = [p[a * 3 + 2], p[b * 3 + 2], p[c * 3 + 2]];
        this.grid.insert({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }, { p, uv, col, mat, a, b, c });
        this.count++;
      }
    }
  }

  /** Height of the paint over (x, z) near y. With `own`, only paint laid for that route position counts. */
  at(x: number, y: number, z: number, own?: { s: number; d: number; tol: number }): number | null {
    let best: number | null = null;
    for (const { p, uv, col, mat, a, b, c } of this.grid.cell(x, z)) {
      const ax = p[a * 3], az = p[a * 3 + 2], bx = p[b * 3] - ax, bz = p[b * 3 + 2] - az, cx = p[c * 3] - ax, cz = p[c * 3 + 2] - az;
      const det = bx * cz - cx * bz;
      if (Math.abs(det) < 1e-6) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / det, v = (bx * (z - az) - (x - ax) * bz) / det;
      if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
      const mix = (A: ArrayLike<number>, n: number, k: number) => A[a * n + k] * (1 - u - v) + A[b * n + k] * u + A[c * n + k] * v;
      const h = mix(p, 3, 1);
      if (Math.abs(h - y) > 0.6) continue;
      if (own && uv && (Math.abs(mix(uv, 2, 1) - own.s) > own.tol || Math.abs(mix(uv, 2, 0) - own.d) > 1.5)) continue;
      if (best === null || h < best) best = h;
    }
    return best;
  }

  /** The road surface over (x, z) near y. With `own`, only the strip laid for that route position counts. */
  hit(x: number, y: number, z: number, own?: { s: number; d: number; tol: number }): KitHit | null {
    let best: KitHit | null = null;
    for (const { p, uv, col, mat, a, b, c } of this.grid.cell(x, z)) {
      const ax = p[a * 3], az = p[a * 3 + 2], bx = p[b * 3] - ax, bz = p[b * 3 + 2] - az, cx = p[c * 3] - ax, cz = p[c * 3 + 2] - az;
      const det = bx * cz - cx * bz;
      if (Math.abs(det) < 1e-6) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / det, v = (bx * (z - az) - (x - ax) * bz) / det;
      if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
      const mix = (A: ArrayLike<number>, n: number, k: number) => A[a * n + k] * (1 - u - v) + A[b * n + k] * u + A[c * n + k] * v;
      const h = mix(p, 3, 1);
      if (Math.abs(h - y) > 0.6 || (best && h <= best.y)) continue;
      // Filler wedges carry no half width.
      if (own && (!uv || !mat || mat[a * 4] < 0.5 || Math.abs(mix(uv, 2, 1) - own.s) > own.tol || Math.abs(mix(uv, 2, 0) - own.d) > 1.5)) continue;
      best = { y: h, tarmac: !!mat && TARMAC.has(Math.round(mat[a * 4 + 1])), color: col ? [mix(col, 3, 0), mix(col, 3, 1), mix(col, 3, 2)] : null };
    }
    return best;
  }
}

const OFFROAD = new Set(['grass', 'dirt', 'sand', 'gravel', 'wood', 'metal', 'water']);

function compiledRoutes(rt: TrackRuntime): Route[] | null {
  const t = trackOf(rt);
  if (!t) return null;
  return t.data.paths.map((p) => ({
    closed: p.closed, length: p.length, branch: p.index > 0,
    secs: p.samples.map((q) => ({
      x: q.pos.x, y: q.pos.y, z: q.pos.z, h: q.heading, slope: q.crossSlope || 0, hw: q.halfWidth, shL: q.shoulderL || 0, shR: q.shoulderR || 0,
      s: q.s, curv: q.curvature || 0, solid: q.solid && q.kind !== 'water', road: q.solid && q.kind === 'road' && !OFFROAD.has(q.surface), paved: q.solid && q.kind === 'road', deck: q.solid && q.kind === 'deck',
    })),
  }));
}

/** Plain route definitions, resampled to about 3 m. */
function plainRoute(pts: RoutePoint[], closed: boolean, branch: boolean): Route {
  const secs: Sec[] = [], n = pts.length, segs = closed ? n : n - 1;
  const dir = (i: number) => { const a = pts[(i + n) % n], b = pts[(i + 1 + n) % n]; return headingOf(b.x - a.x, b.z - a.z); };
  const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const head = (i: number) => {
    if (!closed && i === 0) return dir(0);
    if (!closed && i === n - 1) return dir(n - 2);
    const a = dir(i - 1); return a + turn(a, dir(i)) / 2;
  };
  let s = 0;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b.x - a.x, b.z - a.z), k = Math.max(1, Math.ceil(L / 3));
    const ha = head(i), dh = turn(ha, head((i + 1) % n));
    const road = !a.gap && !!a.tags?.includes('road') && !OFFROAD.has(a.surface ?? '');
    const last = !closed && i === segs - 1;
    for (let j = 0; j < k + (last ? 1 : 0); j++) {
      const t = j / k, m = (u: number, v: number) => u + (v - u) * t, sh = m(a.shoulder ?? 0, b.shoulder ?? 0);
      secs.push({ x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.z, b.z), h: ha + dh * t, slope: -Math.tan(m(a.bank ?? 0, b.bank ?? 0)), hw: m(a.width, b.width) / 2, shL: sh, shR: sh, s: s + L * t, curv: 0, road, paved: !a.gap && !!a.tags?.includes('road'), deck: !a.gap && !!a.tags?.includes('deck'), solid: !a.gap });
    }
    s += L;
  }
  return { secs, closed, length: s, branch };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

const routesOf = (rt: TrackRuntime, compiled: Route[] | null) => {
  const def = rt.def;
  return compiled ?? [plainRoute(def.main.points, def.layout === 'circuit', false), ...(def.shortcuts ?? []).map((c) => plainRoute(c.points, false, true))];
};

/** Cross-sections of every route of a track. */
export const routeSections = (rt: TrackRuntime) => routesOf(rt, compiledRoutes(rt));

/** Longest stretch of race surface that takes the tone of the trackside tarmac it joins. */
const JOIN_MAX = 80;
/** Longest gap in the paint that a junction mouth can leave. */
const MOUTH_MAX = 40;

/**
 * Trackside drops both edge lines where another route crosses, which leaves no paint to find.
 * Carry the surface through such gaps while trackside draws nothing of its own for this route.
 */
function bridgeMouths(r: Route, routes: Route[], on: boolean[], kit: () => Paint) {
  const S = r.secs, n = S.length, nseg = on.length;
  const crossed = (q: Sec) => routes.some((o) => o !== r && o.secs.some((v) => v.solid && Math.abs(v.y - q.y) < 1 && Math.hypot(v.x - q.x, v.z - q.z) < v.hw + q.hw + 2));
  const bare = (i: number) => {
    const a = S[i], b = S[(i + 1) % n], s = (a.s + (i + 1 < n ? b.s : r.length)) / 2;
    return a.road && b.solid && [0, 0.6, -0.6].every((f) => {
      const d = f * a.hw;
      return !kit().hit((a.x + b.x) / 2 - Math.cos(a.h) * d, (a.y + b.y) / 2 + a.slope * d + LIFT, (a.z + b.z) / 2 + Math.sin(a.h) * d, { s, d, tol: 1.5 });
    });
  };
  for (let i = 0; i < nseg; i++) {
    if (!on[i] || on[(i + 1) % nseg]) continue;
    const gap: number[] = [];
    let len = 0, j = i + 1;
    while (len <= MOUTH_MAX && (r.closed || j < nseg) && !on[j % nseg] && bare(j % nseg)) {
      const a = S[j % nseg], b = S[(j + 1) % n];
      len += Math.hypot(b.x - a.x, b.z - a.z); gap.push(j % nseg); j++;
    }
    if (gap.length && len <= MOUTH_MAX && (r.closed || j < nseg) && on[j % nseg] && gap.some((g) => crossed(S[g]))) for (const g of gap) on[g] = true;
  }
}

/** Ribbons for the `road` stretches of a route on which trackside only paints markings. */
export function raceRibbons(rt: TrackRuntime, src: PaintSource | undefined | null): RaceRibbon[] {
  if (!src?.layers) return [];
  const paint = new Paint(src);
  if (!paint.count) return [];
  const compiled = compiledRoutes(rt);
  const routes = routesOf(rt, compiled);
  const out: RaceRibbon[] = [];
  let tarmac: Paint | null = null;

  for (const r of routes) {
    const S = r.secs, n = S.length;
    if (n < 2) continue;
    const lift = LIFT - (r.branch ? 0.008 : 0);
    const nseg = r.closed ? n : n - 1;
    const on: boolean[] = [];
    for (let i = 0; i < nseg; i++) {
      const a = S[i], b = S[(i + 1) % n];
      let hit = false;
      if (a.road && b.solid) {
        const sb = i + 1 < n ? b.s : r.length, lx = -Math.cos(a.h), lz = Math.sin(a.h);
        for (const f of [0, 0.5, -0.5, 0.85, -0.85]) {
          const d = f * a.hw, x = (a.x + b.x) / 2 + lx * d, z = (a.z + b.z) / 2 + lz * d, y = (a.y + b.y) / 2 + a.slope * d + lift;
          if (paint.at(x, y, z, compiled ? { s: (a.s + sb) / 2, d, tol: 1.2 } : undefined) !== null) { hit = true; break; }
        }
      }
      on.push(hit);
    }
    // Close pinholes left by clipped junction mouths.
    for (let i = 1; i < nseg - 1; i++) if (!on[i] && S[i].road && on[i - 1] && (on[i + 1] || (S[i + 1].road && on[i + 2]))) on[i] = true;
    const kit = () => (tarmac ??= new Paint(src, 'road'));
    if (compiled && on.includes(true)) bridgeMouths(r, routes, on, kit);

    const row = (rows: number[], i: number, s: number, ext = 0) => {
      const q = S[i % n], lx = -Math.cos(q.h), lz = Math.sin(q.h);
      let y = q.y + lift;
      for (const f of [-0.9, -0.45, 0, 0.45, 0.9]) {
        const d = f * q.hw, h = paint.at(q.x + lx * d, q.y + q.slope * d + lift, q.z + lz * d);
        if (h !== null) y = Math.min(y, h - q.slope * d);
      }
      let L = q.hw + q.shL + MARGIN, R = q.hw + q.shR + MARGIN;
      // Keep the inside of tight bends from folding over.
      if (Math.abs(q.curv) > 1e-3) {
        const lim = Math.max(q.hw, 0.9 / Math.abs(q.curv));
        if (q.curv > 0) L = Math.min(L, lim); else R = Math.min(R, lim);
      }
      const fx = -lz, fz = lx; // forward
      rows.push(r3(q.x + fx * ext), r3(y - UNDER_PAINT - (ext ? 0.02 : 0)), r3(q.z + fz * ext), Math.round(lx * 1e5) / 1e5, Math.round(lz * 1e5) / 1e5,
        Math.round(q.slope * 1e5) / 1e5, r3(L), r3(R), r3(q.hw), r3(s + ext));
    };

    if (r.closed && on.every(Boolean)) {
      const rows: number[] = [];
      for (let i = 0; i < n; i++) row(rows, i, S[i].s);
      rows.push(...rows.slice(0, ROW - 1), r3(r.length));
      out.push({ rows, closed: true });
      continue;
    }
    const start = r.closed ? on.indexOf(false) : 0;
    for (let k = 0; k < nseg; k++) {
      const i = (start + k) % nseg;
      if (!on[i]) continue;
      let len = 0;
      while (k + len < nseg && on[(i + len) % nseg]) len++;
      const rows: number[] = [];
      // Tuck the ends under adjoining solid track.
      const before = r.closed || i > 0 ? S[(i - 1 + n) % n] : null;
      if (before?.solid) row(rows, i, S[i].s, -0.6);
      for (let j = 0; j <= len; j++) row(rows, i + j, S[(i + j) % n].s + Math.floor((i + j) / n) * r.length);
      const e = i + len, end = S[e % n];
      if ((r.closed || e < n - 1) && end.solid) row(rows, e, end.s + Math.floor(e / n) * r.length, 0.6);
      const ribbon: RaceRibbon = { rows };
      if (compiled && rows[rows.length - 1] - rows[ROW - 1] <= JOIN_MAX) {
        const tone = (j: number, dir: number) => {
          const q = S[j % n], fx = -Math.sin(q.h) * dir, fz = -Math.cos(q.h) * dir;
          // Past the few metres over which trackside eases its own colour into the join.
          for (const o of [5, 3, 1.5]) for (const f of [0, 0.5, -0.5]) {
            const d = f * q.hw, h = kit().hit(q.x + fx * o - Math.cos(q.h) * d, q.y + q.slope * d + lift, q.z + fz * o + Math.sin(q.h) * d, { s: q.s + dir * o, d, tol: 2 });
            if (h) return h.tarmac && h.color ? h.color.map(r3) : null;
          }
          return null;
        };
        const a = before?.solid ? tone(i, -1) : null, b = (r.closed || e < n - 1) && end.solid ? tone(e, 1) : null;
        if (a || b) ribbon.join = [...(a ?? b)!, ...(b ?? a)!];
      }
      out.push(ribbon);
      k += len - 1;
    }
  }
  return out;
}

/** How far inside the tarmac edge the cleared area stops, so its seam stays hidden. */
export const COVER_INSET = 0.15;

export interface SurfaceMask { ring: readonly (readonly [number, number])[]; minY?: number; maxY?: number }

/**
 * Whether a branch segment lies under another route's mask with no tarmac of its own and part of its
 * width open. That route clears its own footprint; clearing the branch's would leave a trench beside it.
 */
function borrows(tarmac: Paint, q: Sec, x: number, y: number, z: number, s: number, lift: number) {
  const N = Math.max(4, Math.ceil(q.hw * 2)), reach = q.hw - COVER_INSET - 0.1;
  let open = false;
  for (let k = 0; k <= N; k++) {
    const d = reach * (1 - (2 * k) / N), px = x - Math.cos(q.h) * d, pz = z + Math.sin(q.h) * d, py = y + q.slope * d + lift;
    if (tarmac.at(px, py, pz) === null) open = true;
    else if (tarmac.hit(px, py, pz, { s, d, tol: 2 })) return false;
  }
  return open;
}

/** Footprints of the opaque tarmac trackside laid over the given masks, on `road` and `deck` stretches. */
export function coverRibbons(rt: TrackRuntime, masks: readonly SurfaceMask[], src: PaintSource | undefined | null): RaceRibbon[] {
  if (!masks.length) return [];
  const grid = new Grid<{ ring: number[]; lo: number; hi: number }>(64);
  for (const m of masks) {
    if (m.ring.length < 3) continue;
    const ring = m.ring.flatMap((p) => [p[0], p[1]]);
    grid.insert(bbox(ring), { ring, lo: m.minY ?? -Infinity, hi: m.maxY ?? Infinity });
  }
  const masked = (x: number, y: number, z: number) => grid.cell(x, z).some((q) => y >= q.lo && y <= q.hi && inRing(q.ring, x, z));
  const compiled = compiledRoutes(rt), tarmac = src?.layers ? new Paint(src, 'road') : null;
  const out: RaceRibbon[] = [];
  for (const r of routesOf(rt, compiled)) {
    const S = r.secs, n = S.length;
    if (n < 2) continue;
    const lift = LIFT - (r.branch ? 0.008 : 0), nseg = r.closed ? n : n - 1;
    const on: boolean[] = [];
    for (let i = 0; i < nseg; i++) {
      const a = S[i], b = S[(i + 1) % n], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2;
      if (a.paved) on.push(b.solid && masked(x, y, z));
      // Masks reach a little past their ends, so a deck needs one along the whole segment and tarmac over it.
      else if (a.deck && b.solid && masked(x, y, z) && masked(a.x, a.y, a.z) && masked(b.x, b.y, b.z)) {
        on.push(!tarmac || [0, 0.5, -0.5].some((f) => { const d = f * a.hw; return tarmac.at(x - Math.cos(a.h) * d, y + a.slope * d + lift, z + Math.sin(a.h) * d) !== null; }));
      } else on.push(false);
      if (on[i] && r.branch && compiled && tarmac?.count) on[i] = !borrows(tarmac, a, x, y, z, (a.s + (i + 1 < n ? b.s : r.length)) / 2, lift);
    }
    const row = (rows: number[], i: number, s: number) => {
      const q = S[i % n], lx = -Math.cos(q.h), lz = Math.sin(q.h);
      const at = (d: number) => tarmac?.at(q.x + lx * d, q.y + q.slope * d + lift, q.z + lz * d) ?? null;
      let y = q.y + lift;
      for (const f of [-0.9, -0.45, 0, 0.45, 0.9]) { const d = f * q.hw, h = at(d); if (h !== null) y = Math.min(y, h - q.slope * d); }
      // Shoulders count only where trackside drew them.
      const ext = (side: number, sh: number) => (sh > 0.3 && tarmac?.count && at(side * (q.hw + sh - 0.2)) === null ? q.hw : q.hw + sh) - COVER_INSET;
      rows.push(r3(q.x), r3(y), r3(q.z), Math.round(lx * 1e5) / 1e5, Math.round(lz * 1e5) / 1e5, Math.round(q.slope * 1e5) / 1e5, r3(ext(1, q.shL)), r3(ext(-1, q.shR)), r3(q.hw), r3(s));
    };
    if (r.closed && on.every(Boolean)) {
      const rows: number[] = [];
      for (let i = 0; i < n; i++) row(rows, i, S[i].s);
      rows.push(...rows.slice(0, ROW - 1), r3(r.length));
      out.push({ rows, closed: true, cover: true });
      continue;
    }
    const start = r.closed ? on.indexOf(false) : 0;
    for (let k = 0; k < nseg; k++) {
      const i = (start + k) % nseg;
      if (!on[i]) continue;
      let len = 0;
      while (k + len < nseg && on[(i + len) % nseg]) len++;
      const rows: number[] = [];
      for (let j = 0; j <= len; j++) row(rows, i + j, S[(i + j) % n].s + Math.floor((i + j) / n) * r.length);
      out.push({ rows, cover: true });
      k += len - 1;
    }
  }
  return out;
}
