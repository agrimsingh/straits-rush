import { frontageFrame } from '../../core/build';
import { closeSwap } from '../../core/detail';
import { roofMaterial, wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, mixHex, obbCorners, obbPoint, offsetEdges, pointInPoly, shadeHex, simplify } from '../../core/geom';
import { defineKit } from '../../core/kit';
import type { BuildCtx } from '../../core/kit';
import { edgeActive } from '../../core/resolve';
import { basicMass, openingsOn, reveal, roofCap } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { at, frameBetween, frameOf, subFrame } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Frontage, Hex, Material, OBB, Pattern, Part, Vec2, Vec3 } from '../../core/types';
import { civicKind, civicPart, floodlit } from './civic';
import { clubBay, clubRoof, terrace } from './club';
import { decoCrown, lightCol, pavilion, pediment, steps, tower } from './features';
import { BACK, S, TOPCAP, UNDER, balustrade, band, bx, cells, column, disc, fan, flip, hz, ring, side, spandrel } from './kit';
import type { Arch, C } from './kit';
import { crossFin, deepBays, mosqueFront, strips } from './forms';
import { fittedHall, isFitted } from './halls';
import { clubOf, groundPlan, isMain, layoutOf, minDepth, unblock } from './layout';
import { monument } from './monument';
import { isPier, pierHall } from './pier';
import { HORZ, Near, VERT, annulus, archivolt, blk, canCut, corniceP, courseP, courses, cutFacade, dentils, joinery, mould, reveal4, shutterLeaves } from './relief';
import { isStreamline, streamline } from './streamline';
import type { Layout } from './layout';
import { pitched, skirtRoof, wings } from './roof';
import type { RoofLook } from './roof';
import { KNOBS, PITCH, RAINBOW, STYLES, civic, colonialDefaults, known } from './styles';

interface G extends C {
  L: Layout; gslot: number; aslot: number; lslot: number; rslots: number[]; sb: number; sf: number; gh: number; slotsW: number[];
  look: RoofLook; parapet: number; eaves: number; chapel: boolean; pat: Pattern; loggia: boolean; heavy: Material; heavyCol: Hex; bays3: boolean; hall: boolean; stream: boolean; tinted: boolean; club: boolean; flood: number[]; rustic: boolean; form: string; dslot: number;
  spent(): number;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];

export default defineKit({
  id: 'colonial', styles: STYLES, knobs: KNOBS, customFar: true,
  defaults: colonialDefaults,
  plan: groundPlan,
  adjust: unblock,
  curated: (b) => !!known(b.src),
  build(ctx) {
    const total = ctx.b.parts.reduce((a, q) => (q.p.kit === 'colonial' ? a + q.area : a), 0);
    const scale = clamp(0.55 + Math.sqrt(total) / 70, 0.6, 1.5);
    const cap = (ctx.lod === 0 ? 5400 * scale * (0.5 + 0.5 * ctx.detail) : ctx.lod === 1 ? 560 * Math.max(1, scale) : 1e9);
    const reserveShop = ctx.frontages.filter((f) => f.kind !== 'lobby').length * (ctx.lod ? 6 : 60);
    const memo = new Map<string, number>(), near = new Near(ctx, 7000 * scale);
    for (const part of ctx.parts) {
      const club = clubOf(ctx.b, part);
      if (club) {
        const c = buildPart(ctx, club.core, cap * 1.3, memo, near);
        if (club.range) buildPart(ctx, club.range, cap * 0.4, memo, near);
        if (!c) continue;
        const rear = club.rear(c.gy), p = part.p;
        const pane = c.spec({ interior: 'food', split: [3, 2], frame: '#5a5e60', lit: 0.8, emit: 0.8, blinds: 0.2, glowMode: 'none', height: 20 });
        const slot = c.spec({ pattern: 'punched', wall: mixHex(p.wall, p.trim, 0.35), bay: p.bay, floor: club.deck, win: [0.4, 0.45], sill: 0.25, height: 8 });
        for (const w of club.wings) terrace(c, w, rear, slot, pane);
        clubBay(c, rear, club.deck, c.look, pane);
        if (c.porch === 'porch') clubPorch(c, club.porch.edge, club.porch.at, club.porch.depth);
        continue;
      }
      buildPart(ctx, part, Math.max(150, cap - reserveShop) * Math.max(part.area / Math.max(total, 1), 0.08), memo, near);
    }
    near.flush();
  },
});

function buildPart(ctx: BuildCtx, part: Part, budget: number, memo: Map<string, number>, near: Near): G | undefined {
  const { g, b, lod } = ctx, p = part.p;
  if (part.poly.length < 3 || part.top - part.base < 0.6) { basicMass(ctx, part); return undefined; }
  if (p.style === 'monument' || (/memorial/.test(b.src.use ?? '') && b.override?.style === undefined)) { monument(ctx, part); return undefined; }
  const facing = () => b.override?.front ?? known(b.src)?.f ?? (part.edges.find((q) => q.front) ?? part.edges[0]).bearing;
  const ck = civicKind(part);
  if (ck) { civicPart(ctx, part, ck, facing()); return undefined; }
  if (isFitted(b, part)) { fittedHall(ctx, part, facing()); return undefined; }
  if (isPier(part)) { pierHall(ctx, part, facing()); return undefined; }
  if (isStreamline(part)) { streamline(ctx, part, facing()); return undefined; }
  const L = layoutOf(b, part), st = L.st;
  const main = isMain(b, part);
  const accent = p.accent, wall = p.wall;
  // dark trim (black-and-white houses) is for mouldings only
  const wm = wallMaterial(p.mat), tm: Material = wm === 'stone' || wm === 'granite' ? wm : wm === 'timber' ? 'timber' : 'plaster';
  const slum = (h: Hex) => { const v = parseInt(h.slice(1), 16); return (((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255)) / 3; };
  const darkTrim = slum(p.trim) < 110;
  const trim = darkTrim ? mixHex(wall, '#d8d6d0', 0.3) : p.trim;
  const gy = b.groundY, top = gy + L.top - L.rh;
  const spec = (o: Partial<FacadeSpec>, bal?: boolean) => {
    if (bal) o = { pattern: 'punched', mat: tm, bay: 0.3, floor: 1, win: [0.42, 1], sill: 0, recess: 0, split: [1, 1], group: 1, wall: trim, trim, frame: '#5a564f', glass: '#262626', lit: 0, interior: 'dark', blinds: 0, frameW: 0, reflect: 0.3, height: Math.round(L.top - L.rh) };
    const src = b.parts.length > 2 && p.style === b.p.style ? b.p : p;
    const key = JSON.stringify(o) + src.style + src.wall + src.frame;
    let s = memo.get(key);
    if (s === undefined) { s = ctx.spec(src, { trim: mixHex(src.wall, src === p ? trim : src.trim, 0.8), blinds: st === 'chapel' ? 0 : 0.3, ...o }); memo.set(key, s); }
    return s;
  };
  const wash = p.glowMode === 'wash';
  const chapel = L.chapel && part.onGround;
  const y0 = part.onGround ? gy + (chapel ? 0 : L.gf) : part.y0;
  const nf = L.n, fl = L.fl;
  const arch: Arch = (['round', 'pointed', 'flat'].includes(p.x.arch as string) ? p.x.arch : p.pattern === 'arched' ? 'round' : 'flat') as Arch;
  const rain = num(p.x.rainbow, 0), shut = Math.max(num(p.x.shutters, 0), p.pattern === 'shutter' ? 0.8 : 0, rain > 0 ? 0.7 : 0);
  const porch = String(p.x.portico ?? 'none') === 'auto' ? (st === 'palladian' ? 'pediment' : st === 'bungalow' ? 'porch' : 'none') : String(p.x.portico);
  const orn = num(p.x.ornament, 0.6);
  // multi-part buildings share specs across parts
  const many = b.parts.length > 2, stackH = many ? Math.round(b.h - L.rh) : Math.round((L.top - L.rh) * 2) / 2;
  let pat: Pattern = p.pattern;
  if (pat === 'shutter' && lod === 0) pat = 'punched';
  if (shut > 0.55 && lod > 0 && pat === 'punched') pat = 'shutter';
  if (arch === 'flat' && pat === 'arched') pat = 'punched';
  const loggia = porch === 'verandah' && nf > 0 && !chapel;
  const farish = loggia && lod > 0;
  const frameW = st === 'deco' ? 1 : st === 'interwar' ? 2.4 : 1.2;
  const hall = st === 'arcade' && !nf && part.onGround && p.win[0] >= 0.55, stream = st === 'deco' && p.pattern === 'ribbon' && p.group === 1, tinted = p.x.centerpiece === 'tinted';
  const common: Partial<FacadeSpec> = { bay: p.bay, floor: many ? Math.max(2.5, Math.round(fl * 2) / 2) : fl, height: stackH, frameW, group: p.group, emit: wash ? 1.3 : 1, relief: 1.4 };
  const form = String(p.x.form ?? 'none'), stripped = form === 'stripped' && p.group === 1 && p.pattern === 'punched' && !floodlit(part);
  if (wash && !floodlit(part) && !tinted) common.glowK = 1.5;
  if (stripped) Object.assign(common, { frameW: 1.3, grime: 0.6 });
  if (wash && !chapel && !many && st !== 'interwar') Object.assign(common, tinted ? { groundY: y0 - 6, emit: 1 } : { groundY: y0 - 2 });
  const flood = wash && floodlit(part) ? Array.from({ length: Math.max(1, nf) }, (_, j) => spec({ ...common, pattern: pat, groundY: Math.round((y0 + j * fl - 2) / 3) * 3, height: 40 })) : [];
  const rustic = p.x.civic === 'rusticated';
  const slot = flood.length ? flood[0] : farish ? spec({ ...common, pattern: 'balcony', win: [0.74, 0.72], sill: 0.12, group: 1, wear: Math.max(0.3, p.wear), recess: 2 })
    : st === 'interwar' && rain > 0 && lod === 2 ? spec({ ...common, pattern: 'shutter', frame: '#6f6a5a' })
    : spec({ ...common, pattern: pat });
  const base = slot;
  g.baseSlot = base;
  const start = g.triCount;

  const eaves = L.pitched ? num(p.x.eaves, 0.5) : 0;
  const parapet = floodlit(part) && p.roofline === 'flat' ? 0 : !L.pitched || eaves < 0.15 ? (L.pitched ? 1 : 1.1) : 0;
  const rm = roofMaterial(p.roofMat), rcol = p.roof;
  const look: RoofLook = {
    roof: () => g.surf({ mat: rm, color: rcol, rough: 0.1 }), ridge: () => g.surf({ mat: rm === 'clay' ? 'plaster' : rm, color: shadeHex(rcol, 0.82) }),
    gable: () => g.surf(wm, wall), under: () => g.surf(tinted ? { mat: 'paint', color: accent } : { mat: 'timber', color: darkTrim ? p.trim : mixHex(trim, '#8a7560', 0.45) }),
    fascia: () => g.surf('paint', tinted ? accent : darkTrim || st === 'bungalow' ? p.trim : mixHex(trim, '#8a8070', 0.3)), vent: () => g.surf({ mat: 'louvre', color: darkTrim ? p.trim : shadeHex(p.frame, 0.8), ao: 0.7 }),
  };
  const classic = st === 'palladian' || st === 'interwar';
  const c: G = {
    ctx, g, part, p, st, r: new Rng(b.seed ^ (part.index * 977 + 13)), lod, orn, arch, shut, rain, porch, y0, gy, top, rh: L.rh, n: nf, fl,
    wm, tm, wall, trim, frame: p.frame, accent: darkTrim ? p.trim : accent, slot, start, budget, spec, glow: flood.length ? 0.12 : wash ? (tinted ? 0.06 : 0.12) : 0, form: stripped || form !== 'stripped' ? form : 'none', dslot: slot, near,
    L, gslot: slot, aslot: slot, lslot: slot, rslots: [], sb: p.bay, sf: common.floor!, gh: many ? Math.max(2.5, Math.round(L.gf * 2) / 2) : Math.max(2.4, L.gf), slotsW: [], eaves, look, parapet, chapel, pat, loggia,
    hall, stream, tinted, flood, rustic, club: st === 'bungalow' && p.x.hall === 'club', bays3: chapel && porch !== 'colonnade' && L.recess > 0, heavy: (classic || st === 'arcade' && orn > 0.85) && orn > 0.3 ? 'rustic' : wm, heavyCol: classic ? mixHex(wall, trim, wm === 'stone' ? 0.2 : 0.85) : wall,
    spent: () => g.triCount - start,
  };
  if (rustic) { c.heavy = 'rustic'; c.heavyCol = accent; }
  if (lod < 2) {
    const gH = c.gh;
    if (rain > 0) c.rslots = RAINBOW.filter((_, i) => !lod || i % 2 === 0).map((col) => spec({ ...common, frame: col, pattern: 'shutter', frameW: 1.8, blinds: 0 }));
    if (stripped) { c.dslot = spec({ pattern: 'punched', bay: 1.6, floor: 3.2, win: [1, 1], sill: 0, recess: 0, group: 1, split: [3, 2], frameW: 1.4, height: 40, glowMode: 'none', emit: 1.1, interior: 'lobby', lit: Math.max(0.7, p.lit), blinds: 0.1, autoRelief: false }); }
    else if (st === 'interwar') c.aslot = spec({ ...common, pattern: 'arched', groundY: many ? gy : gy + Math.max(0, L.top - fl - 2) });
    if (part.onGround && !chapel && !hall && !stream) c.gslot = spec({ bay: p.bay, floor: gH, pattern: classic || st === 'arcade' ? (arch === 'flat' ? 'punched' : 'arched') : st === 'deco' ? 'punched' : pat, mat: c.heavy, wall: c.heavyCol, win: tinted ? p.win : [p.group > 1 ? p.win[0] : Math.min(0.5, p.win[0] * 1.15), 0.6], sill: tinted ? p.sill : 0.18, height: many ? stackH : Math.round(gH + 4), frameW, group: p.group, recess: 0.5, relief: 1.4, lit: Math.min(1, p.lit + 0.15), ...(wash && !floodlit(part) && !tinted ? { glowK: 1.5 } : {}) });
    if (hall) c.gslot = spec({ bay: p.bay, floor: gH, pattern: arch === 'flat' ? 'punched' : 'arched', win: p.win, sill: p.sill, height: many ? stackH : Math.round(gH + 1), frameW, emit: 0.9, blinds: 0, recess: 0.5 });
    else if (stream) c.gslot = spec({ ...common, floor: gH, pattern: 'punched', win: [0.8, 0.7], sill: 0.12, lit: Math.max(p.lit, b.override?.lit === undefined ? 0.6 : 0), recess: 0.35 });
    if (L.kind !== 'none' || ctx.frontages.length) c.lslot = spec({ interior: st === 'chapel' ? 'civic' : 'lobby', lit: 0.9, warm: 0.9, split: [2, 3], frameW: 1.6, blinds: 0, pattern: 'punched' });
  }
  if (lod === 2) { far(c); return c; }

  if (part.area < 25) { plinthOnly(c); return c; }

  if (!part.onGround) { S(c, 'plaster', shadeHex(wall, 0.85), 0.55); g.cap(part.poly, part.y0, part.holes, true); }

  // ---- features first so they are never starved by the budget
  const fe = L.front, fc = !c.club && p.x.hall !== 'wing' && featureOf(c, main);
  const ws = L.pitched ? wings(part) : [];
  roof(c, ws);
  crown(c);
  if (lod === 1 && !L.pitched && L.top > 24 && !floodlit(part)) distant(c);
  const frontCut = fc ? feature(c, fe, ws) : null;

  // ---- ground storey
  if (part.onGround) ground(c, L);

  // ---- upper storeys and cornice
  const all = [...part.edges, ...part.holeEdges];
  const order = all.slice().sort((a, q) => (q === fe ? 2 : q.rank) * Math.sqrt(q.len) - (a === fe ? 2 : a.rank) * Math.sqrt(a.len));
  if (stream) streamBands(c);
  if (hall && wash) {
    // soffit wash under the eave and lamps on every pier
    S(c, 'paint', mixHex(trim, '#d8b088', 0.4), 1, 0.4); g.sweep(part.poly, top - 0.75, [[0.03, 0], [0.5, 0.1], [0.5, 0.18]]);
    g.light('#ffa860', 0.6); g.sweep(part.poly, top - 1.1, [[0.08, -0.1], [0.08, 0.04]]);
    for (const e of part.edges) {
      if (e.ctx.abut >= 2 || e.len < p.bay) continue;
      const n = Math.max(1, Math.round(e.len / p.bay)), f = frameOf(e, gy), pw = Math.max(0.25, (e.len / n) * (1 - p.win[0]) * 0.4);
      for (let i = 1; i < n; i++) {
        const s = (i * e.len) / n;
        if (!lod) { S(c, tm, trim, 1, c.glow); bx(g, f, s - pw, 0, s + pw, L.gf - 0.8, 0, 0.3); }
        g.light('#ffb468', 2.6); bx(g, f, s - 0.13, L.gf * 0.45, s + 0.13, L.gf * 0.45 + 0.6, 0, 0.4, UNDER);
      }
    }
  }
  const body = all.reduce((a, e) => a + e.len, 0);
  const avail = budget - c.spent() - all.length * 8;
  let richLen = !lod && avail > 0 ? avail / Math.max(1, (nf / p.bay) * (stripped ? 60 : p.group > 1 ? 26 : 70)) : 0;
  let midLen = !lod ? avail / Math.max(1, 4 + (Math.min(nf, 8) / p.bay) * (p.group > 1 ? 14 : 9)) : 0;
  if (lod === 0 && richLen < body) richLen *= 0.7;
  for (const e of order) {
    const lo = Math.max(y0, e.ctx.abut > 0 ? gy + e.ctx.abut - 0.3 : -1e9);
    if (lo >= top - 0.1) continue;
    let tier = e.hole ? 0 : (e === fe || e.rank > 0.5 || (e.rank >= 0.3 && (st !== 'interwar' || e.len > 20)) ? 2 : 1);
    if (e.len < p.bay * 0.6 || (e.curved && e.len < p.bay) || lod) tier = 0;
    if (tier === 2) { if (richLen >= e.len * 0.8 || (e === fe && p.group > 1)) richLen -= e.len; else tier = 1; midLen -= e.len * 3; }
    if (tier === 1) { if (midLen < e.len * 0.5) tier = 0; else midLen -= e.len; }
    if (c.spent() > budget) tier = e === fe && tier ? 1 : 0;
    upper(c, e, lo, tier, e === fe ? frontCut : null);
    if (c.club && !lod && L.pitched) brackets(c, e);
  }
  return c;
}

const pick = (c: G, e: Edge, i: number, n: number) => c.rslots[Math.floor(((e.s0 + ((i + 0.5) * e.len) / n) / 12)) % c.rslots.length];

function bays(c: G, e: Edge, wantOdd = false) {
  let n = Math.max(1, c.p.group > 1 || c.chapel ? Math.floor(e.len / c.p.bay + 0.3) : Math.round(e.len / c.p.bay));
  if (wantOdd && n % 2 === 0 && n > 1) n += e.len / n > c.p.bay ? 1 : -1;
  return n;
}

/** Central range of an upper facade reserved for a recessed portico. */
interface Cut { s0: number; s1: number; depth: number }

function featureOf(c: G, main: boolean) { return main || (floodlit(c.part) && c.part.onGround && c.part.area > 300) || (c.ctx.b.parts.length <= 3 && c.part.onGround && c.part.area > 300); }

// ---------------------------------------------------------------- roof
function wingRise(c: G, o: OBB) { return Math.min(c.rh, o.hv * (c.st === 'chapel' && c.arch === 'pointed' ? 1.15 : PITCH[c.st] * 1.35 + 0.1)); }
const truncOf = (c: G, o: OBB, h: number) => (c.p.roofline === 'mansard' ? Math.min(o.hv, c.rh * 0.9) : o.hv > 13 && c.st !== 'chapel' ? Math.min(o.hv, Math.max(7, h / PITCH[c.st])) : 0);

function roofSurf(c: G) { return c.p.roofMat === 'membrane' ? () => S(c, 'metal', mixHex(c.p.roof, c.trim, 0.3)) : c.look.roof; }

function roof(c: G, ws: OBB[]) {
  const { g, part, top, lod, p } = c, L = c.L;
  if (!L.pitched) {
    const cr = crownOf(c);
    if (L.rh > 0) { roofCap(c.ctx, part, top, L.rh, c.slot); return; }
    S(c, roofMaterial(p.roofMat) === 'clay' ? 'membrane' : roofMaterial(p.roofMat), p.roofMat === 'clay' ? '#86837c' : p.roof); g.cap(part.poly, top, part.holes);
    if (p.top !== 'none' && part.area > 150) c.ctx.addRoof({ poly: part.poly, holes: part.holes, y: top, parapet: c.parapet, part, blocked: cr ? [...part.covered, obbCorners(cr, 1)] : part.covered });
  } else if (c.club && ws.length === 1) {
    clubRoof(c, ws[0], c.look, c.eaves);
  } else if (!ws.length) {
    S(c, c.tm, c.trim); if (lod === 0) g.cap(part.poly, top - 0.02, part.holes);
    skirtRoof(g, part, top + (c.parapet ? 0.2 : 0), c.rh, clamp(c.rh / PITCH[c.st], 1.5, 8), c.look, c.eaves, lod);
  } else {
    const cover = ws.reduce((a, o) => a + 4 * o.hu * o.hv, 0);
    if (ws.length > 1 || cover < part.area * 0.99 || c.parapet) {
      if ((c.parapet && !floodlit(part)) || c.tinted || ws.length === 1 && p.roofline === 'mansard') S(c, 'membrane', '#7f7c76'); else c.look.roof();
      g.cap(part.poly, top, part.holes);
    }
    const mode = p.roofline === 'gable' ? 'gable' : 'hip';
    const party = part.edges.some((e) => e.ctx.abut > L.top - L.rh - 1);
    ws.forEach((o, i) => {
      if (lod && i > 3) return;
      const ins = c.tinted ? 2.5 : c.parapet ? 0.5 : 0, w: OBB = { ...o, hu: o.hu - ins, hv: o.hv - ins };
      // stagger secondary wings so coplanar slopes never fight
      const h = Math.max(0.6, wingRise(c, w) - (i ? 0.08 * (i % 3 + 1) : 0)), tr = truncOf(c, w, h);
      const ev = lod || c.tinted ? 0 : party ? Math.min(c.eaves, 0.3) : Math.min(c.eaves, w.hv * 0.35);
      const jack = i === 0 && mode === 'hip' && num(p.x.jack, 0) >= 0.5 && w.hv > 4 && !tr;
      const y = top - (i ? 0.03 : 0);
      if (jack) {
        const cut = w.hv * 0.55, h1 = h * 0.62;
        const y1 = pitched(g, w, y, h1, 'hip', ev, lod, c.look, cut, true);
        const inner: OBB = { ...w, hu: Math.max(1, w.hu - cut), hv: w.hv - cut }, ring0 = obbCorners(inner, -0.05), lift = clamp(h * 0.25, 0.6, 1.1);
        c.look.vent(); g.ao = 0.5; g.walls(ring0, y1 - 0.1, y1 + lift);
        pitched(g, inner, y1 + lift, Math.max(1, inner.hv * 0.55), 'hip', lod ? 0.3 : 0.5, lod, c.look, 0, true);
        return;
      }
      const yr = pitched(g, w, y, h, tr ? 'hip' : mode, ev, lod, c.look, tr, i < 4 && c.ctx.detail > 0.5);
      if (tr) { S(c, 'membrane', '#817e78'); g.cap(obbCorners({ ...w, hu: w.hu - tr, hv: w.hv - tr }), yr); }
      else if (i === 0 && !lod && (c.st === 'arcade' || c.st === 'palladian') && w.hu > 12 && h > 2.2 && c.orn > 0.4 && !c.hall && !c.tinted) dormers(c, w, y, h);
    });
  }
  cornice(c);
}

/** Stepped attic over tall flat-roofed blocks. */
const crownOf = (c: G): OBB | null => { const o = c.part.obb; return !c.L.pitched && !c.L.rh && c.L.top > 36 && o.hv > 6 && c.part.area > 3 * o.hu * o.hv && c.p.top !== 'none' && !c.part.covered.length && pointInPoly(o.c[0], o.c[1], c.part.poly, c.part.holes) ? { ...o, hu: o.hu * 0.55, hv: o.hv * 0.6 } : null; };
function crown(c: G) {
  const o = crownOf(c); if (!o) return;
  const { g, top } = c, q = obbCorners(o), q2 = obbCorners({ ...o, hu: o.hu * 0.6, hv: o.hv * 0.65 });
  g.facade(c.slot); g.walls(q, top, top + 4, c.p.bay);
  S(c, c.tm, c.trim); g.cap(q, top + 4); g.prism(q2, top + 4, top + 7);
}
function distant(c: G) {
  const g = c.g, H = c.top - c.y0;
  S(c, c.tm, c.trim);
  for (const e of c.part.edges) {
    if (e.len < 14 || e.ctx.abut > H) continue;
    const f = frameOf(e, c.y0), n = bays(c, e), k = Math.max(1, Math.ceil(n / 6));
    for (let i = 0; i <= n; i += k) { const s = clamp((i * e.len) / n, 0.4, e.len - 0.4); bx(g, f, s - 0.4, 0, s + 0.4, H - 0.5, 0, 0.5); }
  }
}

function dormers(c: G, o: OBB, y: number, h: number) {
  const g = c.g, k = Math.min(4, Math.floor(o.hu / 8)), run = o.hv * 0.45, hy = y + h * 0.45;
  for (const sg of [-1, 1]) for (let i = 0; i < k; i++) {
    const u = (i - (k - 1) / 2) * 12; if (Math.abs(u) > o.hu - o.hv) continue;
    const a = obbPoint(o, u - 0.9 * sg, sg * (o.hv - run)), b = obbPoint(o, u + 0.9 * sg, sg * (o.hv - run));
    let f = frameBetween(a, b, hy - 0.3);
    if ((f.nx * (a[0] - o.c[0]) + f.nz * (a[1] - o.c[1])) < 0) f = frameBetween(b, a, hy - 0.3);
    S(c, 'louvre', '#57524b', 0.75); g.rect(f, 0, 0, f.len, 1.3);
    S(c, c.tm, c.trim); side(g, f, 0, 0, 1.3, -2.6, 0, -1); side(g, f, f.len, 0, 1.3, -2.6, 0, 1);
    c.look.roof(); g.quad(at(f, -0.15, 1.3, 0.15), at(f, f.len + 0.15, 1.3, 0.15), at(f, f.len + 0.15, 1.7, -3.4), at(f, -0.15, 1.7, -3.4));
  }
}

function cornice(c: G) {
  const { g, part, top, lod } = c, ring0 = lod && part.poly.length > 16 ? simplify(part.poly, 1) : part.poly;
  const deep = c.st === 'palladian' || c.st === 'interwar' ? 0.9 : c.st === 'deco' ? 0.5 : c.st === 'chapel' ? 0.5 : 0.65;
  if (!c.parapet) {
    if (lod || c.st === 'bungalow') return;
    S(c, c.tm, c.trim, 0.85); g.sweep(ring0, top - 1.0, [[0, 0], [0.15, 0.05], [0.18, 0.4], [0.4, 0.6], [0.4, 0.8], [0, 1.0]]);
    return;
  }
  const P = c.parapet;
  if (lod) {
    if (ring0.length > 30) return;
    S(c, c.tm, c.trim); g.sweep(ring0, top - 0.5, [[0.25, 0], [0.25, P + 0.5]]);
    return;
  }
  S(c, c.tm, c.trim, 1, c.glow * 0.5);
  const bal = c.orn > 0.55 && c.st === 'arcade' && c.form !== 'mosque' && c.p.x.portico !== 'verandah';
  const prof: Vec2[] = [[0, -0.1], [deep * 0.25, -0.05], [deep * 0.28, 0.2], [deep * 0.45, 0.35], [deep, 0.45], [deep, 0.75], [0.05, 0.9]];
  g.sweep(ring0, top - 0.9, prof);
  if (bal) {
    for (const e of part.edges) {
      if (e.ctx.abut > c.L.top) continue;
      const f = frameOf(e, top);
      if (e.len < 6 || e.rank < 0.3) { S(c, c.tm, c.trim); bx(g, f, 0, 0, e.len, P, -0.3, 0.03, TOPCAP | BACK); continue; }
      balustrade(c, f, 0, e.len, 0, 0, P, true);
      const n = bays(c, e);
      for (let i = 0; i <= n; i++) { const s = clamp((i * e.len) / n, 0.3, e.len - 0.3); bx(g, f, s - 0.3, 0, s + 0.3, P + 0.15, -0.4, 0.06, TOPCAP); }
    }
  } else {
    S(c, c.tm, c.st === 'deco' ? c.wall : c.trim);
    g.sweep(ring0, top, [[0.05, 0], [0.05, P - 0.25], [0.22, P - 0.22], [0.22, P], [-0.4, P], [-0.4, P - 0.2], [-0.3, P - 0.22], [-0.3, -0.05]]);
  }
  S(c, c.tm, c.trim);
  for (const h of part.holes) g.sweep(h, top - 0.5, [[0.01, 0], [0.01, P + 0.5], [-0.3, P + 0.5]]);
  if (c.st !== 'deco' && c.form !== 'mosque' && c.orn > 0.5) for (const e of part.edges) {
    // modillions under the corona
    if (e.len < 4 || e.ctx.abut > c.L.top - 1 || (e !== c.L.front && e.rank < 0.5)) continue;
    const f = frameOf(e, top - 0.5);
    if (e === c.L.front) { S(c, c.tm, c.trim, 1, c.glow * 0.5); dentils(g, f, 0.2, e.len - 0.2, 0.05, 0, 1.1, 0.3, 0.32, deep * 0.75); }
    else c.near.add(f, e.len / 2, () => { S(c, c.tm, c.trim, 1, c.glow * 0.5); dentils(g, f, 0.2, e.len - 0.2, 0.05, 0, 0.9, 0.3, 0.35, deep * 0.8); }, 'auto');
  }
}

// ---------------------------------------------------------------- portals and features
function feature(c: G, e: Edge, ws: OBB[]): Cut | null {
  const { g, part, ctx, lod } = c, L = c.L;
  if (!part.onGround || e.ctx.abut > 1) return null;
  const f = frameOf(e, c.gy), H = c.top - c.gy, m = e.len / 2;
  let tk = String(c.p.x.tower ?? 'none');
  if (tk === 'auto') tk = c.st === 'chapel' ? 'spire' : 'none';
  if (tk !== 'none' && part.area > 120 && isMain(ctx.b, part)) {
    const w0 = ws[0] ?? part.obb;
    const towerRoof = c.p.roofMat === 'membrane' ? () => S(c, 'metal', '#7b8a80') : c.st === 'chapel' && c.p.roofMat === 'clay' && tk === 'spire' ? () => S(c, 'plaster', c.trim) : c.look.roof;
    if (tk === 'lantern') {
      const w = clamp(w0.hv * 0.35, 2.5, 3.8);
      if (pointInPoly(w0.c[0], w0.c[1], part.poly, part.holes)) {
        const q = at(f, m, 0, -w - 7), w1 = pointInPoly(q[0], q[2], part.poly, part.holes) && minDepth(part, e) > w * 2 + 8 ? square0(f, [q[0], q[2]]) : square0(f, w0.c);
        tower(c, w1, 0, 0, w, H - 0.5, H + Math.max(c.rh * 0.8, 2.5) + 1.6, 'lantern', towerRoof);
      }
    } else {
      const [w, shaft, front] = towerAt(c);
      if (front) tower(c, f, m, -w - (ctx.plan.recess > 0 ? 1 : 0.6), w, H - 1.2, shaft, tk, towerRoof, true);
      else if (!c.chapel && minDepth(part, e, 2, 8) > w * 2 + 3) {
        // hose or clock tower rising behind the end of the front range
        tower(c, f, Math.min(m, w + 1.5), -w - 1.5, w, H - 1, shaft, tk, c.wm === 'brick' ? () => S(c, 'metal', '#7f9a96') : towerRoof);
      } else if (pointInPoly(w0.c[0], w0.c[1], part.poly, part.holes)) {
        const sg = dot(e.n, w0.u) >= 0 ? 1 : -1, at0 = obbPoint(w0, c.chapel ? sg * w0.hu * 0.4 : 0, 0);
        tower(c, square0(f, at0), 0, 0, w, H - 1, shaft, tk, towerRoof, c.chapel);
      }
    }
  }
  if (c.chapel) { if (!c.bays3) label2(c, f, H); return null; }
  if (c.form === 'mosque' && e.len >= 6 && !ctx.plan.recess) { mosqueFront(c, f, H, L.gf); return null; }
  if (c.form === 'modern' && e.len >= 8) crossFin(c, f, H, L.gf);
  if (c.st === 'deco' && c.form !== 'modern' && !c.stream && c.orn > 0.3 && e.len > 10 && !L.pitched) { decoCrown(c, f, m, e.len * 0.3, H + 0.6, L.gf); }
  if (c.st === 'deco' && e.len > 6 && !ctx.plan.recess && !lod && ctx.frontages.some((q) => q.part === part.index && q.edge === e.i)) {
    S(c, c.tm, c.trim, 1, c.glow); bx(g, f, m - 3, L.gf - 0.55, m + 3, L.gf - 0.3, 0, 1.4, TOPCAP | UNDER);
  }
  if (c.tinted && c.porch === 'pediment' && e.len >= 30 && c.n > 0) {
    pavilion(c, f, m, H, roofSurf(c), c.spec({ interior: 'food', split: [1, 3], frame: '#c4c0b8', glass: '#4d6a70', frameW: 1.4, lit: 0.75, blinds: 0.3, emit: 0.7, reflect: 1.6, depth: 8, glowMode: 'none', height: 40 }));
    return null;
  }
  if ((c.porch === 'pediment' || c.porch === 'colonnade') && c.n > 0 && e.len >= 8) {
    const n = bays(c, e, true), bw = e.len / n, full = c.porch === 'colonnade' || e.len < 24;
    let k = full ? n : Math.min(5, Math.max(3, Math.round(n * 0.35) | 1));
    k = Math.min(k, n);
    const s0 = ((n - k) / 2) * bw, s1 = s0 + k * bw, depth = c.porch === 'colonnade' ? 2.8 : 2.4;
    const can = c.st !== 'arcade';
    if (c.porch === 'pediment') {
      const pw = Math.min(s1 - s0, 20);
      if (can) { S(c, c.tm, c.trim, 1, c.glow * 0.5); bx(g, f, m - pw / 2 - 0.2, H - 0.8, m + pw / 2 + 0.2, H + 0.6, -1.7, 0.62, TOPCAP | UNDER); pediment(c, f, m - pw / 2 - 0.3, m + pw / 2 + 0.3, H + 0.6, 0.5, Math.min(7, minDepth(part, e, m - 1, m + 1) * 0.45), roofSurf(c), 0.2); }
      else for (const q of e.len > 36 ? [e.len * 0.2, e.len * 0.8] : [m]) pediment(c, f, q - bw * 0.9, q + bw * 0.9, H + 0.1, 0.62, 3, roofSurf(c), 0.26);
    }
    if (can && minDepth(part, e, s0 + 0.5, s1 - 0.5) > depth + 4 && c.fl * c.n > 3.5) return { s0, s1, depth };
  }
  if (c.porch === 'porch' && e.len >= 6 && !c.L.recess && e.ctx.road > 5 && (c.ctx.b.override?.x?.portico || e.ctx.roadClass !== 4 || e.ctx.road > 8)) porch(c, f, m, Math.min(e.len * 0.6, e.len > 14 ? 7 : 4.8));
  label(c, f, m, H + 0.15);
  return null;
}
/** Tower half-width, shaft top above ground, and whether it straddles the front. */
function towerAt(c: G): [number, number, boolean] {
  const { part } = c, e = c.L.front, H = c.top - c.gy, m = e.len / 2;
  const w = c.chapel ? clamp(Math.min(part.obb.hv * 0.32, e.len * 0.3), 1.8, 3) : 2.6;
  const rise = c.chapel ? clamp(part.obb.hv * 0.9 + 2, 6, 11) : 11;
  const extra = c.ctx.b.h - c.L.top > 6 ? Math.min(12, c.ctx.b.h - c.L.top - w * 3) : 0;
  return [w, H + Math.max(c.rh + 2.5, rise, extra + c.rh), c.chapel && Math.abs(dot(e.n, part.obb.u)) > 0.8 && minDepth(part, e, m - 1, m + 1) > w * 3];
}
const label2 = (c: G, f: Frame, h: number) => { if (c.p.label && !c.lod) c.g.sign(f, f.len / 2 - 1.7, h - 1.7, f.len / 2 + 1.7, h - 0.75, 0.08, { text: c.p.label, face: 'serif', bg: c.accent, fg: '#d8ccb0', glow: 0.5, boardGlow: 0.3 }); };
const square0 = (f: Frame, q: Vec2): Frame => ({ ...f, x: q[0], z: q[1] });

/** Close-set brackets carrying deep eaves. */
function brackets(c: G, e: Edge) {
  if (e.len < 3) return;
  const g = c.g, f = frameOf(e, c.top), n = Math.max(2, Math.round(e.len / 1.5)), D = Math.min(c.eaves, 1.5) * 0.8, y = -0.75;
  S(c, 'paint', c.p.trim);
  band(g, f, 0, e.len, y - 0.45, 0.18, 0.12);
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * e.len) / n;
    bx(g, f, s - 0.1, y - 0.2, s + 0.1, y + 0.2, 0, D, UNDER);
    bx(g, f, s - 0.1, y - 0.45, s + 0.1, y - 0.2, 0, 0.3);
  }
}

/** Columned carriage porch filling the mapped projection, on a raised plinth. */
function clubPorch(c: G, e: Edge, q: Vec2, D: number) {
  const g = c.g, w = Math.max(e.len, 7) + 1, f0 = frameOf(e, c.gy), f: Frame = { ...f0, x: q[0] - (e.t[0] * w) / 2, z: q[1] - (e.t[1] * w) / 2, len: w };
  const H = c.L.gf, P = 1.1, grey = c.p.trim;
  S(c, 'stone', mixHex(grey, '#b8b2a6', 0.5)); bx(g, f, 0, -1, w, P, -0.5, D, TOPCAP);
  if (c.lod === 2) { S(c, c.wm, c.wall); bx(g, f, 0, H - 0.8, w, H + 0.8, 0, D, TOPCAP); return; }
  g.pane(f, c.lslot, w / 2 - 1.3, P, w / 2 + 1.3, H - 1.1, 0.05, { bars: true });
  S(c, c.wm, c.wall, 1, c.glow);
  bx(g, f, -0.1, H - 0.9, w + 0.1, H, -0.3, D + 0.1, TOPCAP | UNDER);
  for (const s of [0.7, w - 0.7]) {
    S(c, c.wm, c.wall, 1, c.glow);
    bx(g, f, s - 0.7, P, s + 0.7, P + 0.5, D - 1.3, D, TOPCAP);
    for (const k of [-0.35, 0.35]) { S(c, c.wm, c.wall, 1, c.glow * 1.5); column(c, f, s + k, D - 0.6, P + 0.5, H - 0.9, 0.24, true); }
    S(c, c.wm, c.wall, 1, c.glow); column(c, f, s, D * 0.45, P, H - 0.9, 0.26, false);
  }
  S(c, 'paint', grey, 1, c.glow * 0.5);
  band(g, f, -0.15, w + 0.15, H + 0.05, 0.3, D + 0.2, D);
  balustrade(c, f, 0, w, H, D, 1, true);
  for (const [s, dir] of [[0, -1], [w, 1]]) {
    const a = at(f, s, 0, dir < 0 ? 0 : D), b = at(f, s, 0, dir < 0 ? D : 0);
    balustrade(c, frameBetween([a[0], a[2]], [b[0], b[2]], c.gy), 0, D, H, 0, 1, true);
  }
  if (c.lod) return;
  steps(c, f, w / 2 - 2.2, w / 2 + 2.2, P, D);
  g.light(lightCol, 3); hz(g, f, w / 2 - 0.4, w / 2 + 0.4, H - 0.93, D / 2 - 0.4, D / 2 + 0.4, false);
}

/** Porte-cochère on four piers. */
function porch(c: G, f: Frame, m: number, w: number) {
  const g = c.g, D = clamp(w * 0.65, 3, 4.5), H = c.L.gf, pw = 0.7, lod = c.lod;
  S(c, c.tm, c.trim, 1, c.glow);
  bx(g, f, m - w / 2, H - 0.7, m + w / 2, H, 0, D, TOPCAP | UNDER);
  for (const s of [m - w / 2 + pw / 2, m + w / 2 - pw / 2]) {
    bx(g, f, s - pw / 2, -0.5, s + pw / 2, H - 0.7, D - pw, D, BACK);
    if (c.orn > 0.6 && !lod) { S(c, c.tm, c.accent); bx(g, f, s - pw / 2 - 0.08, -0.4, s + pw / 2 + 0.08, 0.6, D - pw - 0.08, D + 0.08, TOPCAP | BACK); bx(g, f, s - pw / 2 - 0.08, H - 1.1, s + pw / 2 + 0.08, H - 0.7, D - pw - 0.08, D + 0.08, UNDER | BACK); S(c, c.tm, c.trim, 1, c.glow); }
  }
  if (lod) return;
  const inner = w - 2 * pw, rg = Math.min(0.9, (H - 0.7) - 2.6);
  if (rg > 0.4 && c.orn > 0.6) spandrel(g, f, 'round', m - inner / 2, m + inner / 2, H - 0.7 - rg, H - 0.7, 8, D, 0.5);
  balustrade(c, f, m - w / 2 + 0.1, m + w / 2 - 0.1, H, D - 0.02, 0.9, true);
  g.light(lightCol, 3); hz(g, f, m - 0.3, m + 0.3, H - 0.72, D / 2 - 0.3, D / 2 + 0.3, false);
}

function label(c: G, f: Frame, m: number, h: number) {
  if (!c.p.label || c.lod || f.len < 10) return;
  S(c, c.tm, c.trim); bx(c.g, f, m - 4.5, h - 0.15, m + 4.5, h + 1.2, -0.3, 0.7, TOPCAP | BACK);
  c.g.sign(f, m - 4.2, h + 0.1, m + 4.2, h + 1, 0.72, { text: c.p.label, face: 'serif', fg: '#3a3632', glow: 0.4, cutout: true });
}

// ---------------------------------------------------------------- facades
/** Spec whose whole cell is one window, for openings cut into real wall. */
function winSpec(c: G, shutters: boolean, w: number, h: number) {
  const sh = shutters;
  return c.slotsW[sh ? 1 : 0] ??= c.spec({ pattern: sh ? 'shutter' : 'punched', bay: 1.6, floor: 3.2, win: [1, 1], sill: 0, recess: 0, group: 1, split: [c.form === 'stripped' ? 4 : w > 2.2 ? 3 : 2, h > 2 ? Math.min(4, c.p.split[1] || 3) : 2], frameW: 1.1, height: 40, glowMode: 'none', emit: c.hall ? 0.9 : c.glow ? 1.3 : 1, interior: c.chapel ? 'civic' : c.p.interior === 'office' ? 'civic' : c.p.interior, ...(c.form === 'stripped' ? { autoRelief: false } : {}) });
}

/** One recessed opening in a wall plane at d. */
function opening(c: G, f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, a: Arch, d: number, depth: number, phase: number, mat: Material, col: Hex, closed = false) {
  const g = c.g, w = s1 - s0, b = d - depth;
  cells(g, f, slot, 1.6, 3.2, s0, h0, s1, h1, 1, 1, b, phase, 0.9, 0.6);
  S(c, mat, col, 1, c.glow * 0.3);
  let hs = h1;
  if (a !== 'flat') {
    const up = Math.min(a === 'pointed' ? w * 0.8 : w / 2, (h1 - h0) * 0.6); hs = h1 - up;
    spandrel(g, f, a, s0, s1, hs, h1, 6, d, depth);
  }
  reveal4(g, f, s0, h0, s1, hs, d, b, 0.45, a === 'flat');
  const o = { s0, h0, s1, h1: hs };
  c.near.add(f, s0, () => {
    S(c, 'paint', c.frame, 0.95, c.glow * 0.2);
    if (closed) shutterLeaves(g, f, o, b, 2, 0.2);
    else joinery(g, f, o, b, w > 2.2 ? 3 : 2, hs - h0 > 1.8 ? 3 : 2, 0.045, 0.08, a === 'flat' ? 15 : 13);
  }, 'none', 0.8);
}

function shutters(c: G, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, col: Hex, lw: number) {
  const g = c.g;
  S(c, 'shutter', col);
  for (const x of [s0 - lw - 0.04, s1 + 0.04]) {
    bx(g, f, x, h0, x + lw, h1, d, d + 0.08, TOPCAP);
    c.near.add(f, x, () => { S(c, 'paint', col); shutterLeaves(g, f, { s0: x, h0, s1: x + lw, h1 }, d + 0.08, 1, 0.22); }, 'none', 0.6);
  }
}

/** Reveal depth of modelled windows; an explicit `recess` override is kept. */
const revealOf = (c: G, ground: boolean) => (c.hall ? 0.8 : c.ctx.b.override?.recess !== undefined ? clamp(c.p.recess, 0.15, 0.8) : ground ? 0.6 : c.st === 'bungalow' ? 0.35 : c.st === 'chapel' ? 0.6 : 0.5);

/** A row of `n` bays with real openings. Frame h spans [0, H]. */
function row(c: G, f: Frame, s0: number, s1: number, n: number, H: number, a: Arch, mat: Material, col: Hex, d = 0, ground = false, phase = 0) {
  const { g, p } = c, bw = (s1 - s0) / n;
  const one = c.hall || ground;
  const w = c.hall ? Math.min(bw - 0.9, bw * p.win[0]) : clamp(bw * p.win[0] * (ground && !c.tinted ? 1.2 : 1), 0.6, Math.min(bw - 1, c.chapel ? 2.2 : 1.9));
  const h0 = c.club ? (ground ? 1.5 : 0.8) : clamp(p.sill * H, 0.3, H * 0.4), h1 = c.tinted ? h0 + w : Math.min(H - 0.5, h0 + Math.max(1.2, p.win[1] * H * (one && !c.hall ? 1.05 : 1)));
  const depth = revealOf(c, ground), up = a === 'flat' ? 0 : Math.min(a === 'pointed' ? w * 0.8 : w / 2, (h1 - h0) * 0.6);
  const glass = winSpec(c, false, w, h1 - h0);
  const shutS = c.shut > 0 ? winSpec(c, true, w, h1 - h0) : glass;
  const leaf = Math.min(w / 2, (bw - w) / 2 - 0.4);
  const wallGlow = c.glow && !c.flood.length && !c.tinted ? c.glow * (ground ? 0.5 : 0.35) : 0;
  for (let i = 0; i < n; i++) {
    const m = s0 + (i + 0.5) * bw, l = m - w / 2, r = m + w / 2, hasS = c.shut > 0 && c.r.chance(Math.min(1, c.shut + 0.25));
    const closed = hasS && (c.r.chance(c.shut * 0.5) || leaf < 0.3);
    opening(c, f, closed ? shutS : glass, l, h0, r, h1, a, d, depth, phase * 7 + i * 3, mat, col, closed);
    g.glow(wallGlow);
    const x0 = i ? l - (bw - w) : s0;
    g.rect(f, x0, 0, l, H, d, undefined, 0.92, 0.8);
    g.rect(f, l, 0, r, h0, d, undefined, 0.92, 0.7); g.rect(f, l, h1, r, H, d, undefined, 0.95, 0.7);
    if (i === n - 1) g.rect(f, r, 0, s1, H, d, undefined, 0.92, 0.8);
    if (mat === 'rustic' && ground && !c.tinted) {
      c.near.add(f, m, () => { S(c, c.tm, col, 1, wallGlow); courses(g, f, x0, l - 0.02, 0.6, h1 - up, d, 0.08, 0.6); if (i === n - 1) courses(g, f, r + 0.02, s1, 0.6, h1 - up, d, 0.08, 0.6); }, 'auto');
    }
    if (hasS && !closed) shutters(c, f, l - (c.club ? 0.22 : 0), h0, r + (c.club ? 0.22 : 0), h1 - up, d, c.frame, leaf);
    // surround
    S(c, c.tm === 'plaster' && c.st !== 'bungalow' ? 'stone' : c.tm, c.st === 'bungalow' ? c.p.trim : c.trim, 1, c.glow * 0.5);
    bx(g, f, l - 0.22, h0 - 0.18, r + 0.22, h0, d, d + 0.26, TOPCAP | UNDER, 0.6);
    if (c.tinted || c.club || (a === 'flat' && c.orn >= 0.5 && c.st !== 'bungalow' && !(hasS && !closed))) surround(c, f, l, h0, r, h1, d);
    else if (c.orn > 0.3) {
      S(c, c.tm, c.st === 'bungalow' ? c.p.trim : c.trim, 1, c.glow * 0.5);
      if (a !== 'flat') {
        const sw = c.chapel ? 0.2 : 0.22;
        archivolt(g, f, a, l, r, h1 - up, h1, sw, 6, d, 0.14);
        if (!(hasS && !closed)) { blk(g, f, l - sw, h0, l, h1 - up, d, d + 0.14, VERT); blk(g, f, r, h0, r + sw, h1 - up, d, d + 0.14, VERT); }
        if (a === 'round' && c.orn > 0.5) bx(g, f, m - 0.16, h1 - 0.08, m + 0.16, h1 + 0.4, d, d + 0.26, TOPCAP | UNDER);
      } else bx(g, f, l - 0.22, h1 + 0.1, r + 0.22, h1 + 0.3, d, d + 0.28, TOPCAP | UNDER, 0.6);
      if (c.st === 'bungalow' && c.orn > 0.8 && ground) g.extrude(f, [[l - 0.2, h1 + 0.3], [r + 0.2, h1 + 0.3], [m, h1 + 0.75]], d, d + 0.2);
    }
  }
}

/** Geometry over a shader facade to give it modelling. */
function dress(c: G, e: Edge, f: Frame, n: number, nf: number, F: number, rich: boolean, lo: number) {
  const { g, p } = c, bw = e.len / n, grp = Math.max(1, Math.round(p.group));
  const span = p.win[0] * bw, wh = p.win[1] * F, sl = p.sill * F;
  if (!/^(punched|arched|shutter)$/.test(p.pattern) && !(c.st === 'deco' && (p.pattern === 'ribbon' || p.pattern === 'grid'))) return;
  if (c.stream) return;
  const maxF = Math.min(nf, 8);
  for (let k = 0; k < maxF; k++) {
    const h = k * F + sl; if (k * F < lo - 0.1) continue;
    if (c.st === 'deco') {
      S(c, c.tm, p.pattern === 'grid' ? c.accent : c.trim); band(g, f, 0, e.len, h + wh + 0.35, 0.18, rich ? 0.9 : 0.6);
      blk(g, f, 0, h - 0.16, e.len, h, 0, 0.22, HORZ);
      continue;
    }
    if (grp > 1) {
      const cw = span / grp, ww = cw * 0.72;
      S(c, c.tm, c.trim, 1, c.glow * 0.4);
      for (let i = 0; i < (rich ? n : 1); i++) { const a0 = rich ? i * bw + (bw - span) / 2 - 0.1 : 0, a1 = rich ? a0 + span + 0.2 : e.len; band(g, f, a0, a1, h, 0.18, 0.24, 0, rich); if (rich && c.st === 'interwar') band(g, f, a0, a1, h + wh + 0.35, 0.2, 0.26, 0, true); }
      if (c.shut > 0 && rich && !c.rain) {
        const lw = Math.min(0.34, cw - ww + 0.06), archd = k === nf - 1 && c.st === 'interwar';
        for (let i = 0; i < n; i++) {
          S(c, 'shutter', c.frame);
          for (let j = 0; j < grp; j++) {
            const a0 = i * bw + (bw - span) / 2 + j * cw + cw * 0.14, t = h + wh - (archd ? ww / 2 : 0);
            if (c.r.next() > c.shut + 0.2) continue;
            g.rect(f, a0 - lw * 0.6, h, a0 + lw * 0.4, t, 0.05); g.rect(f, a0 + ww - lw * 0.4, h, a0 + ww + lw * 0.6, t, 0.05);
          }
        }
      }
      continue;
    }
    for (let i = 0; i < n; i++) {
      const m = (i + 0.5) * bw, l = m - span / 2, r = m + span / 2;
      S(c, c.tm, c.trim, 1, c.glow * 0.4);
      blk(g, f, l - 0.18, h - 0.18, r + 0.18, h, 0, 0.24, HORZ);
      const up = c.pat === 'arched' ? span / 2 : 0, leaf = Math.min(span / 2, (bw - span) / 2 - 0.35);
      if (c.shut > 0 && leaf > 0.25 && c.r.chance(c.shut)) shutters(c, f, l, h, r, h + wh - up, 0, c.frame, leaf);
    }
  }
}

/** Projecting architrave and head moulding around a rectangular window. */
function surround(c: G, f: Frame, l: number, h0: number, r: number, h1: number, d: number) {
  const g = c.g, w = c.tinted ? 0.3 : 0.2;
  S(c, c.tm, c.tinted ? shadeHex(c.wall, 0.82) : c.p.trim, 1, c.glow * 0.5);
  blk(g, f, l - w, h0, l, h1, d, d + 0.14, VERT); blk(g, f, r, h0, r + w, h1, d, d + 0.14, VERT);
  bx(g, f, l - w - 0.1, h1, r + w + 0.1, h1 + w + 0.08, d, d + 0.3, TOPCAP | UNDER, 0.6);
  if (c.club) { const m = (l + r) / 2; g.extrude(f, [[l - w, h1 + w + 0.08], [r + w, h1 + w + 0.08], [m, h1 + w + 0.6]], d, d + 0.18); }
  else if (c.orn > 0.7 && !c.tinted) c.near.add(f, l, () => { S(c, c.tm, c.p.trim, 1, c.glow * 0.5); for (const s of [l - w, r + w - 0.16]) blk(g, f, s, h0 - 0.5, s + 0.16, h0 - 0.18, d, d + 0.18); });
}

/** Vertical articulation between bays. */
function orders(c: G, f: Frame, len: number, n: number, h0: number, h1: number) {
  const { g } = c, bw = len / n, H = h1 - h0;
  if (H < 2) return;
  if (c.st === 'deco') {
    if (c.orn < 0.4 || c.stream || bw * (1 - c.p.win[0]) < 0.8) return;
    S(c, c.tm, c.accent, 1, c.glow * 0.5);
    for (let i = 0; i <= n; i += 2) { const s = clamp(i * bw, 0.3, len - 0.3); bx(g, f, s - 0.25, h0, s + 0.25, Math.min(h1, h0 + 8 * c.fl), 0, 0.4, TOPCAP); }
    return;
  }
  const heavy = c.st === 'interwar' || c.st === 'palladian';
  if (c.st === 'chapel') {
    S(c, c.wm, c.wall, 1, c.glow * 0.4);
    for (let i = 0; i <= n; i++) {
      const s = clamp(i * bw, 0.35, len - 0.35);
      bx(g, f, s - 0.35, h0, s + 0.35, h0 + H * 0.5, 0, 1.1, 0, 0.6);
      bx(g, f, s - 0.3, h0 + H * 0.5, s + 0.3, h0 + H * 0.88, 0, 0.6, 0, 0.6);
      g.quad(at(f, s - 0.35, h0 + H * 0.5, 1.1), at(f, s + 0.35, h0 + H * 0.5, 1.1), at(f, s + 0.3, h0 + H * 0.5 + 0.7, 0.6), at(f, s - 0.3, h0 + H * 0.5 + 0.7, 0.6));
      g.quad(at(f, s - 0.3, h0 + H * 0.88, 0.6), at(f, s + 0.3, h0 + H * 0.88, 0.6), at(f, s + 0.3, h0 + H * 0.88 + 0.7, 0), at(f, s - 0.3, h0 + H * 0.88 + 0.7, 0));
    }
    return;
  }
  if (c.st === 'bungalow' || c.orn < 0.3) {
    if (c.orn >= 0.4) {
      if (len < 9) return;
      const q = c.st === 'bungalow' ? c.accent : c.trim, rows = Math.min(14, Math.floor(H / 0.5));
      S(c, c.tm, q);
      for (let k = 0; k < rows; k++) { const w = k % 2 ? 0.35 : 0.55, h = h0 + (k * H) / rows, hh = H / rows - 0.06; blk(g, f, 0, h, w, h + hh, 0, 0.08); blk(g, f, len - w, h, len, h + hh, 0, 0.08); }
    }
    return;
  }
  const w = heavy ? clamp(bw * 0.16, 0.55, 0.95) : 0.45, d = heavy ? 0.4 : 0.25, top = h1 - (c.parapet ? 0.9 : 0.5);
  const col = c.wm === 'brick' ? c.trim : c.st === 'interwar' ? mixHex(c.wall, c.trim, 0.6) : c.trim;
  S(c, c.tm, col, 1, c.glow * 0.7);
  for (let i = 0; i <= n; i++) {
    const s = clamp(i * bw, w / 2, len - w / 2);
    bx(g, f, s - w / 2, h0, s + w / 2, top, 0, d, 0, 0.6);
    if (c.orn > 0.5 && c.spent() < c.budget * 0.9) {
      bx(g, f, s - w / 2 - 0.12, top - 0.45, s + w / 2 + 0.12, top, 0, d + 0.15, UNDER);
      bx(g, f, s - w / 2 - 0.08, h0, s + w / 2 + 0.08, h0 + 0.4, 0, d + 0.12, TOPCAP);
    }
  }
}

/** Shader facade that becomes cut openings near the camera. */
function facadeQuad(c: G, f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, d: number, U: (s: number) => number, V: (h: number) => number, flat: () => void, ao: number, dressed: boolean) {
  const g = c.g;
  if (c.lod || c.near.left < 300 || h0 + f.y - c.gy > 30 || !canCut(g, slot)) { flat(); return; }
  closeSwap(c.ctx, flat, () => cutFacade(g, f, slot, s0, h0, s1, h1, d, U, V, {
    depth: revealOf(c, d < 0 || f.y < c.y0 - 1), reveal: { mat: c.tm, color: mixHex(c.wall, c.trim, 0.5) }, trim: { mat: c.tm, color: c.trim }, frame: { mat: 'paint', color: c.frame },
    sills: !dressed, heads: c.orn > 0.4 && c.p.group <= 1 && c.st !== 'deco' && c.st !== 'bungalow', budget: Math.min(c.near.left, 3500), ao,
  }));
}

function shaderWall(c: G, e: Edge, f: Frame, s0: number, s1: number, n: number, lo: number, H: number, d = 0, aoLo = 1, aoHi = 1, cut = 0) {
  const g = c.g, bw = (s1 - s0) / n, F = c.fl, u = (Math.round(e.s0 / c.sb) + Math.round(s0 / bw)) * c.sb;
  const emit = (slot: number, a: number, b: number, h0: number, h1: number, off: number) => {
    if (!cut || c.flood.length) { flat(slot, a, b, h0, h1, off); return; }
    const k = c.sb / bw, kv = c.sf / F, u0 = u + off - s0 * k;
    facadeQuad(c, f, slot, a, h0, b, h1, d, (s) => u0 + s * k, (h) => h * kv, () => flat(slot, a, b, h0, h1, off), (aoLo + aoHi) / 2, cut === 2);
  };
  const flat = (slot: number, a: number, b: number, h0: number, h1: number, off: number) => {
    const k = c.sb / bw, kv = c.sf / F;
    g.facade(slot);
    const X0 = f.x + f.tx * a + f.nx * d, Z0 = f.z + f.tz * a + f.nz * d, X1 = f.x + f.tx * b + f.nx * d, Z1 = f.z + f.tz * b + f.nz * d;
    const u0 = u + off + (a - s0) * k, u1 = u0 + (b - a) * k, i = g.vtx(X0, f.y + h0, Z0, f.nx, 0, f.nz, u0, h0 * kv, aoLo);
    g.vtx(X1, f.y + h0, Z1, f.nx, 0, f.nz, u1, h0 * kv, aoLo); g.vtx(X1, f.y + h1, Z1, f.nx, 0, f.nz, u1, h1 * kv, aoHi); g.vtx(X0, f.y + h1, Z0, f.nx, 0, f.nz, u0, h1 * kv, aoHi);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  };
  if (c.rslots.length) {
    // colour bands two bays wide
    for (let i = 0; i < n; i += 2) emit(pick(c, e, i, n), s0 + i * bw, s0 + Math.min(n, i + 2) * bw, lo, H, 0);
    return;
  }
  if (c.flood.length) { for (let j = 0; j < c.flood.length; j++) { const a = Math.max(lo, j * F), z = Math.min(H, (j + 1) * F); if (z > a + 0.01) emit(c.flood[j], s0, s1, a, z, 0); } return; }
  const split = H - F;
  if (c.aslot !== c.slot && c.n >= 3 && lo < split) { emit(c.slot, s0, s1, lo, split, 0); emit(c.aslot, s0, s1, split, H, 0); }
  else emit(c.slot, s0, s1, lo, H, 0);
}

/** Screen of arches or posts in front of a recessed wall. Returns nothing; caller fills behind. */
function screen(c: G, f: Frame, s0: number, s1: number, n: number, H: number, posts: boolean, mat: Material, col: Hex, balcony: boolean, rich: boolean, d0 = 0, skirt = 0) {
  const g = c.g, bw = (s1 - s0) / n, beam = clamp(H * 0.13, 0.45, 0.9);
  S(c, mat, col, 1, c.glow * 0.6);
  if (posts) {
    const r = clamp(H / 16, 0.28, 0.6);
    g.rect(f, s0, H - beam, s1, H, d0);
    hz(g, f, s0, s1, H - beam, d0 - r * 2.8, d0, false, 0.45, 0.65);
    if (!c.lod) { g.rect(flip(f), -s1, H - beam, -s0, H, -(d0 - r * 2.8)); mould(g, f, s0, s1, H - 0.4, d0, corniceP(0.35, 0.4)); blk(g, f, s0, H - beam, s1, H - beam + 0.15, d0, d0 + 0.1, HORZ); }
    const paired = rich && bw > 3.6 && c.st === 'palladian' && balcony && !c.lod && n <= 5;
    for (let i = 0; i <= n; i++) {
      const e0 = paired ? r * 2.8 : r * 1.3, s = clamp(s0 + i * bw, s0 + e0, s1 - e0);
      if (paired) { column(c, f, s - r * 1.4, d0 - r * 1.3, 0, H - beam, r, true); column(c, f, s + r * 1.4, d0 - r * 1.3, 0, H - beam, r, true); }
      else column(c, f, s, d0 - r * 1.3, balcony ? 0 : -skirt, H - beam, r, rich);
    }
    if (balcony) {
      if (c.lod) { g.facade(c.spec({}, true)); g.rect(f, s0, 0, s1, 0.95, d0 - 0.1, [0, 0]); }
      else balustrade(c, f, s0, s1, 0, d0 - 0.05);
    }
    return;
  }
  const pw = clamp(bw * (c.st === 'palladian' ? 0.34 : 0.24), 0.5, 1.5), T = c.st === 'palladian' || c.chapel ? 1.0 : 0.75;
  const a: Arch = c.arch, ow = bw - pw, crown = H - beam, up0 = Math.min(a === 'round' ? ow / 2 : a === 'pointed' ? ow * 0.8 : 0, crown - 2.4), up = up0 < 0.35 ? 0 : up0;
  const hs = crown - up, hb = -skirt, seg = c.lod ? 4 : rich ? 8 : 6;
  for (let i = 0; i <= n; i++) {
    const l = Math.max(s0, s0 + i * bw - pw / 2), r = Math.min(s1, s0 + i * bw + pw / 2);
    g.rect(f, l, hb, r, crown, d0, undefined, 0.9, 1);
    if (!c.lod) g.rect(flip(f), -r, hb, -l, H, -(d0 - T), undefined, 0.7, 0.6);
  }
  g.rect(f, s0, crown, s1, H, d0);
  for (let i = 0; i < n; i++) {
    const l = s0 + i * bw + pw / 2, r = l + ow;
    if (!up) { if (!c.lod) hz(g, f, l, r, crown, d0 - T, d0, false, 0.5, 0.7); }
    else spandrel(g, f, a, l, r, hs, crown, seg, d0, c.lod ? 0 : T);
    if (!c.lod) { side(g, f, l, hb, hs, d0 - T, d0, 1, 0.65, 0.95); side(g, f, r, hb, hs, d0 - T, d0, -1, 0.65, 0.95); }
  }
  if (c.lod) return;
  for (let i = 0; i < n; i++) {
    const l = s0 + i * bw + pw / 2, r = l + ow;
    if (up > 0 && c.orn > 0.4 && (rich || c.spent() < c.budget * 0.4)) {
      S(c, c.tm, c.trim, 1, c.glow * 0.5);
      if (mat !== 'rustic') archivolt(g, f, a, l, r, hs, crown, 0.2, 6, d0, 0.12, false);
      bx(g, f, (l + r) / 2 - 0.2, crown - 0.1, (l + r) / 2 + 0.2, crown + 0.42, d0, d0 + 0.24, TOPCAP | UNDER);
      bx(g, f, Math.max(s0, l - pw - 0.06), hs - 0.25, l + 0.08, hs, d0 - T, d0 + 0.16, TOPCAP | UNDER);
      if (i === n - 1) bx(g, f, r - 0.08, hs - 0.25, s1, hs, d0 - T, d0 + 0.16, TOPCAP | UNDER);
    }
    if (balcony) balustrade(c, f, l, r, 0, d0 - 0.05, 0.9);
  }
  if (!balcony) for (let i = 0; i <= n; i++) {
    const l = Math.max(s0, s0 + i * bw - pw / 2), r = Math.min(s1, s0 + i * bw + pw / 2);
    // stone bases, and modelled rustication on the piers
    S(c, 'stone', mixHex(c.trim, '#938d83', 0.35), 1, c.glow * 0.2); bx(g, f, Math.max(s0, l - 0.08), -0.3, Math.min(s1, r + 0.08), 0.5, d0 - T, d0 + 0.1, TOPCAP);
    if (mat === 'rustic') c.near.add(f, l, () => { S(c, c.tm, col, 1, c.glow * 0.5); courses(g, f, l, r, 0.5, hs - 0.25, d0, 0.09, 0.6); }, 'auto');
  }
}

/** Recessed loggia: back wall, cheeks, floor and ceiling. */
function loggia(c: G, e: Edge, f: Frame, s0: number, s1: number, n: number, nf: number, F: number, depth: number) {
  const g = c.g, H = nf * F;
  S(c, 'plaster', c.wall);
  side(g, f, s0, 0, H, -depth, 0, 1, 0.5, 0.85); side(g, f, s1, 0, H, -depth, 0, -1, 0.5, 0.85);
  hz(g, f, s0, s1, H - 0.02, -depth, 0, false, 0.4, 0.55); hz(g, f, s0, s1, 0.02, -depth, 0, true, 0.6, 0.9);
  const slot = c.spec({ pattern: 'punched', bay: c.sb, floor: c.sf, win: [0.42, 0.75], sill: 0.02, group: 1, ...(c.ctx.b.parts.length > 2 ? {} : { groundY: c.y0 - 2, height: Math.round(c.top - c.gy) }) });
  const save = c.slot, rs = c.rslots, as = c.aslot; c.slot = c.aslot = slot; c.rslots = [];
  shaderWall(c, e, f, s0, s1, n, 0, H, -depth, 0.7, 0.5, 1);
  c.slot = save; c.aslot = as; c.rslots = rs;
}

/** Continuous streamline balconies wrapping a curved deco block. */
function streamBands(c: G) {
  const { g, part, p } = c, ring0 = part.poly, D = 0.75, wh = p.win[1] * c.fl, sl = p.sill * c.fl;
  for (let k = 0; k < Math.min(c.n, 8); k++) {
    const y = c.y0 + k * c.fl;
    S(c, c.tm, c.trim, 1, c.glow);
    g.sweep(ring0, y, c.lod ? [[0, -0.15], [D, -0.1], [D, 0.9], [0, 0.1]] : [[0, -0.3], [D, -0.12], [D, 0.95], [D - 0.18, 0.95], [D - 0.18, 0.1], [0, 0.1]]);
    if (!c.lod) g.sweep(ring0, y + sl + wh, [[0, 0.08], [0.4, 0.12], [0.4, 0.26], [0, 0.3]]);
    if (c.glow && k < 2) { g.light(lightCol, 0.7); g.sweep(ring0, y - 0.32, [[0.02, -0.06], [0.02, 0.04]]); }
  }
}

function upper(c: G, e: Edge, lo: number, tier: number, cut: Cut | null) {
  const { g, p, lod } = c, H = c.top - c.y0, f = frameOf(e, c.y0), h0 = lo - c.y0;
  if (c.n < 1 || H < 0.5) return;
  if (e.len < p.bay * 0.55 || H < 2) {
    if ((e.curved || c.stream || (e.len >= 1.5 && !e.hole && /^(vertical|grid|ribbon)$/.test(p.pattern))) && H >= 2 && !c.chapel) { g.facade(c.slot); g.rect(f, 0, h0, e.len, H, 0, [e.s0, 0]); }
    else { S(c, c.wm, c.wall); g.rect(f, 0, h0, e.len, H, 0, [e.s0, c.y0 - c.gy]); }
    return;
  }
  if (c.chapel && c.L.recess > 0.05 && edgeActive(c.ctx.plan, e)) {
    // the ground pass drew the inner wall
    if (c.bays3) gothic(c, e, f, H); else colonnade(c, e, f, H);
    return;
  }
  const front = e === c.L.front, n = bays(c, e, front), bw = e.len / n;
  const aoHi = c.parapet ? 0.85 : 0.7;
  if (cut) {
    loggia(c, e, f, cut.s0, cut.s1, Math.round((cut.s1 - cut.s0) / bw), c.n, c.fl, cut.depth);
    const posts = c.st !== 'interwar' && c.st !== 'bungalow';
    screen(c, f, cut.s0, cut.s1, Math.round((cut.s1 - cut.s0) / bw), H, posts, posts ? c.tm : c.wm, posts ? c.trim : c.wall, true, true);
    for (const [a, b] of [[0, cut.s0], [cut.s1, e.len]]) {
      const k = Math.round((b - a) / bw); if (k < 1) continue;
      if (tier === 2 && p.group === 1) for (let j = 0; j < c.n; j++) row(c, subFrame(f, 0, j * c.fl), a, b, k, c.fl, c.arch, c.wm, c.wall, 0, false, j + e.i);
      else shaderWall(c, e, f, a, b, k, 0, H, 0, 1, aoHi, 1);
    }
    return;
  }
  if (c.loggia && h0 < 0.1 && e.ctx.abut < 1 && e.len >= 7 && !e.hole && (lod ? e.rank > 0.6 : tier > 0 || e.rank > 0.5) && (c.spent() < c.budget * 0.75) && minDepth(c.part, e) > 7) {
    const inset = 0.5, m = Math.max(1, Math.round((e.len - 2 * inset) / p.bay));
    loggia(c, e, f, inset, e.len - inset, m, c.n, c.fl, 2.6);
    S(c, c.wm, c.wall); g.rect(f, 0, 0, inset, H); g.rect(f, e.len - inset, 0, e.len, H);
    for (let j = 0; j < c.n; j++) screen(c, subFrame(f, 0, j * c.fl), inset, e.len - inset, m, c.fl, false, c.wm, c.wall, true, tier === 2);
    return;
  }
  const nb = c.ctx.frontages.length && c.chapel ? c.ctx.frontages.find((q) => q.part === c.part.index && q.edge === e.i && !e.hole) : undefined;
  const classic = /^(punched|arched|shutter)$/.test(p.pattern);
  if (c.form === 'stripped') {
    if (tier > 0 && h0 < 0.1 && c.n <= 6) strips(c, f, e.len, n, winSpec(c, false, 2.4, 2.4), tier === 2, e.i * 11);
    else shaderWall(c, e, f, 0, e.len, n, h0, H, 0, tier ? 0.92 : 1, aoHi, e.hole ? 0 : 1);
    return;
  }
  if ((tier === 2 || (c.club && tier)) && !c.flood.length && classic && p.group === 1 && c.st !== 'deco' && h0 < 0.1 && c.n <= 5) {
    const a = c.st !== 'chapel' && p.pattern !== 'arched' && c.ctx.b.override?.x?.arch === undefined ? 'flat' : c.arch;
    if (nb) chapelFront(c, e, f);
    else for (let j = 0; j < c.n; j++) row(c, j ? subFrame(f, 0, j * c.fl) : f, 0, e.len, n, c.fl, a, c.wm, c.wall, 0, false, j + e.i * 5);
  } else if (nb && !lod) {
    const hole = openingsOn(c.ctx, c.part, e, c.y0)[0], q = Math.floor((hole.s0 + 0.01) / bw), q2 = Math.min(n, Math.ceil((hole.s1 - 0.01) / bw));
    if (q > 0) shaderWall(c, e, f, 0, q * bw, q, 0, H);
    if (q2 < n) shaderWall(c, e, f, q2 * bw, e.len, n - q2, 0, H);
    chapelDoor(c, f, q * bw, q2 * bw, H, hole);
  } else {
    shaderWall(c, e, f, 0, e.len, n, h0, H, 0, tier ? 0.92 : 1, aoHi, e.hole || c.stream ? 0 : tier ? 2 : 1);
    if (tier > 0) dress(c, e, f, n, c.n, c.fl, tier === 2, h0);
  }
  if (!tier) return;
  if (!nb && classic) orders(c, f, e.len, n, h0, H);
  // string courses
  if (c.n > 1 && c.st !== 'deco') {
    S(c, c.tm, c.st === 'bungalow' ? p.trim : c.trim);
    if (c.st === 'interwar') { if (c.n >= 5) band(g, f, 0, e.len, c.fl + 0.15, 0.55, 0.6); if (c.aslot !== c.slot && c.n >= 3) band(g, f, 0, e.len, H - c.fl + 0.2, 0.5, tier === 2 ? 0.9 : 0.4); }
    else for (let j = 1; j < c.n; j++) if (j * c.fl >= h0) mould(g, f, 0, e.len, j * c.fl - 0.2, 0, courseP(0.32, 0.36), false);
  }
  if (c.st === 'interwar' && (tier === 2 || c.rain) && c.n >= 3 && c.orn > 0.6) oriels(c, e, f, n);
  if (c.wm === 'brick' && c.st === 'arcade') stripes(c, f, e.len, 0, c.n, c.fl);
  if ((e.i + c.ctx.b.seed) % 4 === 0 && e.len > 12 && (c.st === 'bungalow' || c.st === 'arcade') && n > 2) {
    // rainwater downpipe
    S(c, 'metal', mixHex(c.wall, '#55524c', 0.5), 0.9);
    const s = bw * (1 + (e.i % (n - 1))) + 0.3;
    if (!(c.L.recess && edgeActive(c.ctx.plan, e))) bx(g, f, s, c.gy - c.y0, s + 0.14, H - 0.6, 0.05, 0.2);
  }
}

function stripes(c: G, f: Frame, len: number, h0: number, n: number, F: number) {
  S(c, 'plaster', c.trim);
  for (let j = 0; j < n; j++) for (const t of [0.02, 0.82]) blk(c.g, f, 0, h0 + (j + t) * F, len, h0 + (j + t) * F + 0.45, 0, 0.06, HORZ);
}

/** Bracketed balconies on the penultimate floor of inter-war blocks. */
function oriels(c: G, e: Edge, f: Frame, n: number) {
  const g = c.g, bw = e.len / n, h = (c.n - 2) * c.fl;
  if (n < 6) return;
  const k = Math.max(1, Math.round((n - 2) / 4)), gap = (n - 2) / Math.max(1, k - 1);
  for (let j = 0; j < k; j++) {
    const i = k > 1 ? Math.round(j * gap) : 2, s0 = i * bw, s1 = s0 + 2 * bw, D = 1.6;
    S(c, c.tm, c.trim); bx(g, f, s0 - 0.1, h - 0.45, s1 + 0.1, h, 0, D + 0.1, TOPCAP | UNDER);
    bx(g, f, s0 - 0.1, h + c.fl - 0.4, s1 + 0.1, h + c.fl, 0, D + 0.15, TOPCAP | UNDER);
    for (let q = 0; q <= 4; q++) { const s = s0 + 0.1 + (q * (2 * bw - 0.55)) / 4; bx(g, f, s, h - 2.2, s + 0.35, h - 0.45, 0, 0.6, UNDER); bx(g, f, s, h - 1.1, s + 0.35, h - 0.45, 0.6, D - 0.15, UNDER); }
    for (const s of [s0, s0 + bw - 0.3, s1 - 0.5]) bx(g, f, s, h, s + 0.5, h + c.fl - 0.4, D - 0.2, D + 0.12);
    shaderWall(c, e, f, s0, s1, 2, h, h + c.fl - 0.3, D);
    S(c, c.wm, c.wall); side(g, f, s0, h, h + c.fl, 0, D, -1); side(g, f, s1, h, h + c.fl, 0, D, 1);
  }
}

function colonnade(c: G, e: Edge, f: Frame, H: number) {
  const n = Math.max(1, Math.round(e.len / 3.6));
  screen(c, f, 0, e.len, n, H, true, c.tm, c.trim, false, true, 0, 0.4);
  if (e.len > 5 && e.len < 12) pediment(c, f, -0.2, e.len + 0.2, H, 0.15, c.ctx.plan.recess + 1.5, roofSurf(c), 0.22);
}

function chapelDoor(c: G, f: Frame, s0: number, s1: number, H: number, o: Opening) {
  const g = c.g; S(c, c.wm, c.wall);
  g.rect(f, s0, -3, o.s0, H); g.rect(f, o.s1, -3, s1, H);
  g.rect(f, o.s0, -3, o.s1, o.h0); g.rect(f, o.s0, o.h1, o.s1, H);
}
/** Applied window with moulded surround, proud of a solid wall. */
function lancet(c: G, f: Frame, m: number, w: number, h0: number, h1: number, phase: number) {
  const g = c.g, a = c.arch, d = 0.4, l = m - w / 2, r = m + w / 2, up = a === 'flat' ? 0 : Math.min(a === 'pointed' ? w * 0.8 : w / 2, (h1 - h0) * 0.6);
  S(c, c.tm, c.trim);
  bx(g, f, l - 0.3, h0 - 0.25, r + 0.3, h0, 0, d + 0.12, TOPCAP | UNDER);
  if (up) spandrel(g, f, a, l, r, h1 - up, h1, 8, d, d); else hz(g, f, l, r, h1, 0, d, false);
  side(g, f, l, h0, h1 - up, 0, d, 1); side(g, f, r, h0, h1 - up, 0, d, -1);
  g.rect(f, l - 0.22, h0, l, h1, d); g.rect(f, r, h0, r + 0.22, h1, d);
  side(g, f, l - 0.22, h0, h1, 0, d, -1); side(g, f, r + 0.22, h0, h1, 0, d, 1);
  band(g, f, l - 0.22, r + 0.22, h1 + 0.2, 0.2, d + 0.04);
  cells(g, f, winSpec(c, false, w, h1 - h0), 1.6, 3.2, l, h0, r, h1, 1, 1, 0.03, phase);
}
function rose(c: G, f: Frame, m: number, h: number, r: number) {
  const g = c.g;
  S(c, c.tm, c.trim, 1, c.glow); annulus(g, f, m, h, r, 0.3, 16, 0, 0.4);
  S(c, 'glass', '#34405a', 1, 0.8); disc(g, f, m, h, r, 16, 0.05);
  S(c, c.tm, c.trim);
  for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 4, x = Math.cos(t) * r, y = Math.sin(t) * r; g.beam(at(f, m - x, h - y, 0.15), at(f, m + x, h + y, 0.15), 0.07, 4); }
  annulus(g, f, m, h, r * 0.2, r * 0.12, 8, 0.05, 0.2);
}
/** Rose and flanking lancets on a chapel front between h0 and H. */
function westWall(c: G, f: Frame, m: number, h0: number, H: number) {
  const L = f.len, top = H - (c.p.label ? 2 : 0.6), av = top - h0;
  if (av < 2.2) return;
  if (c.arch !== 'pointed') { lancet(c, f, m, Math.min(2.4, av * 0.5), h0 + 0.3, top, 3); return; }
  const r = clamp(Math.min(av * 0.4, L * 0.14), 0.7, 1.6), wd = m - r - 0.9;
  rose(c, f, m, h0 + av / 2, r);
  const sideW = wd > 1.9 && av > 3;
  if (sideW) for (const s of [(0.6 + wd) / 2, L - (0.6 + wd) / 2]) lancet(c, f, s, Math.min(1.6, wd - 1.3), h0 + 0.3, top, Math.round(s));
  S(c, c.tm, c.trim, 1, c.glow * 0.5);
  for (const s of sideW ? [0.3, wd + 0.3, L - wd - 0.3, L - 0.3] : [0.3, L - 0.3]) bx(c.g, f, s - 0.3, h0 - 0.6, s + 0.3, H - 0.4, 0, 0.6);
}
function chapelFront(c: G, e: Edge, f: Frame) {
  const H = c.top - c.y0, o = openingsOn(c.ctx, c.part, e, c.y0)[0], up = (o.s1 - o.s0) / 2;
  chapelDoor(c, f, 0, e.len, H, o);
  let h0 = o.h1 + 1;
  if (c.arch === 'round' && H - o.h1 > up + 1) { S(c, 'shutter', shadeHex(c.frame, 0.7)); fan(c.g, f, c.arch, o.s0, o.s1, o.h1 + 0.4, o.h1 + 0.4 + up, 8, 0.03); S(c, c.tm, c.trim); archivolt(c.g, f, c.arch, o.s0, o.s1, o.h1 + 0.4, o.h1 + 0.4 + up, 0.25, 8, 0, 0.3); h0 += up + 0.6; }
  westWall(c, f, (o.s0 + o.s1) / 2, h0, H);
}
/** Open porch of pointed arches under the west wall, with corner pinnacles. */
function gothic(c: G, e: Edge, f: Frame, H: number) {
  const g = c.g, G0 = c.L.gf, cap = 0.8;
  screen(c, f, 0, e.len, e.len > 7 ? 3 : 1, G0, false, c.wm, c.wall, false, true, 0, 0.4);
  S(c, c.wm, c.wall); g.rect(f, 0, G0, e.len, H + cap, 0, [e.s0, 0], 0.9, 1);
  g.rect(flip(f), -e.len, H - 0.1, 0, H + cap, 0.4);
  S(c, c.tm, c.trim, 1, c.glow * 0.5);
  hz(g, f, 0, e.len, H + cap, -0.4, 0);
  for (const s of [0.35, e.len - 0.35]) {
    const q = at(f, s, H + cap, -0.15), lift = c.lod ? 0 : 1.2;
    if (lift) bx(g, f, s - 0.4, H - 0.4, s + 0.4, H + cap + lift, -0.55, 0.25, TOPCAP | BACK);
    g.cyl(q[0], q[1] + lift, q[2], 0.55, 2.6, 4, 0, false);
  }
  if (c.lod) return;
  mould(g, f, 0, e.len, G0 - 0.45, 0, courseP(0.45, 0.45)); mould(g, f, 0, e.len, H + cap - 0.45, 0, corniceP(0.4, 0.45));
  westWall(c, f, e.len / 2, G0 + 0.6, H + 0.3);
  label2(c, f, H + 0.3);
}

// ---------------------------------------------------------------- ground storey
function ground(c: G, L: Layout) {
  const { g, ctx, part, lod } = c, plan = ctx.plan, N = part.edges.length;
  const sk = ctx.skirtY - c.gy, R = plan.recess;
  const H = c.chapel && !c.bays3 ? c.top - c.gy : L.gf;
  const back = (e: Edge) => R >= 0.05 && edgeActive(plan, e);
  const inner = R >= 0.05 ? offsetEdges(part.poly, part.edges.map((e) => (back(e) ? R : 0))) : part.poly;
  const fronts = ctx.frontages.filter((q) => q.part === part.index);
  if (!c.chapel) for (const h of part.holes) { g.facade(c.gslot); g.walls(h, ctx.skirtY, c.gy + H, c.p.bay, 0.9, 1, c.gy); }
  else for (const h of part.holes) { S(c, c.wm, c.wall); g.walls(h, ctx.skirtY, c.gy); }
  const spentCap = c.budget * 0.45;
  const order = part.edges.slice().sort((a, b) => (b === L.front ? 9 : b.rank) - (a === L.front ? 9 : a.rank));
  for (const e of order) {
    const f = frameOf(e, c.gy), fs = fronts.filter((q) => q.edge === e.i);
    const holes = lod ? [] : openingsOn(ctx, part, e, c.gy);
    for (const q of fs) if ((q.kind !== 'shop' && q.kind !== 'food') || (L.kind !== 'shop' && civic(ctx.b.src))) { ctx.ownFrontage(q); door(c, q, frontageFrame(q)); }
    if (back(e)) {
      const A = inner[e.i], B = inner[(e.i + 1) % N], pr = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
      let s0 = pr(A), s1 = pr(B);
      if (holes.length) { s0 = Math.min(s0, holes[0].s0); s1 = Math.max(s1, holes[holes.length - 1].s1); }
      if (s1 - s0 > 0.05) gslotWall(c, e, f, s0, s1, H, -R, holes, 0.72);
      S(c, 'plaster', c.trim, 0.55, c.st === 'chapel' ? c.glow : 0.05);
      const Y = c.gy + H, i0 = at(f, s0, H, -R), i1 = at(f, s1, H, -R);
      g.quad(at(f, 0, H, 0), i0, i1, at(f, e.len, H, 0));
      for (const [nb, s, o] of [[part.edges[(e.i + N - 1) % N], s0, 0], [part.edges[(e.i + 1) % N], s1, e.len]] as [Edge, number, number][]) {
        if (back(nb)) continue;
        S(c, c.wm, c.wall, 0.8);
        const p0 = at(f, o, sk, 0), p1 = at(f, s, sk, -R), p2: Vec3 = [p1[0], Y, p1[2]], p3: Vec3 = [p0[0], Y, p0[2]];
        g.quad(p0, p1, p2, p3); g.quad(p1, p0, p3, p2);
      }
      if (!lod) { S(c, 'paving', '#9c8f80'); g.quad(at(f, 0, plan.step ?? 0.15, 0), at(f, e.len, plan.step ?? 0.15, 0), at(f, s1, plan.step ?? 0.15, -R), at(f, s0, plan.step ?? 0.15, -R)); S(c, 'stone', '#9a938a'); g.rect(f, 0, sk, e.len, plan.step ?? 0.15, 0); }
      if (!c.chapel) {
        const posts = (c.st === 'palladian' && c.porch === 'colonnade');
        const n = posts ? Math.max(1, Math.round(e.len / Math.max(c.p.bay, lod ? 8 : 4))) : bays(c, e, e === L.front);
        const rich = !lod && (e === L.front || (e.rank > 0.6 && c.spent() < spentCap));
        screen(c, f, 0, e.len, n, H, posts, posts || c.st === 'bungalow' ? c.tm : c.heavy, posts || c.st === 'bungalow' ? c.trim : c.heavyCol, false, rich, 0, 0.5);
        if (!lod) { S(c, c.tm, c.trim, 0.7, 0.05); for (let i = 1; i < n; i++) { const s = (i * e.len) / n; if (s > s0 && s < s1) blk(g, f, s - 0.25, H - 0.35, s + 0.25, H, -R, -0.7); } }
        if (!lod) for (let i = 0; i < n; i += 2) { const m = ((i + 0.5) * e.len) / n; g.light(lightCol, 2.5); hz(g, f, m - 0.25, m + 0.25, H - 0.03, -R / 2 - 0.25, -R / 2 + 0.25, false); }
        stringCourse(c, f, e);
      }
      continue;
    }
    if (c.chapel) {
      if (e.ctx.abut > 3) continue;
      if (!holes.length) { S(c, c.wm, c.wall); g.rect(f, 0, sk, e.len, 0.02); }
      if (!lod && e.len >= 3) { S(c, 'stone', mixHex(c.trim, '#9a958c', 0.35)); plinth(c, f, e.len, holes, 0.8); }
      continue;
    }
    if (e.ctx.abut >= H) continue;
    const rich = !lod && !c.flood.length && e.len >= c.p.bay * 0.8 && (e === L.front || e.rank > 0.55 || c.hall || c.club) && c.p.group === 1 && c.st !== 'deco' && c.spent() < spentCap && fs.length <= 1;
    S(c, c.heavy, c.heavyCol); g.rect(f, 0, sk, e.len, 0);
    if (rich && c.form === 'stripped' && H > 3.2) strippedGround(c, e, f, H, holes[0]);
    else if (rich) groundRow(c, e, f, H, holes[0]);
    else gslotWall(c, e, f, 0, e.len, H, 0, holes, 0.9, true);
    if (c.rustic && !lod && e.len >= c.p.bay * 0.7) {
      const n = Math.max(1, Math.round(e.len / c.p.bay)), bw = e.len / n, w = Math.min(0.5, c.p.win[0] * 1.15) * bw;
      S(c, c.tm, c.trim, 1, c.glow * 0.5);
      for (let i = 0; i < n; i++) {
        const m = (i + 0.5) * bw, l = m - w / 2, r = m + w / 2, h0 = H * 0.18, h1 = H * 0.78, up = c.arch === 'flat' ? 0 : w / 2;
        g.rect(f, l - 0.3, h0, l, h1 - up, 0.08); g.rect(f, r, h0, r + 0.3, h1 - up, 0.08); g.rect(f, l - 0.4, h0 - 0.25, r + 0.4, h0, 0.08);
        if (up) ring(g, f, 'round', l, r, h1 - up, h1, 0.3, 6, 0.08); else g.rect(f, l - 0.3, h1, r + 0.3, h1 + 0.3, 0.08);
      }
    }
    if (!lod && e.len > 2) {
      S(c, c.st === 'deco' ? 'granite' : c.tm === 'plaster' ? 'stone' : c.tm, c.st === 'deco' ? mixHex(c.accent, '#6a6864', 0.6) : mixHex(c.trim, '#938d83', 0.35));
      if (c.club) { S(c, 'stone', mixHex(c.p.trim, '#b8b2a6', 0.5), 1, c.glow * 0.3); band(g, f, -0.1, e.len + 0.1, 1.1, 1.6, 0.22); }
      else if (c.form === 'stripped' && ((rich && H > 3.2) || holes.length > 1)) {
        // heavy piers between the shop openings
        S(c, 'rustic', c.heavyCol, 1, c.glow * 0.4);
        if (holes.length > 1) for (let i = 0; i <= holes.length; i++) { const a = i ? holes[i - 1].s1 : Math.max(0, holes[0].s0 - 1.7), b = i < holes.length ? holes[i].s0 : Math.min(e.len, a + 1.7); if (b - a > 0.2 && b - a < 3) { S(c, 'rustic', c.heavyCol, 1, c.glow * 0.4); bx(g, f, a, -0.3, b, H - 0.25, 0, 0.7, 0, 0.6); S(c, 'granite', mixHex(c.heavyCol, '#6a6864', 0.6)); bx(g, f, a - 0.04, -0.3, b + 0.04, 0.5, 0, 0.78, TOPCAP); c.near.add(f, a, () => { S(c, c.tm, c.heavyCol, 1, c.glow * 0.4); courses(g, f, a, b, 0.5, H - 0.3, 0.7, 0.08, 0.6); }, 'auto'); } }
        if (holes.length > 1) { S(c, c.tm, c.heavyCol, 1, c.glow * 0.4); const y = Math.max(...holes.map((o) => o.h1)); if (H - y > 0.3) bx(g, f, Math.max(0, holes[0].s0 - 1.7), Math.max(y, H - 0.6), Math.min(e.len, holes[holes.length - 1].s1 + 1.7), H, 0, 0.7, UNDER); }
      }
      else plinth(c, f, e.len, holes, c.st === 'deco' ? 0.7 : 0.6);
      if (c.wm === 'brick' && c.st === 'arcade' && !holes.length) stripes(c, f, e.len, 0, 1, H);
      if (c.n > 0) stringCourse(c, f, e);
    }
  }
}

function stringCourse(c: G, f: Frame, e: Edge) {
  if (c.lod || !c.n || (c.st === 'deco' && e.rank < 0.4)) return;
  S(c, c.tm, c.st === 'bungalow' ? c.p.trim : c.trim, 1, c.glow * 0.4);
  const t = c.st === 'bungalow' ? 0.34 : 0.5, o = c.st === 'palladian' || c.st === 'interwar' ? 0.6 : c.st === 'bungalow' ? 0.25 : 0.35;
  mould(c.g, f, 0, e.len, c.L.gf + 0.2 - t, 0, c.form === 'stripped' ? corniceP(0.95, t) : courseP(o, t));
}

function plinth(c: G, f: Frame, len: number, holes: Opening[], h: number) {
  let s = 0;
  const run = (a: number, b: number) => { if (b - a > 0.05) mould(c.g, f, a, b, -0.5, 0, [[0, 0], [0.16, 0], [0.16, h + 0.4], [0, h + 0.5]]); };
  for (const o of holes) { run(s, o.s0); s = o.s1; }
  run(s, len);
}

/** Ground wall around openings; pieces wider than a bay get shader windows. */
function gslotWall(c: G, e: Edge, f: Frame, s0: number, s1: number, H: number, d: number, holes: Opening[], ao: number, flush = false) {
  const g = c.g;
  const useSlot = c.chapel ? c.slot : c.gslot;
  const piece = (a: number, b: number) => {
    const w = b - a; if (w < 0.01) return;
    const lo = flush ? 0 : -0.3;
    if (w < c.p.bay * 0.7 && !(c.stream && w > 1.2)) { S(c, d ? c.wm : c.heavy, d ? c.wall : c.heavyCol); g.rect(f, a, lo, b, H, d, undefined, ao, ao); return; }
    if (c.rslots.length && !c.chapel) {
      const n = Math.max(1, Math.round(w / c.p.bay)), bw = w / n;
      for (let i = 0; i < n; i += 2) cells(g, f, c.rslots[Math.floor((e.s0 + a + (i + 0.5) * bw) / 12) % c.rslots.length], c.sb, c.sf, a + i * bw, 0, a + Math.min(n, i + 2) * bw, H, Math.min(2, n - i), 1, d, i, ao, ao);
      return;
    }
    const cb = c.chapel ? c.sb : c.p.bay, cf = c.chapel ? c.sf : c.gh, nb = Math.max(1, Math.round(w / c.p.bay)), ph = Math.round(e.s0 / c.p.bay) + Math.round(a / c.p.bay), hi = d ? ao * 0.75 : 0.95;
    const flat = () => cells(g, f, useSlot, cb, cf, a, 0, b, H, nb, 1, d, ph, ao, hi);
    if (c.flood.length || c.stream || c.rustic || (flush && e.rank < 0.3)) flat();
    else facadeQuad(c, f, useSlot, a, 0, b, H, d, (s) => ph * cb + ((s - a) / w) * nb * cb, (h) => (h / H) * cf, flat, (ao + hi) / 2, false);
  };
  let s = s0;
  for (const o of holes) {
    if (o.s1 <= s || o.s0 >= s1) continue;
    piece(s, o.s0);
    S(c, d ? c.wm : c.heavy, d ? c.wall : c.heavyCol);
    g.rect(f, o.s0, o.h1, o.s1, H, d, undefined, ao, ao); g.rect(f, o.s0, 0, o.s1, o.h0, d);
    s = o.s1;
  }
  piece(s, s1);
}

function strippedGround(c: G, e: Edge, f: Frame, H: number, o?: Opening) {
  const seg = (x: number, y: number) => { if (y - x < 0.01) return; if (y - x < 3) { S(c, 'rustic', c.heavyCol); c.g.rect(f, x, 0, y, H); } else deepBays(c, f, x, y, H, c.dslot, c.heavyCol, e.i * 7 + Math.round(x)); };
  if (!o) { seg(0, e.len); return; }
  seg(0, o.s0); seg(o.s1, e.len);
  S(c, 'rustic', c.heavyCol); c.g.rect(f, o.s0, 0, o.s1, o.h0); c.g.rect(f, o.s0, o.h1, o.s1, H);
}

function groundRow(c: G, e: Edge, f: Frame, H: number, o?: Opening) {
  const a = c.arch;
  const seg = (x: number, y: number) => {
    const w = y - x; if (w < 0.01) return;
    if (w < 2.6) { S(c, c.heavy, c.heavyCol); c.g.rect(f, x, 0, y, H); return; }
    row(c, f, x, y, Math.max(1, Math.round(w / c.p.bay)), H, a, c.heavy, c.heavyCol, 0, true, e.i + Math.round(x));
  };
  if (!o) { seg(0, e.len); return; }
  const m = Math.min(0.4, o.s0);
  seg(0, o.s0 - m); seg(o.s1 + m, e.len);
  S(c, c.heavy, c.heavyCol);
  const g = c.g; g.rect(f, o.s0 - m, 0, o.s0, H); g.rect(f, o.s1, 0, o.s1 + m, H); g.rect(f, o.s0, 0, o.s1, o.h0); g.rect(f, o.s0, o.h1, o.s1, H);
}

/** Timber and glazed entrance that keeps the opening contract. */
function door(c: G, q: Frontage, f: Frame) {
  const g = c.g, o = q.opening, D = q.doors[0];
  const wood = c.st === 'deco' || c.st === 'interwar' ? '#3c3a38' : '#5b4030';
  if (c.lod) { g.pane(f, c.lslot, o.from + 0.4, 0, o.to - 0.4, o.top, 0.06); return; }
  S(c, c.tm, c.trim);
  const RD = 0.5;
  reveal(c.ctx, f, { s0: o.from, s1: o.to, h0: 0, h1: o.top }, RD);
  const w = o.to - o.from, m = (o.from + o.to) / 2, dw = Math.min(w, D ? D.width : 2.4), dh = Math.min(o.top, D ? D.height : 2.8), a = m - dw / 2, b = m + dw / 2;
  g.beginInfill(q.id, 'door');
  if (c.chapel) { S(c, 'timber', wood); g.rect(f, a, 0, b, dh, -RD); S(c, 'timber', shadeHex(wood, 0.75)); for (const k of [0.25, 0.75]) g.rect(f, a + dw * (k - 0.17), 0.3, a + dw * (k + 0.17), dh - 0.3, -RD + 0.02); }
  else { g.pane(f, c.lslot, a, 0, b, dh, -RD, { bars: true }); S(c, 'timber', wood); blk(g, f, m - 0.07, 0, m + 0.07, dh, -RD, -RD + 0.1, VERT); blk(g, f, a, 0, b, 0.35, -RD, -RD + 0.08, HORZ); blk(g, f, a, dh - 0.1, b, dh + 0.05, -RD, -RD + 0.12, HORZ); }
  g.beginInfill(q.id, 'glass');
  if (a - o.from > 0.02) { g.pane(f, c.lslot, o.from, 0, a, o.top, -RD, { bars: true }); g.pane(f, c.lslot, b, 0, o.to, o.top, -RD, { bars: true }); }
  g.pane(f, c.lslot, a, dh, b, o.top, -RD, { bars: true, seed: 9 });
  g.endInfill();
  if (!q.recess) {
    S(c, c.tm, c.trim, 1, c.glow);
    bx(g, f, o.from - 0.35, 0, o.from, o.top + 0.3, 0, 0.3, TOPCAP); bx(g, f, o.to, 0, o.to + 0.35, o.top + 0.3, 0, 0.3, TOPCAP);
    bx(g, f, o.from - 0.5, o.top, o.to + 0.5, o.top + 0.45, 0, 0.5, TOPCAP | UNDER);
    const step = q.floorY - c.gy;
    steps(c, subFrame(f, 0, -step), o.from - 0.4, o.to + 0.4, step);
    for (const s of [o.from - 0.6, o.to + 0.6]) { g.light(lightCol, 2.2); bx(g, f, s - 0.1, 2.2, s + 0.1, 2.55, 0.1, 0.3, TOPCAP | UNDER); }
  }
}

// ---------------------------------------------------------------- far and fallback
function plinthOnly(c: G) {
  const { g, part } = c, y = part.onGround ? c.ctx.skirtY : part.y0;
  S(c, 'stone', mixHex(c.wall, '#b5aea0', 0.6));
  g.prism(part.poly, y, part.y1, part.holes, !part.onGround);
}

function far(c: G) {
  const { g, part, ctx } = c;
  if (part.area < 40 && part.top < 40) return;
  if (ctx.b.parts.length > 4 && part.index !== ctx.b.main && !floodlit(part)) { if (part.area > 100 || part.top > 30) { g.facade(c.slot); const q = obbCorners(part.obb, -0.5); g.walls(q, part.onGround ? ctx.skirtY : part.y0, part.y1); c.look.roof(); g.cap(q, part.y1); } return; }
  const ring0 = part.poly.length > 8 ? (part.area / (4 * part.obb.hu * part.obb.hv) > 0.8 ? obbCorners(part.obb) : simplify(part.poly, 4)) : part.poly;
  const lo = part.onGround ? ctx.skirtY : part.y0;
  if (c.L.pitched && !part.holes.length) {
    g.facade(c.slot); g.walls(ring0, lo, c.top, 0, 1, 1, c.y0);
    if (c.club) { clubRoof(c, part.obb, c.look, 0); return; }
    const ws = wings(part).filter((o, i) => i === 0 || o.hu * o.hv > 40).slice(0, 2);
    if (!ws.length) { c.look.roof(); g.cap(ring0, c.top); }
    else {
      if (ws.length > 1) { c.look.roof(); g.cap(ring0, c.top); }
      for (const o of ws) pitched(g, o, c.top, wingRise(c, o), 'hip', 0, 2, c.look);
    }
  } else {
    const y = c.top + c.L.rh * 0.5;
    g.facade(c.slot); g.walls(ring0, lo, y, 0, 1, 1, c.y0);
    c.look.roof(); g.cap(ring0, y);
    crown(c);
  }
  if (c.tinted && c.porch === 'pediment' && c.L.front.len >= 30 && c.n > 0) { const f = frameOf(c.L.front, c.gy), H = c.top - c.gy, m = f.len / 2; S(c, c.tm, c.trim, 1, c.glow); bx(g, f, m - 10.5, 0, m + 10.5, H + 2.6, -12, 2.4, BACK); S(c, 'glass', '#262a2e'); for (let i = 0; i < 6; i++) g.rect(f, m - 9 + i * 3.2, 0.5, m - 7 + i * 3.2, H + 1.2, 2.5);
    const q = at(f, m, H + 2.6, -4.8); pitched(g, { c: [q[0], q[2]], u: [f.tx, f.tz], v: [f.nx, f.nz], hu: 10.5, hv: 7.2 }, q[1], 8, 'hip', 0, 2, c.look); }
  if (c.form === 'mosque' && part.index === ctx.b.main && part.onGround && c.L.front.len >= 6) mosqueFront(c, frameOf(c.L.front, c.gy), c.top - c.gy, c.L.gf);
  const tk = String(c.p.x.tower);
  if (c.chapel && part.index === ctx.b.main && /spire|cupola|belfry|clock/.test(tk) && part.area > 120) {
    const f = frameOf(c.L.front, c.gy), [w, shaft] = towerAt(c);
    tower(c, f, f.len / 2, -w - 1, w, c.top - c.gy, shaft, 'spire', c.look.roof);
  }
}
