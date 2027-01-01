// Restores missing shafts under raised parts that the source data leaves hanging in the air.
import { area, bbox, distToRing, pointInPoly } from './geom';
import type { EdgeCtx, Override, SrcBuilding, SrcPart, Vec2 } from './types';

/** Gaps up to this height are sky terraces and transfer floors that kits bridge themselves. */
export const MAX_GAP = 30;
const TOUCH = 3;

interface Vol { s: SrcBuilding; p: SrcPart; bb: number[]; y0: number; y1: number }

const skipped = (s: SrcBuilding, p: SrcPart, o?: Override) =>
  !!o?.mass?.length || !!o?.hide || o?.parts?.[p.id]?.y0 !== undefined || s.construction || s.kit === 'utility' || p.kit === 'utility'
  || /roof|bridge|canopy|construction/.test(s.type) || /canopy|station|construction/.test(s.typology ?? '')
  || /bridge|link|canopy/i.test(`${s.name ?? ''} ${p.name ?? ''}`);

function samples(p: SrcPart, bb: number[], a: number): Vec2[] {
  const st = Math.max(1, Math.sqrt(a) / 6), out: Vec2[] = [];
  for (let x = bb[0] + st / 2; x < bb[2]; x += st) for (let z = bb[1] + st / 2; z < bb[3]; z += st) if (pointInPoly(x, z, p.poly, p.holes)) out.push([x, z]);
  if (!out.length) out.push([(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]);
  return out;
}
const overlap = (a: number[], b: number[], m = 0) => a[0] <= b[2] + m && a[2] >= b[0] - m && a[1] <= b[3] + m && a[3] >= b[1] - m;
const near = (a: Vec2[], b: Vec2[]) => a.some(([x, z]) => distToRing(x, z, b) < TOUCH || pointInPoly(x, z, b)) || b.some(([x, z]) => distToRing(x, z, a) < TOUCH);

function edgesFor(poly: Vec2[], ref: SrcPart): EdgeCtx[] {
  const dir = (r: Vec2[], i: number) => { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };
  return poly.map((_, i) => {
    const [dx, dz] = dir(poly, i); let best = 0, bs = -Infinity;
    ref.poly.forEach((_q, j) => { const [ex, ez, l] = dir(ref.poly, j), sc = (dx * ex + dz * ez) * 100 + Math.min(l, 50); if (sc > bs) { bs = sc; best = j; } });
    return ref.edges[best] ?? { abut: 0, road: 99, roadClass: 0, street: null };
  });
}

/**
 * Mutates `list` in place. A raised part with more than MAX_GAP of air beneath it and nothing beside it
 * gets a shaft: the building's own footprint when the part crowns a lone tower, otherwise the part extended down.
 * Returns the ids of repaired buildings.
 */
export function restoreSupports(list: SrcBuilding[], overrides: Map<string, Override>): string[] {
  const cands: Vol[] = [];
  const vol = (s: SrcBuilding, p: SrcPart): Vol => ({ s, p, bb: bbox(p.poly), y0: s.ground + p.y0, y1: s.ground + p.y1 });
  for (const s of list) {
    if (s.h < MAX_GAP) continue;
    for (const p of s.parts) if (p.y0 > MAX_GAP && !skipped(s, p, overrides.get(s.id)) && area(p.poly) > 60) cands.push(vol(s, p));
  }
  if (!cands.length) return [];
  cands.sort((a, b) => a.y0 - b.y0);
  // neighbours of candidates only
  const grid = new Map<number, Vol[]>(), key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048;
  const each = (bb: number[], fn: (k: number) => void) => { for (let i = Math.floor((bb[0] - TOUCH) / 64); i <= Math.floor((bb[2] + TOUCH) / 64); i++) for (let j = Math.floor((bb[1] - TOUCH) / 64); j <= Math.floor((bb[3] + TOUCH) / 64); j++) fn(key(i, j)); };
  for (const c of cands) each(c.bb, (k) => { if (!grid.has(k)) grid.set(k, []); });
  const put = (v: Vol) => each(v.bb, (k) => grid.get(k)?.push(v));
  for (const s of list) for (const p of s.parts) {
    const q = p.poly[0]; if (!q) continue;
    if (p.poly.length < 400 && !grid.has(key(Math.floor(q[0] / 64), Math.floor(q[1] / 64))) && s.area < 1500) continue;
    put(vol(s, p));
  }
  const fixed = new Set<string>();
  for (const c of cands) {
    const N = new Set<Vol>(); each(c.bb, (k) => grid.get(k)?.forEach((v) => { if (v.p !== c.p && overlap(v.bb, c.bb, TOUCH)) N.add(v); }));
    const nearV = [...N].filter((v) => v.y0 < c.y0 - 2);
    const a = area(c.p.poly);
    let floor = c.s.ground, under: Vol | null = null;
    for (const [x, z] of samples(c.p, c.bb, a)) for (const v of nearV) {
      if (v.y1 > floor && pointInPoly(x, z, v.p.poly, v.p.holes)) { floor = Math.min(v.y1, c.y0); under = v; }
    }
    if (c.y0 - floor <= MAX_GAP) continue;
    if (nearV.some((v) => v.y1 > c.y0 - 2 && near(c.p.poly, v.p.poly))) continue;
    const s = c.s, foot = Math.max(0, floor - s.ground);
    const lone = s.parts.length <= 4 && s.area < 4000 && s.parts.every((p) => p.y1 <= foot + 0.5 || p.y0 >= c.p.y0 - 0.5);
    let shaft: SrcPart;
    if (lone) {
      // the mapped parts are only the crown of a tower whose shaft was dropped
      const base = under && under.s === s && under.p.y0 < 1.5 && area(under.p.poly) < s.area * 1.3 ? under.p : null;
      if (base) { base.y1 = c.p.y0; base.levels = undefined; base.roofShape = undefined; shaft = base; }
      else { shaft = { id: `${s.id}.shaft`, poly: s.poly, holes: s.holes, y0: foot, y1: c.p.y0, edges: edgesFor(s.poly, c.p) }; s.parts = [shaft, ...s.parts]; }
    } else { c.p.y0 = foot; shaft = c.p; }
    put(vol(s, shaft));
    fixed.add(s.id);
  }
  return [...fixed];
}
