// Podium: stepped riverside bays with bullnose bands, the capsule-lift tower, ribbon-windowed ends and the car-park rear.
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type { Vec2, Vec3 } from '../../../core/types';
import { at, beam, BOX, side, cylAt, densify, F, face, facePoly, fillet, flat, frameOn, GRID, hash, P, Path, rectRing, ring, tq, tube, uq, wallWith, xz } from './kit';
import { GLASS_P, H, M, slab, tile, vary, WALL_FAR } from './look';
import type { C } from './look';
import { bushMod, palmMod } from './props';
import { TUNE } from './tune';

/** Riverside bays [u0, u1, front v], from the lift tower toward Coleman Bridge. */
export const BAYS: [number, number, number][] = [
  [59.2, 67.4, 50.4], [67.4, 75.8, 47.9], [75.8, 84.2, 45.6], [84.2, 92.6, 43.2], [92.6, 101.0, 40.7], [101.0, 109.4, 38.3], [109.4, 117.8, 35.8],
];
export const NW_TOP = 5.6; // head of the raised ground floor on the north-west end
export const B0 = -0.9, B1 = 1.25; // band extent about each slab

/** Outline of the solid core behind every facade. */
export const CORE: Vec2[] = [[1, 1], [1, 40], [8, 42], [19, 51], [36, 51], [39, 46], [60, 45.5], [60, 45], [66, 45], [92, 35.5], [116, 29.5], [119, 30.5], [120.5, 28.5], [120.5, 6.5], [117.5, 1.5]];

const UNDER = 0.75, RISE = 0.85;
/** Parapet profile: a tall flat face over a rounded underside, with a crisp lip. */
const bull = (y: number, lod: number, top = B1, b0 = B0): Vec2[] => {
  if (lod === 0) {
    const p: Vec2[] = [];
    for (let i = 0; i <= 7; i++) { const a = (i / 7) * Math.PI / 2; p.push([-UNDER + UNDER * Math.sin(a), y + b0 + RISE * (1 - Math.cos(a))]); }
    return [...p, [0, y + top - 0.5], [0, y + top - 0.08], [-0.03, y + top - 0.02], [-0.07, y + top]];
  }
  if (lod === 1) return [[-UNDER, y + b0], [-0.18, y + b0 + 0.2], [0, y + b0 + RISE], [0, y + top]];
  return [[-0.7, y + b0], [0, y + b0 + 0.7], [0, y + top]];
};

/** Points of the full profile that are emitted; the rest only shape its normals and UVs. */
const KEEP = [[0, 2, 4, 6, 7, 9, 11], [0, 1, 2, 3]];

function band(c: C, path: Path, y: number, top = B1, caps = true, surf: HeroSurface = M.parapet, b0 = B0) {
  const m = c.m, pr = bull(y, c.lod, top, b0);
  m.use(c.lod < 2 ? surf : M.band);
  if (c.lod === 2) { path.strip(m, pr); return; }
  const keep = KEEP[c.lod];
  path.smooth(m, pr, true, keep);
  m.use(M.band);
  if (!c.lod) path.strip(m, [[pr[pr.length - 1][0], y + top], [-0.35, y + top], [-0.35, y + 0.1]]);
  if (caps) path.ends(m, [...keep.map((k) => pr[k]), [-0.35, y + top], [-UNDER, y + 0.1]]);
}

/** Thin handrail riding above a parapet; its balusters are a see-through strip so they stay clean at a distance. */
function handrail(c: C, path: Path, y: number, surf: HeroSurface = M.railSoft) {
  if (c.lod > 1) return;
  const m = c.m;
  m.use(surf);
  if (c.lod === 1) { path.strip(m, [[-0.15, y + 0.2], [-0.15, y + 0.28]]); return; }
  path.strip(m, [[-0.19, y + 0.2], [-0.12, y + 0.2], [-0.12, y + 0.27]]);
  path.strip(m, [[-0.14, y + 0.09], [-0.14, y + 0.13]]);
  for (let s = 0.6; s < path.len; s += 2.4) { const p = path.pt(s, -0.15); m.cyl(p[0], p[1], 0.03, y, y + 0.22, 3, 0.03, false); }
}

function podWin(a: number, b: number, k: number, room: HeroWindow['room'] = 'office-open'): HeroWindow {
  const on = hash(a, b, k + 40) < (k === 0 ? 0.65 : 0.5);
  return { room, tint: GLASS_P, lit: on ? 0.25 + 0.25 * Math.round(hash(a, b, k) * 4) / 4 : 0, kelvin: [2900, 3200, 3800, 4500][Math.floor(hash(b, a, k) * 4)], blind: hash(a, k, b + 5) < 0.15 ? 0.35 : 0, reflect: 0.45, depth: 6, see: 0.55, grade: { gain: 0.95, steady: 0.4, bar: 0.09, recess: [0.2, 0.7] }, seed: 1 + Math.floor(hash(a, b, k + 3) * 900) };
}
const FR = '#2a2828';
const v3 = (p: Vec2, h: number): Vec3 => [p[0], h, p[1]];
const mix2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Photographic glazing strip for a window state. */
const photo = (w: HeroWindow): HeroSurface => tile(['glz0', 'glz1', 'glz0', 'glz2'][(w.seed ?? 1) % 4], { mat: 'spandrel', tint: '#2a2c30', bounce: 0.25 }, w.lit ? Math.round((w.lit + 0.1) * 10) / 10 : 0);
const offOf = (w: HeroWindow) => ((w.seed ?? 1) % 12);

/** Sloping glass between two polylines, with ribs. */
function skylight(c: C, lo: Vec2[], hi: Vec2[], y0: number, y1: number, w: HeroWindow, pitch = 1.1) {
  const m = c.m;
  for (let i = 0; i < lo.length - 1; i++) {
    const f = frameOn(lo[i], lo[i + 1]);
    if (f.len < 0.05) continue;
    const n = Math.max(1, Math.round(f.len / pitch));
    if (TUNE.photoGlass) {
      const o = offOf(w) + i * 2, span = n;
      m.use(photo(w)); uq(m, [v3(lo[i], y0), v3(lo[i + 1], y0), v3(hi[i + 1], y1), v3(hi[i], y1)], [[o, 0.45], [o + span, 0.45], [o + span, 0.98], [o, 0.98]], [f.n[0], 1, f.n[1]]);
    } else m.window(v3(lo[i], y0), v3(lo[i + 1], y0), v3(hi[i + 1], y1), v3(hi[i], y1), { ...w, crop: [0, 0.6, 1, 1], reflect: 0.75, see: 0.25, bars: [n, 1], frameColor: FR, grade: { gain: 1.1, steady: 0.5, bar: 0.09 } });
    if (c.lod === 0) {
      m.use(M.frame); m.box(f, 0, y0 - 0.08, -0.05, f.len, y0 + 0.08, 0.12, 1 | 32);
      for (let j = 0; j < n; j += Math.max(1, Math.round(n / 3))) beam(m, v3(mix2(lo[i], lo[i + 1], j / n), y0 + 0.03), v3(mix2(hi[i], hi[i + 1], j / n), y1), 0.09);
    }
  }
}

/** Faceted glazing along a polyline with filtered mullions, modelled corner posts and an optional mitred sloping head. */
function glaze(c: C, pts: Vec2[], y0: number, y1: number, w: HeroWindow, pitch = 1.1, slope = 0, hide = 0.9, rise = 1.0) {
  const m = c.m, ym = slope ? y1 - rise : y1;
  for (let i = 0; i < pts.length - 1; i++) {
    const f = frameOn(pts[i], pts[i + 1]);
    if (f.len < 0.05) continue;
    const n = Math.max(1, Math.round(f.len / pitch));
    if (c.lod === 2) { m.pane(f, 0, y0 + hide, f.len, y1, 0, w); continue; }
    const q = hash(i * 13, w.seed ?? 1, 5);
    if (TUNE.photoGlass) { const o = offOf(w) + i * 3; m.use(photo(w)); tq(m, f, 0, y0 + hide, f.len, ym, 0, o, 0.01, o + n, 0.99); }
    else m.pane(f, 0, y0 + hide, f.len, ym, 0, { ...w, bars: [n, ym - y0 - hide > 1.6 ? 2 : 1], frameColor: FR, reflect: 0.4 + 0.2 * Math.round(q * 2) / 2, see: q < 0.3 ? 0.85 : w.see });
    if (c.lod === 0) {
      m.use(M.frame);
      m.box(f, -0.05, y0 + hide, -0.05, 0.07, ym, 0.1, 1 | 8);
      if (!slope) m.box(f, 0, ym - 0.12, -0.03, f.len, ym, 0.08, 1);
    }
  }
  if (slope && c.lod < 2) skylight(c, pts, new Path(pts).ringAt(-slope), ym, y1, w, pitch);
}

/**
 * Per bay: glazing on each of three floors, top setback, top parapet lift and the chamfer on the corner facing Coleman Bridge.
 * c chamfered box, s sloped head, b low projecting box under a recessed light, r recessed, h half solid, o open terrace.
 */
const STYLE: [string, number, number, number][] = [
  ['bcc', 0.8, 0.3, 1.7], ['bcs', 0.6, 0.3, 1.9], ['shc', 0.8, 0.3, 1.5], ['bcr', 1.2, 0.5, 1.8], ['bco', 0, 0, 1.5], ['cbo', 0, 0, 1.6], ['cco', 0, 0, 1.4],
];
/** First bay under the long top band that runs back from the stair drum. */
const RUN0 = 4;

function bay(c: C, i: number) {
  const m = c.m, g = c.g, [u0, u1, v] = BAYS[i], w = u1 - u0, f = F(u0, v, u1, v);
  const back = -6.5, nextV = i < BAYS.length - 1 ? BAYS[i + 1][2] : v - 3;
  const ret = v - nextV + 1.3;
  const seg = [4, 2, 1][c.lod];
  const [kinds, setb, lift, ch] = STYLE[i];
  const plan = (ins: number, k: number) => {
    const cc = ch * (k === 3 ? 0.8 : 1 + 0.12 * ((i + k) % 3 - 1));
    const pts = [xz(f, 0.04, -2.4 - ins), xz(f, 0.04, -ins), xz(f, w - 0.04 - cc, -ins), xz(f, w - 0.04, -ins - cc * 1.1), xz(f, w - 0.04, -ret - ins - 0.4)];
    // the return facing the next bay is hidden behind its neighbour
    if (c.lod === 2) return new Path(pts.slice(1));
    if (c.lod === 1) return new Path(fillet(pts, [0, 1.3, 1.6, 1.6, 0], [0, 2, 1, 1, 0]).slice(1));
    return new Path(densify(fillet(pts, [0, 1.3, 1.6, 1.6, 0], [0, seg, 3, 3, 0]).slice(1), 5));
  };
  for (let k = 0; k <= 3; k++) {
    const y = g + slab(k), ins = k === 3 ? setb : 0, top = B1 + (k === 3 ? lift : 0);
    if (k === 3 && i >= RUN0) break;
    const pth = plan(ins, k);
    band(c, pth, y, top, false, vary(M.parapet, i * 4 + k, 0.015));
    const under = c.lod === 2 ? -0.7 : -UNDER;
    if (c.lod === 2) {
      m.use(M.soffit); m.cap([...pth.ringAt(under).filter((_, j) => j !== 1), xz(f, 0.9, back - 1)], y + B0, true);
      if (k === 3 || (k === 2 && (setb || i >= RUN0))) { m.use(M.deck); m.cap([...pth.ringAt(0), xz(f, 0.34, back - 1)], y + 0.1); }
    } else {
      const cp = c.lod ? new Path(fillet([xz(f, 0.04, -2.4 - ins), xz(f, 0.04, -ins), xz(f, w - 0.04 - ch, -ins), xz(f, w - 0.04, -ins - ch * 1.1), xz(f, w - 0.04, -ret - ins - 0.4)], [0, 1.3, 1.6, 1.6, 0], 1).slice(1)) : pth;
      m.use(M.soffit); m.cap([...cp.ringAt(c.lod ? -0.6 : under), xz(f, w - 0.9, back - 1), xz(f, 0.9, back - 1)], y + B0, true);
      if (k >= 2 || c.lod === 1 || (k === 1 && setb)) { m.use(M.deck); m.cap([...cp.ringAt(c.lod ? -0.1 : -0.3), xz(f, w - 0.34, back - 1), xz(f, 0.34, back - 1)], y + 0.1); }
    }
    if (k === 3) break;
    handrail(c, c.lod ? new Path([pth.pt(0), pth.pt(1.6), ...pth.ringAt(0).slice(3)]) : pth, y + B1);
    const y1 = y + H.pod + B0, win = podWin(i, 1, k, k === 0 ? 'meeting' : 'office-open');
    const kind = kinds[k], sb = k === 2 ? setb : 0, e = -ret - sb - 1.8, L = 0.55, R = w - 0.75;
    const box = (d: number, cc = ch): Vec2[] => [xz(f, L, -4 - sb), xz(f, L, d - 0.8), xz(f, L + 0.8, d), xz(f, R - cc, d), xz(f, R, d - cc * 1.1), xz(f, R, e)];
    const sq = (d: number): Vec2[] => [xz(f, L, -4.5 - sb), xz(f, L, d), xz(f, R - 0.2, d), xz(f, R - 0.2, e)].slice(c.lod ? 1 : 0);
    if (kind === 'o') {
      // open terrace under the long band, glazed far back
      glaze(c, [xz(f, -0.5, -4.4), xz(f, w + 0.5, -4.4)], y + 0.1, y1, { ...win, grade: { gain: 0.7, steady: 0.5, bar: 0.1 } }, 1.2, 0, 0.6);
      if (i === BAYS.length - 1) { m.use(M.shade); m.box(f, w - 0.6, y, -4.6, w + 0.4, y1, 0, 5); }
      continue;
    }
    if (c.lod === 2) { glaze(c, sq(-1.2 - sb), y + 0.1, y1, win); continue; }
    if (kind === 'c') glaze(c, c.lod ? [xz(f, L, -1.55 - sb), ...box(-0.75 - sb).slice(2)] : box(-0.75 - sb), y + 0.1, y1, win, 1.0);
    else if (kind === 's') glaze(c, box(-0.7 - sb), y + 0.1, y1, win, 1.0, 1.0, 0.9, 1.2);
    else if (kind === 'r') glaze(c, sq(-1.7 - sb), y + 0.1, y1, win, 1.05);
    else if (kind === 'b') {
      // low projecting box with a sloping roof in front of a recessed wall of glass
      const yb = y + 2.6, a = L + 1.0, b = R - 0.3, d = -0.65 - sb, db = -2.0 - sb;
      glaze(c, sq(db), y + 0.1, y1, win, 1.05);
      const pts: Vec2[] = [xz(f, a, db), xz(f, a, d), xz(f, b - 1.0, d), xz(f, b, d - 1.0), xz(f, b, db)];
      const roof: Vec2[] = [xz(f, a, db), xz(f, a + 0.05, db), xz(f, b - 1.0, db), xz(f, b - 0.05, db), xz(f, b, db)];
      glaze(c, pts, y + 0.1, yb, win, 1.0);
      skylight(c, pts.slice(1, 4), roof.slice(1, 4), yb, y1 - 0.05, win);
      m.use(M.darkGlass);
      facePoly(m, [v3(pts[0], yb), v3(pts[1], yb), v3(roof[1], y1 - 0.05)], [-f.t[0], 0, -f.t[1]]);
      facePoly(m, [v3(pts[3], yb), v3(pts[4], yb), v3(roof[3], y1 - 0.05)], [f.t[0], 0, f.t[1]]);
    } else {
      m.use(vary(M.wall2, 70 + i)); m.box(f, L, y + 0.1, -4.5 - sb, w * 0.4, y + 2.1, -0.9 - sb, 29);
      glaze(c, sq(-2.4 - sb), y + 0.1, y1, win, 1.1);
      glaze(c, [xz(f, w * 0.4, -0.9 - sb), xz(f, R - 1.4, -0.9 - sb), xz(f, R, -2.3 - sb)], y + 0.1, y1, win, 1.0, 0.9, 0.9, 1.1);
    }
    if (c.lod === 0 && (kind === 'r' || kind === 'h' || kind === 'b')) m.place(bushMod(m, (i + k) % 4), f, kind === 'b' ? 1.0 : w * (0.3 + 0.4 * hash(i, k, 9)), y + 0.85, -1.0 - sb, { scale: [0.9, 1.1, 0.6] });
    else if (c.lod === 0 && hash(i, k, 8) < 0.5) m.place(bushMod(m, (i + k) % 3), f, w - 0.45, y + 0.9, -ch - 1.3 - sb, { scale: [0.5, 0.9, 0.7] });
  }
  // pier between bays, carried down to the terrace
  m.use(c.lod < 2 ? M.render : M.wall);
  m.box(f, -0.55, g + H.terr, -7, 0.55, g + slab(i > RUN0 ? 2 : 3), -1.0, c.lod === 2 ? 9 : 13);
  if (i === BAYS.length - 1) m.box(f, w - 0.6, g + H.terr, -7, w + 0.2, g + slab(2), -1.2, 13);
  if (i >= RUN0) return;
  // roof planting and plant enclosures behind the parapet
  const yd = g + slab(3) + 0.1;
  if (c.lod === 0) for (let j = 0; j < 3; j++) if (hash(i, j, 21) < 0.75) m.place(bushMod(m, (i + j) % 5 === 0 ? 3 : (i + j) % 3), f, 1.6 + j * 2.4, yd + 0.5 + lift, -1.2 - setb, { scale: [1.3, 1.3, 1] });
  if (c.lod < 2 && (i === 1 || i === 2)) m.place(palmMod(m, c.lod ? 9 : i % 2), f, w / 2, yd, -3 - setb);
  if (i >= 3) {
    const hgt = [0, 0, 0, 2.6, 3.4, 3.2, 2.4][i], d1 = -4.2 - setb;
    m.use(vary(M.wall2, 40 + i)); m.box(f, 0.6, yd - 0.3, d1 - 6, w - 0.4, yd + hgt, d1, 13);
    // low mono-pitch sheet roof, eave along the front edge
    const rise = 0.5, yr = yd + hgt;
    m.use(M.sheet); m.quad(at(f, 0.5, yr, d1 + 0.15), at(f, w - 0.3, yr, d1 + 0.15), at(f, w - 0.3, yr + rise, d1 - 6), at(f, 0.5, yr + rise, d1 - 6));
    if (c.lod < 2) {
      m.use(M.wall2);
      facePoly(m, [at(f, w - 0.4, yr, d1), at(f, w - 0.4, yr, d1 - 6), at(f, w - 0.4, yr + rise, d1 - 6)], [f.t[0], 0, f.t[1]]);
      facePoly(m, [at(f, 0.6, yr, d1), at(f, 0.6, yr, d1 - 6), at(f, 0.6, yr + rise, d1 - 6)], [-f.t[0], 0, -f.t[1]]);
      m.box(f, 0.6, yd - 0.3, d1 - 6, w - 0.4, yr + rise, d1, 2);
      m.use(M.louvre); m.rect(f, w * 0.55, yd + hgt * 0.5, w - 1.2, yd + hgt - 0.4, d1 + 0.03);
      side(m, f, w - 0.37, yd + hgt * 0.5, yd + hgt - 0.4, d1 - 4.5, d1 - 1.5, 1);
    }
  }
}

/** One straight top band over the western bays, with a raised enclosure behind it. */
function westRun(c: C) {
  const m = c.m, y = c.g + slab(3), A0 = BAYS[RUN0], Z = BAYS[BAYS.length - 1];
  const f = F(A0[0] + 0.1, A0[2] - 0.8, Z[1] + 0.8, Z[2] - 0.6), len = f.len;
  const path = new Path(densify(fillet([xz(f, 0, -4), xz(f, 0, 0), xz(f, len, 0)], [0, 1.8, 0], [4, 2, 1][c.lod]), c.lod ? 50 : 6));
  band(c, path, y, B1 + 0.15, false, vary(M.parapet, 90, 0.015));
  m.use(M.soffit); path.sweep(m, [[-7, y + B0], [c.lod === 2 ? -0.7 : -UNDER, y + B0]]);
  m.use(M.deck); path.sweep(m, [[c.lod ? 0 : -0.3, y + 0.1], [-8, y + 0.1]]);
  const yd = y + 0.1, d1 = -3.4, yr = yd + 3.4;
  m.use(vary(M.wall2, 95)); m.box(f, 2.5, yd - 0.3, d1 - 7, len - 3, yr, d1, 15);
  m.use(M.sheet); m.quad(at(f, 2.4, yr, d1 + 0.15), at(f, len - 2.9, yr, d1 + 0.15), at(f, len - 2.9, yr + 0.4, d1 - 7), at(f, 2.4, yr + 0.4, d1 - 7));
  if (c.lod === 2) return;
  m.use(M.wall2); m.box(f, 2.5, yr, d1 - 7, len - 3, yr + 0.4, d1, 2);
  for (const [s, dir] of [[2.5, -1], [len - 3, 1]]) facePoly(m, [at(f, s, yr, d1), at(f, s, yr, d1 - 7), at(f, s, yr + 0.4, d1 - 7)], [f.t[0] * dir, 0, f.t[1] * dir]);
  m.place(palmMod(m, c.lod ? 9 : 0), f, 6, yd, -2.0);
  if (c.lod === 0) for (let s = 3; s < len - 2; s += 5.5) if (hash(Math.round(s), 3) < 0.6) m.place(bushMod(m, Math.round(s) % 4), f, s, yd + 0.9, -1.2, { scale: [1.2, 1.2, 1] });
}

/** Long banded run on the Elgin Bridge corner. */
function run(c: C, pts: Vec2[], id: number) {
  const m = c.m, g = c.g, path = new Path(densify(fillet(ring(pts), c.lod === 2 ? [0, 0, 3, 3, 0, 0] : 3, c.lod === 1 ? [0, 1, 2, 2, 1, 0] : [4, 2, 1][c.lod]), c.lod ? 50 : 7));
  const base = c.lod === 2 ? path : new Path(fillet(ring(pts), 3, 2));
  const slabP = c.lod === 2 ? new Path(ring(pts)) : c.lod ? base : path;
  const b0 = -0.7, b1 = 1.1;
  for (let k = 0; k <= 3; k++) {
    const y = g + slab(k);
    band(c, path, y, k === 3 ? b1 + 0.8 : b1, true, vary(M.parapet, 60 + k, 0.015), b0);
    m.use(M.soffit); slabP.sweep(m, [[-5.5, y + b0], [c.lod === 2 ? -0.6 : c.lod ? -0.5 : -UNDER, y + b0]]);
    // the shadow proxy is built from LOD1 and only upward faces cast, so hidden decks stay there
    if (k === 3) { m.use(M.deck); slabP.sweep(m, [[c.lod ? 0 : -0.3, y + 0.1], [-5.5, y + 0.1]]); }
    else if (c.lod === 1) { m.use(M.deck); slabP.strip(m, [[-0.3, y + 0.1], [-5.5, y + 0.1]]); }
    if (k === 3) break;
    handrail(c, path, y + b1, M.railRed);
    const ins = [0.7, 0.8, 0.9][k], slope = [1.5, 1.3, 0][k], rise = [1.4, 1.2, 1][k], gp = base.ringAt(-ins);
    const y1 = y + H.pod + b0;
    if (c.lod === 2) { for (let i = 1; i < gp.length - 2; i++) glaze(c, [gp[i], gp[i + 1]], y + 0.1, y1, podWin(id, i * 2, k), 1.2); continue; }
    const sp = densify(gp, 9), tp = new Path(sp).ringAt(-slope);
    for (let i = 0; i < sp.length - 1; i++) {
      const win = podWin(id, i, k);
      if (slope) {
        glaze(c, [sp[i], sp[i + 1]], y + 0.1, y1 - rise, win, 1.3);
        skylight(c, [sp[i], sp[i + 1]], [tp[i], tp[i + 1]], y1 - rise, y1, win, 1.3);
      } else glaze(c, [sp[i], sp[i + 1]], y + 0.1, y1, { ...win, grade: { gain: 1.0, steady: 0.6, bar: 0.14 } }, 0.65);
    }
  }
  // low curved parapet and dark glazing at terrace level
  if (c.lod < 2) {
    const yt = g + H.terr, low = new Path(path.ringAt(-0.5));
    m.use(vary(M.parapet, 66, 0.015)); low.smooth(m, [[-0.3, g + H.gTop], [-0.08, g + H.gTop + 0.15], [0, g + H.gTop + 0.45], [0, yt + 0.95], [-0.06, yt + 1.0]], true, c.lod ? [0, 2, 4] : [0, 1, 2, 4]);
    m.use(M.band); if (!c.lod) low.strip(m, [[-0.06, yt + 1.0], [-0.3, yt + 1.0], [-0.3, yt]]);
    low.ends(m, [[-0.3, g + H.gTop], [0, g + H.gTop + 0.45], [0, yt + 1.0], [-0.3, yt + 1.0]]);
    handrail(c, low, yt + 0.9, M.railRed);
    m.use(M.deck); base.strip(m, [[-0.8, yt + 0.05], [-4, yt + 0.05]]);
    const sp = densify(base.ringAt(-3.2), 7);
    for (let i = 0; i < sp.length - 1; i++) glaze(c, [sp[i], sp[i + 1]], yt, g + slab(0) + b0, { ...podWin(id, i, 0, 'restaurant'), lit: 0.35, kelvin: 3000, see: 0.5 }, 1.5, 0, 0.8);
  }
  if (c.lod < 2) for (let s = 3, j = 0; s < path.len - 2; s += c.lod ? 12 : 4, j++) m.place(bushMod(m, c.lod ? 9 : j % 2 ? 3 : j % 3), path.frameAt(s, -1.0), 0, g + slab(3) + 1.2, 0, { scale: [1.6, 1.4, 1.2] });
}

/** Capsule lift car: a tall glazed pod with ribbed domes. */
function capsule(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, lod: number) {
  const r = 0.98, seg = lod ? 8 : 16, hgt = 5.8, nose = hgt * 0.28, nd = lod ? 2 : 5;
  const skin = tile('capsule', { mat: 'spandrel', tint: '#303a4e', bounce: 0.3, mirror: 0.4 }, 0.4);
  const prof: [number, number, number][] = []; // radius, height, tilt
  for (let i = 0; i <= nd; i++) { const a = (i / nd) * Math.PI / 2; prof.push([Math.max(0.12, r * Math.pow(Math.sin(a), 0.85)), nose * (1 - Math.cos(a)), -Math.cos(a)]); }
  for (let i = nd; i >= 0; i--) { const a = (i / nd) * Math.PI / 2; prof.push([Math.max(0.12, r * Math.pow(Math.sin(a), 0.85)), hgt - nose * (1 - Math.cos(a)), Math.cos(a)]); }
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], K = prof.length;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, cs = Math.cos(a), cd = Math.sin(a);
    prof.forEach(([rr, h, ny], k) => {
      const hz = Math.sqrt(Math.max(0, 1 - ny * ny * 0.8));
      pos.push(at(f, s + cs * rr, y + h, d + cd * rr * (cd > 0 ? 1.0 : 0.7)));
      const l = Math.hypot(hz, ny * 0.9);
      nrm.push([((f.t[0] * cs + f.n[0] * cd) * hz) / l, (ny * 0.9) / l, ((f.t[1] * cs + f.n[1] * cd) * hz) / l]);
      uv.push([(i / seg) * 6, 0.005 + (0.99 * h) / hgt]);
      if (i < seg && k < K - 1) { const q = i * K + k; idx.push(q, q + K, q + K + 1, q, q + K + 1, q + 1); }
    });
  }
  // wind outward whichever way the frame turns
  const A = pos[nd], Bq = pos[nd + K], Cq = pos[nd + K + 1], n0 = nrm[nd];
  const e1 = [Bq[0] - A[0], Bq[1] - A[1], Bq[2] - A[2]], e2 = [Cq[0] - A[0], Cq[1] - A[1], Cq[2] - A[2]];
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  if (cr[0] * n0[0] + cr[1] * n0[1] + cr[2] * n0[2] < 0) idx.reverse();
  m.use(skin); m.raw(pos, nrm, uv, idx);
  if (!lod) {
    // carriage behind the pod
    m.use(M.cage); m.box(f, s - 0.4, y + nose, d - 1.0, s + 0.4, y + hgt - nose, d - 0.5, 12 | 16 | 32);
  }
}

/** Wall with three stacked, recessed bands of dark glazing, as beside the lift tower. */
function stack(c: C, q: HeroFrame, y0: number, top: number, id: number, a = 0.7, b = q.len - 0.5) {
  const m = c.m, g = c.g, dp = c.lod === 2 ? 0 : -0.45, wall = c.lod < 2 ? M.render : M.wall;
  const hs = [0, 1, 2].map((k) => [a, g + slab(k) + 1.1, b, g + slab(k + 1) - 1.0]);
  let y = y0;
  hs.forEach((h, k) => {
    m.use(wall); m.rect(q, 0, y, q.len, h[1]); if (a > 0) m.rect(q, 0, h[1], a, h[3]); if (b < q.len) m.rect(q, b, h[1], q.len, h[3]); y = h[3];
    const w: HeroWindow = { ...podWin(id, k, k, 'office'), reflect: 0.35, see: 0.4, blind: 0, lit: k === 1 ? 0.3 : 0.45 };
    if (!dp) { m.pane(q, h[0], h[1], h[2], h[3], 0, w); return; }
    m.use(M.reveal); flat(m, q, a, b, dp, 0, h[1]); if (a > 0) side(m, q, a, h[1], h[3], dp, 0, 1); if (b < q.len) side(m, q, b, h[1], h[3], dp, 0, -1);
    m.use(M.soffit); flat(m, q, a, b, dp, 0, h[3], true);
    const n = Math.max(2, Math.round((b - a) / 1.3));
    if (TUNE.photoGlass) { m.use(photo(w)); tq(m, q, a, h[1], b, h[3], dp, k * 3, 0.01, k * 3 + n, 0.99); }
    else {
      m.pane(q, h[0], h[1], h[2], h[3], dp, { ...w, bars: [n, 1], frameColor: FR });
      if (c.lod === 0) { m.use(M.frame); m.box(q, a, h[3] - 0.7, dp, b, h[3] - 0.62, dp + 0.08, 1 | 32); }
    }
  });
  m.use(wall); m.rect(q, 0, y, q.len, top);
}

const LOBBY = (n: number): HeroWindow => ({ room: 'lobby', tint: '#3a3632', lit: 0.4, kelvin: 3000, reflect: 0.4, see: 0.5, bars: [Math.max(1, Math.round(n / 1.4)), 1], frameColor: FR, grade: { gain: 0.9, steady: 0.5, bar: 0.1 } });
const SHAFT = tile('shaft', { mat: 'spandrel', tint: '#24262b', bounce: 0.2 }, 0);

function liftTower(c: C) {
  const m = c.m, g = c.g, u0 = 42.4, u1 = 53.8, v = 54.2, f = F(u0, v, u1, v), w = f.len, top = g + 26.6, head = g + 21.0;
  const near = c.lod < 2, back = -1.0, flankTop = g + 24.2;
  const fl = 2.3, inner = w - 2 * fl, fin = 0.75, slot = (inner - 4 * fin) / 3;
  const shaft = (s0: number, s1: number, y0: number, y1: number, d: number) => {
    if (near) { m.use(SHAFT); tq(m, f, s0, y0, s1, y1, d, 0, 0, 1, y1 - y0); } else { m.use(M.darkGlass); m.rect(f, s0, y0, s1, y1, d); }
  };
  m.use(M.liftHead); m.prism(rectRing(u0 + fl, 44, u1 - fl, v + back), g, top - 0.2);
  // cream flanks: a deep head over a full-height glazed strip, closed by a round corner column
  for (const dir of [-1, 1] as const) {
    const sOut = dir > 0 ? w : 0, sIn = dir > 0 ? w - fl : fl, a = Math.min(sOut, sIn), b = Math.max(sOut, sIn), out = dir > 0 ? 8 : 4;
    m.use(near ? M.render : M.wall); m.box(f, a, g - 0.5, -10, b, flankTop, -1.3, out | 2);
    m.use(M.band); m.box(f, a, head - 0.3, -1.3, b, flankTop, -0.55, near ? 1 | 32 | out : 1 | out);
    m.use(M.deck); if (near) flat(m, f, a, b, -10, -0.55, flankTop);
    shaft(a, b, g - 0.5, head - 0.3, -1.28);
    const cs = sOut - dir * 0.15;
    m.use(near ? M.column : M.band); cylAt(m, f, cs, -0.75, 0.58, g - 0.5, flankTop + 0.6, [14, 8, 5][c.lod]);
    if (c.lod === 0) for (let j = 0; j < 3; j++) m.place(bushMod(m, j % 2 ? 3 : 0), f, (a + b) / 2, flankTop - 0.15, -1.6 - j * 1.4, { scale: [1.0, 1.3, 0.8] });
  }
  // link beside the lift, turned toward the approach, with three stacked bands of glazing
  const [bu, , bv] = BAYS[0];
  const A: Vec2 = [u1 - 0.3, v - 1.2], Cq: Vec2 = [bu + 1.2, bv - 1.0];
  const q1 = F(A[0], A[1], Cq[0], Cq[1]);
  stack(c, q1, g + H.terr, g + 23.4, 60, 0.5, q1.len);
  m.use(M.deck); flat(m, q1, 0, q1.len, -7, 0, g + 23.4);
  m.use(M.band); m.box(q1, 0, g + H.gTop, -0.4, q1.len, g + H.terr + 0.1, 0.4, c.lod ? 1 : 1 | 16 | 32);
  const lr0 = c.lod === 2 ? 0 : -0.8;
  m.pane(q1, 0, g, q1.len, g + H.gTop, lr0, LOBBY(q1.len));
  if (lr0) { m.use(M.soffit); flat(m, q1, 0, q1.len, lr0, 0, g + H.gTop, true); m.use(M.wall); side(m, q1, 0, g, g + H.gTop, lr0, 0, 1); side(m, q1, q1.len, g, g + H.gTop, lr0, 0, -1); m.use(M.paving); flat(m, q1, 0, q1.len, lr0, 0.5, g + H.walk); }
  if (near) {
    // roof garden on the link
    for (let s = 1.2, j = 0; s < q1.len - 1; s += c.lod ? 4 : 1.7, j++) m.place(bushMod(m, c.lod ? 9 : j % 2 ? 3 : j % 3), q1, s, g + 23.3, -0.8, { scale: [1.2, 1.4, 1] });
    m.place(palmMod(m, c.lod ? 9 : 0), q1, 3.5, g + 23.4, -2.4, { scale: [0.7, 0.7, 0.7] });
    // white canopy of the river cruise jetty before the entrance
    const a = 1.0, b = 5.6, d0 = 1.2, d1 = 3.6, y = g + 3.0, cr = tile('cruise', { tint: '#ecebe6', fill: 0.15 }, 0.5);
    m.use(M.canopy);
    for (const s of [a, b]) for (const d of [d0, d1]) m.box(q1, s - 0.08, g - 0.5, d - 0.08, s + 0.08, y + 0.8, d + 0.08, 15);
    m.box(q1, a - 0.2, y, d0 - 0.2, b + 0.2, y + 0.12, d1 + 0.2, 63);
    m.box(q1, a, y + 0.12, d1 + 0.1, b, y + 0.85, d1 + 0.18, 2 | 16); m.box(q1, b + 0.1, y + 0.12, d0 - 0.2, b + 0.18, y + 0.75, d1 + 0.2, 4 | 16);
    m.use(cr); tq(m, q1, a, y + 0.12, b, y + 0.85, d1 + 0.2);
    const kf = frameOn(xz(q1, b + 0.2, d1 + 0.2), xz(q1, b + 0.2, d0 - 0.2));
    tq(m, kf, 0, y + 0.12, kf.len, y + 0.75, 0);
  }
  // four shallow fins between three dark lift slots, so the slots read at a grazing angle
  const finTop = head + 1.4;
  shaft(fl, w - fl, g - 0.5, finTop + 0.4, -0.35);
  for (let i = 0; i < 4; i++) {
    const s = fl + i * (fin + slot);
    if (c.lod === 1) {
      m.use(M.finSide); m.box(f, s, g - 0.5, back, s + fin, finTop, -0.05, 12);
      m.use(tile('fin', { tint: '#ecd6a8' }, 0)); tq(m, f, s, g - 0.5, s + fin, finTop, -0.05, 0, 0, 1, finTop - g + 0.5);
    } else if (near) {
      m.use(M.finSide); m.box(f, s, g - 0.5, back, s + fin, finTop, -0.1, 12);
      m.use(M.lift);
      m.quad(at(f, s, g - 0.5, -0.1), at(f, s + 0.1, g - 0.5, 0), at(f, s + 0.1, finTop, 0), at(f, s, finTop, -0.1));
      m.quad(at(f, s + fin - 0.1, g - 0.5, 0), at(f, s + fin, g - 0.5, -0.1), at(f, s + fin, finTop, -0.1), at(f, s + fin - 0.1, finTop, 0));
      m.use(tile('fin', { tint: '#ecd6a8' }, 0)); tq(m, f, s + 0.1, g - 0.5, s + fin - 0.1, finTop, 0, 0, 0, 1, finTop - g + 0.5);
    } else { m.use(M.lift); m.box(f, s, g - 0.5, back, s + fin, finTop, 0, 1 | 8); }
  }
  // ochre head with rounded corners over an arched hood
  const h0 = fl - 0.2, h1 = w - fl + 0.2, hd = 1.1, spring = head + 1.3, rc = 1.0;
  const hp = new Path(fillet([xz(f, h0, -6), xz(f, h0, hd), xz(f, h1, hd), xz(f, h1, -6)], rc, [5, 2, 1][c.lod]));
  m.use(M.liftHead); hp.band(m, spring, top); m.cap(hp.ringAt(0), top);
  if (near) { m.use(M.lift); hp.strip(m, c.lod ? [[0.1, top - 0.25], [0.1, top]] : [[0, top - 0.3], [0.1, top - 0.25], [0.1, top], [-0.3, top]]); }
  const a0 = h0 + rc, a1 = h1 - rc, aw = a1 - a0;
  const n = [10, 4, 2][c.lod], arch = (s: number) => head - 0.6 + 1.8 * Math.pow(Math.max(0, Math.sin((Math.PI * (s - a0)) / aw)), 0.5);
  for (let i = 0; i < n; i++) {
    const a = a0 + (aw * i) / n, b = a0 + (aw * (i + 1)) / n;
    m.use(M.liftHead);
    face(m, at(f, a, arch(a), hd), at(f, b, arch(b), hd), at(f, b, spring, hd), at(f, a, spring, hd), [f.n[0], 0, f.n[1]]);
    m.use(M.soffit);
    face(m, at(f, a, arch(a), hd), at(f, b, arch(b), hd), at(f, b, arch(b), back), at(f, a, arch(a), back), [0, -1, 0]);
  }
  m.use(M.liftHead);
  const hr = hp.ringAt(0), half = hr.length / 2;
  for (const [x0, x1, dir] of [[h0, a0, -1], [a1, h1, 1]] as const) {
    const sp = new Path(dir < 0 ? hr.slice(0, half) : hr.slice(half));
    sp.band(m, head - 0.6, spring);
    m.cap([...sp.ringAt(0), xz(f, dir < 0 ? x1 : x0, -6)], head - 0.6, true);
    side(m, f, dir < 0 ? x1 : x0, head - 0.6, spring, back, hd, dir < 0 ? 1 : -1);
  }
  if (near) {
    capsule(m, f, fl + fin + slot / 2 + 0.1, g + 7.0, -0.1, c.lod); capsule(m, f, fl + 2 * fin + slot * 1.5, g + 15.2, -0.1, c.lod);
    m.use(tile('emblem', { tint: '#ecd6a8' }, 0.4)); m.rect(f, a0 + 0.05, top - 0.2 - (aw - 0.1) / 1.5, a1 - 0.05, top - 0.2, hd + 0.03);
    // curved trellis over the roof
    const tp = new Path(fillet([xz(f, h0 - 0.6, -6), xz(f, h0 - 0.6, hd + 0.7), xz(f, h1 + 0.6, hd + 0.7), xz(f, h1 + 0.6, -6)], 1.8, c.lod ? 2 : 3));
    m.use(M.rail);
    const rails = c.lod ? [0.5, 1.2] : [0.3, 0.55, 0.8, 1.05, 1.3, 1.5];
    rails.forEach((r, i) => { const o = c.lod ? 0 : -0.7 * (1 - Math.cos((i / 5) * 1.5)); tp.strip(m, [[o, top + r], [o, top + r + 0.08], [o, top + r]]); });
    if (c.lod === 0) {
      for (let s = 0.2; s < tp.len; s += 1.8) { beam(m, tp.at(s, top - 0.1, 0), tp.at(s, top + 1.0, -0.25), 0.08); beam(m, tp.at(s, top + 1.0, -0.25), tp.at(s, top + 1.55, -0.7), 0.08); }
      m.light({ pos: at(f, w / 2, g + 6, 3), color: '#ffdcb4', intensity: 0.5, range: 22, dir: [-f.n[0] * 0.3, 1, -f.n[1] * 0.3], cone: 0.6, spill: false });
    }
  }
  // link to the Elgin corner
  const q = F(38.5, 50.4, u0, 50.4);
  stack(c, q, g + H.terr, g + 23.4, 62, 1.2, q.len - 0.4);
  m.use(M.wall); flat(m, q, 0, q.len, -6, 0, g + 23.4);
  m.rect(q, 0, g + H.gTop, q.len, g + H.terr, 0);
  const lr = c.lod === 2 ? 0 : -0.6;
  m.pane(q, 0, g, q.len, g + H.gTop, lr, LOBBY(q.len));
  if (lr) { m.use(M.soffit); flat(m, q, 0, q.len, lr, 0, g + H.gTop, true); }
}

/** Flat end wall with recessed ribbon windows. holes: [s0, y0, s1, y1] above ground. */
function endWall(c: C, f: HeroFrame, y0: number, y1: number, rows: number[][][], id: number, depth = 0.45) {
  const m = c.m, g = c.g, wall: HeroSurface = M.wall;
  let y = y0;
  rows.forEach((row, r) => {
    const a = Math.min(...row.map((h) => h[1])), b = Math.max(...row.map((h) => h[3]));
    m.use(wall); m.rect(f, 0, g + y, f.len, g + a);
    const hs = row.map((h) => [h[0], g + h[1], h[2], g + h[3]]);
    wallWith(m, f, 0, g + a, f.len, g + b, 0, hs);
    hs.forEach((h, j) => {
      if (h[3] - h[1] < 1.3) {
        // continuous dark slot
        const dp = c.lod ? 0 : -0.6;
        if (dp) { m.use(wall); m.reveal(f, h[0], h[1], h[2], h[3], dp, 0); }
        m.use(M.darkGlass); m.rect(f, h[0], h[1], h[2], h[3], dp);
        return;
      }
      const w: HeroWindow = { ...podWin(id, j, r + 1), room: 'office', bars: c.lod ? [Math.max(1, Math.round((h[2] - h[0]) / 2.6)), 1] : undefined, frameColor: '#b8b2a2' };
      if (c.lod) { m.pane(f, h[0], h[1], h[2], h[3], 0, w); return; }
      m.use(wall); m.reveal(f, h[0], h[1], h[2], h[3], -depth, 0);
      m.pane(f, h[0], h[1], h[2], h[3], -depth, w);
      const n = Math.max(1, Math.round((h[2] - h[0]) / 2.6)), gw = (h[2] - h[0]) / n;
      for (let i = 0; i < n; i++) {
        const s = h[0] + gw * i;
        if (i) { m.use(wall); m.box(f, s - 0.14, h[1], -depth, s + 0.14, h[3], -0.12, 1 | 4); }
        m.use(M.bronze);
        for (const t of [0.25, 0.75]) m.box(f, s + gw * t - 0.035, h[1], -depth, s + gw * t + 0.035, h[3], -depth + 0.08, 1);
      }
      m.use(M.band); m.box(f, h[0] - 0.1, h[1] - 0.12, 0, h[2] + 0.1, h[1], 0.1, 1 | 16 | 32);
    });
    y = b;
  });
  m.use(wall); m.rect(f, 0, g + y, f.len, g + y1);
  // coping and inner parapet
  if (c.lod < 2) { m.use(M.band); flat(m, f, 0, f.len, -0.4, 0, g + y1); m.box(f, 0, g + H.deck, -0.4, f.len, g + y1, 0, 2); }
}

const EW = 23.5, EY0 = 5.6, EY1 = 22.7;
const EROWS = [[1.3, 8.9, 22.7, 10.6], [1.3, 14.1, 22.7, 15.8]];
const ESLOTS = [[12.4, 17.6, 23.0, 18.7], [0, 20.1, 23.5, 21.2]];
export const NW_V = 28.5; // where the flat end wall leaves the rounded corner
const WEST_R = 5; // radius of the rounded west corner

/** Stair drum with a recessed vertical slit. */
function drum(c: C, u: number, v: number, r: number, top: number, dirU: number, dirV: number) {
  const m = c.m, g = c.g, p = P(u, v);
  if (c.lod === 2) { m.use(M.wall); m.cyl(p[0], p[1], r, g - 0.5, g + top, 5); return; }
  const q = P(u + dirU, v + dirV), l = Math.hypot(q[0] - p[0], q[1] - p[1]), n: Vec2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  const f: HeroFrame = { o: p, n, t: [n[1], -n[0]], len: 0 };
  const half = 0.36, a0 = Math.asin(half / r), seg = c.lod ? 10 : 20, pts: Vec2[] = [];
  for (let i = 0; i <= seg; i++) { const a = a0 + ((Math.PI * 2 - 2 * a0) * i) / seg; pts.push(xz(f, Math.sin(a) * r, Math.cos(a) * r)); }
  const path = new Path(pts), d0 = Math.cos(a0) * r, y0 = g + 1.0, y1 = g + top - 2.6;
  m.use(M.course); path.band(m, g - 0.5, g + top); m.cap(pts, g + top);
  m.rect(f, -half, g - 0.5, half, y0, d0); m.rect(f, -half, y1, half, g + top, d0);
  m.use(M.reveal); m.reveal(f, -half, y0, half, y1, d0 - 0.35, d0);
  m.use(tile('slit', {}, 0.35)); tq(m, f, -half, y0, half, y1, d0 - 0.35, 0, 0, 1, y1 - y0);
}

/** North-west end: one baked elevation cut into recessed ribbons and slots, with the top slot wrapping both rounded corners. */
function nwEnd(c: C) {
  const m = c.m, g = c.g, f = F(122.9, NW_V, 122.9, NW_V - EW);
  const seg = [8, 4, 2][c.lod], cr = 3.0;
  const arc: Vec2[] = [P(119.0, NW_V + cr)];
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI / 2; arc.push(P(122.9 - cr + cr * Math.sin(a), NW_V + cr * Math.cos(a))); }
  const warc: Vec2[] = [];
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI / 2; warc.push(P(122.9 - WEST_R + WEST_R * Math.cos(a), WEST_R - WEST_R * Math.sin(a))); }
  const rc = new Path(arc), wc = new Path(warc), all = new Path([...arc, ...warc]);
  const [, ta, , tb] = ESLOTS[1], cut = g + 7.4, hub = P(122.9 - WEST_R, WEST_R);
  // the west corner is cut back underneath around a column
  m.use(M.soffit); m.cap([...warc, hub], cut, true);
  m.use(M.wall);
  const w1 = F(122.9, WEST_R, 122.9 - WEST_R, WEST_R), w2 = F(122.9 - WEST_R, WEST_R, 122.9 - WEST_R, 0);
  for (const q of [w1, w2]) { m.use(M.wall); m.rect(q, 0, g - 0.5, WEST_R, cut); if (c.lod < 2) m.pane(q, 0.6, g + 4.4, WEST_R - 0.6, cut - 0.3, 0.03, { ...podWin(57, 1, 1, 'office'), bars: [3, 1], frameColor: FR }); }
  m.use(M.wall); const cp = P(121.0, 1.9); m.cyl(cp[0], cp[1], 0.5, g - 0.5, cut, [10, 6, 4][c.lod], 0.5, false);
  if (c.lod === 2) {
    endWall(c, f, NW_TOP, H.para, [...EROWS, ...ESLOTS].map((h) => [h]), 50, 0.5);
    m.use(M.wall); rc.band(m, g - 0.5, g + H.para); wc.band(m, cut, g + H.para);
    m.use(M.darkGlass); rc.band(m, g + ta, g + tb, 0.05); wc.band(m, g + ta, g + tb, 0.05);
  } else {
    const surf = tile('endwall', { age: TUNE.age }, 0.4), inner = tile('slotin', { bounce: TUNE.bounce }, 0.3);
    const part = (a: number, b: number, e: number, t: number, d = 0) => { m.use(surf); tq(m, f, a, g + b, e, g + t, d, a / EW, (b - EY0) / (EY1 - EY0), e / EW, (t - EY0) / (EY1 - EY0)); };
    let y = EY0;
    for (const [a, b, e, t] of EROWS) {
      if (c.lod) { y = t; continue; }
      const d = -0.15;
      part(0, y, EW, b); part(0, b, a, t); part(e, b, EW, t); part(a, b, e, t, d);
      m.use(M.reveal); m.reveal(f, a, g + b, e, g + t, d, 0);
      y = t;
    }
    // short upper slot
    const [sa, sb, se, st] = ESLOTS[0], sd = -0.6;
    part(0, c.lod ? EY0 : y, EW, sb); part(0, sb, sa, st); part(se, sb, EW, st); part(0, st, EW, ta);
    m.use(inner); tq(m, f, sa, g + sb, se, g + st, sd, sa, 0.01, se, 0.99);
    m.use(M.reveal); flat(m, f, sa, se, sd, 0, g + sb); side(m, f, sa, g + sb, g + st, sd, 0, 1); side(m, f, se, g + sb, g + st, sd, 0, -1);
    m.use(M.slotCeil); flat(m, f, sa, se, sd, 0, g + st, true);
    part(0, tb, EW, EY1);
    // top slot wrapping both corners
    const td = -0.8;
    m.use(M.course); rc.band(m, g - 0.5, g + ta); wc.band(m, cut, g + ta); rc.band(m, g + tb, g + EY1); wc.band(m, g + tb, g + EY1);
    m.use(M.reveal); all.sweep(m, [[0, g + ta], [td, g + ta]]);
    m.use(M.slotCeil); all.sweep(m, [[td, g + tb], [0, g + tb]]);
    m.use(inner); all.smooth(m, [[td, g + ta], [td, g + tb]], true);
    if (!c.lod) { m.use(M.band); all.sweep(m, [[0, g + EY1], [-0.4, g + EY1]]); }
    m.use(M.wall); all.band(m, g + H.deck - 0.1, g + EY1, -0.4, true);
  }
  if (c.lod < 2) { m.use(M.deck); m.cap([...rc.ringAt(-0.3), P(119.0, NW_V)], g + H.deck - 0.02); m.cap([...wc.ringAt(-0.3), hub], g + H.deck - 0.02); }
  drum(c, 120.0, 33.1, 2.15, 24.9, 0.9, 0.45);
  m.use(M.wall); m.prism(ring([[117.3, 30], [117.3, 33.8], [120, 33.8], [120, 30]]), g - 0.5, g + H.para, c.lod < 2);
}

/** Car-park slots along Upper Circular Road. */
function rear(c: C) {
  const m = c.m, g = c.g, f = F(122.9 - WEST_R, 0, 2.5, 0), len = f.len, y0 = 4.6, top = H.para;
  const bays = 14, bw = len / bays;
  if (c.lod === 2) { m.pane(f, 0, g + y0, len, g + top, 0, { room: 'plant', lit: 0.3, litShare: 0.5, kelvin: 4500, cell: [bw, 3.0], frame: [0.12, 0.6], frameColor: WALL_FAR }); return; }
  if (c.lod === 1) {
    m.pane(f, 0, g + y0, len, g + top, 0, { room: 'plant', lit: 0.3, litShare: 0.5, kelvin: 4500, cell: [bw, 3.0], frame: [0.12, 0.6], frameColor: WALL_FAR });
    m.use(M.band); m.box(f, 0, g + H.deck, -0.4, len, g + top, 0, 2);
    return;
  }
  m.use(M.wall); m.rect(f, 0, g + y0, len, g + 6.0);
  for (let k = 0; k < 6; k++) {
    const a = g + 6.0 + k * 2.8, b = a + 1.15;
    m.use(vary(M.wall, 80 + k)); m.rect(f, 0, b, len, k === 5 ? g + top : a + 2.8);
    flat(m, f, 0, len, -2, 0, a); m.use(M.soffit); flat(m, f, 0, len, -2, 0, b, true);
    m.use(M.carpark); m.rect(f, 0, a, len, b, -1.9);
    for (let i = 0; i <= bays; i++) {
      const s = Math.min(len - 1.2, i * bw);
      m.use(M.wall); m.box(f, s, a, -2, s + 1.2, b, 0, 13);
      if (i < bays && (i + k) % 2 === 0) { m.use(M.lampCool); flat(m, f, s + 3.5, s + 5, -1.5, -1.3, b - 0.03, true); }
    }
  }
  m.use(M.band); flat(m, f, 0, len, -0.4, 0, g + top); m.box(f, 0, g + H.deck, -0.4, len, g + top, 0, 2);
}

function deckStuff(c: C) {
  const m = c.m, y = c.g + H.deck, G = GRID;
  // raised plant enclosures behind the bays
  const blocks: [number, number, number, number, number][] = [[96, 8, 112, 24, 1.6], [70, 6, 84, 16, 2.6], [48, 6, 58, 14, 2.4]];
  for (const [u0, v0, u1, v1, h] of blocks) {
    if (c.lod === 2 && h < 2) continue;
    m.use(h > 2 ? M.sheet : M.wall2); m.box(G, u0, y, v0, u1, y + h, v1, 15);
    m.use(M.roof); flat(m, G, u0, u1, v0, v1, y + h);
    if (c.lod === 0 && h > 2) { m.use(M.louvre); m.rect(G, u0 + 2, y + 0.6, u1 - 2, y + h - 0.6, v1 + 0.03); }
  }
  // glazed screen and railing on the north-west roof, with a domed vent beside the drum
  const f = F(120.6, 26, 120.6, 7), yb = c.g + H.para, yt = yb + 2.2;
  m.use(M.wall2); m.box(f, 0, y, -5, f.len, yb + 0.5, 0, 13); m.box(f, 0, yb + 0.5, -5, f.len, yt, 0, 2 | 16);
  if (c.lod < 2) {
    m.use(tile('screen', { mat: 'spandrel', tint: '#4c5658', bounce: 0.4 }, 0));
    tq(m, f, 0, yb + 0.5, f.len, yt, 0, 0, 0.01, f.len, 0.99);
    for (const [s, a, b] of [[0, -5, 0], [f.len, 0, -5]]) { const q = frameOn(xz(f, s, a), xz(f, s, b)); tq(m, q, 0, yb + 0.5, 5, yt, 0, 0, 0.01, 5, 0.99); }
    m.use(M.frameLite);
    for (const h of [0.45, 0.9]) m.box(f, 0, yt + h, -0.1, f.len, yt + h + 0.08, 0, c.lod ? 1 : 1 | 16);
    for (let s = 0; s <= f.len + 0.1; s += c.lod ? 4.75 : 2.375) m.box(f, s - 0.05, yt, -0.1, s + 0.05, yt + 0.95, 0, 1 | 4);
    m.use(M.canopy); tube(m, at(f, -2.6, yb - 0.2, -1.5), at(f, -2.6, yb - 0.2, -4), 1.5, c.lod ? 8 : 12, 1.5, true);
  } else { m.use(M.darkGlass); m.box(f, 0, yb + 0.5, -5, f.len, yt, 0, 13); }
  // pool and garden
  m.use(M.lawn); flat(m, G, 46, 92, 20, 36, y + 0.05);
  m.use(M.pool); m.cap(fillet(ring([[56, 33], [68, 31], [70, 25], [58, 24]]), 2.5, c.lod ? 1 : 4, true), y + 0.12);
  m.use({ mat: 'paint', tint: '#4d6f5a', rough: 0.9 }); flat(m, G, 97, 111, 9, 23, y + 1.65);
  // pergola near the east corner
  m.use(M.timberDark);
  if (c.lod < 2) for (const [u, v] of [[20, 44], [30, 44], [20, 50], [30, 50]]) m.box(G, u - 0.15, y, v - 0.15, u + 0.15, y + 3, v + 0.15, 15);
  if (c.lod === 0) for (let u = 19.5; u < 31; u += 0.8) m.box(G, u, y + 3, 43.5, u + 0.12, y + 3.3, 50.5, 12 | 16 | 32);
  else if (c.lod === 1) m.box(G, 19.5, y + 3, 43.5, 30.5, y + 3.3, 50.5, BOX);
  if (c.lod < 2) {
    for (let i = 0; i < 9; i++) m.place(palmMod(m, c.lod ? 9 : i % 3), G, 50 + i * 4.5 + hash(i, 1) * 2, y, i % 2 ? 21.5 : 35 - Math.max(0, i - 4) * 1.2, { scale: [1, 0.8 + hash(i, 2) * 0.5, 1] });
  }
  if (c.lod === 0) {
    for (let i = 0; i < 14; i += 3) m.place(bushMod(m, i % 4), G, 48 + i * 3.2, y, 20.8, { scale: [2.8, 1.3, 1.3] });
    m.use(M.white); for (let i = 0; i < 6; i++) m.box(G, 72 + (i % 3) * 1.6, y, 24 + Math.floor(i / 3) * 4, 72.7 + (i % 3) * 1.6, y + 0.4, 26 + Math.floor(i / 3) * 4);
    // floodlights on the court
    for (const u of [97, 111]) { m.use(M.steel); tube(m, at(G, u, y + 1.6, 8.5), at(G, u, y + 8, 8.5), 0.08, 4); }
  }
}

export function podium(c: C) {
  const m = c.m, g = c.g;
  // solid core and deck
  const core = ring(c.lod === 2 ? CORE.filter((_, i) => ![1, 6, 7, 11, 12].includes(i)) : CORE);
  m.use(M.shade); m.prism(core, g + slab(0) + B0, g + H.deck - 0.02, false);
  m.use(M.deck); m.cap(ring([[0.3, 0.3], [0.3, 40], [5, 43.5], [17.5, 55.5], [37, 55.5], [40, 48], [60, 47.5], [62, 46.5], [116, 32], [119.5, 31], [122.5, 28.5], [122.5, 5], [118, 0.3]]), g + H.deck - 0.03);

  BAYS.forEach((_, i) => bay(c, i));
  westRun(c);
  run(c, [[4.6, 42.2], [5.2, 44.2], [17.2, 56.1], [37.0, 56.1], [39.6, 53.6], [40.0, 49.5]], 20);
  liftTower(c);

  // South Bridge Road end
  const se = F(0.2, 2.5, 0.3, 37.5);
  endWall(c, se, 4.2, H.para, [
    [[8, 7.5, 17, 9.2], [21, 7.5, 30, 9.2]],
    [[8, 11.8, 17, 13.5], [21, 11.8, 30, 13.5]],
    [[8, 16.1, 30, 18.2]],
  ], 40);
  m.use(M.wall); m.prism(ring([[0.3, 37.5], [0.4, 40.5], [5, 42], [5, 37.5]]), g - 0.5, g + 24);
  drum(c, 2.6, 2.8, 2.8, 24.5, -1, -1);

  nwEnd(c);
  rear(c);
  deckStuff(c);

  // tenant lettering on the lowest band
  const signOn = (f: HeroFrame, name: string, s: number, w: number, h: number, y: number) => { m.use(tile(name, {}, 0.6)); m.rect(f, s, y, s + w, y + h, 0.04); };
  if (c.lod < 2) {
    const on = (i: number, name: string, s: number, w: number, h: number) => { const [u0, u1, v] = BAYS[i]; signOn(F(u0, v, u1, v), name, s, w, h, g + slab(0) + (1.2 - h) / 2); };
    on(2, 'jumbo', 1.5, 4.6, 1.45);
    const txt = (i: number, text: string, color: string, font: 'serif' | 'condensed') => { const [u0, u1, v] = BAYS[i]; m.sign(F(u0, v, u1, v), 1.2, g + slab(0) + 0.15, 6.0, g + slab(0) + 0.95, 0.08, { text, color, weight: 800, glow: 0.6, font }); };
    txt(1, 'Riverwalk Tandoor', '#3a2c24', 'serif');
    txt(6, 'HOUSE OF SEAFOOD', '#2c4468', 'condensed');
    signOn(F(20, 56.1, 34, 56.1), 'rwsign', 2, 8.4, 1.05, g + slab(0));
  }
}
