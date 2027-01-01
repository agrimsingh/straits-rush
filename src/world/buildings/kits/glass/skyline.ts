// Structures standing on flat roofs, so towers that keep their mapped outline still end in distinct silhouettes.
import { Rng, centroid, clamp, mixHex, obbPoint, orient, pointInPoly, safeInset, shadeHex } from '../../core/geom';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_TOP, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Vec2, Vec3 } from '../../core/types';
import { GREEN, SHELL, V, fwalls, shrub } from './common';
import type { T } from './common';
import { band, showFaces } from './form';
import { cladCol, cladSurf } from './massing';
import { boxPr, post, rail, strut } from './relief';

const POST = F_ALL & ~F_TOP & ~F_BOTTOM;

/** Whether this part's flat roof carries a structure. */
export function hasCrown(t: T) {
  const { part, ctx } = t;
  return !!t.ch?.crown && t.hero && !part.holes.length && part.area > 200 && part.obb.hv > 5 && part.top > Math.min(ctx.b.h * 0.8, ctx.b.h - 12) && ctx.b.parts.length <= 8 && (t.p.top === 'auto' || t.p.top === 'plant');
}

const frames = (poly: Vec2[], y: number) => poly.map((q, i) => frameBetween(q, poly[(i + 1) % poly.length], y)).filter((f) => f.len > 0.3);

/** Largest axis-aligned box of the given half sizes, shifted along the long axis, that fits the roof. */
function fit(t: T, poly: Vec2[], hu: number, hv: number, shift = 0) {
  const o = t.part.obb;
  for (const [k, sh] of [[1, shift], [1, 0], [0.8, shift], [0.8, 0], [0.6, 0], [0.45, 0]]) {
    const a = Math.min(hu, o.hu * 0.85) * k, b = Math.min(hv, o.hv * 0.85) * k, c = obbPoint(o, (o.hu - a) * sh, 0);
    const P = (u: number, v: number): Vec2 => [c[0] + o.u[0] * u + o.v[0] * v, c[1] + o.u[1] * u + o.v[1] * v];
    const ring = orient([P(-a, -b), P(a, -b), P(a, b), P(-a, b)]);
    if (ring.every((q) => pointInPoly(q[0], q[1], poly))) return { ring, c, a, b, P };
  }
  return null;
}

function clad(t: T, k = 1, glow = 0) {
  const s = cladSurf(t, k);
  t.g.surf(glow && t.glow ? { ...s, glow } : s);
}
function plantBox(t: T, ring: Vec2[], y0: number, y1: number, col: Hex = '#6e7378') {
  const { g, lod } = t;
  g.surf({ mat: 'louvre', color: col, ao: 0.9 }); g.walls(ring, y0, y1, 0, 0.75, 1);
  g.surf('membrane', '#7c7c78'); g.cap(ring, y1);
  if (lod > 1) return;
  clad(t, 0.95); band(t, ring, y1 - 0.5, y1, 0.2);
  if (lod) return;
  g.surf('paint', shadeHex(col, 1.2));
  for (const f of frames(ring, y0)) {
    const n = Math.max(1, Math.round(f.len / 3));
    for (let i = 0; i < n; i++) post(g, f, 0, y1 - y0 - 0.5, boxPr((i * f.len) / n, (i * f.len) / n + 0.18, 0.15));
    if (t.high) for (let h = 0.6; h < y1 - y0 - 0.8; h += 0.6) rail(g, f, 0, f.len, [[h, 0], [h + 0.05, 0.12], [h + 0.3, 0]]);
  }
}
function mast(t: T, c: Vec2, y: number, h: number) {
  const { g, lod } = t;
  g.surf('paint', '#b8bcc0'); g.cyl(c[0], y, c[1], lod ? 0.6 : 0.35, h, lod ? 4 : 8, 0.12, false);
  if (!lod) for (let i = 1; i < 4; i++) { g.surf('paint', i % 2 ? '#96604f' : '#c0c0bc'); g.cyl(c[0], y + (h * i) / 4.5, c[1], 0.42 - i * 0.06, 0.8, 8, 0.4 - i * 0.06, false); }
  if (t.ctx.b.h > 80) { g.surf({ mat: 'paint', color: '#c02a18', glow: 3 }); g.block(c[0], y + h, c[1], lod ? 0.9 : 0.5, lod ? 0.9 : 0.5, lod ? 0.9 : 0.5); }
}
/** Uprights spread round a ring. */
function uprights(t: T, ring: Vec2[], y: number, h: number, step: number, w: number) {
  for (const f of frames(ring, y)) {
    const n = Math.max(1, Math.round(f.len / step));
    for (let i = 0; i < n; i++) { const s = (i * f.len) / n; t.g.box(f, s, 0, -w, s + w, h, 0, t.lod ? F_FRONT : POST, 1); }
  }
}
/** Wall-mounted maintenance crane. */
function crane(t: T, c: Vec2, dir: Vec2, y: number, reach: number) {
  const g = t.g, e: Vec3 = [c[0] + dir[0] * reach, y + 4.5, c[1] + dir[1] * reach];
  g.surf('paint', '#c4c6c4');
  g.block(c[0], y, c[1], 2.4, 1.6, 1.8, dir[0], dir[1]);
  g.cyl(c[0], y + 1.6, c[1], 0.4, 2.4, 6);
  g.beam([c[0] - dir[0] * 1.5, y + 4, c[1] - dir[1] * 1.5], e, 0.25, 4);
}

/** Draw the roof structure. Returns the outlines it occupies. */
export function roofCrown(t: T, poly: Vec2[], y: number): Vec2[][] {
  const { g, p, lod, part } = t, o = part.obb, kind = t.ch!.crown!, r = new Rng(t.seed + 606), side = r.chance(0.5) ? 1 : -1;
  const H = clamp(t.ctx.b.h * 0.09, 5, 13) * r.range(0.85, 1.15), used: Vec2[][] = [];
  // broad and close to the edge, so it reads from the street
  const box = fit(t, poly, o.hu * 0.68, o.hv * 0.72, side * 0.7);
  if (!box) return used;
  const { ring, a, b, P } = box;
  used.push(ring);
  const show = showFaces(t, 2).filter((e) => e.ctx.abut < part.top - 2 && !e.curved);

  switch (kind) {
    case 'plant': {
      plantBox(t, ring, y, y + H * 0.7);
      const up = orient([P(-a * 0.5, -b * 0.5), P(a * 0.3, -b * 0.5), P(a * 0.3, b * 0.4), P(-a * 0.5, b * 0.4)]);
      clad(t); g.prism(up, y + H * 0.7, y + H * 1.15);
      if (lod < 2) {
        // cooling towers and a maintenance crane
        g.surf('metal', '#8a8e90');
        for (const v of [-0.4, 0.4]) { const q = P(a * 0.65, b * v), rad = Math.min(2, b * 0.3); g.cyl(q[0], y + H * 0.7, q[1], rad, 2.2, lod ? 5 : 10, rad * 0.85); }
        if (!lod) crane(t, P(-a * 0.75, 0), [-o.u[0], -o.u[1]], y + H * 0.7, 6);
      }
      break;
    }
    case 'steps': {
      plantBox(t, ring, y, y + H * 0.55, mixHex('#6e7378', cladCol(t), 0.4));
      const up = orient([P(-a, -b), P(0, -b), P(0, b * 0.6), P(-a, b * 0.6)]);
      clad(t, 1.05, 0.15); g.prism(up, y + H * 0.55, y + H * 1.2);
      if (lod < 2) { g.surf('louvre', shadeHex(cladCol(t), 0.6)); for (const f of frames(up, y + H * 0.55)) if (f.len > 4) g.rect(f, 1, 0.8, f.len - 1, H * 0.65 - 1, 0.05); }
      break;
    }
    case 'sail': {
      // a raked fin wall rising from one end of the roof
      plantBox(t, orient([P(-a * 0.2, -b * 0.7), P(a, -b * 0.7), P(a, b * 0.7), P(-a * 0.2, b * 0.7)]), y, y + H * 0.6);
      const slab = (A: Vec2, B: Vec2, ha: number, hb: number, th: number) => {
        const q = frameBetween(A, B, y), back = frameBetween(B, A, y);
        g.extrude(q, [[0, 0], [q.len, 0], [q.len, hb], [0, ha]], -th, 0); g.shape(back, [[0, 0], [q.len, 0], [q.len, ha], [0, hb]], th);
        return q;
      };
      clad(t, 1.05, 0.2);
      const f = slab(P(-a, -b), P(-a, b), H * 0.6, H * 1.7, 1.2), L = f.len;
      slab(P(-a, b), P(a * 0.4, b), H * 1.7, H * 0.5, 1);
      if (!lod) { clad(t, 0.8); for (let s = 1.5; s < L - 0.5; s += 1.5) post(g, f, 0, H * (0.6 + (1.1 * s) / L), boxPr(s, s + 0.15, 0.2)); }
      break;
    }
    case 'gantry': {
      // open steel portal over the plant room
      plantBox(t, orient([P(-a * 0.7, -b * 0.7), P(a * 0.7, -b * 0.7), P(a * 0.7, b * 0.7), P(-a * 0.7, b * 0.7)]), y, y + H * 0.6);
      clad(t, 1, 0.25);
      const w = lod ? 1 : 0.6;
      uprights(t, ring, y, H * 1.3, lod ? 12 : 7, w);
      band(t, ring, y + H * 1.3 - w, y + H * 1.3, 0.05);
      if (lod < 2) g.sweep(ring, y + H * 1.3, [[-w, 0], [-w, -w]]);
      if (!lod) {
        for (let u = -a + 3; u < a - 1; u += 3) g.beam(V(P(u, -b), y + H * 1.3 - 0.3), V(P(u, b), y + H * 1.3 - 0.3), 0.15, 4);
        for (const f of frames(ring, y)) if (f.len > 8) strut(g, f, 0.3, 0, Math.min(7, f.len), H * 1.3 - w, 0.12, -0.2, 0.2);
      }
      break;
    }
    case 'comb': {
      // fins continuing past the parapet on the show faces
      plantBox(t, ring, y, y + H * 0.6);
      clad(t, 1.05, 0.2);
      for (const e of show) {
        const f: Frame = { x: e.a[0], y, z: e.a[1], tx: e.t[0], tz: e.t[1], nx: e.n[0], nz: e.n[1], len: e.len };
        const n = clamp(Math.round(e.len / (lod ? 5 : 2.4)), 3, 30), w = lod ? 0.6 : 0.22;
        for (let i = 0; i <= n; i++) {
          const u = i / n, s = clamp(u * e.len, w, e.len - w), h = H * (0.5 + 0.9 * (side > 0 ? u : 1 - u));
          g.box(f, s - w, -0.5, -1.4, s + w, h, 0.25, lod ? F_FRONT : SHELL | F_TOP | F_BACK, 0.9);
        }
      }
      break;
    }
    case 'lantern': {
      // glazed penthouse under an oversailing plate
      const slot = lod > 1 ? t.main : t.spec({ pattern: 'mullion', mat: 'metal', win: [0.98, 0.9], bay: 3, split: [2, 1], group: 1, lit: 0.7, warm: 0.7, emit: 0.8, frit: 0, strips: 0, structure: 0, glowMode: 'none', blinds: 0.1, glassSpandrel: false, rooms: 'restaurant' });
      fwalls(t, slot, ring, y, y + H * 0.8, 3, 0.9, 0.8);
      const plate = orient([P(-a - 1.2, -b - 1.2), P(a + 1.2, -b - 1.2), P(a + 1.2, b + 1.2), P(-a - 1.2, b + 1.2)]);
      clad(t, 1, 0.3); g.prism(plate, y + H * 0.8, y + H * 0.8 + 0.8, [], true);
      if (!lod) { g.surf('paint', '#3a3c40'); uprights(t, ring, y, H * 0.8, 3, 0.2); }
      break;
    }
    case 'garden': {
      const pav = orient([P(-a, -b), P(-a * 0.1, -b), P(-a * 0.1, b), P(-a, b)]);
      fwalls(t, t.main, pav, y, y + 5, p.bay, 0.8, 0.8);
      g.surf({ mat: 'timber', color: '#7a5c44', glow: 0.2 }); g.prism(pav, y + 5, y + 5.6, [], true);
      const bed = orient([P(a * 0.1, -b), P(a, -b), P(a, b), P(a * 0.1, b)]);
      g.surf('grass', '#4e6634'); g.prism(bed, y, y + 0.6);
      const n = clamp(Math.round((a * b) / 30), 2, 5);
      for (let i = 0; i < n; i++) {
        const q = P(a * r.range(0.3, 0.85), b * r.range(-0.7, 0.7)), s = r.range(2.2, 3);
        if (lod) { g.surf('foliage', GREEN[i % 4], 0.9); g.block(q[0], y + 1, q[1], s * 1.6, s * 1.8, s * 1.6); } else shrub(t, q[0], y + 0.5, q[1], s, 1.7);
      }
      break;
    }
    case 'mast': {
      plantBox(t, ring, y, y + H * 0.6);
      const q = centroid(ring), rad = Math.min(a, b) * 0.6;
      clad(t, 1, 0.2); g.cyl(q[0], y + H * 0.6, q[1], rad, H * 0.5, lod ? 6 : 12, rad * 0.6);
      mast(t, q, y + H * 1.1, H * 1.6);
      break;
    }
    default: { const never: never = kind; void never; }
  }
  // a raised screen or upstand along part of the parapet breaks the straight roofline
  if (lod < 2 && show[0] && kind !== 'comb' && kind !== 'garden') {
    const e = show[0], f = frameBetween(e.a, e.b, y), w = e.len * r.range(0.35, 0.6), s = side > 0 ? 0 : e.len - w, h = clamp(H * 0.5, 2.6, 5);
    clad(t, 0.95);
    g.box(f, s, 0, -0.6, s + w, h, 0.15, lod ? F_FRONT : SHELL | F_TOP | F_BACK, 0.9);
    if (!lod) { g.surf('louvre', shadeHex(cladCol(t), 0.6)); g.rect(f, s + 0.8, 1.4, s + w - 0.8, h - 0.5, 0.17); }
  }
  if (t.high && kind !== 'garden') {
    const inner = safeInset(poly, 0.8);
    g.surf('metal', '#9a9ea0');
    for (const f of frames(inner, y)) if (f.len > 6) { rail(g, f, 0, f.len, boxPr(1.9, 1.96, 0.06)); for (let s = 0; s < f.len; s += 3) g.box(f, s, 0, 0, s + 0.06, 1.9, 0.06, SHELL); }
    if (kind !== 'lantern' && kind !== 'gantry') {
      // exhaust stacks and aerials on the plant roof
      const top = y + H * (kind === 'plant' ? 0.7 : kind === 'steps' ? 0.55 : 0.6);
      for (let i = 0; i < 3; i++) {
        const q = P(a * (0.45 + i * 0.18), b * (kind === 'plant' ? 0.8 : -0.5)), h = r.range(1.5, 3.5);
        g.surf('metal', '#7e8284'); g.cyl(q[0], top, q[1], 0.3, h, 8); g.cyl(q[0], top + h + 0.2, q[1], 0.45, 0.2, 8, 0.05);
      }
      g.surf('paint', '#b4b6b4');
      for (const v of [-0.8, 0.8]) { const q = P(-a * 0.9, b * v); g.cyl(q[0], y, q[1], 0.08, H * 1.5, 4, 0.05, false); g.block(q[0], y + H * 1.3, q[1], 0.3, 1.2, 0.15, o.u[0], o.u[1]); }
    }
  }
  return used;
}
