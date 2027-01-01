// Near-camera facade relief: mullion caps, fins, transoms, recessed glazing and ledges aligned with the facade shader.
import { closeOnly } from '../../core/detail';
import { FACADE_FLOATS } from '../../core/facade';
import { Rng, clamp, mixHex, rgbToHex, shadeHex } from '../../core/geom';
import { K_WEAR_F, at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import { MATERIALS, PATTERNS } from '../../core/types';
import type { Edge, Hex, Material, Pattern } from '../../core/types';
import { SHELL, SLAB, lowAO } from './common';
import { authoredOf, hash2 } from './finish';
import { nearestRoute } from './tier';
import type { T } from './common';

export interface Hole { s0: number; s1: number; h0: number; h1: number }
export interface RFace { e: Edge; f: Frame; lo: number; ns: Hole[]; fits: boolean; slot: number; bay: number; off: number }
export interface RBand { y0: number; y1: number; plant: boolean }

// ---------- fast primitives ----------
function vtx(g: Sink, f: Frame, s: number, h: number, d: number, ns: number, ny: number, nd: number, u: number, v: number, ao: number) {
  return g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, f.tx * ns + f.nx * nd, ny, f.tz * ns + f.nz * nd, u, v, ao);
}
function quad(g: Sink, i: number) { g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3); }

/** Vertical extrusion of a profile [[s, d], ...] running from the left root around to the right root. */
export function post(g: Sink, f: Frame, h0: number, h1: number, pr: readonly (readonly [number, number])[], ao = 0.6) {
  if (h1 - h0 < 0.05) return;
  const n = pr.length - 1, v0 = f.y + h0 - g.groundY, v1 = f.y + h1 - g.groundY;
  for (let k = 0; k < n; k++) {
    const [s0, d0] = pr[k], [s1, d1] = pr[k + 1], ds = s1 - s0, dd = d1 - d0, l = Math.hypot(ds, dd) || 1, ns = -dd / l, nd = ds / l;
    const a0 = k === 0 ? ao : 1, a1 = k === n - 1 ? ao : 1;
    const i = vtx(g, f, s0, h0, d0, ns, 0, nd, d0 + s0, v0, a0);
    vtx(g, f, s1, h0, d1, ns, 0, nd, d1 + s1, v0, a1); vtx(g, f, s1, h1, d1, ns, 0, nd, d1 + s1, v1, a1); vtx(g, f, s0, h1, d0, ns, 0, nd, d0 + s0, v1, a0);
    quad(g, i);
  }
}
/** Horizontal extrusion of a profile [[h, d], ...] running from the lower root around to the upper root. */
export function rail(g: Sink, f: Frame, s0: number, s1: number, pr: readonly (readonly [number, number])[], ao = 0.6) {
  if (s1 - s0 < 0.05) return;
  const n = pr.length - 1;
  for (let k = 0; k < n; k++) {
    const [h0, d0] = pr[k], [h1, d1] = pr[k + 1], dh = h1 - h0, dd = d1 - d0, l = Math.hypot(dh, dd) || 1, ny = -dd / l, nd = dh / l;
    const m = ny < -0.5 ? 0.85 : 1, a0 = (k === 0 ? ao : 1) * m, a1 = (k === n - 1 ? ao : 1) * m;
    const i = vtx(g, f, s0, h0, d0, 0, ny, nd, s0, h0 + d0, a0);
    vtx(g, f, s1, h0, d0, 0, ny, nd, s1, h0 + d0, a0); vtx(g, f, s1, h1, d1, 0, ny, nd, s1, h1 + d1, a1); vtx(g, f, s0, h1, d1, 0, ny, nd, s0, h1 + d1, a1);
    quad(g, i);
  }
}
/** End caps of a rectangular rail. */
export function railEnds(g: Sink, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number) {
  let i = vtx(g, f, s0, h0, 0, -1, 0, 0, 0, h0, 0.7); vtx(g, f, s0, h0, d, -1, 0, 0, d, h0, 1); vtx(g, f, s0, h1, d, -1, 0, 0, d, h1, 1); vtx(g, f, s0, h1, 0, -1, 0, 0, 0, h1, 0.7); quad(g, i);
  i = vtx(g, f, s1, h0, d, 1, 0, 0, d, h0, 1); vtx(g, f, s1, h0, 0, 1, 0, 0, 0, h0, 0.7); vtx(g, f, s1, h1, 0, 1, 0, 0, 0, h1, 0.7); vtx(g, f, s1, h1, d, 1, 0, 0, d, h1, 1); quad(g, i);
}
/** Top or bottom cap of a rectangular post. */
export function postEnd(g: Sink, f: Frame, s0: number, s1: number, h: number, d: number, up: boolean) {
  const a = up ? d : 0, b = up ? 0 : d, ny = up ? 1 : -1;
  const i = vtx(g, f, s0, h, a, 0, ny, 0, s0, a, 0.9); vtx(g, f, s1, h, a, 0, ny, 0, s1, a, 0.9); vtx(g, f, s1, h, b, 0, ny, 0, s1, b, 0.9); vtx(g, f, s0, h, b, 0, ny, 0, s0, b, 0.9); quad(g, i);
}
/** Soft contact shade on the glazing below `h`, fading over `len` metres. Close tier only. */
function underShade(g: Sink, f: Frame, slot: number, uv: [number, number, number], s0: number, s1: number, h: number, len: number, k: number, ao: number) {
  if (s1 - s0 < 0.1) return;
  g.facade(slot);
  const [u0, v0, sc] = uv, m = 1 - 0.5 * k, a = h - len, i = g.vertexCount;
  vtx(g, f, s0, a, 0, 0, 0, 1, u0 + s0 * sc, v0 + a, ao); vtx(g, f, s1, a, 0, 0, 0, 1, u0 + s1 * sc, v0 + a, ao);
  vtx(g, f, s1, h, 0, 0, 0, m, u0 + s1 * sc, v0 + h, ao); vtx(g, f, s0, h, 0, 0, 0, m, u0 + s0 * sc, v0 + h, ao);
  const K = g.raw().kind; for (let q = 0; q < 4; q++) K[(i + q) * 4] = K_WEAR_F;
  quad(g, i);
}
/** Straight member in the wall plane from (s0,h0) to (s1,h1), half width w, front at d and `th` deep. */
export function strut(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, w: number, d: number, th: number) {
  const ds = s1 - s0, dh = h1 - h0, l = Math.hypot(ds, dh); if (l < 0.05) return;
  const nx = (dh / l) * w, ny = (-ds / l) * w, P = (s: number, h: number, k: number, o: number) => at(f, s + nx * k, h + ny * k, o);
  g.quad(P(s0, h0, -1, d), P(s0, h0, 1, d), P(s1, h1, 1, d), P(s1, h1, -1, d));
  if (th <= 0) return;
  g.quad(P(s0, h0, 1, d), P(s0, h0, 1, d - th), P(s1, h1, 1, d - th), P(s1, h1, 1, d), [0.9, 0.6, 0.6, 0.9]);
  g.quad(P(s0, h0, -1, d - th), P(s0, h0, -1, d), P(s1, h1, -1, d), P(s1, h1, -1, d - th), [0.6, 0.9, 0.9, 0.6]);
}
type Pr = [number, number][];
export const boxPr = (a: number, b: number, d: number): Pr => [[a, 0], [a, d], [b, d], [b, 0]];
/** Chamfered profile. */
export const bevPr = (a: number, b: number, d: number, c = Math.min(0.12, (b - a) * 0.2, d * 0.4)): Pr => [[a, 0], [a, d - c], [a + c, d], [b - c, d], [b, d - c], [b, 0]];
/** Tapered blade: two faces meeting at a ridge. */
const veePr = (c: number, w: number, d: number): Pr => [[c - w, 0], [c, d], [c + w, 0]];

// ---------- facade layout ----------
export interface Layout {
  pat: Pattern; bay: number; floor: number; wx: number; wy: number; sill: number; sx: number; sy: number; group: number;
  wall: Hex; trim: Hex; frame: Hex; mat: Material; curtain: boolean; glazed: boolean; struct: number; finS: number; frameW: number;
}
const srgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Read back what the shader will draw for a slot. */
export function layoutOf(g: Sink, slot: number): Layout {
  const F = g.peek().fac, o = slot * FACADE_FLOATS, own = authoredOf(g, slot), col = (i: number) => own ? own[i - 2] : rgbToHex(srgb(F[o + i * 4]), srgb(F[o + i * 4 + 1]), srgb(F[o + i * 4 + 2]));
  const pat = PATTERNS[Math.round(F[o + 11])], bits = Math.round(F[o + 47]), bay = F[o], floor = F[o + 1];
  let wx = F[o + 2], wy = F[o + 3], sx = F[o + 6], sy = F[o + 7];
  if (pat === 'ribbon') wx = Math.max(wx, 0.97);
  if (pat === 'vertical') wy = Math.max(wy, 0.94);
  if (pat === 'mullion') { wx = Math.max(wx, 0.93); wy = Math.max(wy, bits & 2 ? 0.3 : 0.8); }
  if (pat === 'fins') { wx = Math.max(wx, 0.96); wy = Math.max(wy, 0.86); }
  if (pat === 'bands') { wx = 0.98; wy = Math.min(wy, 0.5); }
  if (pat === 'blank') wx = wy = 0;
  let sill = Math.min(F[o + 4], 1 - wy);
  if (pat === 'vertical' || pat === 'mullion' || pat === 'fins') sill = (1 - wy) * 0.5;
  if (pat === 'ribbon' || pat === 'bands') sx = Math.max(sx, Math.floor(bay / 1.6));
  if (pat === 'vertical') sy = Math.max(sy, 2);
  return { pat, bay, floor, wx: clamp(wx, 0, 1), wy: clamp(wy, 0, 1), sill, sx, sy, group: F[o + 32], wall: col(2), trim: col(3), frame: col(4), mat: MATERIALS[Math.round(F[o + 15])], curtain: !!(bits & 8), glazed: !!(bits & 4), struct: (bits >> 10) & 15, finS: Math.max(bay / Math.max(1, Math.floor(bay / 0.8 + 0.5)), 0.3), frameW: F[o + 36] };
}

const SKIP = new Set<Pattern>(['blank', 'diagrid', 'louvre', 'balcony', 'corridor', 'arched', 'shutter']);

/** Vertical runs at s between a and b (frame heights) avoiding holes. */
function runs(fc: RFace, s: number, a: number, b: number, y0: number): [number, number][] {
  let r: [number, number][] = [[a, b]];
  for (const m of fc.ns) if (s > m.s0 - 0.3 && s < m.s1 + 0.3) { const lo = m.h0 - y0, hi = m.h1 - y0; r = r.flatMap(([u, v]) => (hi <= u || lo >= v ? [[u, v]] : [[u, lo], [hi, v]].filter(([i, j]) => j - i > 0.4)) as [number, number][]); }
  return r;
}
function segs(fc: RFace, h: number, y0: number): [number, number][] {
  let r: [number, number][] = [[0, fc.e.len]];
  for (const m of fc.ns) if (y0 + h > m.h0 - 0.3 && y0 + h < m.h1 + 0.3) r = r.flatMap(([u, v]) => (m.s1 <= u || m.s0 >= v ? [[u, v]] : [[u, m.s0], [m.s1, v]].filter(([i, j]) => j - i > 0.4)) as [number, number][]);
  return r;
}

/** Depth of the reveals on solid walls: about 0.4 m in cladding, up to 0.7 m where a ribbon carries a sunshade ledge. */
export const revealOf = (recess: number, ribbon: boolean, ledge: number) => ribbon ? clamp(Math.max(recess, 0.3) + Math.min(ledge, 0.6) * 0.5 + 0.05, 0.35, 0.7) : clamp(Math.max(recess, 0.3) + 0.1, 0.4, 0.6);
const wallTone = (L: Layout): Hex => (L.pat === 'grid' ? mixHex(L.wall, L.trim, 0.35) : L.pat === 'bands' ? L.trim : L.wall);
const solidMat = (L: Layout): Material => (L.mat === 'metal' || L.mat === 'glass' ? 'paint' : L.mat);

/**
 * Model the relief of every face. `ledge` is the depth of any floor ledges drawn by the caller.
 * Returns true when this pass drew the floor ledges itself.
 */
export function nearRelief(t: T, faces: RFace[], bs: RBand[], y0: number, y1: number, allow: number, ledge: number, plain = false): boolean {
  const { g, p } = t, H = y1 - y0;
  if (t.lod || allow < 100 || H < 2.5) return false;
  const cache = new Map<number, Layout>(), lay = (s: number) => { let L = cache.get(s); if (!L) { L = layoutOf(g, s); cache.set(s, L); } return L; };
  const use = faces.filter((q) => q.e.len > 1.2 && !SKIP.has(lay(q.slot).pat));
  if (!use.length) return false;
  const main = lay(t.main), solidMain = !SKIP.has(main.pat) && isSolid(main);
  const [finGap, finD] = p.fins;
  // estimated full cost
  let cost = 0;
  for (const q of use) { const L = lay(q.slot), nf = (y1 - q.lo) / L.floor; cost += (q.e.len / pitchOf(L)) * 6 + nf * (isSolid(L) ? 22 : 12); }
  const thin = cost > allow ? Math.min(4, Math.ceil(cost / allow)) : 1;
  const start = g.triCount, spent = () => g.triCount - start;
  // faces the chase camera sees are dressed first
  const seen = new Map(use.map((q) => {
    const e = q.e, x = (e.a[0] + e.b[0]) / 2, z = (e.a[1] + e.b[1]) / 2, r = nearestRoute(x, z, 250);
    const toward = r.d < 250 && ((r.x - x) * e.n[0] + (r.z - z) * e.n[1]) / (r.d || 1) > -0.1;
    return [q, (e.rank + (toward ? 0.8 : 0)) * Math.sqrt(e.len)] as const;
  }));
  const order = use.slice().sort((a, c) => seen.get(c)! - seen.get(a)!);
  const plants = bs.filter((q) => q.plant);
  const inPlant = (y: number) => plants.some((q) => y > q.y0 - 0.2 && y < q.y1 + 0.2);
  const variant = (t.seed >>> 9) % 4, rhythm = plain ? 'even' : t.ch?.rhythm ?? 'even', accent = t.ch?.clad ?? p.trim;
  const hiQ = t.high;

  for (const fc of order) {
    if (spent() > allow * 1.15) break;
    const L = lay(fc.slot), e = fc.e, f = fc.f, lo = fc.lo - y0;
    const nb = Math.max(1, Math.round(e.len / fc.bay)), k = fc.fits ? (nb * fc.bay) / e.len : 1, u0 = fc.fits ? Math.ceil(fc.off / fc.bay) * fc.bay : fc.off;
    const S = (u: number) => (u - u0) / k;
    const i0 = Math.floor((fc.lo - t.v0) / L.floor + 1e-3), i1 = Math.ceil((y1 - t.v0) / L.floor - 1e-3);
    const fl = (i: number) => t.v0 + i * L.floor - y0, sill = L.sill * L.floor, head = (L.sill + L.wy) * L.floor;
    const c0 = Math.floor(u0 / L.bay), c1 = Math.ceil((u0 + e.len * k) / L.bay);
    const cutRuns = (s: number, a: number, b: number) => {
      let r = runs(fc, s, a, b, y0);
      for (const q of plants) { const A = q.y0 - y0, B = q.y1 - y0; r = r.flatMap(([u, v]) => (B <= u || A >= v ? [[u, v]] : [[u, A], [B, v]].filter(([i, j]) => j - i > 0.4)) as [number, number][]); }
      return r;
    };
    const col = (s: number, pr: Pr, a = lo, b = H) => { for (const [u, v] of cutRuns(s, a, b)) post(g, f, u, v, pr); };
    const uv: [number, number, number] = [u0, y0 - t.v0, k], ao = lowAO(t, y0 + lo + 20);
    // per-window detail over the lower floors, in pieces of the close tier
    const patches = (fn: (s0: number, s1: number, j0: number, j1: number) => void) => {
      if (plain || e.len <= 6) return;
      const reach = Math.min(H, t.ctx.b.groundY + (t.tier > 2 ? 110 : hiQ ? 80 : 60) - y0), n = Math.ceil(e.len / 24), w = e.len / n;
      for (let j = Math.ceil((fc.lo - t.v0) / L.floor - 0.01); fl(j + 1) <= reach + 0.01; j += 4) {
        let j1 = j; while (j1 < j + 4 && fl(j1 + 1) <= reach + 0.01) j1++;
        for (let q = 0; q < n; q++) {
          if (g.closeTris - t.closeStart > t.closeBudget) return;
          const a = q * w, b = a + w, h0 = fl(j), h1 = fl(j1);
          if (fc.ns.some((m) => m.s0 < b && m.s1 > a && m.h0 - y0 < h1 && m.h1 - y0 > h0) || plants.some((m) => m.y0 - y0 < h1 && m.y1 - y0 > h0)) continue;
          closeOnly(t.ctx, () => fn(a, b, j, j1));
        }
      }
    };
    const row = (h: number, pr: Pr, ends?: [number, number, number]) => { for (const [u, v] of segs(fc, h, y0)) { rail(g, f, u, v, pr); if (ends) railEnds(g, f, u, v, ends[0], ends[1], ends[2]); } };

    if (L.pat === 'fins') {
      const d = clamp(finD > 0.2 ? finD : 0.55, 0.4, 0.9), every = (finGap > 0 ? Math.max(1, Math.round(finGap / L.finS)) : 2) * (thin > 2 ? 2 : 1);
      g.surf({ mat: 'paint', color: L.frame, rough: -0.3 });
      for (let i = Math.ceil(u0 / L.finS); i * L.finS < u0 + e.len * k; i++) {
        if (i % every) continue;
        const s = S(i * L.finS + 0.05); if (s < 0.1 || s > e.len - 0.1) continue;
        const q = i / every, major = (t.ch ? rhythm === 'major' : variant === 1) && q % 4 === 0;
        const dd = major ? Math.min(d * 1.6, 1.0) : rhythm === 'wave' ? d * (0.6 + 0.9 * (0.5 + 0.5 * Math.sin(s * 0.35))) : d;
        if (rhythm === 'paired') { if (q % 2) continue; col(s, boxPr(s - 0.25, s - 0.13, dd)); col(s, boxPr(s + 0.13, s + 0.25, dd)); continue; }
        col(s, major ? bevPr(s - 0.12, s + 0.12, dd, 0.04) : hiQ ? bevPr(s - 0.07, s + 0.07, dd, 0.03) : boxPr(s - 0.06, s + 0.06, dd));
      }
      g.surf('paint', shadeHex(L.frame, 0.7));
      for (let i = i0; i < i1; i++) { const h = fl(i) + sill; if (h > lo + 0.3 && h < H - 0.3 && !inPlant(y0 + h)) row(h, boxPr(h - 0.08, h + 0.08, 0.22)); }
      patches((s0, s1, j0, j1) => {
        // standoff arms and a second transom
        for (let i = j0; i < j1; i++) {
          underShade(g, f, fc.slot, uv, s0, s1, fl(i) + sill - 0.08, 0.6, 0.7, ao);
          g.surf({ scan: 'steel-dark', color: '#44474a' });
          const h = fl(i) + head; rail(g, f, s0, s1, boxPr(h - 0.05, h + 0.05, 0.2));
          if (!hiQ && i % 2) continue;
          for (let q = Math.ceil((u0 + s0 * k) / L.finS); S(q * L.finS) < s1; q++) {
            if (q % every) continue; const s = S(q * L.finS + 0.05); if (s < 0.2 || s > e.len - 0.2) continue;
            g.box(f, s - 0.1, fl(i) + sill - 0.12, 0, s + 0.1, fl(i) + sill + 0.12, d * 0.5, SHELL | SLAB);
          }
        }
      });
      continue;
    }

    if (isSolid(L)) {
      const ribbon = L.wx > 0.95 && L.group < 1.5, vert = L.pat === 'vertical', d = revealOf(p.recess, ribbon, ledge);
      const tone = wallTone(L), mat = solidMat(L), bandH = (1 - L.wy) * L.floor;
      const rich = thin <= 2;
      // spandrels
      if (!vert && bandH > 0.3) {
        // spandrels take a slightly different, rougher finish from the piers, and drift a little floor by floor
        const spandrel = [0.95, 0.97, 0.99].map((q) => shadeHex(tone, ribbon ? q + 0.03 : q));
        g.surf({ mat, color: tone, rough: 0.2 });
        for (let i = i0; i <= i1; i++) {
          const a = Math.max(lo, fl(i) - (L.floor - head)), b = Math.min(H, fl(i) + sill);
          if (b - a < 0.15 || inPlant(y0 + (a + b) / 2)) continue;
          g.color(spandrel[Math.floor(hash2(i, e.i, t.seed) * 3) % 3]);
          const dd = ribbon ? d : d * 0.75;
          row((a + b) / 2, rich && b - a > 0.5 ? bevPr(a, b, dd, 0.06) : boxPr(a, b, dd), [a, b, dd]);
        }
        if (ribbon && rhythm === 'wave' && thin < 3) {
          // staggered shelves
          g.surf(mat, L.trim);
          for (let i = i0; i < i1; i++) { const h = fl(i) + head; if (h < lo + 0.4 || h > H - 0.4 || inPlant(y0 + h)) continue; for (let s = (i % 2) * 6; s < e.len - 2; s += 12) rail(g, f, s, Math.min(e.len, s + 7), boxPr(h - 0.1, h + 0.1, d + 0.7)); }
        } else if (ribbon && (ledge > 0.05 || variant < 2 || rhythm === 'shelves')) {
          // sill nose or sunshade blade
          const blade = ledge > 0.05 ? clamp(ledge, 0.25, 1.1) : rhythm === 'shelves' ? 0.6 : 0.18;
          g.surf(mat, L.pat === 'bands' ? shadeHex(L.trim, 1.08) : L.trim);
          for (let i = i0; i < i1; i++) {
            const h = fl(i) + (ledge > 0.3 || rhythm === 'shelves' ? head : sill); if (h < lo + 0.4 || h > H - 0.4 || inPlant(y0 + h)) continue;
            row(h, [[h - 0.16, d - 0.02], [h - 0.1, d + blade], [h + 0.04, d + blade], [h + 0.08, d - 0.02]], [h - 0.12, h + 0.05, d + blade]);
          }
        }
      }
      const ax = (0.5 - L.wx / 2) * L.bay;
      if (!ribbon) {
        // piers between openings
        const pw = ax / k;
        g.surf(mat, tone);
        for (let c = c0; c <= c1; c++) {
          const s = S(c * L.bay), a = Math.max(0, s - pw), b = Math.min(e.len, s + pw);
          if (b - a < 0.12) continue;
          col(clamp(s, 0, e.len), rich && pw > 0.25 ? bevPr(a, b, d) : boxPr(a, b, d));
        }
        if (L.group > 1.5 && thin < 3) {
          const cw = (L.wx * L.bay) / L.group;
          for (let c = c0; c < c1; c++) for (let j = 0; j <= L.group; j++) {
            const s = S(c * L.bay + ax + j * cw), w = (cw * 0.14) / k; if (s - w < 0 || s + w > e.len) continue;
            col(s, boxPr(s - w, s + w, d * 0.9));
          }
        }
      }
      if (!ribbon && !vert && rhythm === 'major') { g.surf(mat, L.trim); for (let c = c0; c <= c1; c += 3) { const s = S(c * L.bay); if (s > 1 && s < e.len - 1) col(s, bevPr(s - 0.35, s + 0.35, d + 0.35)); } }
      if (!ribbon && !vert && rhythm === 'boxes' && thin < 3) {
        g.surf(mat, L.trim);
        for (let c = c0; c < c1; c++) for (let i = i0; i < i1; i++) {
          if ((c + i * 2) % 5) continue;
          const a = S(c * L.bay + ax) - 0.15, b = S((c + 1) * L.bay - ax) + 0.15, h0 = fl(i) + sill - 0.15, h1 = fl(i) + head + 0.15;
          if (a < 0 || b > e.len || h0 < lo || h1 > H || inPlant(y0 + h0) || fc.ns.length) continue;
          g.box(f, a, h0, d * 0.7, b, h0 + 0.18, d + 0.4, SLAB); g.box(f, a, h1 - 0.18, d * 0.7, b, h1, d + 0.4, SLAB);
          g.box(f, a, h0, d * 0.7, a + 0.18, h1, d + 0.4, SHELL); g.box(f, b - 0.18, h0, d * 0.7, b, h1, d + 0.4, SHELL);
        }
      }
      // glazing bars inside the recess
      g.surf({ mat: 'paint', color: L.frame, rough: -0.3 });
      if (vert) for (let i = i0; i < i1; i++) for (let j = 0; j < L.sy; j++) { const h = fl(i) + sill + ((head - sill) * j) / L.sy; if (h > lo + 0.3 && h < H - 0.3 && !inPlant(y0 + h)) row(h, boxPr(h - 0.05, h + 0.05, 0.1)); }
      if (L.group < 1.5 && thin < 3) for (let c = c0; c < c1; c++) for (let j = ribbon ? 0 : 1; j < L.sx; j++) {
        const s = S(c * L.bay + (ribbon ? (j * L.bay) / L.sx : ax + (j * L.wx * L.bay) / L.sx)); if (s < 0.2 || s > e.len - 0.2) continue;
        if (thin === 2 && j % 2) continue;
        col(s, veePr(s, 0.05, 0.16));
      }
      patches((s0, s1, j0, j1) => {
        for (let i = j0; i < j1; i++) {
          const h0 = fl(i) + sill, h1 = fl(i) + head;
          if (!vert) underShade(g, f, fc.slot, uv, s0, s1, h1, Math.min(1.2, (h1 - h0) * 0.6), 1, ao);
          // inner sash frames and transoms
          g.surf('metal', L.frame);
          rail(g, f, s0, s1, boxPr(h1 - 0.1, h1, 0.14)); rail(g, f, s0, s1, boxPr(h0, h0 + 0.1, 0.14));
          if (!vert) { const h = h0 + (h1 - h0) * 0.72; rail(g, f, s0, s1, boxPr(h - 0.04, h + 0.04, 0.1)); }
          if (ribbon || L.group > 1.5) continue;
          for (let c = c0; c < c1; c++) {
            const a = S(c * L.bay + ax), b = S((c + 1) * L.bay - ax); if (a < s0 || b > s1) continue;
            g.surf('metal', L.frame);
            post(g, f, h0, h1, boxPr(a, a + 0.1, 0.14)); post(g, f, h0, h1, boxPr(b - 0.1, b, 0.14));
            if (vert) continue;
            // projecting sill under each opening
            g.surf(mat, shadeHex(tone, 1.08));
            g.box(f, a - 0.12, h0 - 0.14, 0, b + 0.12, h0 + 0.02, d + 0.14, SHELL | SLAB, 0.7);
          }
        }
      });
      continue;
    }

    // curtain wall
    const ax = (0.5 - L.wx / 2) * L.bay, pane = (L.wx * L.bay) / L.sx, flush = t.style === 'flush';
    // mullion caps stay within the deepest supplier sections
    const d = flush ? 0.1 : clamp(finD + 0.08, 0.15, 0.18) * (variant === 2 ? 1.1 : 1), w = flush ? 0.035 : 0.04;
    const every = finGap > 0 && finD > 0.28 ? Math.max(1, Math.round(finGap / pane)) : pane < 1.1 ? 2 : 1;
    g.surf({ mat: 'paint', color: L.frame, rough: 0.05 });
    let n = 0;
    for (let c = c0; c < c1; c++) for (let j = 0; j < L.sx; j++, n++) {
      const s = S(c * L.bay + (j ? ax + j * pane : 0)); if (s < 0.15 || s > e.len - 0.15) continue;
      const deepFin = finD > 0.28 && n % every === 0;
      if (!deepFin && !hiQ && (n % (every * (thin > 1 ? 2 : 1)) || (flush && j))) continue;
      if (deepFin) col(s, boxPr(s - 0.07, s + 0.07, Math.min(finD, 1.5)));
      else col(s, hiQ || (!flush && !j && thin === 1) ? bevPr(s - w, s + w, j ? d : d * 1.25, 0.015) : flush ? veePr(s, w, d) : boxPr(s - w, s + w, j ? d : d * 1.25));
    }
    if (rhythm === 'paired' || rhythm === 'major') {
      g.surf({ mat: 'paint', color: accent, rough: -0.3 });
      const step = Math.max(1, Math.round((rhythm === 'major' ? 9 : 6) / L.bay));
      for (let c = c0; c <= c1; c += step) {
        const s = S(c * L.bay); if (s < 1 || s > e.len - 1) continue;
        if (rhythm === 'major') col(s, bevPr(s - 0.12, s + 0.12, 0.55, 0.04));
        else { col(s, bevPr(s - 0.3, s - 0.21, 0.45, 0.025)); col(s, bevPr(s + 0.21, s + 0.3, 0.45, 0.025)); }
      }
    } else if (rhythm === 'shelves') {
      g.surf({ mat: 'paint', color: accent, rough: -0.2 });
      for (let i = i0; i < i1; i++) { const h = fl(i) + head; if (h > lo + 0.4 && h < H - 0.4 && !inPlant(y0 + h)) row(h, [[h - 0.12, 0], [h - 0.06, 0.8], [h + 0.06, 0.8], [h + 0.12, 0]], [h - 0.08, h + 0.08, 0.8]); }
    } else if ((rhythm === 'dashes' || rhythm === 'boxes') && e.len > 8) {
      const r = new Rng(t.seed + e.i * 17 + 3), cw = e.len / nb;
      g.surf({ mat: 'paint', color: accent, rough: -0.2 });
      for (let i = i0; i < i1; i++) {
        const h = fl(i); if (h < lo || h + L.floor > H || inPlant(y0 + h + 1)) continue;
        for (let c = r.int(0, 3); c < nb - 1; c += rhythm === 'dashes' ? r.int(5, 9) : r.int(3, 7)) {
          const len = rhythm === 'dashes' ? r.int(2, 4) : 1, a = c * cw, b = Math.min(e.len, (c + len) * cw);
          if (fc.ns.some((m) => m.s0 < b && m.s1 > a && m.h0 - y0 < h + L.floor && m.h1 - y0 > h)) continue;
          if (rhythm === 'dashes') { rail(g, f, a, b, boxPr(h - 0.3, h + 0.35, 0.6)); railEnds(g, f, a, b, h - 0.3, h + 0.35, 0.6); }
          else if (i % 2 === 0 && h + L.floor * 2 < H && !inPlant(y0 + h + L.floor * 1.5)) {
            const h1 = h + L.floor * 2;
            rail(g, f, a, b, boxPr(h, h + 0.3, 0.9)); rail(g, f, a, b, boxPr(h1 - 0.3, h1, 0.9));
            post(g, f, h, h1, boxPr(a, a + 0.25, 0.9)); post(g, f, h, h1, boxPr(b - 0.25, b, 0.9));
          }
        }
      }
    }
    // structural piers where the shader draws them
    if (L.struct > 1 && !flush) {
      g.surf({ mat: 'paint', color: mixHex(L.frame, L.trim, 0.3), rough: -0.2 });
      for (let c = Math.ceil(c0 / L.struct) * L.struct; c <= c1; c += L.struct) { const s = S(c * L.bay); if (s > 1 && s < e.len - 1) col(s, bevPr(s - 0.12, s + 0.12, d + 0.3, 0.04)); }
    }
    const bandH = (1 - L.wy) * L.floor, opaque = !L.glazed && bandH > 0.5;
    if (opaque) {
      g.surf({ mat: 'paint', color: wallTone(L), rough: 0.35 });
      for (let i = i0; i <= i1; i++) {
        const a = Math.max(lo, fl(i) - (L.floor - head)), b = Math.min(H, fl(i) + sill);
        if (b - a > 0.2 && !inPlant(y0 + (a + b) / 2)) row((a + b) / 2, boxPr(a, b, 0.2), [a, b, 0.2]);
      }
    }
    g.surf({ mat: 'paint', color: shadeHex(L.frame, 0.92), rough: 0.25 });
    const rows = L.sy > 1 && thin === 1 ? L.sy : 1, td = flush ? 0.1 : d * 0.9, slab = flush ? 0.12 : t.style === 'sunshade' ? 0.6 : Math.max(d + 0.12, 0.4);
    for (let i = i0; i < i1; i++) {
      if (thin > 2 && i % 2) continue;
      for (let j = 0; j <= rows; j++) {
        if (j === rows && (bandH < 0.4 || thin > 1)) continue;
        const h = fl(i) + sill + ((head - sill) * j) / rows; if (h < lo + 0.3 || h > H - 0.3 || inPlant(y0 + h)) continue;
        // the lowest transom of each floor is a deeper slab edge
        if (!j) row(h, boxPr(h - 0.07, h + 0.07, slab)); else row(h, flush ? veePr(h, 0.03, td) : boxPr(h - 0.04, h + 0.04, td));
      }
    }
    // close tier: spandrel joints, brackets and the caps thinned out above
    if (t.ctx.close && !plain && e.len > 6) {
      const reach = Math.min(H, t.ctx.b.groundY + (hiQ ? 110 : 75) - y0);
      for (let s = 0; s < e.len - 2 && g.closeTris - t.closeStart < t.closeBudget; s += 30) for (let h = lo; h < reach - 4; h += L.floor * 6) {
        const s1 = Math.min(e.len, s + 30), h1 = Math.min(reach, h + L.floor * 6);
        if (fc.ns.some((m) => m.s0 < s1 && m.s1 > s && m.h0 - y0 < h1 && m.h1 - y0 > h)) continue;
        closeOnly(t.ctx, () => {
          g.surf('metal', shadeHex(L.frame, 0.85));
          for (let i = Math.ceil((y0 + h - t.v0) / L.floor - 0.01); fl(i + 1) <= h1 + 0.01; i++) {
            if (inPlant(y0 + fl(i) + 1)) continue;
            const y = fl(i) + head;
            underShade(g, f, fc.slot, uv, s, s1, fl(i + 1) + sill - 0.07, clamp(slab * 2, 0.4, 1.3), flush ? 0.5 : 0.9, ao);
            g.surf('metal', shadeHex(L.frame, 0.85));
            if (thin > 2 && i % 2) rail(g, f, s, s1, boxPr(fl(i) + sill - 0.07, fl(i) + sill + 0.07, slab));
            if (thin > 1 || flush) rail(g, f, s, s1, boxPr(y - 0.04, y + 0.04, td + 0.03));
            if (!hiQ) continue;
            // a cap on every pane edge, a mid transom and clamps at each floor
            g.surf('metal', shadeHex(L.frame, 0.85));
            if (rows === 1 && !flush) { const m = fl(i) + sill + (head - sill) * 0.78; rail(g, f, s, s1, boxPr(m - 0.035, m + 0.035, td)); }
            for (let c = Math.floor((u0 + s * k) / L.bay); S(c * L.bay) < s1; c++) for (let j = 0; j < L.sx; j++) {
              const x = S(c * L.bay + (j ? ax + j * pane : 0)); if (x < Math.max(0.2, s) || x >= Math.min(e.len - 0.2, s1)) continue;
              if (!j) post(g, f, fl(i) + sill - 0.08, fl(i) + sill + 0.1, boxPr(x - 0.055, x + 0.055, d * 1.25 + 0.03));
            }
            if (opaque) { g.surf('paint', shadeHex(wallTone(L), 0.6)); for (let c = Math.ceil((u0 + s * k) / L.bay); S(c * L.bay) < s1; c++) { const x = S(c * L.bay); g.rect(f, x - 0.02, y + 0.05, x + 0.02, Math.min(H, fl(i + 1) + sill - 0.05), 0.21); } }
          }
          if (!hiQ) {
            // the caps the near mesh left out
            g.surf('metal', shadeHex(L.frame, 0.85));
            let q = 0;
            for (let c = c0; c < c1; c++) for (let j = 0; j < L.sx; j++, q++) {
              const x = S(c * L.bay + (j ? ax + j * pane : 0)); if (x < 0.15 || x > e.len - 0.15 || x < s || x >= s1) continue;
              if ((finD > 0.28 && q % every === 0) || !(q % (every * (thin > 1 ? 2 : 1)) || (flush && j))) continue;
              col(x, boxPr(x - w, x + w, d), h, h1);
            }
          }
        });
      }
    }
  }
  return solidMain && main.pat !== 'vertical';
}

const isSolid = (L: Layout) => !L.curtain && L.pat !== 'fins' && L.pat !== 'mullion' || ((L.pat === 'ribbon' || L.pat === 'bands') && !L.glazed && L.wy < 0.85);
const pitchOf = (L: Layout) => (L.pat === 'fins' ? L.finS * 2 : Math.max(0.8, L.bay / L.sx));
