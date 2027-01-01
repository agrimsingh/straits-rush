// Generator for the concrete kit. Facade shader planes carry the windows; real precast relief
// stands in front of them, spent first on the most visible walls within a triangle budget.
import { bevelBox, closeSwap } from '../../core/detail';
import { roofMaterial, wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, area, bbox, clamp, distToRing, hexToRgb, mixHex, obbCorners, obbPoint, pointInPoly, shadeHex, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { groundStorey, isSetBack, openingsOn, reveal, roofCap, roofHeight, wallWithHoles } from '../../core/shapes';
import { at, frameBetween, frameOf } from '../../core/sink';
import type { Frame, Sink, Surf } from '../../core/sink';
import type { Edge, Hex, Material, Params, Part, Pattern, Vec2, Vec3, XValue } from '../../core/types';
import { dressOf, dressSpec, faceOf, finishOf, glazing, isCurtain, retone, schemeOf, shaped, streetLight, surveyed, topperOf } from './character';
import type { Full, Topper } from './character';
import { archHead, compose, flank } from './compose';
import type { Face, Look } from './compose';
import { attic, atticHeight, crown } from './crowns';
import { heroOf } from './heroes';
import { modularCap, modularFor, modularGround, modularWall } from './modular';
import { condenser, downlight, grad, member, stain } from './prims';
import { FORMS, serviceOnly, styleOf, useOf } from './styles';
import type { Form, Style, Use } from './styles';
import { SIGN_COLORS, bandSpec, crownColor, hoodFar, signEdge, signHost, strands } from './tower';

const num = (v: XValue | undefined, d: number, lo = 0, hi = 100) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
const AC = ['#c9c7bf', '#bdbab0', '#cfcfc9', '#aaa89f'];

/** Window rectangle inside a facade cell, mirroring the shader. [x0, x1, y0, y1] as fractions. */
function cell(pat: Pattern, win: [number, number], sill: number): [number, number, number, number] {
  let [w, h] = win, s = sill;
  if (pat === 'ribbon') w = Math.max(w, 0.97);
  if (pat === 'vertical') h = Math.max(h, 0.94);
  if (pat === 'mullion') { w = Math.max(w, 0.93); h = Math.max(h, 0.8); }
  if (pat === 'fins') { w = Math.max(w, 0.96); h = Math.max(h, 0.86); }
  if (pat === 'bands') { w = 0.98; h = Math.min(h, 0.5); }
  s = Math.min(s, 1 - h);
  if (pat === 'vertical' || pat === 'mullion' || pat === 'fins') s = (1 - h) / 2;
  return [0.5 - w / 2, 0.5 + w / 2, s, s + h];
}

function autoForm(p: Params, st: Style): Form {
  const f = p.x.form as Form;
  if (f && (f as string) !== 'auto' && (FORMS as readonly string[]).includes(f)) return f;
  if (st === 'carpark') return p.pattern === 'louvre' ? 'strip' : 'deck';
  if ((p.pattern === 'blank' || p.pattern === 'diagrid' || p.pattern === 'mullion') && !p.fins[1] && !p.ledge) return 'flat';
  if (p.fins[1] > 0 && p.ledge > 0) return 'coffer';
  if (p.fins[1] > 0 || p.pattern === 'fins') return 'fin';
  if (p.ledge > 0 && p.pattern !== 'vertical') return st === 'brutalist' || st === 'hotel' && p.pattern !== 'ribbon' ? 'coffer' : 'ledge';
  if (p.pattern === 'vertical') return st === 'clad' || st === 'ribbon' ? 'strip' : 'fin';
  if ((p.pattern === 'grid' || p.pattern === 'balcony') && (st === 'brutalist' || st === 'hotel')) return 'coffer';
  if (st === 'clad') return 'strip';
  return 'ledge';
}

interface Wall {
  e: Edge; f: Frame; s0: number; s1: number; n: number; lo: number; hi: number; prio: number; W: PartCtx; rear: boolean; d: number;
}
interface Job { ctx: BuildCtx; g: Sink; r: Rng; near: boolean; limit: number; boxes: [number, number, number, number][]; use: Use; many: boolean; lean: boolean; slots: Set<number>; faces: { L: Look; w: Face; prio: number }[]; lim: Look['lim'] }
interface PartCtx {
  j: Job; part: Part; p: Params; st: Style; form: Form; mat: Material;
  base: number; F: number; nf: number; top: number; crownH: number; par: number;
  bay: number; pat: Pattern; c: [number, number, number, number]; dep: number; fdep: number; ldep: number;
  slot: number; dslot: number; ac: number; core: number; solid: Hex; plant: number; single: boolean;
  podium: boolean; spec: (o?: Partial<FacadeSpec>) => number; wear: number; board?: [number, number];
  /** storeys above the body given to a glazed band, and recessed slot storeys */
  band: number; slots: number[];
  look?: Look; topper?: Topper | null; attic?: number;
}
const left = (j: Job) => j.limit - j.g.triCount;

/** Triangle budget for the whole building, excluding storefront infill. */
function budget(ctx: BuildCtx) {
  const b = ctx.b, k = clamp(0.55 + (b.h / 45) * 0.45 + b.src.area / 9000, 0.6, 1.25) + clamp((b.h - 60) / 60, 0, 1.3);
  // Tall towers stay at LOD1 far out, so they get a fuller mid-distance allowance.
  if (ctx.lod === 0 && ctx.parts.some((q) => schemeOf(q.p))) return ((ctx.g.quality ?? ctx.detail) > 0.9 ? 9000 : 6500) * k * clamp(ctx.detail, 0.5, 1.2);
  return (ctx.lod === 0 ? 4400 : b.h > 60 ? 480 + clamp((b.h - 60) * 1.5, 0, 120) : 400) * k * (ctx.lod === 0 ? clamp(ctx.detail, 0.4, 1.2) : 1);
}

export function generate(ctx: BuildCtx) {
  const g = ctx.g, b = ctx.b;
  const share = b.parts.length > ctx.parts.length && b.p.kit === 'concrete' ? clamp((ctx.lod ? 1 : 1.2) * ctx.parts.reduce((a, p) => a + p.area * (p.top - p.base), 0) / (b.parts.reduce((a, p) => a + p.area * (p.top - p.base), 0) || 1), 0.08, 1) : 1;
  const j: Job = { ctx, g, r: new Rng(b.seed ^ 0x5bd1), near: ctx.lod === 0, limit: g.triCount + budget(ctx) * share, boxes: b.parts.map((p) => bbox(p.poly)), use: useOf(b.src, b.h), many: b.parts.length > 14, slots: new Set(), faces: [], lim: { base: 0, close: g.closeTris + ((ctx.g.quality ?? ctx.detail) > 0.9 ? 13000 : 7000) * clamp(ctx.detail, 0.5, 1.2) * share * (b.h > 60 ? 1.4 : 1) },
    lean: ctx.lod > 0 && b.parts.reduce((a, q) => a + q.poly.length, 0) > 80 };
  j.lim.base = j.limit;
  const walls: Wall[] = [], keep = g.baseSlot;
  for (const part of ctx.parts) {
    let q = part; const o = b.override, po = o?.parts?.[part.id], p = part.p;
    // A fitted wall colour outranks the OSM tint core applies per part.
    if (o?.wall && po?.wall === undefined && !po?.style && p.mat !== 'glass' && p.wall !== b.p.wall) q = { ...q, p: { ...q.p, wall: b.p.wall } };
    if (po && !po.x?.form && ((po.fins?.[1] ?? 0) > 0 || (po.ledge ?? 0) > 0 || (po.pattern && po.pattern !== b.p.pattern))) q = { ...q, p: { ...q.p, x: { ...q.p.x, form: 'auto' } } };
    if (heroOf(b.id)?.wrap === part.id && !po?.x?.form) q = { ...q, p: { ...q.p, x: { ...q.p.x, form: 'flat' } } };
    const toned = retone(b.src, part.id, q.p, o); if (toned !== q.p) q = { ...q, p: toned };
    // Parts delegated by another kit's fitted building keep the classic treatment.
    if (o && b.p.kit !== 'concrete' && schemeOf(q.p) && shaped(o) && !po?.x?.scheme) q = { ...q, p: { ...q.p, x: { ...q.p.x, scheme: 'none' } } };
    buildPart(j, q, walls);
  }
  j.faces.sort((a, c) => c.prio - a.prio);
  let fw = j.faces.reduce((a, q) => a + q.prio, 0);
  for (const q of j.faces) {
    g.baseSlot = q.L.slot;
    q.w.allow = j.near ? Math.max(150, (left(j) * q.prio) / fw) : Math.max(0, ((left(j) - 60) * 0.6 * q.prio) / fw);
    compose(q.L, q.w); fw -= q.prio;
  }
  walls.sort((a, c) => c.prio - a.prio);
  // Share what is left by wall weight, favouring the front; leftovers roll on to later walls.
  const wt = (w: Wall) => w.prio * w.prio * Math.sqrt((w.s1 - w.s0) * (w.hi - w.lo) + 1);
  let tot = walls.reduce((a, w) => a + wt(w), 0);
  for (const w of walls) {
    const q = wt(w); if (tot <= 1e-9) break;
    if (left(j) < 20 && !(j.near && w.W.form === 'hood' && left(j) > -800)) { tot -= q; continue; }
    g.baseSlot = w.W.slot;
    if (w.W.form === 'hood' && !w.rear && w.n && !w.e.hole) relief(w, Math.max(left(j) * 0.5, w.n * 12));
    else relief(w, Math.min(left(j), ((left(j) * q) / tot) * 1.15));
    tot -= q;
  }
  g.baseSlot = keep;
}

/** Shader wear. Balconies keep solid concrete balustrades, which the shader ties to wear >= 0.25. */
const wearOf = (p: Params, pat: Pattern) => Math.min(0.75, Math.max(pat === 'balcony' && p.wear >= 0.25 ? 0.26 : 0, Math.round((p.wear * (p.mat === 'granite' || p.mat === 'metal' || p.mat === 'tile' ? 0.8 : 0.9)) * 20) / 20));

/** Height up to which another part of this building hides the wall outside edge e. */
function hiddenTo(j: Job, part: Part, e: Edge): number {
  const ps = j.ctx.b.parts;
  if (ps.length < 2 || ps.length > 30) return -1e9;
  let best = -1e9;
  for (let i = 0; i < ps.length; i++) {
    const o = ps[i]; if (o.index === part.index || o.y0 > part.y0 + 1.5 || o.y1 <= part.y0 + 1) continue;
    const bx = j.boxes[i]; if (e.a[0] < bx[0] - e.len - 1 || e.a[0] > bx[2] + e.len + 1 || e.a[1] < bx[1] - e.len - 1 || e.a[1] > bx[3] + e.len + 1) continue;
    let all = true;
    for (const t of [0.15, 0.5, 0.85]) if (!pointInPoly(e.a[0] + e.t[0] * e.len * t + e.n[0] * 0.4, e.a[1] + e.t[1] * e.len * t + e.n[1] * 0.4, o.poly, o.holes)) { all = false; break; }
    if (all) best = Math.max(best, o.y1);
  }
  return best;
}

function deckColor(p: Params): { mat: Material; color: Hex } { return { mat: p.roofMat === 'glass' ? 'glass' : roofMaterial(p.roofMat), color: p.roof }; }

function buildPart(j: Job, part: Part, walls: Wall[]) {
  const { ctx, g, near } = j, b = ctx.b, p = part.p, st = styleOf(p.style);
  const H = part.y1 - part.y0;
  const mat = wallMaterial(p.mat);
  const r = new Rng(b.seed + part.index * 977 + 3);
  if (part.poly.length < 3 || H < 0.05) return;
  if (!near && (part.area < 40 && b.parts.length > 8 || j.lean && (part.area < 100 && part.top < b.h * 0.8 || H < 2)) && part.index !== b.main) return;
  if (!part.onGround) { if (p.glowMode === 'soffit') { g.baseSlot = ctx.spec(p, { glowMode: 'none' }); g.surf({ mat: 'concrete', color: mixHex(p.wall, p.glow, 0.35), glow: 0.15, ao: 0.8 }); } else g.surf(mat === 'metal' ? 'metal' : 'concrete', shadeHex(p.wall, 0.8), 0.55); g.cap(part.poly, part.y0, part.holes, true); }
  const yStart = part.onGround ? ctx.skirtY : part.y0;

  // Slivers, slabs and clutter parts: plain masses.
  const tiny = H < 2.2 || part.area < 10 || part.obb.hv < 1.1 || (j.many && part.area < 150) || (!near && b.parts.length > 8 && (part.area < 200 || left(j) < 30) && part.index !== b.main && part.top < b.h * 0.8 && !(H > 20 && part.area > 120));
  if (tiny && !(part.onGround && ctx.frontages.some((q) => q.part === part.index))) {
    const poly = !near && part.poly.length > (j.lean ? 6 : 12) ? simplify(part.poly, j.lean ? 3 : 1.5) : part.poly;
    g.surf(mat, p.wall); g.walls(poly, yStart, part.y1);
    g.surf(deckColor(p)); g.cap(poly, part.y1);
    return;
  }
  const hero = heroOf(b.id);
  const host0 = (b.override?.label || hero) && p.label ? signHost(b.parts, hero?.signOn) : null;
  const keepFull = part.index === host0?.index || (part.top > 60 && H > 25 && part.poly.length <= 40 && (!!hero || strands(p, 20).piers > 0 || strands(p, 20).deck > 0));
  if (!near && !keepFull && (part.poly.length > 40 || j.lean && part.poly.length > 4) && !part.holes.length) {
    const poly = simplify(part.poly, j.lean ? 3 : 2.5), slot = p.x.form === 'hood' && H > 20 && !schemeOf(p) ? hoodFar(ctx, p, p.floor) : schemeOf(p) && !hero && !b.override?.parts?.[part.id] ? ctx.spec(p, { ...dressSpec(dressOf(b, part.id, p), p.interior), floor: p.floor }) : ctx.spec(p), v0 = part.onGround ? b.groundY + ctx.plan.height : part.y0;
    const cr = part.top > 60 && part.top > b.h * 0.8 ? Math.min(num(p.x.crown, 0, 0, 12), H * 0.3) : 0;
    g.facade(slot); g.walls(poly, yStart, part.y1 - cr, 0, 0.8, 1, v0);
    if (cr) { g.surf(mat, crownColor(ctx, part)); g.walls(poly, part.y1 - cr, part.y1); }
    const n0 = Math.floor((part.y1 - cr - v0) / p.floor), st0 = strands(p, n0);
    if (st0.deck) { g.facade(bandSpec(ctx, p, p.floor)); g.sweep(poly, part.y1 - cr, [[0.2, -st0.deck * p.floor], [0.2, 0]]); }
    if (st0.slots.length) { g.surf('concrete', '#34363a'); for (const k of st0.slots) g.sweep(poly, v0 + k * p.floor, [[0.15, 0], [0.15, p.floor]]); }
    g.surf(deckColor(p)); g.cap(poly, part.y1);
    return;
  }

  const rh = roofHeight(part);
  const crownRoof = p.roofline === 'crown';
  const top = p.roofline === 'crown' ? part.y1 : part.y1 - rh;
  const maxTop = b.h;
  const po = b.override?.parts?.[part.id];
  const podium = b.parts.length > 1 && part.onGround && part.top < Math.min(36, maxTop * 0.55) && maxTop > 35 && !b.override?.parts?.[part.id];
  let form = autoForm(p, st), bay = p.bay, pat = p.pattern, win = p.win, sill = p.sill, split = p.split, group = p.group;
  const scheme = hero || po || p.x.deckBand || p.x.slots || p.x.segments ? null : schemeOf(p);
  if (podium && !scheme && (st === 'hotel' || st === 'brutalist' || st === 'clad')) {
    form = 'strip'; bay = Math.max(p.bay, 6); pat = 'grid'; win = [0.78, 0.6]; sill = 0.2; split = [3, 1]; group = 1;
  }
  if (st === 'carpark' && form === 'strip') pat = 'louvre';
  if (form === 'deck') { pat = 'grid'; win = [1, Math.min(win[1], 0.66)]; sill = Math.min(sill, 0.2); split = [1, 1]; group = 1; }
  let dep = num(p.x.relief, 0.5, 0, 2);
  if (form === 'flat') dep = 0;
  const fdep = p.fins[1] > 0 ? Math.min(p.fins[1], 2.5) : form === 'ledge' ? Math.min(dep, 0.5) : dep;
  const ldep = p.ledge > 0 ? Math.min(p.ledge, 2.5) : dep;
  dep = Math.min(part.obb.hv * 0.3, dep);

  // Ground storey
  let base = part.y0, single = false;
  const gh = ctx.plan.height;
  const isDeck = form === 'deck';
  const body0 = part.onGround ? b.groundY + gh : part.y0;
  const stacked = b.parts.length > 1 && part.covered.length > 0 && part.covered.reduce((a, c) => a + area(c), 0) > part.area * 0.5;
  const topper = scheme && !rh && !crownRoof && !podium && !part.covered.length && part.top >= maxTop * 0.8 && part.area > 90 && part.obb.hv > 3 && p.top !== 'helipad' && p.top !== 'pool' ? topperOf(p) : null;
  const att = part.holes.length || part.obb.hv < 5 ? 0 : topper === 'attic' && scheme && surveyed(b)?.crown ? num(p.x.crown, 0, 0, 12) : atticHeight(topper, top - body0, p.floor);
  const crownK = scheme ? (att || (topper === 'plant' || topper === 'flat' ? num(p.x.crown, 0, 0, 12) : 0)) : crownRoof ? rh : podium || (stacked && !b.override?.parts?.[part.id]?.x?.crown) || (b.parts.length > 1 && part.top < maxTop * 0.8 && !(hero?.cap && hero.parts?.[part.id]?.x?.crown)) ? 0 : num(p.x.crown, 0, 0, 12);
  const avail0 = top - body0;
  let crownH = att || Math.max(0, Math.min(crownK, avail0 * (host0?.index === part.index && !part.onGround ? 0.5 : 0.3)));
  const mod = near ? modularFor(ctx, part) : null;
  if (part.onGround) {
    if (mod) base = modularGround(mod);
    else if ((isDeck && !ctx.frontages.length) || (avail0 - crownH < Math.min(2.3, p.floor * 0.7) && !ctx.plan.walkable)) { single = true; base = b.groundY; }
    else base = ground(j, part, st, mat);
  }
  const avail = top - base - crownH;
  if (avail < 0.6) { g.surf(mat, p.wall); g.walls(part.poly, base, part.y1); g.surf(deckColor(p)); g.cap(part.poly, part.y1, part.holes); return; }
  const own = b.parts.length > 3 && !b.override?.parts?.[part.id] && Math.abs(p.floor - b.p.floor) < 0.8 ? b.p.floor : p.floor;
  const target = podium ? Math.max(own, 4.2) : Math.max(own, 2);
  let nf = Math.max(1, Math.round(avail / target)), F = avail / nf;
  // Keep specs few on complex masses: hold the storey height and give the remainder to the fascia.
  const multi = b.parts.length > 3;
  let Fq = Math.round(F * 100) / 100;
  if (multi && avail >= target) { nf = Math.floor(avail / target); F = Fq = target; crownH += avail - nf * F; }
  else if (multi) Fq = target; // a single squat storey shares the common spec
  const hq = multi ? Math.round(maxTop) : Math.round(part.top);
  const carpark = st === 'carpark';
  const D = scheme ? dressOf(b, part.id, p) : null, sv = scheme ? surveyed(b) : undefined;
  const fresh: Partial<FacadeSpec> = D ? { ...dressSpec(D, p.interior), ...streetLight(p, b.override) } : {};
  const spec = (o: Partial<FacadeSpec> = {}) => ctx.spec(p, {
    wear: wearOf(p, pat), wobble: 0.25, reflect: 0.95, ...(p.interior === 'office' && !carpark ? { zone: 3, floorRun: 2, panelVar: 0.25 } : {}), ...(p.glowMode === 'soffit' ? { glowMode: 'none' as const } : {}), bay, floor: Fq, pattern: pat, win, sill, split, group, height: hq, recess: isDeck ? 0.6 : Math.min(p.recess, 0.6), ...(D ? fresh : {}),
    ...(carpark ? { reflect: 0, blinds: 0, glass: '#3a3a38', depth: 10, wobble: 0, ...(pat === 'louvre' ? {} : { trim: '#8a8781', frameW: 0.4 }) } : {}), ...o,
  });
  const crowded = j.slots.size >= 5 || (multi && part.index !== b.main && form !== 'hood' && !isDeck);
  const hooded = form === 'hood' && nf >= 6 && !scheme;
  if (crowded && form === 'hood') form = 'coffer';
  const gilt = hero?.gilded === part.id;
  const wrap = hero?.wrap === part.id && (pat === 'ribbon' || pat === 'bands');
  const slot = (!near || form !== 'hood') && hooded ? hoodFar(ctx, p, Fq) : wrap ? spec({ continuous: true, frame: p.glass, frameW: 0.3, split: [1, 1], blinds: 0, reflect: 0.5, recess: 0.5 }) : gilt ? spec({ warm: 1, lit: Math.max(p.lit, 0.45), emit: 1.1, recess: 0.6 }) : spec();
  j.slots.add(slot);
  const dslot = !near || dep <= 0 || crowded || scheme ? slot
    : form === 'hood' ? spec({ pattern: 'blank', wall: shadeHex(p.wall, 0.72) })
    : isDeck ? spec({ win: [1, 1], sill: 0, bay: 8, recess: 0, frameW: 0, interior: 'carpark', lit: p.lit * 0.45 })
    : pat !== 'balcony' && pat !== 'corridor' && pat !== 'louvre' ? spec({ recess: 0 }) : slot;
  j.slots.add(dslot);
  g.baseSlot = slot;
  const c = cell(pat, win, sill);
  const par = att ? 1 : topper === 'hip' ? 0.3 : p.roofline === 'flat' && !podium ? 0.3 : crownK > 1.5 && crownH > 1.5 ? 0 : 1.1;
  const shadeWall = pat === 'bands' || pat === 'corridor' ? p.trim : pat === 'grid' ? mixHex(p.wall, p.trim, 0.35) : p.wall;
  const feat = strands(p, nf, hero?.collar), full = nf;
  nf -= feat.deck + feat.collar;
  const W: PartCtx = {
    j, part, p, st, form, mat, base, F, nf, top, crownH, par, bay, pat, c, dep, fdep: Math.min(fdep, part.obb.hv * 0.3), ldep: Math.min(ldep, part.obb.hv * 0.35),
    slot, dslot, ac: num(p.x.ac, 0.1, 0, 1), core: num(p.x.core, 0.15, 0, 1), solid: shadeWall, podium, spec, wear: p.wear, plant: -1, single, band: feat.deck, slots: feat.slots,
  };

  const yEnd = base + full * F;
  const looks = new Map<string, Look>();
  const makeLook = (d: Full, main: boolean): Look => {
    const sc = d.scheme, curtain = isCurtain(d), scan = sc === 'curtain' ? (d.scan ?? (d.mat === 'metal' ? 'paint' : undefined)) : finishOf(d);
    const wm: Material = d.mat === 'metal' && scan === 'paint' ? 'paint' : wallMaterial(d.mat);
    const ds = main ? {} : { glassSpandrel: false, capDepth: undefined, frameW: undefined, frit: undefined, freeSpandrel: undefined, ...dressSpec(d, p.interior) };
    const sp = (o: Partial<FacadeSpec> = {}) => spec({ ...ds, ...o });
    const wall: Surf = { mat: wm, color: d.wall, scan, rough: 0.3 }, inner = sc === 'gallery' ? mixHex(d.wall, '#6a6c6c', 0.4) : mixHex(d.accent, '#3a3c3e', 0.55);
    const sl = sc === 'gallery' ? sp({ wall: inner }) : sv?.special === 'honglim' ? sp({ pattern: 'grid', win: [0.97, 0.9], sill: 0.05, split: [4, 1], wall: '#a8aaa6', trim: '#b8bab6', ...glazing('#6a7a78', 0.24, false), blinds: 0.8 }) : main ? slot : sp();
    const alt = sc === 'portal' ? sp({ wall: inner, trim: inner, mat: 'plaster', scan: undefined })
      : sc === 'oriel' ? sp({ win: [0.84, 0.7], sill: 0.18, wall: d.trim, split: [3, 1] })
      : sc === 'bays' ? sp({ wall: shadeHex(d.wall, 0.9) })
      : sc === 'panels' ? sp({ pattern: 'grid', win: [0.97, 0.85], sill: 0.08, split: [2, 1], wall: '#3a3634', trim: '#3a3634', mat: 'plaster', scan: undefined }) : sl;
    const lp: Params = main ? p : { ...p, wall: d.wall, trim: d.trim, accent: d.accent, glass: d.glass, frame: d.frame };
    return { ctx, g, p: lp, scheme: sc, near, rich: (ctx.g.quality ?? ctx.detail) > 0.9, F, nf, bay: d.bay, c: cell(d.pat, d.win, d.sill), dep: Math.min(d.dep, part.obb.hv * 0.3, 1.6), slot: sl, alt, spec: sp, wall,
      trim: { mat: wm, color: d.trim, scan, rough: 0.25 }, accent: { mat: 'plaster', color: d.accent, rough: 0.3 }, metal: { scan: 'aluminium', color: '#8a8e92', rough: 0.5 }, inner, v: d.v, flip: (b.seed & 2) === 2,
      lim: j.lim, reach: (ctx.g.quality ?? ctx.detail) > 0.9 ? 45 : 30, ac: d.ac, d, curtain, special: sv?.special };
  };
  if (D) {
    W.look = makeLook(D, true); W.slot = W.look.slot; g.baseSlot = W.slot;
    W.topper = topper === 'attic' && !att ? 'flat' : topper; W.attic = att;
  }
  const front = part.edges.find((e) => e.front) ?? part.edges[0];
  const slim = part.obb.hu > part.obb.hv * 1.45;
  const acWall = p.x.rear !== false && p.x.rear !== 'false';
  const ends = (p.x.ends === true || p.x.ends === 'true') && slim;
  const edges = part.holeEdges.length ? [...part.edges, ...part.holeEdges] : part.edges;
  // Plant floor on tall offices
  const plant = !scheme && !feat.slots.length && nf >= 14 && (st === 'clad' || st === 'fins' || st === 'ribbon') && !podium && form !== 'deck' && (b.seed & 3) === 1 && !b.override?.pattern ? Math.floor(nf * (0.4 + ((b.seed >> 3) & 7) / 40)) : -1;
  const flip = (b.seed & 2) === 2;
  let coreDone = 0;
  W.plant = plant;
  const order = edges.slice().sort((a, c2) => c2.len - a.len);
  for (const e of order) {
    if (e.len < 0.03) continue;
    const abutY = Math.max(e.ctx.abut > 0 ? b.groundY + e.ctx.abut - 0.3 : -1e9, hiddenTo(j, part, e));
    const f = frameOf(e, base);
    const yLo = single ? ctx.skirtY : base;
    const hi = nf * F, hiC = yEnd - base, capTop = top - base + (near || part.area > 300 ? par : 0);
    let lo = Math.max(yLo, abutY) - base;
    if (mod) { lo = Math.max(lo, modularWall(ctx, e, f, lo, F, nf, capTop, nf === full && !att)); if (lo >= capTop - 0.01) continue; }
    // Backfill hidden stretches cheaply so mismatched neighbours never open a gap.
    if (near && abutY > yLo && e.len > 1) { g.surf(mat, shadeHex(p.wall, 0.9)); g.rect(f, 0, yLo - base, e.len, Math.min(lo, capTop)); }
    if (abutY >= top + par) continue;
    const along = Math.abs(e.t[0] * part.obb.u[0] + e.t[1] * part.obb.u[1]);
    const dot = e.n[0] * front.n[0] + e.n[1] * front.n[1];
    const rear = acWall && !e.hole && dot < -0.7 && e.ctx.roadClass <= 2 && part.onGround;
    const party = e.ctx.abut >= 3 && top - abutY < 10;
    // crown fascia and parapet
    if (feat.deck && lo < hiC) {
      const yb = hi + feat.collar * F;
      if (feat.collar) {
        g.surf(mat, W.solid); g.rect(f, 0, Math.max(lo, hi), e.len, yb);
        // a thin dark vent line along the collar
        if (lo < yb - F) { g.surf('concrete', '#4a4c50'); g.rect(f, 0, yb - F * 0.75, e.len, yb - F * 0.55, 0.05); }
      }
      g.facade(bandSpec(ctx, p, F)); g.rect(f, 0, Math.max(lo, yb), e.len, hiC, 0, [e.s0, -yb]);
    }
    if (att) { if (lo < hiC + par) { g.surf(mat, p.trim); g.rect(f, 0, Math.max(lo, hiC), e.len, hiC + par); } }
    else if (lo < capTop && capTop > hiC) {
      const cc = st === 'institutional' && j.use === 'school' ? p.trim : crownColor(ctx, part);
      if (W.look) { g.surf({ ...W.look.wall, color: cc }); g.rect(f, 0, Math.max(lo, hiC), e.len, capTop, 0, [e.s0, base - g.groundY]); }
      else {
      if (crownH > 0.1) blank(W, f, 0, e.len, Math.max(lo, hiC), top - base, 0, r, cc, e.s0);
      if (capTop > top - base) { const y = Math.max(lo, top - base); g.surf(mat, cc); g.rect(f, 0, y, e.len, capTop, 0, [e.s0, base - g.groundY]); }
      }
    }
    if (lo >= hi - 0.05) continue;
    if (wrap) { g.facade(slot); g.rect(f, 0, lo, e.len, hi, 0, [e.s0, 0]); continue; }
    if (W.look && !single) {
      let L = W.look;
      const face = sv?.faces?.find((q) => Math.abs(((e.bearing - q.at + 540) % 360) - 180) < 35);
      if (face && D) { const key = String(face.at); L = looks.get(key) ?? makeLook(faceOf(b, D, face.d), false); looks.set(key, L); }
      const along0 = Math.abs(e.t[0] * part.obb.u[0] + e.t[1] * part.obb.u[1]);
      const endWall = ends && along0 < 0.5 && !e.front && !e.hole && e.len < part.obb.hu * 1.2;
      const minLen = sv ? 3.5 : 5;
      if (!party && (e.len < minLen || e.curved) && (L.curtain || (e.len >= 1.6 && !e.curved && part.edges.length > 8) || (e.curved && sv))) {
        // short and curved stretches carry the same facade, so folded plans never go blank
        if (lo < 0) { g.surf(L.wall); g.rect(f, 0, lo, e.len, 0); }
        if (L.curtain) {
          const ft = lo <= 0.05 ? Math.min((L.d.foot ?? 0) * F, hi * 0.3) : 0, hd = Math.min((L.d.head ?? 0) * F, hi * 0.3);
          g.surf(L.wall); if (ft) g.rect(f, 0, 0, e.len, ft); if (hd) g.rect(f, 0, hi - hd, e.len, hi);
          g.facade(L.slot); g.rect(f, 0, Math.max(lo, ft), e.len, hi - hd, 0, [e.s0, 0]);
        }
        else g.facadeRect(f, L.slot, L.bay, 0, Math.max(lo, 0), e.len, hi, 0, 0, 0.95, 0.95);
        continue;
      }
      if (party || (e.len < Math.min(4, minLen) && !e.curved)) { flank(L, f, 0, e.len, lo, hi, b.seed + e.i, !e.hole); continue; }
      if (!e.curved && !e.hole && e.len >= minLen && !rear) {
        const prio = 0.4 + e.rank + (e.front ? 0.6 : 0);
        const maxBack = part.holes.length ? 0 : clamp(Math.min(part.obb.hv * 0.15, e.len * 0.08), 0, 1.2);
        j.faces.push({ L, prio: prio * Math.sqrt(e.len), w: { e, f, lo, maxBack, allow: 0, flank: endWall && e.len > 7 } });
        continue;
      }
    }
    if (party || pat === 'blank' || (e.len < Math.max(1.6, bay * 0.45) && !e.curved)) {
      const holes = single && near ? openingsOn(ctx, part, e, base) : [];
      if (holes.length) { g.surf(mat, W.solid); wallWithHoles(ctx, f, 0, lo, e.len, hi, holes); continue; }
      blank(W, f, 0, e.len, lo, hi, 0, r, W.solid, e.s0);
      if (pat === 'blank' && near && !party && e.len > 4) vents(W, f, lo, hi, r);
      if (!e.hole && e.len > 6 && hi - lo > 5 && (pat === 'blank' || party)) articulate(W, f, 0, e.len, lo, hi);
      continue;
    }
    // Sawtooth faces: every other tooth is a solid pier.
    if (feat.piers && e.len < 7 && !e.hole && e.i % 2 === 1 && part.edges.length > 12) { blank(W, f, 0, e.len, lo, hi, 0, r, W.solid, e.s0); continue; }
    if (e.curved || e.len < bay * 0.75) {
      g.facade(slot);
      if (single && near) wallWithHoles(ctx, f, 0, lo, e.len, hi, openingsOn(ctx, part, e, base), 0, (a, c4, d4, h4) => g.rect(f, a, c4, d4, h4, 0, [e.s0, 0]));
      else g.rect(f, 0, lo, e.len, hi, 0, [e.s0, 0]);
      if (feat.slots.length) slotBands(W, f, 0, e.len, lo);
      if (near && e.curved && form !== 'flat' && ldep > 0.1 && !e.hole && form !== 'fin') walls.push({ e, f, s0: 0, s1: e.len, n: 0, lo: Math.max(lo, 0), hi, prio: 0.3 + e.rank, W, rear: false, d: 0 });
      continue;
    }
    // short ends of a slab
    const isEnd = (ends || (W.core > 0.6 && slim)) && along < 0.5 && !e.front && !e.hole && e.len < part.obb.hu * 1.2;
    let m0 = 0, m1 = 0, reps = 0;
    if (!e.hole && e.len > 2.2 * bay && e.len > 5) {
      const m = clamp((form === 'coffer' || form === 'fin' ? 0.5 : 0.7) + W.core * 1.5, 0.4, e.len * 0.12);
      m0 = m1 = form === 'deck' ? Math.min(2.6, e.len * 0.15) : m;
      // Long slabs with a heavy core setting repeat solid service strips along the wall.
      reps = W.core >= 0.6 && e.len > 45 && !e.hole && !single && !isDeck && form !== 'hood' && abutY < base + 1 ? Math.max(2, Math.round(e.len / 32)) : 0;
      const bigCore = !reps && W.core >= 0.2 && e.len > 16 && coreDone < 3 && (e.ctx.abut < 2);
      if (bigCore && (st !== 'ribbon' || e.len > 30)) {
        const cw = clamp(e.len * (0.08 + W.core * 0.22), 3, 12);
        if (flip !== (e.i % 2 === 1)) m0 = cw; else m1 = cw;
        coreDone++;
      }
      if (isEnd) { const keep = Math.max(1.5, e.len * (st === 'carpark' ? 0.7 : b.override?.x?.ends !== undefined ? 0.22 : 0.4)); m0 = m1 = (e.len - keep) / 2; if (form === 'deck') m0 = m1 = m; }
    }
    const col = W.solid;
    const strips: [number, number][] = [];
    if (feat.piers && e.len > 24 && !e.hole && !isEnd && !single) {
      reps = Math.max(2, Math.round(e.len / feat.piers)); const seg = e.len / reps, cw = seg * 0.3;
      for (let q = 0; q < reps; q++) { const a = q * seg; strips.push([a + cw / 2, a + seg - cw / 2]); blank(W, f, a, a + cw / 2, lo, hi, 0, r, col, e.s0); blank(W, f, a + seg - cw / 2, a + seg, lo, hi, 0, r, col, e.s0); }
      m0 = m1 = 0;
    } else if (reps) {
      const cw = clamp(2 + W.core * 6, 3, 8), seg = (e.len - m0 - m1 - cw * reps) / reps;
      for (let q = 0; q < reps; q++) strips.push([m0 + cw + q * (seg + cw), m0 + (q + 1) * (seg + cw)]);
      for (let q = 0; q < reps; q++) { const a = strips[q][0] - cw; blank(W, f, a, a + cw, lo, hi, 0, r, b.override?.accent !== undefined ? p.accent : col, e.s0); }
    } else strips.push([m0, e.len - m1]);
    const width = e.len - m0 - m1;
    const n = Math.max(1, Math.round(width / (isEnd ? Math.min(bay, 2) : bay)));
    const prio = (e.hole ? 0.1 : 0.2 + e.rank + (e.front ? 0.5 : 0) + (dot > 0.5 ? 0.2 : 0) - (rear ? 0.25 : 0)) * (0.6 + Math.min(1, width / 30)) - Math.max(0, abutY - base) / 100;
    const lo2 = Math.max(0, Math.ceil((lo - 0.05) / F - 0.02)) * F;
    const w: Wall = { e, f, s0: m0, s1: e.len - m1, n, lo: lo2, hi, prio: prio + (W.part.index === b.main ? 0.05 : 0), W, rear, d: 0 };
    if (form === 'deck' && near && !e.hole && width > 5 && part.obb.hv > 6 && abutY < base + 1 && e.len > 9 && left(j) > 400) {
      w.d = -Math.min(2.5, Math.max(1, dep * 2), m0, m1);
      deck(w);
      for (const [a, c3] of [[0, m0], [e.len - m1, e.len]]) blank(W, f, a, c3, lo, hi, 0, r, c3 - a > 4 ? p.accent : col, e.s0);
      continue;
    }
    const accented = (st === 'carpark' && !isEnd) || j.use === 'fire' || (b.override?.accent !== undefined && (st === 'ribbon' || st === 'brutalist' || st === 'hotel' || st === 'fins'));
    const colM = accented ? p.accent : col;
    const cut = single && near && (m0 > 0 || m1 > 0) && openingsOn(ctx, part, e, base).some((o) => o.s0 < m0 || o.s1 > e.len - m1);
    if (cut) {
      g.surf(mat, col); const holes = openingsOn(ctx, part, e, base);
      wallWithHoles(ctx, f, 0, lo, m0, hi, holes); wallWithHoles(ctx, f, e.len - m1, lo, e.len, hi, holes);
    } else {
      blank(W, f, 0, m0, lo, hi, 0, r, m0 > 2.5 ? colM : col, e.s0);
      blank(W, f, e.len - m1, e.len, lo, hi, 0, r, m1 > 2.5 ? colM : col, e.s0);
      if (!e.hole && hi - lo > 8) { if (m0 > 2.8) articulate(W, f, 0, m0, lo, hi); if (m1 > 2.8) articulate(W, f, e.len - m1, e.len, lo, hi); }
    }
    for (const [q0, q1] of strips) {
      const wq = q1 - q0, nq = reps ? Math.max(1, Math.round(wq / bay)) : n;
      const ww: Wall = reps ? { ...w, s0: q0, s1: q1, n: nq } : w;
      const k = (nq * bay) / wq, uv: [number, number, number] = [-q0 * k, 0, k];
      const relieved = form !== 'flat' && form !== 'strip' && form !== 'deck' && dep > 0.1 && !e.hole && !rear, useD = near && relieved;
      g.facade(useD ? dslot : slot);
      // LOD1 carries the same darkening that deep relief gives at LOD0.
      const deep = relieved && form !== 'hood' ? 0.88 : 1;
      const under = lo < -0.01 && !near ? lo : Math.max(lo, 0);
      if (lo < -0.01 && near) { g.surf(mat, col); g.rect(f, q0, lo, q1, 0); g.facade(useD ? dslot : slot); }
      if (single && near) {
        const holes = openingsOn(ctx, part, e, base);
        if (holes.length) wallWithHoles(ctx, f, q0, 0, q1, hi, holes, 0, (a, c4, d4, h4) => g.rect(f, a, c4, d4, h4, 0, uv));
        else g.rect(f, q0, 0, q1, hi, 0, uv);
        ww.lo = F;
      } else if (plant > 0 && plant * F > under && (near || part.top > 60)) {
        g.rect(f, q0, under, q1, plant * F, 0, uv, deep, deep);
        g.surf('louvre', mixHex(p.wall, '#3c3d3e', 0.55), 0.9); g.rect(f, q0, plant * F, q1, plant * F + F); g.facade(useD ? dslot : slot);
        g.rect(f, q0, plant * F + F, q1, hi, 0, uv, deep, deep);
      } else g.rect(f, q0, under, q1, hi, 0, uv, part.top > 50 && part.onGround ? deep * 0.8 : deep, deep);
      if (feat.slots.length) slotBands(W, f, q0, q1, lo);
      if (near && !isEnd && ww.hi - ww.lo > 1) walls.push(ww);
      else if (!near && form !== 'flat' && (dep > 0.3 || form === 'hood') && !e.hole && (wq > 10 || (reps && wq > 4) || hero?.gilded === part.id) && (prio > 0.6 || part.top > 60 || (b.p.kit !== 'concrete' && wq > 15))) walls.push(ww);
    }
    // big corner accent strip for institutional
    if (near && st === 'institutional' && (m0 > 2.5 || m1 > 2.5) && !e.hole) {
      g.surf('paint', p.accent); const a = m0 > 2.5 ? m0 - 0.9 : e.len - m1; if (!cut) g.rect(f, a, Math.max(lo, 0), a + 0.9, hi, 0.03);
    }
  }
  if (single && front.ctx.abut < 1) {
    if (near && pat !== 'blank' && serviceOnly(b, p) && !carpark) { g.surf(mat, W.solid); g.rect(frameOf(front, base), 0, 0, front.len, F, 0.03); }
    serviceDoors(j, part, front, F);
  }

  // Name on the crown or parapet of the main tall part.
  const mainTall = signHost(b.parts, hero?.signOn);
  const named = !!b.override?.label || !!hero || SIGN_COLORS[p.x.signColor as string] !== undefined;
  const host = named && part.index === mainTall.index ? signEdge(part, b.override?.parts?.[part.id]?.front ?? hero?.signFace) : front;
  if (p.label && part.index === mainTall.index && part.top > 14 && host.len > 10 && host.ctx.abut < part.top - 8 && (near || part.top > 40)) {
    const f = frameOf(host, yEnd);
    const hgt = Math.min(crownH > 1.5 ? crownH * (named ? 0.8 : 0.5) : named ? 2.4 : 1.4, named ? 4 : 2.6), asp = named ? 0.72 : 0.62, len = Math.min(host.len * (named ? 0.92 : 0.7), p.label.length * hgt * asp);
    const hh = len / (p.label.length * asp);
    const c0 = host.len / 2 + (flip ? 1 : -1) * Math.max(0, (host.len * 0.8 - len) / 2) * (crownH > 1.5 && !named ? 1 : 0);
    const fg = SIGN_COLORS[p.x.signColor as string] ?? hero?.sign ?? (lum(p.wall) > 0.55 ? (st === 'hotel' || st === 'clad' ? '#b59a62' : '#3a3d40') : '#d8d4ca');
    const text = st === 'hotel' || hero ? p.label.toUpperCase() : p.label, glow = named ? 1.5 : st === 'hotel' ? 2 : 0.8;
    if (crownH > 1.2 && !att) g.sign(f, c0 - len / 2, (crownH - hh) / 2, c0 + len / 2, (crownH + hh) / 2, 0.08, { text, fg, cutout: true, glow, face: st === 'hotel' ? 'sans' : 'bold' });
    else if (named && part.top > 18 && !rh && st !== 'carpark') {
      // freestanding letters above the roof edge when there is no fascia
      const y = capTopOf(W);
      g.surf('metal', '#4a4c4e'); member(g, f, c0 - len / 2, y - 0.2, c0 + len / 2, y + 0.1, 0.1, 1);
      g.sign(f, c0 - len / 2, y + 0.15, c0 + len / 2, y + 0.15 + hh, 0.1, { text, fg, cutout: true, glow, face: 'bold' });
    }
    else if (near && !rh && st !== 'carpark' && !serviceOnly(b, p) && base > b.groundY + 1 && part.onGround && ctx.frontages.every((q) => q.kind !== 'lobby' || q.part !== part.index)) {
      // small name board over the colonnade
      const fb = frameOf(front, base), dd = (W.look ? W.look.dep + 0.5 : Math.max(W.ldep, W.fdep) * (form === 'flat' ? 0 : 1)) + 0.05;
      const l2 = Math.min(front.len * 0.6, p.label.length * 0.45);
      W.board = [front.len / 2 - l2 / 2 - 0.5, front.len / 2 + l2 / 2 + 0.5];
      g.surf('paint', shadeHex(p.accent, 0.8)); member(g, fb, front.len / 2 - l2 / 2, 0.1, front.len / 2 + l2 / 2, 0.95, dd - 0.02, 2 | 8 | 4);
      g.sign(fb, front.len / 2 - l2 / 2, 0.1, front.len / 2 + l2 / 2, 0.95, dd, { text: p.label, bg: shadeHex(p.accent, 0.8), fg: '#e0dbd0', glow: 0.8 });
    }
  }
  if (sv?.sign && !mod?.R.ownSign) {
    const sg = sv.sign, e = signEdge(part, sg.at), f = frameOf(e, base), h = sg.h ?? 1.2, len = Math.min(e.len * 0.85, sg.text.length * h * 0.7);
    const c0 = sg.pos !== undefined ? clamp(e.len * sg.pos, len / 2 + 0.3, e.len - len / 2 - 0.3) : e.len / 2, dd = (W.look?.dep ?? 0) + 0.1, y = sg.y ?? -0.4;
    if (sg.bg) { g.surf('paint', sg.bg); member(g, f, c0 - len / 2, y, c0 + len / 2, y + h, dd - 0.02, 15); }
    g.sign(f, c0 - len / 2, y, c0 + len / 2, y + h, dd, { text: sg.text, fg: sg.fg, bg: sg.bg, cutout: !sg.bg, glow: 1.2, face: 'bold' });
  }
  if (p.glowMode === 'crown' || p.glowMode === 'edges') accentGlow(W);
  roof(W, rh, r);
}

const capTopOf = (W: PartCtx) => W.crownH + (W.j.near || W.part.area > 300 ? W.par : 0);

/** Dark recessed slot storeys across a facade. */
function slotBands(W: PartCtx, f: Frame, s0: number, s1: number, lo: number) {
  const g = W.j.g, d = W.form === 'flat' ? 0.06 : Math.max(W.fdep, W.ldep) + 0.04;
  for (const k of W.slots) {
    const h = k * W.F; if (h < lo) continue;
    g.surf({ mat: 'concrete', color: '#4a4c50', ao: 0.8 }); g.rect(f, s0, h, s1, h + W.F * 0.75, d, undefined, 1, 0.5);
    if (W.j.near) { g.surf(W.mat, W.p.trim); member(g, f, s0, h - 0.2, s1, h + 0.15, d + 0.3, 5); }
  }
}

/** Break up a blind wall with edge piers, storey joints and a louvred or slotted service strip. */
function articulate(W: PartCtx, f: Frame, s0: number, s1: number, lo: number, hi: number) {
  const j = W.j, g = j.g, p = W.p, w = s1 - s0, h0 = Math.max(lo, 0);
  if (W.look || hi - h0 < 4 || left(j) < (j.near ? 700 : 60)) return;
  const dark = shadeHex(W.solid, 0.82), every = Math.max(1, Math.round(hi / W.F / (j.near ? 12 : 6)));
  g.surf(W.mat, dark);
  for (let k = Math.ceil(h0 / W.F) + every; k * W.F < hi - 1; k += every) g.rect(f, s0, k * W.F - 0.15, s1, k * W.F + 0.15, 0.04);
  if (!j.near) return;
  g.surf(W.mat, p.trim);
  const n = Math.max(1, Math.round(w / 7.5));
  if (W.part.top > 100 && W.pat === 'blank') return; // monumental cores stay monolithic
  for (let i = 0; i <= n; i++) { const s = clamp(s0 + (i * w) / n, s0 + 0.25, s1 - 0.25); member(g, f, s - 0.25, h0, s + 0.25, hi, 0.25, 3); }
  if (w > 5) {
    g.surf({ mat: 'louvre', color: '#5a5c5c', ao: 0.8 });
    for (let k = Math.ceil(h0 / W.F) + 1; k * W.F + 2 < hi; k += 3) for (let i = 0; i < n; i++) { const c = s0 + ((i + 0.5) * w) / n; g.rect(f, c - 0.9, k * W.F + 0.9, c + 0.9, k * W.F + 2.1, 0.05); }
  }
}

/** Solid wall with mildew and rain streak gradients. */
function blank(W: PartCtx, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, r: Rng, col: Hex, u: number) {
  const g = W.j.g, w = s1 - s0, h = h1 - h0;
  if (w < 0.01 || h < 0.01) return;
  const uv: [number, number] = [u, f.y - g.groundY];
  if (W.look) { g.surf({ mat: 'plaster', color: col }); g.rect(f, s0, h0, s1, h1, d, uv); return; }
  const porous = W.mat === 'concrete' || W.mat === 'plaster' || W.mat === 'stone';
  g.surf(W.mat, col);
  if (!W.j.near || !porous || h < 4 || w < 2.5 || left(W.j) < 600) { g.rect(f, s0, h0, s1, h1, d, uv); return; }
  const k = W.wear, mould = mixHex(col, '#545a4a', 0.3 * k + 0.04), grime = mixHex(col, '#4a463e', 0.3 * k + 0.04);
  const a = Math.min(h * 0.25, 4), c = Math.min(h * 0.25, 3.5);
  grad(g, f, s0, h0, s1, h0 + a, d, mould, col, u, 0.85, 1);
  g.rect(f, s0, h0 + a, s1, h1 - c, d, uv);
  grad(g, f, s0, h1 - c, s1, h1, d, col, mixHex(col, grime, 0.5), u);
  const dk = mixHex(col, '#4a4a40', 0.06 + 0.16 * k);
  // Stains hang from the foot of the grime band, kept between the clean stops so edges vanish.
  const span = h - c - a, n = Math.min(5, Math.round(w * k * 0.4));
  for (let i = 0; i < n && span > 2; i++) {
    const sw = Math.min(w / 4, r.range(0.2, 0.6)), len = r.range(1.5, Math.min(span, 7));
    stain(g, f, r.range(s0 + sw, s1 - sw), h1 - c, sw, len, d + 0.03, dk, col, 0, u);
  }
}

function vents(W: PartCtx, f: Frame, lo: number, hi: number, r: Rng) {
  const g = W.j.g, n = Math.max(1, Math.floor(f.len / 9));
  for (let i = 0; i < n; i++) {
    if (r.chance(0.3)) continue;
    const s = ((i + 0.5) / n) * f.len, h = Math.max(lo, 0) + Math.min(2.2, (hi - lo) * 0.4);
    if (h + 1.6 > hi) continue;
    g.surf('louvre', '#5d605f'); member(g, f, s - 1.4, h, s + 1.4, h + 1.4, 0.12, 3);
    g.surf('concrete', W.p.trim); member(g, f, s - 1.6, h + 1.5, s + 1.6, h + 1.7, 0.4, 9);
  }
  if (W.j.use === 'utility' && hi > 8) { g.surf('concrete', W.p.trim); for (let i = 1; i < n * 2; i++) { const s = (i / (n * 2)) * f.len; member(g, f, s - 0.2, lo, s + 0.2, hi, 0.25, 3); } }
}

/** Spends up to `allow` triangles on the real relief of one wall. */
function relief(w: Wall, allow: number) {
  const W = w.W, j = W.j, g = j.g, p = W.p, f = w.f, F = W.F;
  const r = new Rng(j.ctx.b.seed + w.e.i * 131 + W.part.index * 7);
  const s0 = w.s0, s1 = w.s1, width = s1 - s0, bw = w.n ? width / w.n : width;
  const k0 = Math.round(w.lo / F), nk = W.nf - k0;
  if (nk <= 0) return;
  const [cx0, cx1, cy0, cy1] = W.c;
  const col = p.mat === 'brick' ? p.trim : W.solid, mat: Material = p.mat === 'brick' ? 'concrete' : W.mat;

  if (!j.near) {
    // LOD1: a few framing members keep the silhouette.
    const lone = j.ctx.b.p.kit !== 'concrete';
    if (allow < 14 || (W.part.top < 20 && !lone)) return;
    g.surf(mat, col); const d = Math.max(W.fdep, W.ldep);
    member(g, f, s0 - 0.4, w.hi - 0.6, s1 + 0.4, w.hi + 0.2, d, 9, 0.7);
    if (allow > 30) { member(g, f, s0 - 0.5, w.lo, s0 + 0.3, w.hi - 0.6, d, 3); member(g, f, s1 - 0.3, w.lo, s1 + 0.5, w.hi - 0.6, d, 3); }
    if (lone && W.part.top < 45 && w.n) {
      // A lone mid-rise wing delegated from another kit keeps its full rhythm.
      const step = Math.max(1, Math.ceil((w.n * 6) / Math.max(6, allow * 0.6)));
      for (let i = step; i < w.n; i += step) member(g, f, s0 + i * bw - 0.3, w.lo, s0 + i * bw + 0.3, w.hi, d, 3, 0.5);
      for (let k = k0 + 1; k < W.nf; k++) member(g, f, s0, k * F - 0.3, s1, k * F + 0.3, d, 9, 0.5);
      return;
    }
    if (W.part.top < 45 || !w.n || nk < 6) return;
    // Coarser rhythm so towers keep depth at mid distance.
    const tall = W.part.top > 80;
    let left1 = Math.min(allow - 16, tall ? 160 : 100);
    if (W.form === 'fin' || W.form === 'coffer' || W.form === 'hood') {
      const cnt = Math.min(w.n - 1, Math.floor((left1 * (W.form === 'coffer' ? 0.5 : 1)) / 6)), step = Math.max(1, Math.ceil(w.n / (cnt + 1)));
      for (let i = step; i < w.n && left1 >= 6; i += step) { const s = s0 + i * bw; member(g, f, s - 0.35, w.lo, s + 0.35, w.hi - 0.6, Math.max(0.5, W.fdep), 3, 0.5); left1 -= 6; }
    }
    if (W.form === 'ledge' || W.form === 'coffer' || W.form === 'strip') {
      if (heroOf(j.ctx.b.id)?.gilded === W.part.id) g.surf({ mat: 'plaster', color: '#d8c09a', glow: 0.3 }); else g.surf(mat, p.trim);
      const step = Math.max(3, Math.ceil(nk / Math.max(1, Math.floor(left1 / 4))));
      for (let k = k0 + step; k < W.nf - 1 && left1 >= 4; k += step) { member(g, f, s0, k * F - 0.3, s1, k * F + 0.3, Math.max(0.5, W.ldep), 9, 0.5); left1 -= 4; }
    }
    return;
  }
  const end = g.triCount + allow, room = () => end - g.triCount;
  const afford = (cost: number, share = 1) => clamp(Math.floor((room() * share) / Math.max(1, cost)), 0, nk);
  if (w.n === 0) {
    const n = afford(6); g.surf(mat, p.trim);
    for (let k = k0; k < k0 + n; k++) member(g, f, 0, k * F - 0.15, width, k * F + 0.15, W.ldep * 0.7, 13);
    return;
  }
  const hs = cy0 * F, ht = cy1 * F, gapS = cx0 * bw;
  let form: Form = w.rear && (W.form === 'hood' || W.form === 'coffer') ? 'ledge' : W.form;
  const dep = w.rear ? Math.min(0.4, W.dep) : W.dep, ld = w.rear ? Math.min(0.4, W.ldep) : W.ldep, fd = w.rear ? Math.min(0.3, W.fdep) : W.fdep;
  const struct = Math.max(1, Math.round(7.2 / bw));
  const edgeIn = Math.min(0.3, s0);
  const fins = (step: number, hw: number, d: number, faces = 3, ww = hw) => {
    for (let i = 0; i <= w.n; i += step) {
      const s = s0 + i * bw, m = i === 0 || i === w.n ? ww : hw;
      member(g, f, s - (i === 0 ? Math.min(m, s0) : m), w.lo, s + (i === w.n ? Math.min(m, w.e.len - s1) : m), w.hi, d, faces, 0.55);
    }
  };
  const fitStep = (cost: number, share: number, base = 1) => Math.max(base, Math.ceil(((w.n + 1) * cost) / Math.max(cost, room() * share)));

  // top closure beam over any deep relief
  if (dep > 0.35 && (form === 'coffer' || form === 'fin' || form === 'ledge') && !w.rear) {
    g.surf(mat, p.trim); member(g, f, s0 - edgeIn, Math.min(w.hi - 0.25, (W.nf - 1) * F + ht), s1 + edgeIn, w.hi + Math.min(0.6, W.par + W.crownH), Math.max(ld, fd) + 0.08, 15, 0.6);
  }

  if (form === 'hood') {
    // Projecting canted bay windows, as on the Carlton.
    {
      const bslot = W.spec({ pattern: 'ribbon', bay: 1.5, win: [0.97, 0.7], sill: 0.2, split: [1, 1], group: 1, recess: 0.05, wall: p.trim, mat: 'plaster', blinds: 0.3, reflect: 0.5, wobble: 0, frameW: 2, interior: 'civic' });
      for (let i = 0; i < w.n; i++) bayColumn(W, f, s0 + i * bw + bw * 0.07, s0 + (i + 1) * bw - bw * 0.07, k0, dep, bslot);
    }
  }
  switch (form) {
    case 'coffer': {
      const pw = clamp(gapS, 0.12, Math.max(0.12, Math.min(0.6, bw * 0.25)));
      g.surf(mat, col);
      const st = fitStep(6, 0.45);
      fins(st, pw, fd, 3, Math.max(pw, 0.3));
      // Bands fill the spandrel between rows of windows.
      const gap = F - (ht - hs), th = gap > 1.2 ? 0.6 : Math.max(gap, 0.25);
      const n = afford(6);
      g.surf(mat, W.st === 'hotel' ? p.trim : col);
      const gilt = heroOf(j.ctx.b.id)?.gilded === W.part.id;
      for (let k = k0; k < Math.min(k0 + n, W.nf - 1); k++) member(g, f, s0, k * F + ht, s1, k * F + ht + th, Math.max(0.1, ld - 0.04), gilt ? 5 : 13, 0.5);
      if (gilt) { g.surf({ mat: 'plaster', color: '#c9a66a', glow: 0.35 }); for (let k = k0; k < Math.min(k0 + n, W.nf - 1); k++) member(g, f, s0, k * F + ht, s1, k * F + ht + th, Math.max(0.1, ld - 0.04), 8, 0.8); }
      if (k0 === 0) member(g, f, s0, w.lo - 0.1, s1, w.lo + Math.max(0.2, Math.min(hs, 0.5)), ld, 15, 0.6);
      break;
    }
    case 'fin': {
      const hw = clamp(gapS, 0.1, 0.35);
      g.surf(mat, col);
      if (p.fins[0] > 0.3) {
        let c = Math.max(1, Math.round(width / p.fins[0])); c = Math.max(1, Math.min(c, Math.floor(room() / 6)));
        for (let i = 0; i <= c; i++) { const s = s0 + (i * width) / c; member(g, f, s - hw, w.lo, s + hw, w.hi, fd, 3, 0.55); }
      } else fins(fitStep(6, 0.85), hw, fd, 7, Math.max(0.3, hw));
      g.surf(mat, p.trim); member(g, f, s0 - edgeIn, w.lo - 0.3, s1 + edgeIn, w.lo + 0.1, fd, 15, 0.6);
      break;
    }
    case 'ledge': {
      const n = afford(6, 0.75), th = clamp(ld * 0.3, 0.16, 0.3);
      // Deep institutional sunshades carry an upturned lip.
      const lip = W.st === 'institutional' && ld > 0.7 && !w.rear ? 0.35 : 0;
      const y = W.pat === 'corridor' || W.pat === 'balcony' ? 0 : Math.min(F, ht + 0.05 + th * 0.5);
      g.surf(mat, p.trim);
      const stops = k0 + n;
      const lipped = lip && room() > nk * 8 + 60;
      for (let k = k0; k < stops; k++) {
        const h = k * F + y;
        if (h - th > w.hi - 0.4) break;
        member(g, f, s0, h - th, s1, h + (lipped ? lip : 0), ld, 13, 0.5);
      }
      g.surf(mat, col);
      if (cx0 > 0.1 && w.n > struct && !w.rear && ld > 0.3) fins(fitStep(6, 0.8, Math.max(struct, 2)), Math.min(gapS, 0.4), ld, 3, 0.3);
      else if (cx0 > 0.1 && W.st === 'hotel' && !w.rear) fins(fitStep(6, 0.8, 2), Math.max(0.15, Math.min(gapS, 0.3)), ld * 0.8);
      else if (!w.rear && ld > 0.3 && room() > 16) {
        // cheeks close the ends of the sunshades
        member(g, f, s0 - Math.min(0.45, s0), w.lo, s0, w.hi - 0.3, ld, 3); member(g, f, s1, w.lo, s1 + Math.min(0.45, w.e.len - s1), w.hi - 0.3, ld, 3);
      }
      if (cx0 > 0.1 && !w.rear && W.pat === 'punched') sills(w, afford(w.n * 4, 0.9), mat);
      break;
    }
    case 'strip': {
      g.surf(mat, col);
      if (W.pat === 'louvre') {
        fins(fitStep(6, 0.4), 0.4, 0.4);
        const n = afford(6, 0.8);
        for (let k = k0; k <= k0 + n && k <= W.nf; k++) member(g, f, s0, k * F - 0.3, s1, k * F + 0.3, 0.3, 13);
      } else if (cx0 > 0.1 && W.pat === 'vertical') {
        fins(fitStep(6, 0.9), gapS, Math.max(dep, 0.15));
      } else {
        const n = afford(4, 0.5);
        g.surf(mat, p.trim);
        for (let k = Math.max(k0, 1); k < k0 + n; k++) member(g, f, s0, k * F - 0.12, s1, k * F + 0.12, Math.max(0.1, dep * 0.6), 9);
        g.surf(mat, col);
        if (w.n > 1) fins(fitStep(6, 0.6, W.podium || W.pat === 'punched' ? 1 : struct), cx0 > 0.1 ? Math.min(gapS, 0.45) : 0.3, dep);
        if (W.pat === 'punched') sills(w, afford(w.n * 4, 0.9), mat);
      }
      break;
    }
    default: break;
  }

  // AC condensers under windows.
  const dens = W.ac * (w.rear ? 2.5 : 1);
  if (dens > 0.01 && form !== 'hood' && width > 1.2 && W.pat !== 'vertical' && W.pat !== 'louvre' && room() > 24) {
    const cols = Math.max(1, Math.floor(width / 3.2)), cap = Math.min(w.rear ? 36 : 24, Math.floor(room() / 15));
    let used = 0;
    const rows = Math.min(nk, 10), fit = hs >= 0.66;
    for (let k = k0; k < k0 + rows && used < cap; k++) for (let i = 0; i < cols && used < cap; i++) {
      if (!r.chance(dens * (fit ? 0.6 : 0.25)) || k === W.plant) continue;
      const h = k * F + (fit ? hs - 0.64 : hs + 0.02);
      const off = r.range(-0.6, 0.6), s = clamp(s0 + ((i + 0.5) / cols) * width + off, s0 + 0.5, Math.max(s0 + 0.5, s1 - 0.5));
      if (k === 0 && W.board && w.e.front && s > W.board[0] && s < W.board[1]) continue;
      condenser(g, f, s, h, AC[r.int(0, 3)], h + f.y - g.groundY < 30);
      used++;
    }
  }
  if (w.rear && room() > 12) {
    g.surf('paint', '#77736b');
    for (let i = 0; i < 2; i++) { const s = s0 + r.range(0.05, 0.95) * width; member(g, f, s - 0.08, w.lo, s + 0.08, w.hi, 0.25, 3); }
  }
}

function sills(w: Wall, n: number, mat: Material) {
  const W = w.W, g = W.j.g, bw = (w.s1 - w.s0) / w.n, k0 = Math.round(w.lo / W.F), [x0, x1, y0] = W.c;
  g.surf(mat, W.p.trim);
  for (let k = k0; k < k0 + n; k++) for (let i = 0; i < w.n; i++) {
    const h = k * W.F + y0 * W.F;
    member(g, w.f, w.s0 + (i + x0) * bw - 0.08, h - 0.12, w.s0 + (i + x1) * bw + 0.08, h, 0.14, 5, 0.7);
  }
}

const xz = (v: Vec3): Vec2 => [v[0], v[2]];

/** Continuous canted bay window from floor k0 to the top of the body. */
function bayColumn(W: PartCtx, f: Frame, a: number, c: number, k0: number, d: number, slot: number) {
  const g = W.j.g, F = W.F, i = Math.min(d * 0.9, (c - a) * 0.25), top = W.nf * F;
  const pts = [at(f, a, 0, 0), at(f, a + i, 0, d), at(f, c - i, 0, d), at(f, c, 0, 0)];
  let u = a;
  g.facade(slot);
  const frs = [0, 1, 2].map((m) => frameBetween(xz(pts[m]), xz(pts[m + 1]), f.y));
  for (const q of frs) { const k = (Math.max(1, Math.round(q.len / 1.5)) * 1.5) / q.len; g.rect(q, 0, k0 * F, q.len, top, 0, [Math.round(u / 1.5) * 1.5, 0, k]); u += q.len + 0.4; }
  g.surf(W.mat, W.p.trim);
  const Y = (v: Vec3, h: number): Vec3 => [v[0], f.y + h, v[2]];
  g.quad(Y(pts[1], top), Y(pts[2], top), Y(pts[3], top), Y(pts[0], top));
  g.quad(Y(pts[0], k0 * F), Y(pts[3], k0 * F), Y(pts[2], k0 * F), Y(pts[1], k0 * F), [0.6, 0.6, 0.8, 0.8]);
}

/** Open car park decks recessed behind slab upstands. */
function deck(w: Wall) {
  const W = w.W, g = W.j.g, p = W.p, f = w.f, F = W.F, d = w.d, { s0, s1 } = w;
  const bw = (s1 - s0) / w.n, k = (w.n * 8) / (s1 - s0);
  const skirt = W.j.ctx.skirtY - f.y;
  g.surf({ mat: 'concrete', color: '#6a6863', ao: 0.55 });
  reveal(W.j.ctx, f, { s0, s1, h0: skirt, h1: w.hi }, -d, 0, false);
  g.surf({ mat: 'concrete', color: '#77756f', ao: 0.6, glow: 0.06 });
  g.quad(at(f, s0, 0.03, 0), at(f, s1, 0.03, 0), at(f, s1, 0.03, d), at(f, s0, 0.03, d));
  g.facade(W.dslot); g.rect(f, s0, 0, s1, w.hi, d, [-s0 * k, 0, k], 0.8, 0.7);
  const up = Math.min(F * W.c[2], 0.7), rail = Math.max(1.1, up + 0.3), pitch = Math.max(1, Math.ceil(w.n / 6));
  for (let m = 1; m < W.nf; m++) {
    const h = m * F;
    // slab soffit over the storey below, then the edge beam and upstand
    g.surf({ mat: 'concrete', color: '#a09d96', ao: 0.55, glow: 0.08 }); g.box(f, s0, h - 0.45, d, s1, h, 0, 32, 0.7);
    g.surf({ mat: 'concrete', color: '#77756f', ao: 0.7 }); g.box(f, s0, h - 0.45, d, s1, h + up, -0.25, 16, 0.8);
    g.surf(W.mat, p.wall); member(g, f, s0, h - 0.45, s1, h + up, 0, 5, 0.8, -0.25, 0.88);
    g.surf('paint', p.accent); g.rect(f, s0, h + rail - 0.1, s1, h + rail, -0.16);
    g.light('#dfeaff', 2.2);
    for (let i = 0; i < w.n; i += pitch) downlight(g, f, s0 + (i + 0.5 + (m % 2) * 0.2) * bw * 0.98, h - 0.48, d * 0.7, 0.9, 0.1);
  }
  if (w.e.front && W.nf > 1) g.sign(f, s0 + 0.5, F - 0.4, s0 + Math.min(4.5, s1 - s0 - 0.5), F + Math.min(up, 0.4), 0.04, { text: 'CAR PARK', bg: '#2f5a3e', fg: '#e0e0da', glow: 1.2 });
  g.surf(W.mat, p.wall); member(g, f, s0, w.hi - 0.45, s1, w.hi, 0, 1, 0.8);
  g.surf({ mat: 'concrete', color: '#a09d96', ao: 0.55, glow: 0.08 }); g.box(f, s0, w.hi - 0.45, d, s1, w.hi, -0.02, 32, 0.7);
  g.surf(W.mat, p.wall);
  if (s1 - s0 > 12 && W.nf > 1) {
    g.light('#dfeaff', 2.2);
    for (let i = 0; i < w.n; i += pitch) downlight(g, f, s0 + (i + 0.5) * bw, w.hi - 0.48, d * 0.7, 0.9, 0.1);
    g.surf(W.mat, p.wall);
  }
  for (let i = 1; i < w.n; i++) { const s = s0 + i * bw; member(g, f, s - 0.3, -0.5, s + 0.3, w.hi - 0.45, -0.05, 3, 0.5, -0.7, 0.8); }
  // low kerb walls beside the vehicle entrance
  if (w.n > 2) { const gate = w.e.front ? Math.floor(w.n / 2) : -1; for (let i = 0; i < w.n; i++) if (i !== gate) member(g, f, s0 + i * bw, -0.5, s0 + (i + 1) * bw, 0.9, -0.3, 5, 0.8, -0.55, 0.75); }
}

/** Appliance bays and roller shutters on the front wall. */
function serviceDoors(j: Job, part: Part, e: Edge, H: number) {
  const g = j.g, p = part.p, f = frameOf(e, j.ctx.b.groundY), fire = j.use === 'fire';
  if (!serviceOnly(j.ctx.b, p) || e.len < 6 || styleOf(p.style) === 'carpark') return;
  const w = fire ? 4.4 : 3.6, h = Math.min(H - (fire ? 1.3 : 0.9), fire ? 4.4 : 3.4), n = clamp(Math.floor((e.len - 2) / (fire ? 5.6 : 14)), 1, fire ? 5 : 3);
  if (h < 1.8) return;
  const pitch = fire ? 5.4 : Math.max(5, e.len / n * 0.8);
  for (let i = 0; i < n; i++) {
    const c = e.len / 2 + (i - (n - 1) / 2) * pitch;
    g.surf({ mat: 'shutter', color: fire ? '#9c958a' : '#7e807e', ao: 0.85, rough: 0.6 }); g.rect(f, c - w / 2, 0, c + w / 2, h, 0.07);
    if (!j.near) continue;
    if (fire) { g.surf('glass', '#3a3c3e'); g.rect(f, c - w / 2 + 0.3, h * 0.55, c + w / 2 - 0.3, h * 0.55 + 0.5, 0.09); }
    g.surf('paint', fire ? p.accent : '#7d7a74');
    member(g, f, c - w / 2 - 0.25, h, c + w / 2 + 0.25, h + 0.35, 0.35, 15);
    member(g, f, c - w / 2 - 0.25, -0.5, c - w / 2, h, 0.25, 3); member(g, f, c + w / 2, -0.5, c + w / 2 + 0.25, h, 0.25, 3);
  }
  if (fire && j.near) {
    const sw = Math.min(5.5, e.len * 0.4), y = Math.max(h + 0.4, H - 1.2);
    g.surf('paint', p.accent); member(g, f, e.len / 2 - sw, y, e.len / 2 + sw, y + 0.95, 0.2, 11);
    g.sign(f, e.len / 2 - sw + 0.3, y + 0.12, e.len / 2 + sw - 0.3, y + 0.83, 0.23, { text: (p.label || 'FIRE STATION').toUpperCase(), cutout: true, fg: '#e2ded6', glow: 1.2 });
  }
}

/** Ground storey: colonnade or flush wall. Returns absolute Y of its top. */
function ground(j: Job, part: Part, st: Style, mat: Material): number {
  const { ctx, g, near } = j, b = ctx.b, p = part.p, plan = ctx.plan, H = plan.height;
  const grand = st === 'clad' || st === 'hotel';
  const sv = schemeOf(p) && !heroOf(b.id) ? surveyed(b) : undefined;
  const gcol = sv?.ground ?? (schemeOf(p) && !heroOf(b.id) ? mixHex(p.wall, '#6a6e72', 0.35) : st === 'clad' && mat === 'granite' ? shadeHex(p.wall, 0.85) : st === 'hotel' ? p.wall : mixHex(p.wall, '#6e6a64', 0.25));
  const composed = !!schemeOf(p) && !heroOf(b.id);
  const gmat: Material = sv?.groundMat ? wallMaterial(sv.groundMat) : composed ? 'granite' : st === 'hotel' ? 'stone' : mat;
  const quiet = p.base === 'plain' || plan.edges === 'none';
  const slot = p.base === 'blank' || p.pattern === 'blank' || serviceOnly(b, p) ? undefined : ctx.spec(p, {
    pattern: quiet ? 'punched' : 'grid', floor: b.parts.length > 3 ? Math.max(H, p.gf) : H, bay: quiet ? 4.5 : 6, win: quiet ? [0.6, 0.42] : [0.88, 0.7], sill: quiet ? 0.25 : 0.05, wear: wearOf(p, 'grid'),
    group: 1, split: [3, 1], recess: 0.3, wall: gcol, mat: gmat, interior: quiet ? p.interior : 'lobby', lit: quiet ? Math.max(0.2, p.lit) : 0.8, warm: quiet ? p.warm : composed ? 0.45 : 0.7, glowMode: 'none', height: Math.round(b.h), reflect: composed ? 1.6 : 0.8,
    ...(composed ? { emit: 0.55, trim: gcol, glass: '#56646c', ...streetLight(p, b.override) } : {}),
  });
  const top = groundStorey(ctx, part, { slot, surf: { mat: gmat, color: gcol }, columns: false, soffit: { mat: 'plaster', color: composed ? '#c0c2c2' : '#bdbab2' } });
  const front = part.edges.find((e) => e.front);
  if (plan.walkable) {
    g.surf('concrete', p.trim);
    const o = part.obb, step = Math.max(near ? 7.5 : 16, Math.sqrt(part.area / 80));
    for (let u = -o.hu + 1; u < o.hu; u += step) for (let v = -o.hv + 1; v < o.hv; v += step) { const q = obbPoint(o, u, v); if (pointInPoly(q[0], q[1], part.poly, part.holes)) g.cyl(q[0], b.groundY - 0.5, q[1], 0.4, H + 0.5, 6, 0.4, false); }
    return top;
  }
  const cw = grand ? 0.9 : st === 'brutalist' ? 0.95 : 0.7;
  const grid = Math.max(6, Math.round(7.2 / p.bay) * p.bay);
  const cmat: Material = composed ? gmat : st === 'hotel' ? 'stone' : mat;
  for (const e of part.edges) {
    if (e.ctx.abut >= H || e.len < 3) continue;
    const f = frameOf(e, b.groundY);
    if (isSetBack(ctx, e)) {
      if (sv?.special === 'honglim') {
        // green arcade in front of the shops
        const n = Math.max(1, Math.round(e.len / 6)), bw = e.len / n, pw = 0.6, rise = 2.0, hs = H - 1.0 - rise;
        g.surf({ mat: 'plaster', color: gcol });
        for (let i = 0; i < n; i++) {
          const s = i * bw;
          member(g, f, s, -0.5, s + pw, H, 0, 3, 0.8, -0.8); member(g, f, s + bw - pw, -0.5, s + bw, H, 0, 3, 0.8, -0.8);
          archHead(g, f, s + pw, s + bw - pw, hs, rise, H, -0.8, 0, near ? 8 : 4);
        }
        continue;
      }
      // downstand beam along the outer edge
      g.surf(mat, p.wall); g.box(f, 0, H - 0.55, -0.5, e.len, H, 0, 1 | 2 | 32, 0.7);
      if (plan.recess < 1) continue;
      const fs = ctx.frontages.filter((q) => q.part === part.index && q.edge === e.i);
      let marks: number[];
      if (fs.length > 1) marks = [...fs.map((q) => q.s), fs[fs.length - 1].s + fs[fs.length - 1].width];
      else { const k = Math.max(1, Math.round(e.len / grid)); marks = Array.from({ length: k + 1 }, (_, i) => (i * e.len) / k); }
      marks.forEach((m, i) => {
        const s = clamp(m, cw / 2, e.len - cw / 2);
        g.surf(cmat, grand || sv?.ground ? gcol : p.trim, 0.95);
        if (sv?.round) { const q = at(f, s, 0, -0.5); g.surf({ scan: 'steel-brushed', color: gcol }); g.cyl(q[0], b.groundY - 0.5, q[2], 0.45, H + 0.5, near ? 12 : 6, 0.45, false); return; }
        if (near) {
          if (composed && sv?.ground) closeSwap(ctx, () => g.box(f, s - cw / 2, -0.5, -cw, s + cw / 2, H - 0.5, -0.02, 15, 0.7), () => bevelBox(g, f, s - cw / 2, -0.5, -cw, s + cw / 2, H - 0.5, -0.02, { bevel: 0.06, faces: 15, aoIn: 0.8 }));
          else if (composed) closeSwap(ctx, () => g.box(f, s - cw / 2, -0.5, -cw, s + cw / 2, H - 0.5, -0.02, 15, 0.7), () => {
            bevelBox(g, f, s - cw / 2, -0.5, -cw, s + cw / 2, H - 0.5, -0.02, { bevel: 0.06, faces: 15, aoIn: 0.8 });
            g.surf('granite', '#5c5a57'); g.box(f, s - cw / 2 - 0.08, H - 0.85, -cw - 0.08, s + cw / 2 + 0.08, H - 0.5, 0.06, 15 | 32, 0.8);
          });
          else g.box(f, s - cw / 2, -0.5, -cw, s + cw / 2, H - 0.5, -0.02, 15, 0.7);
          if (!sv?.ground) { g.surf('granite', '#5c5a57'); g.box(f, s - cw / 2 - 0.03, -0.5, -cw - 0.03, s + cw / 2 + 0.03, 0.45, 0.01, 15 | 16, 0.8); }
          if (i < marks.length - 1) {
            const mid = (s + marks[i + 1]) / 2;
            g.light(st === 'institutional' ? '#e4eeff' : composed ? '#f4f2ec' : '#ffe2b4', 2.5); downlight(g, f, mid, H - 0.03, -Math.max(cw + 0.2, plan.recess * 0.55), 0.5, 0.18);
            g.surf('concrete', '#a8a59e', 0.6); member(g, f, s - 0.2, H - 0.4, s + 0.2, H, -cw, 10, 0.7, -plan.recess);
          }
        } else g.rect(f, s - cw / 2, -0.5, s + cw / 2, H - 0.5, -0.02);
      });
      if (near) {
        g.surf('paving', '#8f8b84', 0.75);
        g.quad(at(f, 0, 0.04, 0), at(f, e.len, 0.04, 0), at(f, e.len, 0.04, -plan.recess), at(f, 0, 0.04, -plan.recess));
      }
    } else if (near) {
      // string course over the ground floor and a darker plinth
      if (slot !== undefined) { g.surf(mat, p.trim); member(g, f, 0, H - 0.25, e.len, H + 0.1, 0.18, 13); }
      // Where the storefront layer dresses blind downtown walls, leave those walls to it.
      const dressed = slot === undefined && 'hostFrom' in ctx && /^(marina-bay|cbd|civic|gardens)$/.test(b.src.district) && p.x.wallDress !== 0 && e.ctx.abut <= 1 && e.ctx.road <= 60 && (e.ctx.roadClass > 0 || e.rank >= 0.6);
      if (!dressed && e.len > 8 && e.len < 200 && left(j) > 800 && !ctx.frontages.some((q) => q.part === part.index && q.edge === e.i) && !openingsOn(ctx, part, e, b.groundY).length) {
        // pilasters and wall lamps along stretches without frontage
        const k = Math.round(e.len / grid); g.surf(cmat, grand || sv?.ground ? gcol : p.trim);
        for (let i = 1; i < k; i++) { const s = (i * e.len) / k; member(g, f, s - 0.35, -0.5, s + 0.35, H - 0.2, 0.3, 3); }
        if (slot === undefined) { g.surf(mat, p.trim); member(g, f, 0, H - 0.3, e.len, H + 0.1, 0.35, 9); }
        g.light(composed ? '#f4f2ec' : '#ffdcae', 2); for (let i = 1; i < k; i += 2) { const s = (i * e.len) / k; g.rect(f, s - 0.12, 2.4, s + 0.12, 2.9, 0.33); }
      }
      const holes = openingsOn(ctx, part, e, b.groundY).map((o) => ({ s0: o.s0 - 0.05, s1: o.s1 + 0.05, h0: -1, h1: 9 }));
      g.surf('granite', sv?.ground ? shadeHex(gcol, 0.8) : '#66635e');
      wallWithHoles(ctx, f, 0, -1, e.len, 0.5, holes, 0.04);
    }
  }
  if (front && front.ctx.abut < 1) entrance(j, part, front, st, mat);
  if (front && front.ctx.abut < 1) serviceDoors(j, part, front, H);
  return top;
}

/** Entrance canopy or supported drop-off on the front. */
function entrance(j: Job, part: Part, e: Edge, st: Style, mat: Material) {
  const { ctx, g, near } = j, p = part.p;
  let d = num(p.x.canopy, 0, 0, 10);
  if (d < 0.5 || e.len < 8 || (ctx.b.parts.length > 1 && part.index !== ctx.b.main && part.area < 600)) return;
  // Never push a canopy over a roadway that hugs the wall.
  if (e.ctx.roadClass >= 3) d = Math.min(d, Math.max(1.2, e.ctx.road - 1));
  const H = ctx.plan.height, f = frameOf(e, ctx.b.groundY), back = isSetBack(ctx, e);
  const w = Math.min(e.len * 0.7, clamp(d * 3.2, 6, 20)), c = e.len / 2, y = Math.min(H - 0.6, Math.max(3.4, H - 1.1)), th = d > 4 ? 0.7 : 0.45;
  const hotel = st === 'hotel' || p.interior === 'hotel';
  g.surf(hotel || st === 'clad' ? 'metal' : mat, hotel ? '#8a8072' : st === 'clad' ? '#9a9c9c' : p.trim);
  g.box(f, c - w / 2, y, back ? -0.4 : 0, c + w / 2, y + th, d, 1 | 4 | 8 | 16, 0.8);
  const cool = !!schemeOf(p) && !heroOf(ctx.b.id) && !hotel;
  g.surf({ mat: hotel ? 'timber' : 'plaster', color: cool ? '#c4c6c8' : '#c8bba6', glow: cool ? 0.25 : 0.5, ao: 0.7 });
  member(g, f, c - w / 2, y, c + w / 2, y + th, d, 8, 0.8);
  if (d >= 4.5) {
    g.surf(hotel ? 'stone' : 'concrete', p.trim);
    for (const s of [c - w / 2 + 0.8, c + w / 2 - 0.8]) { const q = at(f, s, 0, d - 0.7); g.cyl(q[0], ctx.b.groundY - 0.5, q[2], 0.3, y + 0.5, near ? 10 : 5, 0.3, false); }
  }
  if (near) {
    g.light(cool ? '#f4f2ec' : '#ffdcae', 2.5);
    for (let s = c - w / 2 + 1.2; s < c + w / 2 - 0.8; s += 2.4) downlight(g, f, s, y - 0.02, d * 0.5, 0.2, 0.2);
    if (back && p.label && w >= 7) g.sign(f, c - w * 0.3, y + 0.08, c + w * 0.3, y + th - 0.08, d + 0.03, { text: p.label, fg: '#2e2c2a', cutout: true, glow: 1.5 });
  }
}

/** Accent lighting on crowns and corners. */
function accentGlow(W: PartCtx) {
  const g = W.j.g, p = W.p;
  g.light(lum(p.glow) < 0.7 ? mixHex(p.glow, '#fff4e0', 0.45) : p.glow, 2.5);
  for (const e of W.part.edges) {
    if (e.len < 6 || e.ctx.abut > W.part.top - 5) continue;
    const f = frameOf(e, W.top);
    if (p.glowMode === 'crown') g.rect(f, 0.2, -0.6, e.len - 0.2, -0.3, 0.05);
    else { const h = Math.min(W.top - W.base, 60); g.rect(f, 0.05, -h, 0.3, 0, 0.05); }
  }
}

function roof(W: PartCtx, rh: number, r: Rng) {
  const { j, part, p, mat, top } = W, g = j.g, ctx = j.ctx;
  if (rh > 0.01 && p.roofline !== 'crown') {
    if (p.roofline === 'stepped') {
      g.surf(deckColor(p)); g.cap(part.poly, top, part.holes);
      const o = part.obb;
      if (pointInPoly(o.c[0], o.c[1], part.poly, part.holes) && distToRing(o.c[0], o.c[1], part.poly) > o.hv * 0.7) {
        const ring = obbCorners({ ...o, hu: o.hu * 0.65, hv: o.hv * 0.6 });
        g.facade(W.slot); g.walls(ring, top, top + rh, W.bay);
        g.surf(deckColor(p)); g.cap(ring, top + rh);
        if (j.near) { g.surf(mat, p.trim); g.sweep(ring, top + rh - 0.5, [[0, 0], [0.3, 0], [0.3, 0.9], [0, 0.9]]); }
        return;
      }
    }
    roofCap(ctx, part, top, rh, W.slot); return;
  }
  if (W.look && W.attic) {
    const yd = top - W.crownH;
    g.surf(deckColor(p)); g.cap(part.poly, yd);
    g.surf(mat, p.trim); g.sweep(part.poly, yd + W.par, [[0.1, -0.2], [0.1, 0.05], [-0.3, 0.05], [-0.3, -W.par]]);
    attic(W.look, part, yd, W.crownH);
    return;
  }
  // Outer parapet faces were drawn with the walls; now the deck, inner face and coping.
  const lip = W.par === 0 && W.crownH > 1 ? 0.8 : W.par, yt = top + (j.near || part.area > 300 ? W.par : 0), y = yt - (lip > 0.2 && yt - lip > W.base + 1 ? lip : 0);
  g.surf(deckColor(p)); g.cap(part.poly, y, part.holes);
  const ph = yt - y, blocked = part.covered.slice();
  if (ph > 0 && j.near && part.obb.hv > 2) {
    if (W.st === 'carpark' || left(j) < 500 || part.poly.length > 60) { g.surf(mat, shadeHex(p.wall, 0.85)); g.sweep(part.poly, y, [[-0.05, ph], [-0.05, 0]]); }
    else {
      g.surf(mat === 'granite' ? 'granite' : 'concrete', modularCap(ctx, part) ?? p.trim); g.sweep(part.poly, yt, [[0.08, -0.18], [0.08, 0.06], [-0.35, 0.06]]);
      g.surf('concrete', mixHex(p.wall, '#77756e', 0.4), 0.85); g.sweep(part.poly, y, [[-0.3, ph + 0.05], [-0.3, 0]]);
    }
    for (const h of part.holes) { g.surf(mat, p.wall); g.sweep(h, y, [[0, 0], [0, ph], [-0.3, ph], [-0.3, 0]]); }
  }
  // Lift overrun and stair head.
  const o = part.obb, fits = (q: { c: Vec2; u: Vec2; v: Vec2; hu: number; hv: number }) => {
    const cs = obbCorners(q, 1.5);
    return cs.every((c) => pointInPoly(c[0], c[1], part.poly, part.holes) && !part.holes.some((h) => distToRing(c[0], c[1], h) < 1)) &&
      !part.covered.some((cv) => cs.some((c) => pointInPoly(c[0], c[1], cv) || distToRing(c[0], c[1], cv) < 2) || cv.some((c) => Math.abs((c[0] - q.c[0]) * o.u[0] + (c[1] - q.c[1]) * o.u[1]) < q.hu + 2 && Math.abs((c[0] - q.c[0]) * o.v[0] + (c[1] - q.c[1]) * o.v[1]) < q.hv + 2));
  };
  if (W.look && W.topper) {
    const res = crown({ L: W.look, part, kind: W.topper, y, yt, out: W.look.dep * 0.5, seed: ctx.b.seed + part.index });
    if (res.full) return;
    blocked.push(...res.blocked);
  } else if (part.area > 180 && W.nf >= 3 && p.top !== 'helipad' && !(heroOf(ctx.b.id)?.signOn === part.id) && (j.near || !j.lean)) {
    const tall = part.top > 70 && !part.covered.length;
    const hu = tall ? o.hu * 0.4 : clamp(o.hu * 0.25, 2, 6), hv = tall ? o.hv * 0.4 : clamp(o.hv * 0.35, 1.8, 4.5), hh = tall ? clamp(part.top / 22, 4, 8) : clamp(2.8 + part.top / 40, 3, 5.5);
    const side = r.chance(0.5) ? 1 : -1;
    const q = [...(tall ? [[0, 0]] : []), [side * 0.35, 0.25], [-side * 0.3, -0.2], [0, 0], [0.6, 0], [-0.6, 0]].map(([a, c]) => ({ c: obbPoint(o, a * o.hu, c * o.hv), u: o.u, v: o.v, hu, hv })).find(fits);
    if (q) {
      // Core's own spec keeps the full default wear on the overrun.
      const ring = obbCorners(q), keep = g.baseSlot; if (ctx.b.parts.length <= 3) g.baseSlot = ctx.spec(p);
      g.surf(mat === 'tile' || mat === 'granite' ? 'concrete' : mat, mixHex(p.wall, '#8d8a84', 0.3)); g.walls(ring, y, y + hh, 0, 0.8, 1);
      g.baseSlot = keep;
      g.surf('concrete', '#86847e'); g.cap(ring, y + hh);
      if (j.near) {
        g.surf('concrete', '#a5a29b'); g.sweep(ring, y + hh, [[0, -0.2], [0.2, -0.2], [0.2, 0.1], [0, 0.1]]);
        const f0 = frameBetween(ring[0], ring[1], y), f1 = frameBetween(ring[2], ring[3], y);
        g.surf('paint', '#6b6f70'); g.rect(f0, f0.len * 0.5 - 0.5, 0, f0.len * 0.5 + 0.5, 2.1, 0.03);
        g.surf('louvre', '#5a5c5c'); g.rect(f1, 0.6, 1, f1.len - 0.6, Math.min(2.6, hh - 0.4), 0.03);
      }
      blocked.push(obbCorners(q, 1));
    }
  }
  if (W.st === 'carpark' && j.near && part.area > 400) {
    // painted bays on the top deck
    g.surf('paint', '#c8c6c0');
    let n = 0;
    for (let v = -o.hv + 3; v < o.hv - 6; v += 17) for (let u = -o.hu + 4; u < o.hu - 4 && n < 160; u += 2.7) {
      const a = obbPoint(o, u, v), c = obbPoint(o, u + 0.12, v + 4.8);
      if (!pointInPoly(a[0], a[1], part.poly, part.holes) || !pointInPoly(c[0], c[1], part.poly, part.holes)) continue;
      const q = obbCorners({ c: obbPoint(o, u, v + 2.4), u: o.u, v: o.v, hu: 0.07, hv: 2.4 });
      g.cap(q, y + 0.03); n++;
    }
  }
  if (p.top !== 'none' && ctx.lod < 2) ctx.addRoof({ poly: part.poly, holes: part.holes, y, parapet: ph, part, blocked });
}
