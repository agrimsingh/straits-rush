// Rooflines: parapet decks, open frames, lanterns and sculpted tops.
import { roofMaterial } from '../../core/facade';
import { Rng, area, clamp, orient, centroid, clipRing, mixHex, obbCorners, obbPoint, pointInPoly, safeInset, shadeHex, triangulate } from '../../core/geom';
import { roofCap } from '../../core/shapes';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_TOP, at, frameBetween } from '../../core/sink';
import type { OBB, Roofline, Vec2, Vec3 } from '../../core/types';
import { SHELL, V, coarse, fwalls, glowSurf, innerPoint, left, scaleRing, shrub } from './common';
import type { T } from './common';
import { LOOK, defaultRoofH } from './styles';

import { band, shaderLit, showSide, solidSurf } from './form';
import { boxPr, post, rail } from './relief';
import { climbers } from './massing';
import { hasCrown, roofCrown } from './skyline';
import { veilCrown } from './observed';
import { trackCrown } from './trackside';

export const fill = (t: T) => t.part.area / Math.max(1, 4 * t.part.obb.hu * t.part.obb.hv);

/** Roofline and height actually built on this part. */
export function crownOf(t: Pick<T, 'part' | 'p' | 'ctx'>, covered: number): { kind: Roofline; rh: number } {
  const { part, p, ctx } = t, b = ctx.b, body = part.top - part.base - (part.onGround ? b.p.gf : 0);
  let kind = p.roofline;
  if (kind === 'flat' || kind === 'parapet' || kind === 'pediment') return { kind: kind === 'flat' ? 'flat' : 'parapet', rh: 0 };
  const given = b.override?.parts?.[part.id]?.roofH ?? b.override?.roofH;
  let rh = p.roofH || defaultRoofH(kind, b.h);
  // Mapped mansards on towers carry no height; use the kit's own when it chose a pyramid.
  if (given === undefined && part.src.roofH === undefined && kind === 'mansard' && b.p.roofline === 'pyramidal') { kind = 'pyramidal'; rh = b.p.roofH || rh; }
  // Complex mapped massing already describes its own top.
  const mapped = part.src.roofShape && part.src.roofH;
  if (!mapped && (b.parts.length > 8 || b.parts.some((q) => q.id !== part.id && q.base >= part.top - 1 && q.top > part.top + 0.3 && pointInPoly(q.obb.c[0], q.obb.c[1], part.poly)))) return { kind: 'parapet', rh: 0 };
  if ((mapped ? covered > 0.6 || part.area < 20 : covered > 0.3) || (!mapped && part.area < 120) || (!mapped && part.obb.hv < 5) || body < 12) return { kind: 'parapet', rh: 0 };
  if (part.holes.length) return { kind: 'parapet', rh: 0 };
  return { kind, rh: Math.min(rh, body * 0.4, Math.max(mapped ? 12 : 6, part.obb.hv * 2.4)) };
}

const deckSurf = (t: T) => t.g.surf(t.p.roofMat === 'green' ? 'grass' : roofMaterial(t.p.roofMat), t.p.roof);
const pitchMat = (t: T) => (t.p.roofMat === 'membrane' || t.p.roofMat === 'gravel' ? 'metal' : roofMaterial(t.p.roofMat));

function hand(t: T, poly: Vec2[], y: number, parapet: number, blocked: Vec2[][] = t.part.covered, kind?: T['p']['top']) {
  if (t.p.top === 'none' || t.lod > 1) return;
  const k = kind;
  t.ctx.addRoof({ poly, holes: poly === t.part.poly ? t.part.holes : [], y, parapet, part: t.part, blocked, ...(k ? { kind: k } : {}) });
}

/** Parapet between y and y+h following the part's edges, skipping edges buried in neighbours. */
function rim(t: T, poly: Vec2[], y: number, h: number, th = 0.35) {
  const { g, part, p } = t;
  glowSurf(t, t.cladding, p.trim, 1.2);
  if (t.lod === 1) { g.walls(poly, y, y + h); g.sweep(poly, y, [[-0.05, h], [-0.05, 0]]); }
  else g.sweep(poly, y, [[0, -0.3], [0.12, -0.2], [0.12, h - 0.08], [0.04, h], [-th, h], [-th, 0]]);
  if (poly === part.poly) for (const hh of part.holes) g.sweep(hh, y, t.lod ? [[0, 0], [0, h]] : [[0, 0], [0, h], [-th, h], [-th, 0]]);
}

export function deck(t: T, y: number, parapet: number, poly = t.part.poly, dress = true) {
  const holes = poly === t.part.poly ? t.part.holes : [];
  deckSurf(t); t.g.cap(poly, y, holes);
  if (parapet > 0) rim(t, poly, y, parapet);
  if (dress) hand(t, poly, y, parapet);
}

function beacon(t: T, x: number, y: number, z: number) {
  if (t.ctx.b.h < 90 || t.lod > 1) return;
  t.g.surf({ mat: 'paint', color: '#c02a18', glow: 3 }); const s = t.lod ? 0.4 : 0.25; t.g.block(x, y, z, s * 2, s * 2, s * 2);
}

/** Largest box-shaped inner core that fits inside the ring. */
function coreBox(t: T, poly: Vec2[], k: number): Vec2[] {
  const o = t.part.obb, c = innerPoint(t.part, poly);
  for (let s = k; s > 0.15; s *= 0.8) {
    const r = obbCorners({ ...o, c: pointInPoly(o.c[0], o.c[1], poly) ? o.c : c, hu: o.hu * s, hv: o.hv * s });
    if (r.every((q) => pointInPoly(q[0], q[1], poly))) return r;
  }
  return scaleRing(poly, c, 0.4);
}

function ringFrames(poly: Vec2[], y: number) { return poly.map((q, i) => frameBetween(q, poly[(i + 1) % poly.length], y)).filter((f) => f.len > 0.05); }
function perimeter(poly: Vec2[]) { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; }
/** Lines glowing along the top of a ring. */
function outline(t: T, poly: Vec2[], y: number, w = 0.4, I = 1.6) {
  if (!t.glow || (t.lod === 1 && poly.length > 24)) return;
  const k = [1, 1.3, 2.2][t.lod], o = 0.15 + t.lod * 0.4;
  t.g.light(t.p.glow, I * 0.8); t.g.sweep(poly, y, [[o, -w * k], [o, 0]]);
}
/** Glowing strip along an arbitrary sloped edge. */
function strip(t: T, a: Vec3, b: Vec3, n: Vec2, w = 0.55) {
  w *= 1 + t.lod * 0.6;
  const o = (q: Vec3, dy: number): Vec3 => [q[0] + n[0] * (0.1 + t.lod * 0.5), q[1] + dy, q[2] + n[1] * (0.1 + t.lod * 0.5)];
  t.g.quad(o(a, -w), o(b, -w), o(b, 0.05), o(a, 0.05));
}

// ---------- crown variants ----------
const POST = F_ALL & ~F_TOP & ~F_BOTTOM;
const lightTrim = (t: T) => (t.cladding === 'metal' ? mixHex(t.p.frame, t.p.trim, 0.5) : t.p.trim);
const metalOr = (t: T) => (t.cladding === 'metal' ? 'paint' : t.cladding);

/** Horizontal or vertical members spread evenly round a ring, whatever its edge lengths. */
function members(t: T, poly: Vec2[], y: number, h0: number, h1: number, step: number, w: number, d: number, off = 0, faces = SHELL) {
  let acc = 0;
  for (const f of ringFrames(poly, y)) {
    for (; acc < f.len; acc += step) t.g.box(f, acc - w / 2, h0, off - d, acc + w / 2, h1, off, faces, 1);
    acc -= f.len;
  }
}

/** Solid crown block: a clad lower storey under a set-back louvred plant room. */
function frameCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p, lod } = t, o = t.part.obb, c = innerPoint(t.part, poly), col = lightTrim(t);
  const garden = t.style === 'sky-garden', h1 = rh * (garden ? 0.4 : 0.6), up = scaleRing(poly, c, 0.86), h2 = rh * (garden ? 0.62 : 1);
  if (garden) fwalls(t, t.main, poly, y, y + h1); else { g.surf({ mat: 'paint', color: t.glow ? mixHex(shadeHex(p.glass, 0.85), p.glow, 0.35) : mixHex(p.glass, col, 0.35), glow: t.glow ? 0.6 : 0 }); g.walls(poly, y, y + h1); }
  deckSurf(t); g.cap(poly, y + h1);
  solidSurf(t, col, metalOr(t), 0.8); band(t, poly, y + h1 - 1, y + h1, 0.3);
  g.surf({ mat: lod > 1 ? 'paint' : 'louvre', color: t.glow ? mixHex('#70767c', p.glow, 0.4) : mixHex('#70767c', col, 0.4), glow: t.glow ? 0.5 : 0 }); g.walls(up, y + h1, y + h2, 0, 0.8, 1);
  deckSurf(t); g.cap(up, y + h2);
  solidSurf(t, col, metalOr(t), 0.8);
  if (lod < 2) {
    const per = perimeter(poly);
    if (!garden) members(t, poly, y, 0, h1 - 1, lod ? Math.max(4.5, per / 30) : Math.max(3, per / clamp((left(t) + 400) / 6, 40, 120)), lod ? 1 : 0.6, 0.3, 0.3, lod ? F_FRONT : SHELL);
    band(t, up, y + h2 - 0.8, y + h2, 0.25);
  }
  outline(t, poly, y + h1, 0.4);
  if (garden) {
    // wind scoop in the accent colour
    const rr = clamp(o.hv * 0.16, 2.5, 5), yb = y + h2, hs = rh - h2, n = lod > 1 ? 6 : 12;
    g.surf('paint', '#9aa0a4'); g.cyl(c[0], yb, c[1], rr, hs * 0.45, n, rr * 1.05, false);
    g.surf({ mat: 'paint', color: p.accent, glow: t.glow ? 0.6 : 0 }); g.cyl(c[0], yb + hs * 0.45, c[1], rr * 1.05, hs * 0.6, n, rr * 1.7, lod > 1);
    if (lod < 2) { g.surf('metal', '#3a3c3e', 0.6); g.cyl(c[0], yb + hs, c[1], rr * 1.65, 0.01, n); }
  } else if (lod < 2) { hand(t, safeInset(up, 0.5), y + h2, 0, []); beacon(t, c[0], y + h2, c[1]); }
}

/** Heavy portal frame around a glazed core that carries a red emblem. */
function portalCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, lod } = t, o = t.part.obb, c = fill(t) > 0.75 ? o.c : innerPoint(t.part, poly);
  if (lod < 2) deck(t, y, 1.1, poly, false); else { deckSurf(t); g.cap(poly, y); }
  const ring = scaleRing(poly, c, 0.8), H = rh * 0.85;
  g.surf('paint', '#8c9298'); g.sweep(ring, y + H, [[0, -1.8], [0, 0]]);
  if (lod < 2) g.sweep(ring, y + H, [[-1.4, 0], [-1.4, -1.8]]);
  members(t, ring, y, 0, H - 1.8, Math.max(9, perimeter(ring) / 12), 1.8, 1.4, 0, lod > 1 ? F_FRONT : POST);
  const room = scaleRing(poly, c, 0.62);
  fwalls(t, t.main, room, y, y + rh * 0.45); g.surf('grass', '#56703a'); g.cap(room, y + rh * 0.45);
  // core on the side facing the waterfront
  const a = (showSide(c) * Math.PI) / 180, n: Vec2 = [Math.sin(a), -Math.cos(a)], r: Vec2 = [n[1], -n[0]], reach = o.hv * 0.55;
  const P = (u: number, v: number): Vec2 => [c[0] + r[0] * u + n[0] * v, c[1] + r[1] * u + n[1] * v], top = y + rh * 1.25;
  g.surf('paint', '#6f8c8a'); g.prism(orient([P(-6, reach), P(6, reach), P(6, reach - 8), P(-6, reach - 8)]), y, top);
  const f = frameBetween(P(-6, reach), P(6, reach), top - 11), k = (u: number, v: number): Vec2 => [1.5 + u + v * 0.25, v];
  g.surf({ mat: 'paint', color: '#e0201a', glow: 2.4 });
  g.shape(f, [k(0, 9), k(2.6, 9), k(2.6, 3), k(3.4, 2.4), k(6.5, 2.4), k(6.5, 0), k(2, 0), k(0, 2)], 0.3);
  g.shape(f, [k(4.6, 9), k(7.2, 9), k(7.2, 4.6), k(6, 3.4), k(4.6, 3.4)], 0.3);
}

/** Open top storey: columns under a deep roof slab, a recessed room inside. */
function colonnadeCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p, lod } = t, o = t.part.obb, own = t.form.crown === 'colonnade', col = own && t.form.capCol ? t.form.capCol : lum8(p.wall) < 80 ? shadeHex(mixHex(p.wall, p.trim, 0.5), 1.2) : p.trim;
  const slab = clamp(rh * (own ? 0.18 : 0.14), 1, own ? 2.8 : 1.8), back = clamp(o.hv * 0.3, 3, 8), inner = safeInset(poly, back), H = rh - slab;
  deckSurf(t); g.cap(poly, y);
  solidSurf(t, col, metalOr(t));
  if (!lod) g.sweep(poly, y, [[0, 0], [0.1, 0], [0.1, 1.1], [-0.4, 1.1], [-0.4, 0]]);
  g.prism(poly, y + H, y + rh, [], true);
  if (lod < 2) { deckSurf(t); g.cap(safeInset(poly, 0.8), y + rh + 0.03); hand(t, poly, y + rh + 0.03, 0, []); }
  const mat = t.cladding;
  if (own) { g.surf({ mat: 'paint', color: '#23262a', glow: 0.5 }); g.walls(inner, y, y + H); if (t.glow) { g.surf({ mat: 'paint', color: '#4a4e56', glow: 0.9 }); g.sweep(inner, y + H * 0.55, [[0.2, -1.2], [0.2, 1.2]]); } }
  else fwalls(t, lod > 1 ? t.main : t.spec({ lit: 0.85, warm: 0.6, emit: 0.9, frit: 0, glassSpandrel: false, pattern: 'mullion', mat: mat === 'metal' ? 'metal' : mat, win: [0.98, 0.9], glowMode: 'none', blinds: 0.1 }), inner, y, y + H, 4.5, 0.8, 0.7);
  if (t.glow) { g.light(p.glow, 1.4); g.sweep(poly, y + H + 0.2, [[0.3 + lod * 0.3, -0.3 - lod * 0.15], [0.3 + lod * 0.3, 0.1]]); }
  solidSurf(t, col, metalOr(t), own ? 0.35 : 0);
  const per = perimeter(poly), step = own ? Math.max(8, per / 22) : lod > 1 ? Math.max(10, per / 20) : lod ? 7 : 6, w = own ? [1.5, 1.7, 2.2][lod] : [0.9, 1.3, 1.8][lod];
  members(t, poly, y, own ? 0 : 1.1, H, step, w, own ? 1.5 : 0.8, -0.4, lod > 1 ? F_FRONT : own || !lod ? POST : F_FRONT);
  outline(t, poly, y + rh, 0.4);
}
const lum8 = (c: string) => { const v = parseInt(c.slice(1), 16); return (((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255)) / 3; };

/** Louvre screen continuing the facade rhythm. */
function screenCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p, lod } = t, per = perimeter(poly), col = lightTrim(t);
  deckSurf(t); g.cap(poly, y);
  const inner = safeInset(poly, 0.6);
  g.surf({ mat: t.glow ? 'paint' : 'louvre', color: t.glow ? mixHex(shadeHex(p.glass, 0.8), p.glow, 0.3) : shadeHex(p.glass, 0.75), glow: t.glow ? 0.7 : 0, ao: 0.9 });
  g.walls(poly, y, y + rh - 0.6);
  g.surf({ mat: 'louvre', color: '#6c7073', ao: 0.8 }); for (let i = 0; i < inner.length; i++) { const f = frameBetween(inner[(i + 1) % inner.length], inner[i], y); g.rect(f, 0, 0, f.len, rh); }
  glowSurf(t, metalOr(t), col, 0.8);
  g.loft(poly, y + rh, inner, y + rh);
  g.sweep(poly, y + rh, lod ? [[0, -0.6], [0, 0]] : [[0.35, -0.8], [0.35, 0], [0, 0]]);
  g.sweep(poly, y + 0.8, lod ? [[0.1, -0.8], [0.1, 0]] : [[0.35, -0.8], [0.35, 0], [0, 0]]);
  if (t.seed % 2 || t.style === 'sunshade') {
    const step = lod ? 2.4 : Math.max(0.7, (rh / 24));
    for (let h = 0.8 + step; h < rh - 1; h += step) g.sweep(poly, y + h, lod ? [[0.2, -0.7], [0.2, 0]] : [[0.3, -0.3], [0.3, 0], [0, 0.1]]);
  } else members(t, poly, y, 0.8, rh - 0.8, lod ? Math.max(4, per / 36) : Math.max(1.5, per / clamp((left(t) + 600) / 6, 60, 240)), lod ? 1.2 : 0.3, 0.35, 0.35, lod ? F_FRONT : SHELL);
  outline(t, poly, y + rh + 0.02, 0.4);
  const core = coreBox(t, poly, 0.6);
  g.surf('louvre', '#70757a'); g.walls(core, y, y + rh * 0.8);
  g.surf('membrane', p.roof); g.cap(core, y + rh * 0.8);
  const q = centroid(core); beacon(t, q[0], y + rh * 0.8, q[1]);
}

function hoodCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p, lod } = t, o = t.part.obb;
  const c = innerPoint(t.part, poly), top = scaleRing(poly, c, 1 - Math.min(0.3, rh / (o.hv * 2)));
  const y1 = y + rh * 0.25;
  g.surf(t.cladding, p.wall); g.walls(poly, y, y1);
  glowSurf(t, 'metal', p.trim, 1.2); g.sweep(poly, y1 - 0.6, [[0.5, 0], [0.5, 0.7], [0, 0.7]]);
  glowSurf(t, 'metal', mixHex(p.wall, '#8a8680', 0.3), 1);
  g.loft(poly, y1, top, y + rh);
  deckSurf(t); g.cap(top, y + rh);
  if (!lod && poly.length <= 16) {
    glowSurf(t, 'metal', p.trim, 1.6);
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length, L = Math.hypot(poly[j][0] - poly[i][0], poly[j][1] - poly[i][1]), k = Math.max(1, Math.round(L / 6));
      for (let m = 0; m < k; m++) {
        const u = m / k, A = (r: Vec2[]): Vec2 => [r[i][0] + (r[j][0] - r[i][0]) * u, r[i][1] + (r[j][1] - r[i][1]) * u];
        g.beam(V(A(poly), y1), V(A(top), y + rh), 0.22, 3);
      }
    }
  }
  outline(t, top, y + rh);
  hand(t, safeInset(top, 0.5), y + rh, 0, []);
}

function lanternCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p, lod } = t, inner = scaleRing(poly, innerPoint(t.part, poly), 0.94);
  g.surf(t.cladding, p.trim); g.walls(poly, y, y + 1.2); g.cap(poly, y + 1.2);
  g.surf({ mat: t.glow ? 'paint' : 'glass', color: t.glow ? mixHex(p.glass, p.glow, 0.35) : mixHex(p.glass, '#a0a8ae', 0.2), glow: t.glow ? 0.85 : 0, rough: -0.6 });
  g.walls(inner, y + 1.2, y + rh);
  g.surf('paint', shadeHex(p.trim, 0.8));
  const per = perimeter(inner);
  members(t, inner, y + 1.2, 0, rh - 1.2, lod ? 4.5 : Math.max(1.5, per / 200), lod ? 0.7 : 0.15, 0.3, 0.3, lod ? F_FRONT : SHELL);
  g.sweep(inner, y + rh, lod ? [[0.4, -0.8], [0.4, 0.3]] : [[0, -0.8], [0.5, -0.8], [0.5, 0.3], [0, 0.3]]);
  outline(t, scaleRing(inner, innerPoint(t.part, inner), 1.03), y + rh + 0.3, 0.5);
  deckSurf(t); g.cap(inner, y + rh);
  hand(t, safeInset(inner, 0.5), y + rh, 0.3, []);
}

const circle = (c: Vec2, r: number, n: number): Vec2[] => orient(Array.from({ length: n }, (_, i) => [c[0] + Math.cos((i / n) * 6.2832) * r, c[1] + Math.sin((i / n) * 6.2832) * r] as Vec2));

/** Round lit drum under a projecting disc roof, optionally with a mast. */
function drumCrown(t: T, poly: Vec2[], y: number, rh: number, mast: boolean) {
  const { g, p, lod } = t, c = fill(t) > 0.7 ? t.part.obb.c : innerPoint(t.part, poly);
  const r = clamp(Math.min(t.part.obb.hv, Math.sqrt(t.part.area / 3.14)) * (mast ? 0.75 : 0.8), 4, 16), n = [16, 12, 8][lod], ring = circle(c, r, n), top = circle(c, r + (mast ? 1 : 2.5), n);
  if (lod < 2) deck(t, y, 1.1, poly, false); else { g.surf('membrane', p.roof); g.cap(poly, y); }
  const h = mast ? rh * 0.85 : rh * 0.8;
  if (mast) {
    g.surf({ mat: 'paint', color: '#4a5664', glow: t.glow ? 0.4 : 0 }); g.walls(ring, y, y + h);
    if (t.glow) g.light(p.glow, 1.3); else g.surf('paint', p.trim);
    const k = lod > 1 ? 3 : 5; for (let i = 0; i < k; i++) { const yy = y + 0.8 + ((h - 1.4) * i) / (k - 1); g.sweep(ring, yy, [[0.25 + lod * 0.2, -[0.35, 0.5, 0.9][lod]], [0.25 + lod * 0.2, 0]]); }
  } else fwalls(t, lod > 1 ? t.main : t.spec({ lit: 0.85, emit: 1.2, glowMode: 'none' }), ring, y, y + h, 3);
  solidSurf(t, p.trim, 'paint', 1.2);
  g.loft(ring, y + h, top, y + h + 0.6); g.walls(top, y + h + 0.6, y + h + 1.4); g.cap(top, y + h + 1.4);
  outline(t, top, y + h + 1.4, 0.4);
  if (mast) { g.surf('paint', '#c8ccd0'); g.cyl(c[0], y + h, c[1], 0.5 + lod * 0.2, rh * 0.5, 5, 0.15, false); beacon(t, c[0], y + h + rh * 0.5, c[1]); }
}

/** Set-back penthouse on flat roofs of older towers. */
function attic(t: T, poly: Vec2[], y: number, h: number) {
  const ring = scaleRing(poly.length > 12 && t.lod ? coarse(poly, 8) : poly, innerPoint(t.part, poly), 0.82);
  solidSurf(t, t.form.capCol ?? t.p.wall, undefined, 0.8); t.g.walls(ring, y, y + h, 0, 0.8, 1);
  solidSurf(t, t.p.trim, undefined, 1); band(t, ring, y + h - 0.8, y + h, 0.4);
  if (!t.lod) { t.g.surf('paint', shadeHex(t.p.glass, 0.5)); members(t, ring, y + h * 0.3, 0, h * 0.4, 3, 1.4, 0.1, 0.1, F_FRONT); }
  deckSurf(t); t.g.cap(ring, y + h);
}

// ---------- sculpted tops ----------
function slopedCap(t: T, poly: Vec2[], H: (q: Vec2) => number) {
  const tri = triangulate(poly, []), T3 = (i: number) => V(tri.pts[i], H(tri.pts[i]));
  for (let i = 0; i < tri.idx.length; i += 3) t.g.face3(T3(tri.idx[i]), T3(tri.idx[i + 1]), T3(tri.idx[i + 2]));
}

/** Walls from y up to H(q), with facade uvs continuous with the shaft. */
function profileWalls(t: T, poly: Vec2[], y: number, H: (q: Vec2) => number, seg = 1e9, slot = t.dark) {
  const g = t.g; g.facade(slot); let s = 0;
  for (const f of ringFrames(poly, y)) {
    const n = Math.max(1, Math.ceil(f.len / seg)), k = f.len > 3 * t.p.bay ? (Math.round(f.len / t.p.bay) * t.p.bay) / f.len : 1;
    for (let i = 0; i < n; i++) {
      const a = (f.len * i) / n, b = (f.len * (i + 1)) / n, A = at(f, a, 0), B = at(f, b, 0);
      const ha = Math.max(0.01, H([A[0], A[2]]) - y), hb = Math.max(0.01, H([B[0], B[2]]) - y), v = y - t.v0;
      g.quad(A, B, at(f, b, hb), at(f, a, ha), undefined, [s + a * k, v, s + b * k, v, s + b * k, v + hb, s + a * k, v + ha]);
      if (t.glow) { const st = g.save(); g.light(t.p.glow, 1.6); strip(t, at(f, a, ha), at(f, b, hb), [f.nx, f.nz]); g.restore(st); }
    }
    s += Math.round(f.len / t.p.bay) * t.p.bay;
  }
}

const bearing = (deg: number): Vec2 => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
/** Direction in which the roof rises. */
function slantDir(t: T): Vec2 {
  const { roofDir, roofAlong } = t.part.src, o = t.part.obb;
  if (roofDir !== undefined && Number.isFinite(roofDir)) { const d = bearing(roofDir); return [-d[0], -d[1]]; }
  if (roofAlong) return roofAlong === 'along' ? o.v : o.u;
  const r = new Rng(t.seed + 17);
  const fe = t.ctx.b.parts[t.ctx.b.main]?.edges.find((e) => e.front);
  const d: Vec2 = fe ? [-fe.n[0], -fe.n[1]] : o.u;
  const turn = r.pick([0, 0.5, -0.5, 0.9, -0.9]), c = Math.cos(turn), s = Math.sin(turn);
  return [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
}

function range(poly: Vec2[], d: Vec2): [number, number] {
  let lo = Infinity, hi = -Infinity; for (const q of poly) { const v = q[0] * d[0] + q[1] * d[1]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, Math.max(hi - lo, 0.1)];
}

function slanted(t: T, poly: Vec2[], y: number, rh: number) {
  const d = slantDir(t), [lo, span] = range(poly, d), H = (q: Vec2) => y + (rh * (q[0] * d[0] + q[1] * d[1] - lo)) / span;
  if (t.form.square) {
    // a square glass penthouse rising out of the slope
    const o = t.part.obb, c = innerPoint(t.part, poly), box = obbCorners({ ...o, c, hu: Math.min(o.hu * 0.55, 9), hv: Math.min(o.hv * 0.6, 7) });
    t.g.surf('paint', t.form.capCol ?? t.p.wall); t.g.prism(box, y, y + rh * 0.85);
    fwalls(t, t.lod > 1 ? t.main : t.spec({ lit: shaderLit(0.5) }), box.map((q) => [q[0] + (q[0] - c[0]) * 0.03, q[1] + (q[1] - c[1]) * 0.03] as Vec2), y + 1, y + rh * 0.6, 3);
  }
  if (t.form.capCol) {
    t.g.surf('paint', t.form.capCol);
    for (const f of ringFrames(poly, y)) t.g.quad(at(f, 0, 0), at(f, f.len, 0), at(f, f.len, Math.max(0.01, H([f.x + f.tx * f.len, f.z + f.tz * f.len]) - y)), at(f, 0, Math.max(0.01, H([f.x, f.z]) - y)));
    
  } else profileWalls(t, poly, y, H);
  if (t.lod > 1) { t.g.surf(t.form.square ? 'paint' : 'metal', t.p.roof); slopedCap(t, poly, H); return; }
  const { g, p } = t, top = (q: Vec3, dy: number): Vec3 => [q[0], H([q[0], q[2]]) + dy, q[2]];
  g.surf({ mat: p.roofMat === 'green' ? 'grass' : 'paint', color: p.roofMat === 'green' ? '#56703a' : mixHex(p.roof, p.wall, 0.5), rough: -0.2 }); slopedCap(t, poly, H);
  // parapet lip and standing seams following the slope
  g.surf(metalOr(t), p.trim);
  for (const f of ringFrames(poly, 0)) {
    const a = at(f, 0, 0), b = at(f, f.len, 0), ai = at(f, 0, 0, -0.5), bi = at(f, f.len, 0, -0.5);
    g.quad(top(a, 0), top(b, 0), top(b, 0.7), top(a, 0.7));
    if (!t.lod) { g.quad(top(a, 0.7), top(b, 0.7), top(bi, 0.7), top(ai, 0.7)); g.quad(top(bi, 0), top(ai, 0), top(ai, 0.7), top(bi, 0.7)); }
  }
  if (t.ch && !t.form.capCol) {
    // carry the facade rhythm up the gable and close the slope with a deeper fascia
    g.surf('paint', t.ch.clad);
    for (const f of ringFrames(poly, y)) {
      const n = Math.round(f.len / (t.lod ? 6 : 3)); if (f.len < 6) continue;
      for (let i = 1; i < n; i++) { const s = (i * f.len) / n, q = at(f, s, 0), h = H([q[0], q[2]]) - y; if (h > 1.5) g.box(f, s - (t.lod ? 0.4 : 0.15), 0, 0, s + (t.lod ? 0.4 : 0.15), h, 0.4, t.lod ? F_FRONT : SHELL); }
      const a = at(f, 0, 0, 0.45), b = at(f, f.len, 0, 0.45); g.quad(top(a, -0.8), top(b, -0.8), top(b, 0.7), top(a, 0.7));
    }
  }
  if (t.lod) return;
  g.surf('paint', shadeHex(mixHex(p.roof, p.wall, 0.5), 0.8));
  const e: Vec2 = [-d[1], d[0]], [e0, es] = range(poly, e), n = Math.min(14, Math.floor(es / 4));
  for (let i = 1; i < n; i++) {
    const u = e0 + (es * i) / n, cut = clipRing(clipRing(poly, e[0] * u, e[1] * u, e[0], e[1]), e[0] * (u + 0.5), e[1] * (u + 0.5), -e[0], -e[1]);
    if (cut.length > 2 && area(cut) > 0.2) slopedCap(t, cut, (q) => H(q) + 0.12);
  }
}

function curved(t: T, poly: Vec2[], y: number, rh: number) {
  const o = t.part.obb, { g, p } = t, ra = t.part.src.roofAlong, rd = t.part.src.roofDir, d = ra ? (ra === 'along' ? o.v : o.u) : rd !== undefined ? bearing(rd) : t.seed % 2 ? o.u : o.v, [lo, span] = range(poly, d), asym = 0.5 + ((t.seed >> 3) % 3) * 0.12;
  const H = (q: Vec2) => { const u = (q[0] * d[0] + q[1] * d[1] - lo) / span, w = u < asym ? (asym - u) / asym : (u - asym) / (1 - asym); return y + rh * Math.sqrt(Math.max(0, 1 - w * w * 0.98)); };
  const N = t.lod === 0 ? 14 : t.lod === 1 ? 6 : 3;
  profileWalls(t, poly, y, H, span / N);
  // sliced vault cap
  for (let i = 0; i < N; i++) {
    const a = lo + (span * i) / N, b = lo + (span * (i + 1)) / N;
    let s = i ? clipRing(poly, d[0] * a, d[1] * a, d[0], d[1]) : poly; if (i < N - 1 && s.length > 2) s = clipRing(s, d[0] * b, d[1] * b, -d[0], -d[1]);
    if (s.length < 3 || area(s) < 0.05) continue;
    glowSurf(t, 'paint', mixHex(p.trim, p.glass, i % 2 ? 0.5 : 0.4), 1.2); slopedCap(t, s, H);
  }
  if (t.ch && !t.lod) for (const f of ringFrames(poly, y)) {
    if (f.len < 6) continue;
    const n = Math.round(f.len / 3); g.surf('paint', t.ch.clad);
    for (let i = 1; i < n; i++) { const s = (i * f.len) / n, q = at(f, s, 0), h = H([q[0], q[2]]) - y; if (h > 1.5) g.box(f, s - 0.15, 0, 0, s + 0.15, h, 0.35, SHELL); }
  }
}

function stepped(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p } = t, o = t.part.obb, r = new Rng(t.seed + t.part.index + 5);
  const tiers = rh > 16 ? 2 : 1, stagger = t.style !== 'framed';
  if (stagger) {
    // staggered slices, each stopping at its own height
    const n = t.lod > 1 ? 2 : Math.min(3, Math.max(2, Math.round((o.hu * 2) / 16))), dir = r.chance(0.5) ? 1 : -1;
    const d: Vec2 = [o.u[0] * dir, o.u[1] * dir], [lo, span] = range(poly, d);
    for (let i = 0; i < n; i++) {
      const a = lo + (span * i) / n + (i ? 0.4 : -1), b = lo + (span * (i + 1)) / n - (i < n - 1 ? 0.4 : -1);
      let s = clipRing(clipRing(poly, d[0] * a, d[1] * a, d[0], d[1]), d[0] * b, d[1] * b, -d[0], -d[1]);
      if (s.length < 3) continue;
      if (i === 1 && n === 3) { const e = o.v, [l2, s2] = range(poly, e), m = l2 + s2 * 0.35, q = clipRing(s, e[0] * m, e[1] * m, e[0], e[1]); if (q.length > 2 && t.lod < 2) { deck(t, y, 0, s, false); s = q; } }
      const rank = n === 3 ? [0, 2, 1][i] : i, top = y + rh * (0.3 + (0.7 * rank) / (n - 1));
      fwalls(t, t.main, s, y, top - 1);
      glowSurf(t, 'metal', p.trim, 1.3); g.walls(s, top - 1, top); outline(t, s, top, 0.3);
      if (t.lod > 1) { g.surf('metal', p.roof); g.cap(s, top); } else { deckSurf(t); g.cap(s, top); }
    }
    if (t.lod < 2) { deckSurf(t); g.cap(poly, y - 0.05); }
    return;
  }
  let ring = poly; const c = innerPoint(t.part, poly), th = rh / tiers;
  for (let i = 0; i < tiers; i++) {
    const y0 = y + i * th; if (t.lod < 2) deck(t, y0, 1, ring, false); else { g.surf('metal', p.roof); g.cap(ring, y0); }
    ring = scaleRing(ring, c, 0.78);
    fwalls(t, i === tiers - 1 ? t.dark : t.main, ring, y0, y0 + th, p.bay, 0.8, 1);
  }
  if (t.lod < 2) { deck(t, y + rh, 1.2, ring, false); hand(t, ring, y + rh, 1.2, []); } else { g.surf('metal', p.roof); g.cap(ring, y + rh); }
}

function pyramid(t: T, poly: Vec2[], y: number, rh: number, spire: boolean) {
  const { g, p, lod } = t, c0 = innerPoint(t.part, poly), flat = fill(t) > 0.8, o = t.part.obb;
  const base = lod > 0 && poly.length > 12 && flat ? obbCorners(o) : poly, c = flat ? o.c : c0;
  if (base !== poly && lod < 2) { deckSurf(t); g.cap(poly, y); }
  const neck = lod < 2 ? Math.min(3, rh * 0.15) : 0, b0 = lod < 2 ? scaleRing(base, c, 0.92) : base;
  if (lod < 2) { deck(t, y, 1, poly, false); g.surf({ mat: 'louvre', color: '#4a4c4e', ao: 0.7 }); g.walls(b0, y, y + neck); }
  const y0 = y + neck, top = spire ? y + rh * 0.5 : y + rh, k = spire ? 0.18 : 0.32;
  const up = scaleRing(b0, c, k);
  glowSurf(t, pitchMat(t) === 'metal' && t.glow ? 'paint' : pitchMat(t), p.roofMat === 'glass' || t.ctx.b.override?.roof ? p.roof : mixHex(p.roof, p.trim, 0.6), 1.6);
  g.loft(b0, y0, up, top); g.surf('metal', p.roof); g.cap(up, top);
  if (lod < 2) {
    // horizontal gills on the pyramid
    const n = lod ? 3 : Math.min(8, Math.max(3, Math.round(rh / 4)));
    if (t.glow) g.surf({ mat: 'metal', color: mixHex(p.trim, p.glow, 0.6), glow: 0.6 }); else g.surf('metal', shadeHex(p.trim, 0.8));
    for (let i = 0; i < n; i++) {
      const u = i / n, rr = scaleRing(b0, c, (1 + (k - 1) * u) * 1.012);
      g.sweep(rr, y0 + (top - y0) * u, lod ? [[0.1, 0], [0.1, 0.6]] : [[0, -0.2], [0.35, 0], [0.3, 0.4], [-0.2, 0.7]]);
    }
    if (!lod) { glowSurf(t, 'metal', p.trim, 1.8); for (let i = 0; i < b0.length && i < 24; i++) g.beam(V(b0[i], y0), V(up[i], top), 0.28, 3); }
  }
  if (spire) {
    const rad = Math.max(0.6, o.hv * k * 0.6), h = y + rh - top;
    glowSurf(t, 'metal', mixHex(p.trim, '#c0c2c4', 0.5), 1.5);
    g.cyl(c[0], top, c[1], rad, h * 0.45, lod ? 6 : 10, rad * 0.55, lod < 2);
    g.cyl(c[0], top + h * 0.45, c[1], rad * 0.4, h * 0.55, lod ? 4 : 8, 0.12, false);
    if (lod < 2) { if (t.glow) { g.light(p.glow, 1.2); g.cyl(c[0], top + h * 0.2, c[1], rad * 0.85, 0.5, 10, rad * 0.84, false); } beacon(t, c[0], y + rh, c[1]); }
  } else beacon(t, c[0], top, c[1]);
}

export function crestOf(t: T): string { const c = String(t.p.x.crest ?? 'auto'); return /^(frame|screen|colonnade|hood|lantern)$/.test(c) ? c : LOOK[t.style].crest; }

/** Height reserved under a flat roof for a set-back attic. */
export function atticH(t: T) {
  const { part, form } = t, body = part.top - part.base;
  if (!t.hero || part.holes.length || body <= 50) return 0;
  if (form.top && part.area > 400 && part.obb.hv > 8 && part.top > t.ctx.b.h * 0.8 && t.ctx.b.parts.length <= 6) return t.floor * clamp(Math.round(t.ctx.b.h / 45), 2, 4);
  return form.crown === 'attic' ? 4.5 : 0;
}

/** Ring clipped to a share of the footprint along an axis. */
function slice(poly: Vec2[], d: Vec2, a: number, b: number, min = 20): Vec2[] {
  const [lo, span] = range(poly, d), A = lo + span * a, B = lo + span * b;
  let s = a > 0 ? clipRing(poly, d[0] * A, d[1] * A, d[0], d[1]) : poly;
  if (b < 1 && s.length > 2) s = clipRing(s, d[0] * B, d[1] * B, -d[0], -d[1]);
  return s.length > 2 && area(s) > min ? s : poly;
}
/** Glazed block with a capped top. */
function block(t: T, ring: Vec2[], y0: number, y1: number, slot = t.main) {
  const { g, lod } = t, cap = Math.min(1.2, (y1 - y0) * 0.2);
  fwalls(t, slot, ring, y0, y1 - cap, t.p.bay, 0.8, 1);
  solidSurf(t, lightTrim(t), metalOr(t), 0.8);
  if (lod) g.walls(ring, y1 - cap, y1); else {
    g.walls(ring, y1 - cap, y1); band(t, ring, y1 - cap, y1, 0.3);
    for (const f of ringFrames(ring, y0)) { const n = Math.max(1, Math.round(f.len / t.p.bay)); if (f.len > 3) for (let i = 0; i < n; i++) { const s = (i * f.len) / n; post(g, f, 0, y1 - cap - y0, boxPr(s, s + 0.2, 0.25)); } }
  }
  deckSurf(t); g.cap(ring, y1); outline(t, ring, y1, 0.35);
}
const axis = (t: T): Vec2 => { const o = t.part.obb, k = (t.seed >>> 11) % 4, d = k < 2 ? o.u : o.v, s = k % 2 ? 1 : -1; return [d[0] * s, d[1] * s]; };

/** Generated tops carved out of flat-roofed towers. */
function genTop(t: T, poly: Vec2[], y: number, h: number) {
  const { g, p, lod } = t, c = innerPoint(t.part, poly), d = axis(t), kind = t.form.top;
  if (lod < 2) deck(t, y, 1.1, poly, false); else { deckSurf(t); g.cap(poly, y); }
  if (kind === 'tiers') {
    const a = scaleRing(poly, c, 0.86), b = scaleRing(poly, c, 0.66);
    block(t, a, y, y + h * 0.55); block(t, b, y + h * 0.55, y + h, t.dark); beacon(t, c[0], y + h, c[1]);
  } else if (kind === 'offset') {
    const a = slice(poly, d, 0.3, 1), b = slice(a, [-d[1], d[0]], 0.25, 1);
    block(t, a, y, y + h * 0.5); block(t, b, y + h * 0.5, y + h);
    if (lod < 2) { g.surf('grass', '#56703a'); g.cap(slice(safeInset(poly, 1), d, 0, 0.27), y + 0.05); }
  } else if (kind === 'wings') {
    // two solid blades carrying a roof plate over a recessed floor
    const core = scaleRing(poly, c, 0.7);
    fwalls(t, t.main, core, y, y + h - 1, p.bay, 0.7, 0.6);
    solidSurf(t, lightTrim(t), metalOr(t), 0.8);
    for (const [a, b] of [[0, 0.12], [0.88, 1]]) g.prism(slice(poly, d, a, b), y, y + h - 1);
    g.prism(poly, y + h - 1, y + h, [], true);
    if (!lod) members(t, poly, y, 1.1, h - 1, 6, 0.5, 0.5, -0.3, POST);
    outline(t, poly, y + h, 0.4);
  } else if (kind === 'halo') {
    const core = coreBox(t, poly, 0.6);
    g.surf({ mat: 'louvre', color: mixHex('#60666c', p.glass, 0.4), ao: 0.8 }); g.prism(core, y, y + h * 0.8);
    solidSurf(t, lightTrim(t), metalOr(t), 1);
    const inner = safeInset(poly, 1.2);
    g.walls(poly, y + h - 1.4, y + h); g.loft(poly, y + h, inner, y + h);
    if (lod < 2) { g.sweep(poly, y + h, [[-1.2, 0], [-1.2, -1.4], [0, -1.4]]); }
    members(t, poly, y, 0, h - 1.4, Math.max(lod ? 9 : 4.5, perimeter(poly) / (lod ? 16 : 40)), lod ? 1.2 : 0.6, 0.8, 0, lod ? F_FRONT : POST);
    outline(t, poly, y + h, 0.4);
  } else {
    const core = scaleRing(poly, c, 0.75);
    fwalls(t, t.main, core, y, y + h - 1.2, p.bay, 0.7, 0.6); deckSurf(t); g.cap(core, y + h - 1.2);
    solidSurf(t, lightTrim(t), metalOr(t), 0.8);
    const roof = safeInset(poly, -1.2);
    if (lod) g.prism(roof, y + h - 1, y + h, [], true);
    else {
      g.sweep(roof, y + h, [[0, -1], [0, 0], [-0.6, 0], [-0.6, -1], [0, -1]]);
      const span = range(roof, d)[1], n = Math.min(24, Math.floor(span / 2.2));
      for (let i = 1; i < n; i++) { const s = slice(roof, d, i / n, i / n + 0.35 / span, 0.1); if (s !== roof) g.prism(s, y + h - 0.8, y + h - 0.1, [], true); }
    }
    members(t, poly, y, 0, h - 1, Math.max(10, perimeter(poly) / 12), 0.7, 0.7, -0.2, lod ? F_FRONT : POST);
  }
}

/** Generated crown variants. */
function genCrest(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, p, lod } = t, c = innerPoint(t.part, poly), d = axis(t), per = perimeter(poly), kind = t.form.crest;
  deckSurf(t); g.cap(poly, y);
  if (kind === 'blades') {
    // fins rising past a recessed lantern, tallest on one side
    const core = scaleRing(poly, c, 0.88), [lo, span] = range(poly, d);
    g.surf({ mat: t.glow ? 'paint' : 'glass', color: t.glow ? mixHex(p.glass, p.glow, 0.3) : shadeHex(p.glass, 0.8), glow: t.glow ? 0.6 : 0 }); g.prism(core, y, y + rh * 0.7);
    solidSurf(t, lightTrim(t), metalOr(t), 0.8);
    const step = Math.max(lod ? 6 : 2.4, per / (lod ? 24 : 90)); let acc = 0;
    for (const f of ringFrames(poly, y)) {
      for (; acc < f.len; acc += step) {
        const q = at(f, acc, 0), u = (q[0] * d[0] + q[2] * d[1] - lo) / span, w = lod ? 1.2 : 0.25;
        g.box(f, acc - w, 0, -1.6, acc + w, rh * (0.55 + 0.6 * u), 0.2, lod ? F_FRONT : SHELL | F_TOP | F_BACK, 0.8);
      }
      acc -= f.len;
    }
  } else if (kind === 'cage') {
    const core = coreBox(t, poly, 0.65);
    if (t.ch?.vines) {
      // an overgrown mesh crown continuing the facade
      const r = new Rng(t.seed + 405);
      g.surf({ mat: 'louvre', color: shadeHex(t.ch.clad, 0.6), glow: 0.15 }); g.prism(scaleRing(poly, c, 0.9), y, y + rh * 0.8);
      g.surf({ mat: 'paint', color: t.ch.clad, glow: 0.1 });
      members(t, poly, y, 0, rh, Math.max(lod ? 5 : 1.6, per / (lod ? 32 : 110)), lod ? 2.4 : 0.9, 0.5, 0, lod ? F_FRONT : POST);
      for (let i = 1; i <= 4; i++) band(t, poly, y + (rh * i) / 4 - 0.8, y + (rh * i) / 4, 0.15);
      let u = 0; for (const f of ringFrames(poly, y)) { climbers(t, f, u, 0, rh, 0.25, r); u += f.len; }
      return;
    }
    g.surf({ mat: 'louvre', color: t.glow ? mixHex('#70767c', p.glow, 0.4) : '#5c6268', glow: t.glow ? 0.5 : 0 }); g.prism(core, y, y + rh * 0.75);
    solidSurf(t, lightTrim(t), metalOr(t), 0.8);
    members(t, poly, y, 0, rh, Math.max(lod ? 8 : 4, per / (lod ? 18 : 48)), lod ? 1 : 0.5, 0.6, 0, lod ? F_FRONT : POST);
    const n = lod ? 2 : 4; for (let i = 1; i <= n; i++) band(t, poly, y + (rh * i) / n - (i === n ? 1 : 0.5), y + (rh * i) / n, 0.15);
    if (!lod) for (const f of ringFrames(poly, y)) if (f.len > 12) for (const s of [0, f.len / 2]) g.beam(at(f, s, 0, -0.3), at(f, s + f.len / 2, rh - 1, -0.3), 0.18, 4);
    outline(t, poly, y + rh, 0.4);
  } else if (kind === 'wedge') {
    const [lo, span] = range(poly, d), H = (q: Vec2) => y + rh * (0.25 + 0.75 * ((q[0] * d[0] + q[1] * d[1] - lo) / span));
    g.surf({ mat: t.glow ? 'paint' : 'louvre', color: t.glow ? mixHex(shadeHex(p.glass, 0.8), p.glow, 0.3) : mixHex(p.glass, '#70767c', 0.5), glow: t.glow ? 0.5 : 0 });
    for (const f of ringFrames(poly, y)) {
      const A: Vec2 = [f.x, f.z], B: Vec2 = [f.x + f.tx * f.len, f.z + f.tz * f.len];
      g.quad(at(f, 0, 0), at(f, f.len, 0), at(f, f.len, H(B) - y), at(f, 0, H(A) - y));
    }
    solidSurf(t, lightTrim(t), metalOr(t), 0.8); slopedCap(t, poly, H);
    if (lod < 2) for (const f of ringFrames(poly, y)) {
      const n = Math.max(1, Math.round(f.len / (lod ? 6 : 2)));
      for (let i = 0; i < n; i++) { const s = (i * f.len) / n, q = at(f, s, 0); g.box(f, s, 0, 0, s + (lod ? 1 : 0.3), H([q[0], q[2]]) - y, 0.4, lod ? F_FRONT : SHELL); }
      g.beam(at(f, 0, H([f.x, f.z]) - y, 0.2), at(f, f.len, H([f.x + f.tx * f.len, f.z + f.tz * f.len]) - y, 0.2), 0.4, 4);
    }
  } else {
    block(t, slice(poly, d, 0, 0.45), y, y + rh);
    const b = slice(poly, d, 0.55, 1);
    g.surf({ mat: 'louvre', color: mixHex('#70767c', lightTrim(t), 0.4) }); g.prism(b, y, y + rh * 0.6);
    solidSurf(t, lightTrim(t), metalOr(t), 0.8); band(t, b, y + rh * 0.6 - 0.8, y + rh * 0.6, 0.3);
    if (!lod) for (const f of ringFrames(b, y)) for (let h = 1; h < rh * 0.6 - 1; h += 1) rail(g, f, 0, f.len, [[h, 0], [h, 0.3], [h + 0.3, 0]]);
    const q = centroid(b); g.surf('paint', '#c8ccd0'); g.cyl(q[0], y + rh * 0.6, q[1], 0.5, rh * 0.9, 5, 0.15, false); beacon(t, q[0], y + rh * 1.5, q[1]);
  }
}

function signature(t: T, kind: Roofline, poly: Vec2[], y: number, rh: number): boolean {
  const c = t.form.crown;
  if (trackCrown(t, poly, y, rh)) return true;
  if (t.ch?.feature === 'veil' && kind === 'crown' && t.hero && rh > 5) { veilCrown(t, poly, y, rh); return true; }
  if (t.form.top && (kind === 'flat' || kind === 'parapet') && atticH(t) > 0) { genTop(t, poly, y, rh); return true; }
  if (t.form.crest && kind === 'crown' && t.hero && rh > 5 && t.part.obb.hv > 8) { genCrest(t, poly, y, rh); return true; }
  if (c === 'attic' && (kind === 'flat' || kind === 'parapet')) { if (t.lod < 2) deck(t, y, 0.8, poly, false); else { deckSurf(t); t.g.cap(poly, y); } attic(t, poly, y, rh); outline(t, poly, y, 0.4); return true; }
  if (c === 'blade' && kind === 'spire') {
    const { g, p } = t, m = innerPoint(t.part, poly), r = scaleRing(poly, m, 0.7), sl = t.part.obb;
    if (t.lod < 2) deck(t, y, 1, poly, false); else { deckSurf(t); g.cap(poly, y); }
    fwalls(t, t.dark, r, y, y + rh * 0.3); solidSurf(t, p.trim, undefined, 1); band(t, r, y + rh * 0.3 - 1, y + rh * 0.3, 0.5); g.cap(r, y + rh * 0.3);
    const q = obbPoint(sl, sl.hu * 0.3, 0); g.block(q[0], y + rh * 0.3, q[1], 6, rh * 0.25, 2, sl.u[0], sl.u[1]);
    g.cyl(q[0], y + rh * 0.5, q[1], 0.7 + t.lod * 0.2, rh * 0.5, 5, 0.2, false); beacon(t, q[0], y + rh, q[1]); return true;
  }
  if (kind !== 'crown') return false;
  if (c === 'portal') { portalCrown(t, poly, y, rh); return true; }
  if (c === 'beacon' || c === 'drum') { drumCrown(t, poly, y, rh, c === 'beacon'); return true; }
  if (c === 'colonnade') { colonnadeCrown(t, poly, y, rh); return true; }
  return false;
}

export function buildCrown(t: T, kind: Roofline, poly: Vec2[], y: number, rh: number) {
  if (rh <= 0.01) {
    const par = kind === 'flat' ? (t.rich ? 1 : 0.6) : 1.3;
    if (hasCrown(t)) {
      deck(t, y, par, poly, false);
      const used = roofCrown(t, poly, y);
      if (t.ch!.crown !== 'garden') hand(t, poly, y, par, [...t.part.covered, ...used]);
    } else deck(t, y, par);
    if (t.glow && t.hero) outline(t, poly, y, 0.4);
    return;
  }
  if (signature(t, kind, poly, y, rh)) return;
  switch (kind) {
    case 'slanted': return slanted(t, poly, y, rh);
    case 'curved': return curved(t, poly, y, rh);
    case 'stepped': return stepped(t, poly, y, rh);
    case 'pyramidal': case 'mansard': return pyramid(t, poly, y, rh, false);
    case 'spire': return pyramid(t, poly, y, rh, true);
    case 'gable': case 'hip': case 'dome': case 'sawtooth': return roofCap(t.ctx, { ...t.part, p: { ...t.part.p, roofline: kind } }, y, rh, t.main);
    default:
      switch (crestOf(t)) {
        case 'frame': return frameCrown(t, poly, y, rh);
        case 'colonnade': return colonnadeCrown(t, poly, y, rh);
        case 'hood': return hoodCrown(t, poly, y, rh);
        case 'lantern': return lanternCrown(t, poly, y, rh);
        default: return screenCrown(t, poly, y, rh);
      }
  }
}

/** Distant version that keeps silhouette and crown light. */
export function farCrown(t: T, kind: Roofline, poly: Vec2[], y: number, rh: number) {
  const g = t.g, keep = t.rich && t.ctx.b.parts.length < 8;
  if (signature(t, kind, poly, y, rh)) return;
  const u = keep ? t : { ...t, glow: false };
  if (keep && t.glow && /slanted|curved|stepped/.test(kind)) outline(t, poly, y, 0.4);
  if (kind === 'slanted') return slanted(poly.length > 8 ? { ...u, glow: false } : u, poly, y, rh);
  if (kind === 'curved') return curved({ ...t, glow: false }, poly, y, rh);
  if (kind === 'stepped') return stepped(poly.length > 6 ? { ...u, glow: false } : u, poly, y, rh);
  if (kind === 'pyramidal' || kind === 'mansard' || kind === 'spire') return pyramid(keep ? t : { ...t, glow: false }, poly, y, rh, kind === 'spire');
  const crest = kind === 'crown' ? crestOf(t) : 'hood', c = centroid(poly);
  if (crest === 'hood') { g.surf('metal', mixHex(t.p.wall, '#8a8680', 0.3)); if (keep) glowSurf(t, 'paint', mixHex(t.p.wall, '#8a8680', 0.3), 1); const r = scaleRing(poly, c, 0.7); g.loft(poly, y, r, y + rh); g.cap(r, y + rh); return; }
  if (keep && crest === 'colonnade') return colonnadeCrown(t, poly, y, rh);
  g.surf({ mat: 'paint', color: keep && t.glow ? mixHex(lightTrim(t), t.p.glow, 0.4) : mixHex(lightTrim(t), shadeHex(t.p.glass, 0.8), 0.45), glow: keep && t.glow ? (crest === 'lantern' ? 0.8 : 0.5) : 0 });
  if (keep && crest === 'frame') return frameCrown(t, poly, y, rh);
  g.walls(poly, y, y + rh); g.surf('membrane', t.p.roof); g.cap(poly, y + rh);
  if (keep) outline(t, poly, y + rh, 0.4);
}
export const farOutline = (t: T, poly: Vec2[], y: number) => outline(t, poly, y, 0.4);
