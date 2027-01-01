// Per-part working state and low-level helpers shared by the glass kit.
import { wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, centroid, hexToRgb, rgbToHex, clamp, mixHex, pointInPoly, shadeHex, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material, Params, Part, Vec2, Vec3 } from '../../core/types';
import { LOOK, asStyle, familySeed, isKnown, knownGlow } from './styles';
import { formOf, hasForm, inSlice, shaderLit } from './form';
import type { Form } from './form';
import { CHARACTER, applyLook, glazing, resolveCharacter } from './character';
import type { Resolved } from './character';
import { calmLights } from './night';
import { calibrator, finishOf, patchWall, patchesFor } from './finish';
import type { Patches } from './finish';
import { nearestRoute, tierOf } from './tier';
import { tuft } from './planting';
import type { Style } from './styles';
import { surveyOf, surveyParams } from './survey';
import type { Survey } from './survey';

export const V = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];
export const num = (p: Params, k: string, a: number, b: number) => { const v = Number(p.x[k]); return Number.isFinite(v) ? clamp(v, a, b) : a; };
export const SHELL = F_FRONT | F_LEFT | F_RIGHT;
export const SLAB = F_FRONT | F_TOP | F_BOTTOM;
export const ALL5 = SHELL | SLAB;
export const GREEN = ['#4a6430', '#5e7a3a', '#3e5628', '#56703a'];

export interface T {
  ctx: BuildCtx; g: Sink; part: Part; p: Params; style: Style; lod: number; r: Rng;
  /** absolute Y of the shader's v = 0 */
  v0: number; floor: number;
  /** triangles left for decoration on this part */
  budget: number; start: number;
  cladding: Material; stone: Hex; glow: boolean;
  /** main facade, tenant zones, secondary facade, crown facade */
  main: number; side: number; dark: number; seed: number;
  /** second tenant block with its own colour temperature and brightness */
  alt: number;
  spec: (o?: Partial<FacadeSpec>) => number;
  /** facade params with the shared floor height */
  base: Partial<FacadeSpec>;
  hero: boolean; podium: boolean; form: Form; rich: boolean; sideBay: number;
  /** identity of towers outside the bespoke hero set */
  ch: Resolved | null;
  /** close-tier triangles this part may add */
  closeBudget: number; closeStart: number;
  /** high and ultra quality */
  high: boolean;
  /** 0 low .. 3 ultra */
  tier: number;
  /** metres to the nearest race route */
  route: number;
  /** pane-group variants by facade slot */
  patches: Map<number, Patches>;
  /** hand-checked fit of this address */
  sv?: Survey;
}

/** Keep glass tints in the cool, moderately saturated range of CBD glazing. */
export function deep(c: Hex, k = 0.9): Hex {
  const [r, g, b] = hexToRgb(c), l = (r + g + b) / 3, f = (v: number) => clamp(l + (v - l) * k, 28, 200);
  // stray magenta tints flare pink in direct sun
  return rgbToHex(f(r > g && b > g ? g : r), f(g), f(b));
}
const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return (r + g + b) / 3; };

/** Occlusion of lower floors between neighbouring towers. */
export const lowAO = (t: T, y: number) => { const lo = t.sv?.ao ?? (t.ch ? 0.85 : 0.6); return lo + (1 - lo) * clamp((y - t.ctx.b.groundY) / 130, 0, 1); };

/** Spreads glazing values apart so neighbouring towers separate through haze. */
function contrast(c: Hex, seed: number, k: number): Hex {
  const [r, g, b] = hexToRgb(c), l = Math.max(1, (r + g + b) / 3), to = clamp(88 + (l - 95) * (1 + 1.2 * k) + (((seed >> 7) % 7) - 3) * 12 * k, 30, 150), s = to / l;
  // the darkest and palest glass in the CBD is close to neutral
  const sat = to < 55 || to > 125 ? 0.7 : 1, f = (v: number) => clamp((l + (v - l) * sat) * s, 16, 220);
  return rgbToHex(f(r), f(g), f(b));
}

/** Pale cladding goes a little more neutral. */
function solidTone(c: Hex, k: number): Hex {
  return lum(c) > 150 ? mixHex(c, '#dcdcd8', 0.3 * k) : c;
}

export const left = (t: T) => t.budget - (t.g.triCount - t.start);
export const litCrown = (p: Params) => p.glowMode === 'crown' || p.glowMode === 'edges' || p.glowMode === 'bands';

/** Daylight tint that glows in the accent colour at night. */
export function glowSurf(t: T, mat: Material, c: Hex, k = 1) {
  if (t.glow) t.g.surf({ mat, color: mixHex(c, t.p.glow, 0.35), glow: 0.32 * k }); else t.g.surf(mat, c);
}

/** One wall strip regardless of whether it is long enough to fit whole bays. */
export function fwall(t: T, slot: number, f: Frame, bay: number, len: number, h0: number, h1: number, s0: number, s1: number, off: number, smooth: boolean, d = 0, ao0 = 1, ao1 = 1) {
  if (t.rich && ao0 === 1) { ao0 = lowAO(t, f.y + h0); ao1 = lowAO(t, f.y + h1); }
  const pt = t.patches.get(slot);
  if (pt) {
    const fit = !(smooth || len < bay * 0.7), k = fit ? (Math.max(1, Math.round(len / bay)) * bay) / len : 1;
    patchWall(t.g, pt, f, s0, h0, s1, h1, d, [fit ? Math.ceil(off / bay) * bay : off, f.y - t.v0, k], ao0, ao1); return;
  }
  t.g.facade(slot);
  if (smooth || len < bay * 0.7) t.g.rect(f, s0, h0, s1, h1, d, [off, f.y - t.v0], ao0, ao1);
  else { const k = (Math.max(1, Math.round(len / bay)) * bay) / len; t.g.rect(f, s0, h0, s1, h1, d, [Math.ceil(off / bay) * bay, f.y - t.v0, k], ao0, ao1); }
}

/** Ring walls with fitted bays and the shared floor grid. */
export function fwalls(t: T, slot: number, poly: Vec2[], y0: number, y1: number, bay = t.p.bay, ao0 = 1, ao1 = 1) {
  t.g.facade(slot);
  let s = 200 + t.part.index * 97;
  poly.forEach((q, i) => {
    const f = frameBetween(q, poly[(i + 1) % poly.length], y0); if (f.len < 1e-3) return;
    const fit = f.len > bay * 0.6, k = fit ? (Math.max(1, Math.round(f.len / bay)) * bay) / f.len : 1;
    if (fit) s = Math.ceil(s / bay) * bay;
    t.g.rect(f, 0, 0, f.len, y1 - y0, 0, [s, y0 - t.v0, k], ao0, ao1); s += f.len * k;
  });
}

export function scaleRing(poly: Vec2[], c: Vec2, k: number, dx = 0, dz = 0): Vec2[] { return poly.map((q) => [c[0] + (q[0] - c[0]) * k + dx, c[1] + (q[1] - c[1]) * k + dz]); }

/** A point guaranteed inside a (possibly concave) ring. */
export function innerPoint(part: Part, poly = part.poly): Vec2 {
  const c = centroid(poly); if (pointInPoly(c[0], c[1], poly, part.holes)) return c;
  if (pointInPoly(part.obb.c[0], part.obb.c[1], poly, part.holes)) return part.obb.c;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 2) % poly.length], m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pointInPoly(m[0], m[1], poly, part.holes)) return m;
  }
  return c;
}

/** Coarser outline for distant LODs. */
export function coarse(poly: Vec2[], max: number): Vec2[] {
  let q = poly;
  for (let tol = 1; q.length > max && tol < 60; tol *= 1.8) q = simplify(poly, tol);
  return q;
}

/** How much of `poly` at height `rel` rests on / is covered by other parts. */
export function overlapShare(t: Part, all: Part[], above: boolean): number {
  const others = all.filter((o) => o !== t && o.id !== t.id && (above ? o.base <= t.top + 1.5 && o.top > t.top + 1 : Math.abs(o.top - t.base) < 1.5 || (o.base < t.base && o.top > t.base + 0.5)));
  if (!others.length) return 0;
  const c = centroid(t.poly); let n = 0, hit = 0;
  const pts = [c, ...t.poly.filter((_, i) => i % Math.ceil(t.poly.length / 8) === 0).map((q) => [c[0] + (q[0] - c[0]) * 0.8, c[1] + (q[1] - c[1]) * 0.8] as Vec2)];
  for (const q of pts) { n++; if (others.some((o) => pointInPoly(q[0], q[1], o.poly, o.holes))) hit++; }
  return hit / n;
}

export function shrub(t: T, x: number, y: number, z: number, r: number, tall = 1) {
  const g = t.g, i = t.r.int(0, 3);
  if (tall > 1.5 && t.lod === 0) {
    const hgt = r * tall, cy = y + hgt + r * 0.1;
    g.surf('timber', '#4f4338', 0.8); g.cyl(x, y, z, 0.07 * r + 0.06, hgt + r * 0.2, 5, 0.05 * r, false);
    g.surf('foliage', GREEN[i], 0.9); g.blob(x, cy, z, r * 0.85, r * 0.6, r * 0.8, 6, 0.3, i + t.r.int(0, 9));
    const a0 = t.r.range(0, 6.28);
    for (let k = 0; k < 4; k++) {
      const a = a0 + k * 1.6 + t.r.range(-0.3, 0.3), s = r * t.r.range(0.45, 0.65), up = t.r.range(-0.45, 0.4) * r;
      g.surf('foliage', GREEN[(i + 1 + k) % 4], up < 0 ? 0.7 : 1);
      g.blob(x + Math.cos(a) * r * 0.6, cy + up, z + Math.sin(a) * r * 0.6, s, s * 0.75, s, 5, 0.35, i + 3 + k);
    }
  } else if (!t.lod) tuft(g, x, y - r * 0.3, z, r, tall, new Rng(t.r.int(0, 99999)), t.high ? 9 : 6);
  else { g.surf('foliage', GREEN[i], 0.85); g.blob(x, y, z, r, r * 0.8 * tall, r, 5, 0.3, t.r.int(0, 20), true); }
}

/** Multi-part towers share one palette unless a part was fitted on its own. */
function shared(ctx: BuildCtx, part: Part): Params {
  const b = ctx.b, q = part.p;
  if (b.parts.length === 1 || b.p.kit !== q.kit || b.override?.parts?.[part.id]) return q;
  return { ...q, glass: b.p.glass, wall: b.p.wall, mat: b.p.mat, gf: b.p.gf, glowMode: b.p.glowMode };
}

export function makeT(ctx: BuildCtx, part: Part, share: number, hero: number): T {
  const { b, g, lod } = ctx, rich = true, seed = familySeed(b.src, b.seed);
  const o = b.override ?? {}, po0 = o.parts?.[part.id] ?? {}, name = b.src.name ?? '';
  const seen = CHARACTER[b.id], fixedK = (k: keyof Params) => o[k] !== undefined || po0[k] !== undefined;
  const p0 = applyLook(shared(ctx, part), b.p.kit === 'glass' ? seen?.look : undefined, fixedK, (k) => o.x?.[k] !== undefined || po0.x?.[k] !== undefined);
  const style0 = asStyle(p0.style);
  const st0 = p0.mat !== 'glass' && p0.mat !== 'metal';
  let form: Form = p0.pattern !== 'blank' ? formOf(b.id, b.src.c, b.h, style0, st0 || p0.mat === 'metal', seed) : {};
  let ch: Resolved | null = null;
  if (form.gen) {
    const odd = /Marina Bay Sands|SkyPark|Flyer|Cloud Forest|Flower Dome/i.test(name) || b.src.district === 'gardens';
    const fixed = isKnown(name) || hasForm(b.id) || odd;
    form = { ...form };
    if (!fixed) {
      ch = resolveCharacter(b.id, style0, p0, seed, b.h, !b.fitted && !fixedK('glass') && !fixedK('wall'));
      const { mass, ...rest } = ch.form!;
      if (b.h >= 55 || (seen && b.h >= 40)) form.mass = mass;
      if (ch.keep || (seen && !rest.top)) delete form.top;
      if (ch.keep || (seen && !rest.crest)) delete form.crest;
      if (seen && rest.skirt === undefined) delete form.skirt;
      if (b.parts.length > 8) { delete form.mass; delete form.skirt; delete form.top; delete form.crest; ch.breaks = undefined; }
      if (o.roofline || po0.roofline || part.src.roofShape) delete form.top;
      if (o.x?.crest || po0.x?.crest) delete form.crest;
      if (o.mass) { delete form.mass; delete form.skirt; ch.breaks = undefined; }
      if (p0.interior === 'civic' && !seen) { delete form.mass; ch.breaks = undefined; }
      Object.assign(form, rest);
      if (ch.ends && !form.altSpec) { form.altSpec = ch.ends; form.ends = true; }
    } else { delete form.mass; delete form.skirt; delete form.top; delete form.crest; }
    const near = nearestRoute(b.src.c[0], b.src.c[1], 220);
    if (ch && near.d < 220 && near.d > 15 && form.face !== undefined) form.face = (Math.atan2(near.x - b.src.c[0], b.src.c[1] - near.z) * 180) / Math.PI;
    else if (!inSlice(b.src.c) && form.face !== undefined) { const fe = b.parts[b.main]?.edges.find((e) => e.front); if (fe) form.face = fe.bearing; }
  }
  const sv = p0.pattern !== 'blank' ? surveyOf(b) : undefined;
  if (sv) {
    form = sv.keep ? { ...form, ...sv.form } : { ...sv.form };
    if (sv.p || sv.f0 !== undefined) form.exact = true;
    if (ch && !sv.keep) ch = { ...ch, breaks: undefined, ends: undefined, crown: undefined, clad: sv.ground?.clad ?? ch.clad, cladScan: sv.ground?.scan ?? ch.cladScan };
  }
  const { facade: fx, ...over } = form.over ?? {}, pp = b.override?.parts?.[part.id] ? undefined : form.part?.(part.base, part.top, part.area), pf: Params = form.over || pp ? { ...p0, ...over, ...pp } : p0, p1 = sv ? surveyParams(sv, part, pf) : pf, style = style0, L = LOOK[style];
  const tone = rich && !form.exact && p1.pattern !== 'blank' && b.h > 50 && p1.interior === 'office' ? (b.override?.wall || b.override?.trim ? 0.7 : 1) : 0;
  const p: Params = tone && (p1.mat !== 'glass' || /ribbon|bands|grid/.test(p1.pattern)) ? { ...p1, wall: solidTone(p1.wall, tone), trim: solidTone(p1.trim, tone) } : p1;
  const fitLit = form.lit ?? (b.override?.parts?.[part.id]?.lit ?? b.override?.lit);
  const po = b.override?.parts?.[part.id];
  const own = !!po || b.p.kit !== p.kit || b.parts.length === 1;
  let floor = own ? p.floor : b.p.floor;
  if (floor > 5.2 && !b.override?.floor && !b.override?.floors) floor = L.floor;
  const v0 = b.groundY + Math.min(b.p.kit === p.kit ? b.p.gf : p.gf, b.h);
  const frit = num(p, 'frit', 0, 1);
  const stoneish = p.mat !== 'glass' && p.mat !== 'metal';
  const office = p.interior === 'office', clear = p.mat === 'glass' && p.pattern !== 'blank';
  const dash = frit >= 0.5 && !stoneish ? clamp((frit - 0.4) * (style === 'sky-garden' ? 0.2 : 0.3), 0, 0.16) : 0;
  const glazedSpandrel = clear && /mullion|fins|grid/.test(p.pattern) && (style !== 'sunshade') && (lum(p.wall) > 58 || style === 'flush' || (!!ch && (seed >>> 3) % 3 !== 0));
  const stretch = rich && !form.exact && p.pattern !== 'blank' && b.h > 50 && office ? (b.override?.glass ? 0.7 : 1) : 0;
  const glass0 = clear && !b.override?.glass ? deep(p.glass) : p.glass;
  const tuned = sv?.p ? null : ch ? glazing(glass0, ch.f0, clear && p.pattern !== 'bands') : null;
  const glass = tuned ? tuned.glass : stretch ? contrast(glass0, seed, stretch) : glass0;
  const refl = tuned ? tuned.reflect : (stoneish ? Math.min(L.reflect, 1.1) : L.reflect) * (stretch ? clamp(1 + ((lum(glass) - 92) / 60) * Math.max(0.8, stretch), 0.4, 1.5) : 1);
  // The shader merges bays into rooms of about 4.5 m; bays just over 3 m keep one room each.
  const fine = office && lod < 2 && p.group === 1 && !fx?.bay && p.bay > 2.6 && p.bay <= 4.6 && /mullion|fins|ribbon|bands/.test(p.pattern);
  const warm = office && b.override?.warm === undefined ? clamp(((seed >> 5) % 8) * 0.08, 0, 0.6) : p.warm;
  const base: Partial<FacadeSpec> = {
    floor, height: own && b.p.kit !== p.kit ? part.top : b.h, reflect: refl, frameW: L.frameW,
    wobble: clamp(L.wobble * (0.4 + frit * 0.5), 0.03, 0.15), panelVar: 0.05 + frit * 0.12, blinds: office ? clamp(L.blinds * (0.25 + frit * 0.3), 0.03, 0.14) : 0.4,
    warm,
    glow: shadeHex(p.glow, 0.4), emit: 0.85,
    // most of each office facade stays dark after hours
    ...(office && b.h >= 50 ? { lit: (fitLit !== undefined ? shaderLit(fitLit) : p.lit) * (form.lit !== undefined ? 1 : 0.72) } : office && fitLit !== undefined ? { lit: shaderLit(fitLit) } : {}),
    ...(fine ? { bay: 3.1, split: [2, p.split[1]] as [number, number] } : {}),
    zone: fine ? 4 + (seed % 2) : 3, floorRun: 2 + ((seed >> 2) % 2), freeSpandrel: true, glassSpandrel: glazedSpandrel, frit: dash,
    continuous: true,
    // the shader's own edge glow stripes every few bays; corners are lit with geometry instead
    glowMode: p.glowMode === 'edges' || p.glowMode === 'bands' ? 'none' : p.glowMode,
    ...(stretch && !clear ? { glass } : {}), ...(clear ? { glass, ...(stretch ? { wall: shadeHex(p.wall, clamp(lum(glass) / Math.max(1, lum(glass0)), 0.6, 1.5)) } : {}), frame: !b.override?.frame && glazedSpandrel && lum(p.frame) < 190 ? mixHex(p.frame, '#c4cacd', 0.25) : p.frame } : {}),
    ...(dash && !b.override?.trim ? { trim: mixHex(p.accent, p.trim, style === 'sky-garden' ? 1 : 0.2) } : {}),
  };
  // crown lighting is reserved for fitted towers and the curated signature looks
  const lit = !rich || !!over.glowMode || b.override?.glowMode !== undefined || po?.glowMode !== undefined || knownGlow(b.src.name ?? '');
  if (!lit && litCrown(p)) base.glowMode = 'none';
  if (ch) {
    Object.assign(base, ch.fx, { glass, autoRelief: false });
    if (clear && ch.fx.wall === undefined && !fixedK('wall')) base.wall = shadeHex(glass, 0.8);
  }
  if (p.pattern !== 'blank') {
    const fin = finishOf(seed, office, clear, tierOf(g) >= 2);
    Object.assign(base, fin, { wear: Math.max(p.wear, clear ? 0.2 : 0.3) });
    if (ch?.fx.panelVar !== undefined) base.panelVar = Math.max(ch.fx.panelVar, fin.panelVar!);
    if (seen?.fx) Object.assign(base, seen.fx);
    if (!ch && office) base.rooms = (['office', 'office-open', 'meeting'] as const)[(seed >>> 14) % 3];
  }
  Object.assign(base, fx);
  if (sv?.p) Object.assign(base, { glass: p.glass, wall: p.wall, frame: p.frame, trim: p.trim, bay: p.bay, split: p.split });
  if (sv?.fx) Object.assign(base, sv.fx);
  const register = calibrator((o) => ctx.spec(p, o), g, p, !!form.exact, sv?.f0 ?? (ch ? seen?.pin : undefined));
  const spec = (o: Partial<FacadeSpec> = {}) => {
    // a different pattern drops the controls chosen for the main one
    const reset: Partial<FacadeSpec> = ch && o.pattern && o.pattern !== (base.pattern ?? p.pattern) ? { strips: 0, capDepth: undefined, structure: undefined, scan: undefined, ...(o.reflect === undefined ? { reflect: 1.1 } : {}) } : {};
    const s: Partial<FacadeSpec> = { ...base, ...reset, ...o };
    if ((s.interior ?? p.interior) === 'office' && !s.open && (s.floorRun ?? 0) < 8) Object.assign(s, calmLights(s, b.seed, s.lit ?? p.lit, o.cluster !== undefined ? o.cluster < 0.4 : (seed >>> 12) % 3 === 0));
    else if ((s.interior ?? p.interior) === 'hotel') Object.assign(s, { emit: (s.emit ?? 1) * 0.8, tempMix: 0.8 });
    // a surveyed tower may be darker than the shared floor on occupancy
    if (sv?.form?.lit !== undefined && sv.form.lit < 0.07 && o.lit === undefined) s.lit = sv.form.lit;
    return register(s, o.glass === undefined && o.reflect === undefined);
  };
  // Distant cells are widened so the window grid survives the shader's distance filter.
  if (lod === 2 && p.bay < 4 && p.group === 1 && /mullion|fins|ribbon|bands/.test(p.pattern)) { const k = Math.ceil(4.5 / p.bay); base.bay = rich ? 4.2 : p.bay * k; base.split = [Math.min(8, p.split[0] * k), p.split[1]]; base.frit = (base.frit ?? 0) * 0.7; }
  const main = spec();
  const gs = num(p, 'glassSide', 0, 1);
  let side = main, sideBay = 3;
  if (gs > 0.01 && lod < 2) {
    const one = { group: 1, bay: 3, split: [2, 1] as [number, number], frit: 0 };
    if (p.pattern === 'fins') side = spec({ ...one, pattern: 'mullion', frame: mixHex(p.frame, p.glass, 0.4), frameW: 0.9, wall: shadeHex(p.glass, 0.7), win: [0.98, 0.82], glassSpandrel: true });
    else if (style === 'sky-garden' || style === 'sunshade') side = spec({ ...one, pattern: 'fins', frame: p.frame, wall: shadeHex(p.glass, 0.7), mat: 'metal', win: [0.98, 0.88] });
    else if (style === 'flush') side = spec({ ...one, pattern: 'vertical', win: [0.3, 0.94], wall: p.trim, trim: p.trim, split: [1, 2], mat: 'metal', glassSpandrel: false });
    else if (style === 'framed') side = spec({ ...one, pattern: 'ribbon', win: [0.98, 0.7], sill: 0.15, bay: 4.5, split: [3, 1], wall: shadeHex(p.glass, 0.7) });
    else side = spec({ ...one, pattern: 'fins', frame: p.frame, mat: 'metal' });
  }
  if (style === 'framed' && p.pattern !== 'fins') sideBay = 4.5;
  if (form.altSpec) { side = spec({ ...form.altSpec, frit: 0 }); sideBay = form.altSpec.bay ?? p.bay; }
  const dark = ch && lod < 2 ? spec({ ...glazing(glass, ch.f0 * 0.55, clear && p.pattern !== 'bands'), lit: 0.25, emit: 0.75, strips: 0, structure: 0, glowMode: 'none' }) : office && (lod < 2 || form.dim) && b.h > 60 ? spec({ lit: form.dim ? shaderLit(0.12) : 0.25, emit: 0.75 }) : main;
  const w0 = base.warm ?? p.warm, tenants = office && rich && b.h > 60 && !form.dim && !form.alt && !sv?.skin && seen?.feature !== 'pixels' && p.pattern !== 'blank' && b.parts.length <= 6 && (lod === 0 || part.index === hero);
  const alt = tenants ? spec({ warm: w0 < 0.45 ? clamp(w0 + 0.45, 0, 0.9) : clamp(w0 - 0.45, 0.02, 1), emit: (base.emit ?? 1) * 0.7, lit: (base.lit ?? p.lit) * 0.6, seed: b.seed + 211, cluster: 0.3 }) : main;
  const tier = tierOf(g), high = lod === 0 && tier >= 2, route = nearestRoute(b.src.c[0], b.src.c[1]).d, byRoute = route < 250;
  const cap = lod === 0 ? clamp(6000 + b.h * 110, 8000, b.parts.length > 6 ? 18000 : 24000) * (high ? (tier > 2 ? 2.2 : 1.7) : 1) * (high ? Math.max(ctx.detail, 0.9) : ctx.detail) : rich ? clamp(b.h * 6.5, 350, b.parts.length > 6 ? 900 : 1150) * (tier >= 2 ? 2 : 1) : clamp(b.h * 4, 250, 700);
  const patches = new Map<number, Patches>();
  const live = g.quality !== undefined && tier > 0 && lod < 2 && p.pattern !== 'blank' && (lod === 0 || byRoute || tier >= 2 || !!seen?.contrast);
  if (live && seen?.feature !== 'pixels' && sv?.contrast !== 0) {
    const con = sv?.contrast ?? (ch ? seen?.contrast ?? 1 : 1);
    const allow = (lod ? (tier >= 2 ? 800 : 320) : high ? (tier > 2 ? 12000 : 8000) : 2600) * share * con;
    for (const s of [main, alt, side]) {
      if (patches.has(s) || (lod && s !== main && tier < 2)) continue;
      const q = patchesFor(g, p, s, b.seed, lod ? 0 : high ? 2 : 1, s === main ? allow : allow * 0.6, con); if (q) patches.set(s, q);
    }
  }
  return {
    ctx, g, part, p: floor === p.floor && !fine ? p : { ...p, floor, bay: base.bay ?? p.bay, split: base.split ?? p.split }, style, lod, seed, r: new Rng(b.seed ^ Math.imul(part.index + 1, 0x85ebca6b)),
    v0, floor, budget: Math.max(lod ? 20 : 200, cap * share), start: g.triCount,
    cladding: wallMaterial(p.mat), stone: sv?.ground ? sv.ground.clad : stoneish ? shadeHex(p.wall, 0.85) : style === 'fins' || style === 'flush' ? '#55575a' : '#9c968e',
    glow: lit && litCrown(over.glowMode ? p : part.p), main, side, dark, alt, spec, base, hero: part.index === hero, podium: part.top < 40 && b.h > 80,
    form, rich, sideBay, ch, closeBudget: ctx.close ? (high ? (tier > 2 ? 90000 : 60000) : 20000) * share : 0, closeStart: g.closeTris, high, tier, route, patches, sv,
  };
}
