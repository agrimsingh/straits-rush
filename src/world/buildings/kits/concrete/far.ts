// Distant (LOD2) form of generic towers: keeps crown, glazed band, slots, piers and roof massing.
import { farMass } from '../../core/baseline';
import { roofMaterial, wallMaterial } from '../../core/facade';
import { mixHex, obbCorners, pointInPoly, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { roofCap, roofHeight } from '../../core/shapes';
import { frameBetween, frameOf } from '../../core/sink';
import type { Part, Vec2 } from '../../core/types';
import { dressOf, dressSpec, retone, schemeOf } from './character';
import { heroOf } from './heroes';
import { SIGN_COLORS, bandSpec, crownColor, hoodFar, knob, signEdge, signHost, strands } from './tower';

export function far(raw: BuildCtx) {
  const ctx: BuildCtx = { ...raw, spec: (p, o) => raw.spec(p, schemeOf(p) && !heroOf(raw.b.id) ? { ...dressSpec(dressOf(raw.b, '', p), p.interior), ...o } : o) };
  const { g, b } = ctx, ps = ctx.parts;
  let s = -1, k0: Part | null = null;
  // Largest tall masses first, so the budget goes to what defines the skyline.
  const order = ps.slice().sort((a, c) => c.top * Math.sqrt(c.area) - a.top * Math.sqrt(a.area));
  for (const q0 of order) {
    const tp = retone(b.src, q0.id, q0.p, b.override), q = tp === q0.p ? q0 : { ...q0, p: tp };
    if (q.area < (ps.length > 20 ? 200 : 40) && q.top < 40) continue;
    if ((q.top >= 60 || (q.top > 45 && q.p.x.form === 'hood' && !schemeOf(q.p))) && q.top - q.base > 25 && q.top > b.h * 0.6 && !/gable|hip|dome/.test(q.p.roofline)) { farTower(ctx, q, order.indexOf(q) < 3); continue; }
    if (q.top > 60 && q.p.pattern !== k0?.p.pattern && ps.length <= 12) { farMass(ctx, q, ctx.spec(q.p, { floor: b.p.floor })); continue; }
    if (!k0 || (k0.p.wall !== q.p.wall && k0.p !== q.p && ps.indexOf(q) < 4)) { s = ctx.spec(q.p); k0 = q; }
    farMass(ctx, q, s);
  }
  farSign(ctx);
}

/** Lit roof names of hero towers stay visible from across the bay. */
function farSign(ctx: BuildCtx) {
  const b = ctx.b, hero = heroOf(b.id); if (!hero) return;
  const q = signHost(b.parts, hero.signOn), p = q.p;
  if (!p.label || q.top < 40 || !ctx.parts.includes(q)) return;
  const e = signEdge(q, b.override?.parts?.[q.id]?.front ?? hero.signFace); if (e.len < 12) return;
  const rh = p.roofline === 'crown' ? 0 : roofHeight(q), crown = Math.min(p.roofline === 'crown' ? roofHeight(q) : knob(p, 'crown', 12), (q.y1 - q.y0) * 0.3);
  const text = p.label.toUpperCase(), hh0 = Math.min(4.5, Math.max(3, crown * 0.8)), len = Math.min(e.len * 0.92, text.length * hh0 * 0.72), hh = len / (text.length * 0.72);
  const f = frameOf(e, q.y1 - rh), y = crown > 1.5 ? -Math.max(crown, hh) / 2 - hh / 2 : 0.2;
  ctx.g.sign(f, (e.len - len) / 2, y, (e.len + len) / 2, y + hh, 0.6, { text, fg: SIGN_COLORS[p.x.signColor as string] ?? hero.sign ?? '#c9a55e', cutout: true, glow: 1.8, face: 'bold' });
}

function farTower(ctx: BuildCtx, q: Part, rich: boolean) {
  const { g } = ctx, p = q.p, o = q.obb, mat = wallMaterial(p.mat), H = q.y1 - q.y0;
  const round = q.poly.length >= 10 && o.hu < o.hv * 1.4;
  let poly: Vec2[] = q.poly;
  if (poly.length > 12) poly = simplify(poly, Math.max(1.5, o.hv * (round && rich ? 0.12 : 0.25)));
  const rh = rich && p.roofline !== 'crown' ? roofHeight(q) : 0, top = q.y1 - rh;
  const y0 = q.onGround ? ctx.skirtY : q.y0;
  const slot = p.x.form === 'hood' && !schemeOf(p) ? hoodFar(ctx, p, p.floor) : ctx.spec(p, { height: ctx.b.h });
  const crown = Math.min(p.roofline === 'crown' ? roofHeight(q) : knob(p, 'crown', 12), H * 0.3), yEnd = top - (crown > 1.5 ? crown : 0);
  g.baseSlot = slot;
  g.facade(slot); g.walls(poly, y0, yEnd, 0, 1, 1, q.y0);
  if (yEnd < top) { g.surf(mat, crownColor(ctx, q)); g.walls(poly, yEnd, top); }
  const roofs = { mat: roofMaterial(p.roofMat === 'glass' ? 'metal' : p.roofMat), color: p.roof };
  if (rh > 0.01) roofCap(ctx, { ...q, poly, holes: [] }, top, rh, slot);
  else { g.surf(roofs); g.cap(poly, top); }
  if (!rich) return;
  const body = yEnd - q.y0, nfl = Math.max(1, Math.round(body / p.floor)), F = body / nfl;
  const { deck, collar, slots, piers } = strands(p, nfl, heroOf(ctx.b.id)?.collar);
  if (deck) { g.facade(bandSpec(ctx, p, F)); g.sweep(poly, yEnd, [[0.3, -deck * F], [0.3, 0]]); }
  if (collar) { g.surf(mat, p.wall); g.sweep(poly, yEnd - deck * F, [[0.3, -collar * F], [0.3, 0]]); }
  if (slots.length) { g.surf('concrete', '#4a4c50', 0.8); for (const k of slots) g.sweep(poly, q.y0 + k * F, [[0.25, 0], [0.25, F * 0.75]]); }
  for (let i = 0; i < poly.length; i++) {
    const f = frameBetween(poly[i], poly[(i + 1) % poly.length], q.y0);
    if (f.len < 14) continue;
    if (piers && f.len > 24) {
      const n = Math.max(2, Math.round(f.len / piers)), w = (f.len / n) * 0.3;
      g.surf(mat, p.wall); for (let k = 0; k <= n; k++) { const u = (k * f.len) / n; g.rect(f, Math.max(0, u - w / 2), 0, Math.min(f.len, u + w / 2), body, 0.35); }
    }
    if (p.glowMode === 'crown') { g.light(mixHex(p.glow, '#fff4e0', 0.4), 2); g.rect(f, 0.5, top - q.y0 - 1.4, f.len - 0.5, top - q.y0 - 0.6, 0.4); }
  }
  if (!rh && !q.covered.length && !q.holes.length && o.hv > 6 && !heroOf(ctx.b.id)?.cap && pointInPoly(o.c[0], o.c[1], q.poly)) {
    const ring = obbCorners({ ...o, hu: o.hu * 0.45, hv: o.hv * 0.45 }), hh = Math.min(7, 3 + q.top / 40);
    g.surf('concrete', mixHex(p.wall, '#8d8a84', 0.3)); g.prism(ring, top, top + hh);
  }
}
