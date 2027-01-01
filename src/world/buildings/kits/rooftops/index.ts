// Rooftop dressing for flat decks handed over by the building kits.
import { touches } from '../../core/build';
import { roofMaterial, wallMaterial } from '../../core/facade';
import { area as areaOf, bbox, clamp, distToRing, orient, triangulate, hexToRgb, mixHex, pointInPoly, rgbToHex, Rng, shadeHex } from '../../core/geom';
import type { BuildCtx, RoofRegion, RooftopLayer } from '../../core/kit';
import type { Hex, Knob, RoofTop, Vec2 } from '../../core/types';
import { Deck } from './deck';
import type { R, Score } from './deck';
import { border, court, landscape, pool, surface, terrace } from './garden';
import { Pen } from './pen';
import { ahu, beacon, bmu, chiller, compound, condensers, coolingTowers, core, cylTanks, exhaust, hall, hatch, helipad, link, mastAt, run, solar, sub, tank } from './plant';
import { SITES } from './sites';
import { add, left, STYLES } from './types';
import type { Kit, Pal, Style } from './types';

export const ROOF_BUDGET = [2500, 150];

export const ROOF_KNOBS: Record<string, Knob> = {
  rtopStyle: { values: ['auto', ...STYLES], default: 'auto', doc: 'rooftop dressing style' },
  rtopDensity: { min: 0, max: 1.5, default: 1, doc: 'amount of rooftop equipment and planting' },
  rtopCore: { min: -1, max: 1, default: -1, doc: 'lift overrun or stair cores: -1 auto, 0 none, 1 add' },
  rtopGreen: { min: -1, max: 1, default: -1, doc: 'planting share on leisure decks, -1 auto' },
  rtopCourt: { min: -1, max: 1, default: -1, doc: 'sports court on leisure decks: -1 auto, 0 none, 1 add' },
  rtopBeacon: { min: -1, max: 1, default: -1, doc: 'red aviation lights: -1 auto above 90 m' },
  rtopMast: { min: -1, max: 30, default: -1, doc: 'antenna mast height in m, -1 auto' },
};

/** Keep albedo inside the plausible range. */
function albedo(c: Hex): Hex {
  const [r, g, b] = hexToRgb(c), m = Math.max(r, g, b);
  if (m > 212) return shadeHex(c, 212 / m);
  if (m < 44) return rgbToHex(Math.max(r, 40), Math.max(g, 42), Math.max(b, 44));
  return c;
}

function palette(rng: Rng, r: RoofRegion, style: Style): Pal {
  const p = r.part.p, modern = style === 'screened' || p.kit === 'glass' || p.kit === 'mall';
  const leaf = [['#43552f', '#526637', '#384a2b', '#5a6a38'], ['#3d5030', '#4c6037', '#35452b', '#56663b'], ['#475a30', '#5b6c3a', '#3d4d2b', '#646e3e']];
  const worn = (c: Hex) => albedo(mixHex(c, '#6f6a60', p.wear * 0.3));
  const coreC = p.mat === 'glass' ? mixHex(p.trim, '#8a8a86', 0.5) : mixHex(p.wall, '#a09c94', 0.25);
  return {
    core: worn(coreC), coreMat: p.mat === 'glass' ? 'concrete' : wallMaterial(p.mat) === 'timber' ? 'concrete' : wallMaterial(p.mat),
    coreTop: worn(rng.chance(0.25) ? rng.pick(['#a5ab9c', '#5f7d72', '#8e8c86']) : mixHex(p.roof, '#8a8882', 0.4)),
    plant: worn(rng.pick(['#a6a49c', '#9a9d9b', '#aaa598', '#939592'])),
    plant2: worn(rng.pick(['#8f9596', '#a4a79f', '#8a9590', '#9aa0a4'])),
    duct: worn(rng.pick(['#9a9d9c', '#a5a6a2', '#8f9396'])),
    screen: albedo(modern && r.part.p.mat === 'glass' ? mixHex(p.frame, '#6d7276', 0.5) : rng.pick(['#5f6668', '#7a7e7c', '#6d7276', '#857f76'])),
    tank: worn(rng.pick(['#bdbab2', '#b4b3aa', '#aaa894', '#7f93a0', '#c0bdb5'])),
    steel: '#74787a', pv: rng.pick(['#2c3950', '#30363f', '#2a3550', '#2e3a4a']),
    leaf: rng.pick(leaf), turf: rng.pick(['#546a3a', '#5a6e3e', '#4f6538']),
    timber: rng.pick(['#7d6350', '#8a6c52', '#75604e', '#8c7a68']), paving: rng.pick(['#9a958c', '#8d867c', '#a39d92']),
    planter: modern ? rng.pick(['#6e6d6a', '#8a8780', '#a39e94']) : rng.pick(['#9c978e', '#8e8a82', '#a59a8a']),
    pool: rng.pick(['#3a88a0', '#3f8ea8', '#4a9aa8', '#357f96']), cloth: rng.pick(['#c4bfb2', '#b8ad98', '#a8a49c', '#9a8c78']),
    lamp: mixHex('#dfe8f0', '#ffcf94', p.warm),
  };
}

type Kind = Exclude<RoofTop, 'auto'>;
const valid = (r: Vec2[] | undefined): r is Vec2[] => Array.isArray(r) && r.length >= 3 && r.every((q) => q && Number.isFinite(q[0]) && Number.isFinite(q[1]));

function choose(ctx: BuildCtx, r: RoofRegion, A: number, H: number, podium: boolean, rng: Rng): Kind {
  const p = r.part.p, s = ctx.b.src, q = rng.next(), hotel = /hotel|hostel/.test(`${s.type} ${s.use} ${s.landuse}`) || ctx.b.p.interior === 'hotel' || /hotel|resort/i.test(s.name ?? '');
  const home = ctx.b.p.kit === 'condo' || p.kit === 'condo', newer = (s.year ?? 0) > 2008;
  if (s.construction || /monument|memorial|cenotaph/i.test(`${s.type} ${s.name}`)) return 'none';
  if (A < 70) return 'plant';
  switch (p.kit) {
    case 'hdb':
      if (/carpark/.test(p.style)) return q < 0.55 ? 'garden' : 'solar';
      if (podium) return q < 0.45 ? 'garden' : q < 0.65 ? 'solar' : 'plant';
      if (H < 12 && A > 900) return q < 0.5 ? 'solar' : 'garden';
      return /bto/.test(p.style) || q < 0.3 ? 'solar' : 'tanks';
    case 'condo':
      if (podium) return A > 350 && q < 0.75 ? 'pool' : 'garden';
      if (H < 16) return A > 500 ? 'garden' : q < 0.3 ? 'garden' : q < 0.5 ? 'solar' : 'tanks';
      return q < 0.22 ? 'garden' : q < 0.34 ? 'tanks' : q < 0.42 ? 'solar' : 'plant';
    case 'mall':
      return mall(home, hotel, A, q);
    case 'glass':
      if (H > 150 && A > 1600 && !podium && q < 0.05) return 'helipad';
      if (podium || H < 25) return hotel && A > 500 && q < 0.6 ? 'pool' : q < (H < 25 ? 0.45 : 0.3) || (newer && q < 0.7) ? 'garden' : 'plant';
      return q > 0.94 && A < 2500 ? 'garden' : 'plant';
    case 'concrete':
      if (p.style === 'carpark' || p.interior === 'carpark') return q < 0.6 ? 'solar' : 'garden';
      if (hotel && (podium || H < 30)) return A > 400 && q < 0.6 ? 'pool' : 'garden';
      if (hotel && q < 0.15) return 'pool';
      if (/institutional/.test(p.style) || p.interior === 'civic') return /hospital/i.test(`${s.type} ${s.name}`) && A > 900 && q < 0.4 ? 'helipad' : q < 0.45 ? 'solar' : q < 0.6 ? 'garden' : 'plant';
      if (H < 12) return q < 0.3 ? 'tanks' : q < 0.42 ? 'solar' : 'plant';
      return q < (H < 50 ? 0.1 : 0.04) ? 'solar' : q < 0.18 ? 'garden' : q < 0.3 ? 'tanks' : 'plant';
    case 'colonial': return q < 0.5 && A > 150 ? 'garden' : 'plant';
    case 'shophouse': return q < 0.35 ? 'garden' : 'tanks';
    case 'utility': return /canopy|site|exit/.test(p.style) ? 'none' : A > 600 && q < 0.5 ? 'solar' : 'plant';
    default: p.kit satisfies never; return 'plant';
  }
}
function mall(home: boolean, hotel: boolean, A: number, q: number): Kind {
  if (home) return A > 400 ? 'pool' : 'garden';
  if (hotel) return q < 0.7 ? 'pool' : 'garden';
  return q < 0.5 ? 'garden' : q < 0.62 && A > 2500 ? 'solar' : 'plant';
}

function styleFor(kind: Kind, k: Kit['p'], H: number, A: number, rng: Rng, home: boolean): Style {
  if (kind === 'pool') return 'resort';
  if (kind === 'garden') return home && A > 900 && rng.chance(0.2) ? 'resort' : 'skypark';
  if (A < 120) return 'utility';
  if ((k.kit === 'hdb' && !/carpark/.test(k.style)) || (k.kit === 'condo' && kind === 'tanks')) return 'estate';
  if (kind === 'plant' && (k.kit === 'glass' || (k.kit === 'mall' && rng.chance(0.6)) || (k.kit === 'condo' && H > 60 && rng.chance(0.5)))) return 'screened';
  if ((H < 10 || k.kit === 'shophouse' || k.kit === 'utility') && A < 500) return 'utility';
  return 'service';
}

/** Set by tooling to observe which dressing each deck received. */
export const trace: { on?: (r: RoofRegion, kind: string, style: Style) => void } = {};

export function dress(ctx: BuildCtx, r: RoofRegion) {
  const p = r.part?.p;
  if (!p || ctx.lod > 1 || !valid(r.poly) || !Number.isFinite(r.y)) return;
  const x = { ...(r.part.p.kit !== ctx.b.p.kit ? ctx.b.override?.x : null), ...p.x };
  const knob = (n: string, lo: number, hi: number, def: number) => { const v = Number(x[n]); return x[n] === undefined || !Number.isFinite(v) ? def : clamp(v, lo, hi); };
  const forced = r.kind && r.kind !== 'auto' ? r.kind : p.top ?? 'auto';
  const explicit = !!r.kind && r.kind !== 'auto' || ctx.b.override?.top === forced || ctx.b.override?.parts?.[r.part.id]?.top === forced;
  const density = knob('rtopDensity', 0, 1.5, 1);
  if (forced === 'none' || density <= 0) return;
  if (!explicit && (p.roofMat === 'glass' || p.roofMat === 'clay' || p.roofMat === 'slate')) return;
  const holes = (r.holes ?? []).filter(valid), gross = areaOf(r.poly) - holes.reduce((s, h) => s + areaOf(h), 0);
  if (gross < 10) return;
  if ((r.part.p.roofline === 'gable' || r.part.p.roofline === 'hip') && !r.kind && !r.blocked?.length) return;

  // Clearance is also checked against sibling parts the host kit may have missed.
  const blocked = (r.blocked ?? []).filter(valid).slice(), bb = bbox(r.poly);
  let headroom = 99;
  for (const o of ctx.b.parts) {
    if (o.index === r.part.index || o.y1 < r.y + 0.6) continue;
    const ob = bbox(o.poly);
    if (ob[0] > bb[2] || ob[2] < bb[0] || ob[1] > bb[3] || ob[3] < bb[1]) continue;
    if (o.y0 > r.y + 6) { if (o.y0 - r.y < 16) headroom = Math.min(headroom, o.y0 - r.y); continue; }
    if (!blocked.includes(o.poly) && touches(r.poly, o.poly)) blocked.push(o.poly);
  }

  const H = r.y - ctx.b.groundY;
  const margin = clamp(gross < 150 ? 0.6 : 1.0, 0.5, 1.2);
  const d = new Deck(r.poly, holes, blocked, margin);
  const A = d.free0;
  if (A < 4) return;

  const c = d.toW(d.U / 2, d.V / 2);
  const seed = (ctx.b.seed ^ Math.imul(r.part.index + 1, 0x9e3779b1) ^ Math.imul(Math.round(c[0] / 8) * 7919 + Math.round(c[1] / 8) * 104729 + Math.round(H / 4), 0x85ebca6b)) >>> 0;
  const rng = new Rng(seed);
  const podium = H < ctx.b.h - 9 && (blocked.length > 0 || H < ctx.b.h * 0.6);

  // mapped pools and courts on this deck
  const sites: { court: boolean; r: R }[] = [], raw = SITES[ctx.b.id];
  if (raw && !explicit) for (let i = 0; i < raw.length; i += 6) {
    const [kd, sx, sz, hu, hv, an] = raw.slice(i, i + 6);
    if (!pointInPoly(sx, sz, r.poly, holes)) continue;
    if (ctx.b.parts.some((o) => o.index !== r.part.index && o.y1 > r.y + 0.6 && o.y0 < r.y + 6 && pointInPoly(sx, sz, o.poly, o.holes))) continue;
    const [u, v] = d.toL(sx, sz), t = an - Math.atan2(d.uz, d.ux);
    let cc = Math.cos(t), ss = Math.sin(t);
    if (Math.abs(ss) < 0.05 || Math.abs(cc) < 0.05) [cc, ss] = Math.abs(ss) < 0.05 ? [1, 0] : [0, 1];
    sites.push({ court: kd === 1, r: { u, v, hu, hv, c: cc, s: ss } });
  }

  let kind: Kind = forced !== 'auto' ? forced : choose(ctx, r, A, H, podium, rng);
  if (sites.length) kind = sites.some((s) => !s.court) ? 'pool' : 'garden';
  // HDB defaults of 'tanks' still leave room for the estate-wide mix.
  if (!explicit && forced === 'tanks' && p.kit === 'hdb') kind = podium || H < 16 ? choose(ctx, r, A, H, podium, rng) : rng.chance(0.3) ? 'solar' : 'tanks';
  if (kind === 'none') return;

  const home = ctx.b.p.kit === 'condo' || p.kit === 'condo' || /hotel/.test(ctx.b.src.type + (ctx.b.src.use ?? ''));
  const chosen = STYLES.includes(x.rtopStyle as Style);
  const style = chosen ? (x.rtopStyle as Style) : styleFor(kind, p, H, A, rng, home);
  if (chosen && !explicit) {
    if (style === 'resort') kind = 'pool'; else if (style === 'skypark') kind = 'garden'; else if (kind === 'garden' || kind === 'pool') kind = style === 'estate' ? 'tanks' : 'plant';
  }
  if (!chosen && style === 'resort') kind = 'pool';

  trace.on?.(r, kind, style);
  // Share the budget among the decks of multi-part buildings.
  const nRoofs = ctx.b.parts.filter((o) => o.area > 100).length;
  const share = nRoofs > 4 ? clamp(3 / nRoofs + (gross / Math.max(1, ctx.b.src.area)) * 0.6, 0.25, 1) : 1;
  const cap0 = Math.min(ROOF_BUDGET[0], clamp(300 + A * 2.6, 350, ROOF_BUDGET[0]) * share);
  const g0 = knob('rtopGreen', -1, 1, -1);
  const k: Kit = {
    d, rng, pal: palette(rng, r, style), p, style, area: A, height: H, density,
    green: g0 >= 0 ? g0 : p.roofMat === 'green' ? 0.9 : rng.range(0.6, 0.95),
    budget: cap0 * 0.9 * Math.min(1, 0.3 + density * 0.7), spent: 0, items: [],
    ground: { m: roofMaterial(p.roofMat), c: p.roof, own: false },
  };
  const coreK = knob('rtopCore', -1, 1, -1), courtK = knob('rtopCourt', -1, 1, -1), mastK = knob('rtopMast', -1, 30, -1), beaconK = knob('rtopBeacon', -1, 1, -1);
  const wantCore = headroom > 5 && (coreK >= 0 ? coreK > 0.5 : H > 9 && A > 90 && !(podium && A < 500));
  const mast = Math.min(headroom - 5, mastK >= 0 ? mastK : H > 40 && (style === 'service' || style === 'screened') && rng.chance(/telecom|exchange|singtel/i.test(ctx.b.src.name ?? '') ? 1 : 0.5) ? rng.range(6, 14) : 0);
  const lights = !podium && (beaconK >= 0 ? beaconK > 0.5 : H >= 90);
  const wantCourt = courtK >= 0 ? courtK > 0.5 : !sites.length && A > 2200 && (home || p.kit === 'mall' || kind === 'garden') && rng.chance(0.35);

  // ---- layout ----
  const cu = d.U * rng.range(0.4, 0.6), cv = d.V * rng.range(0.4, 0.6);
  const near = (u: number, v: number, w = 0.5): Score => (a, b) => -Math.hypot(a - u, b - v) * w;
  const middle = near(cu, cv);
  const peripheral: Score = (u, v) => d.edginess(u, v, 5) * 6;
  const loose: Score = (u, v) => -Math.abs(d.edginess(u, v, 6) - 0.3) * 8;
  let anchor: R | null = null;
  if (kind === 'garden' || kind === 'pool') {
    const cut = [...holes, ...blocked.filter((o) => o.some((q) => pointInPoly(q[0], q[1], r.poly)) || touches(o, r.poly))];
    const nv = r.poly.length + cut.reduce((n, h) => n + h.length + 2, 0);
    // Triangulate only when obstructions sit cleanly inside the outline.
    const inner = (o: Vec2[]) => o.every((q) => pointInPoly(q[0], q[1], r.poly) && distToRing(q[0], q[1], r.poly) > 0.2);
    if (nv < 140 && cut.every(inner) && cut.every((o, i) => cut.every((t, j) => j <= i || !touches(o, t))) && capOk(r.poly, cut)) surface(k, r.poly, cut.map((o) => orient(o, true)), k.pal.paving, nv);
  }

  for (const s of sites) {
    for (let f = 1; f > 0.45; f -= 0.15) {
      const g = s.court ? 1.2 : 1.6, t: R = { ...s.r, hu: s.r.hu * f + g, hv: s.r.hv * f + g };
      if (!d.exact(t, 0.6) || !d.vacant(t)) continue;
      if (s.court && t.hu > 9 && t.hv > 4.5) anchor = court(k, null, t) ?? anchor;
      if (!s.court) anchor = pool(k, 0, 0, null, t) ?? anchor;
      break;
    }
  }

  const scale = clamp(Math.sqrt(A) / 30, 0.55, 1.5);
  switch (kind) {
    case 'helipad': {
      if (helipad(k, middle)) {
        if (wantCore) anchor = core(k, 3.2, 5, 4.5, loose);
        const n = anchor ? near(anchor.u, anchor.v) : peripheral;
        ahu(k, n, 4, 2.4); if (A > 900) condensers(k, n, 4);
      } else plantLayout('screened');
      break;
    }
    case 'solar': {
      if (wantCore) {
        if (style === 'estate') estateCores(true);
        else anchor = core(k, 3.4, 6, 4.5, middle, false, lights ? Math.max(0, mast) : 0);
      } else if (A < 300) hatch(k, peripheral);
      exhaust(k, peripheral, 2, 1.4);
      if (A > 1500 && style !== 'estate') coolingTowers(k, peripheral, 2, 3.4);
      solar(k, clamp(0.8 * density, 0.2, 1), 50, style === 'estate' && rng.chance(0.5) ? rng.range(1.2, 2) : 0);
      break;
    }
    case 'tanks': {
      if (style === 'estate') estateCores(false);
      else {
        if (wantCore) anchor = core(k, rng.range(3.2, 4.2), 7 * scale, 5, middle, A > 300 && rng.chance(0.4), 0);
        const n = anchor ? near(anchor.u, anchor.v, 0.8) : middle, cnt = clamp(Math.round((A / 300) * density) + 1, 1, 8);
        if (A > 80) for (let i = 0; i < cnt; i++) {
          const t = d.fit(rng.range(4, 8) * Math.min(1.2, scale), rng.range(3, 5), 0.5, rng, i ? near(anchor?.u ?? cu, anchor?.v ?? cv, 0.4) : n);
          if (!t) break; tank(k, t, rng.int(2, 3) + (rng.chance(0.5) ? 0.5 : 0));
          if (anchor) link(k, anchor, t, 'pipe', 0.8); else anchor = t;
        }
        if (A < 400 || rng.chance(0.5)) cylTanks(k, n, rng.int(1, 3), rng.range(0.7, 1.2));
        if (A > 1500) hall(k, null, 20, 9);
        if (A > 200) fill(A > 1200 ? null : peripheral, 0.4);
        if (!wantCore) hatch(k, n);
      }
      break;
    }
    case 'pool': case 'garden': {
      if (!anchor && kind === 'pool') anchor = pool(k, clamp(d.U * 0.45, 8, 28), clamp(d.V * 0.25, 3.5, 10), loose);
      if (wantCourt) court(k, peripheral);
      if (wantCore && !podium) { const cr = core(k, 3.2, 5.5, 4.2, middle); anchor ??= cr; }
      else if (wantCore && p.kit === 'mall' && !home) core(k, 3.2, 6, 4.5, peripheral);
      // service zone on mixed-use and workplace roofs
      if (!home && (p.kit === 'mall' || p.kit === 'glass' || p.kit === 'concrete') && A > 500) {
        const corner = near(d.U * (rng.chance(0.5) ? 0.1 : 0.9), d.V * rng.range(0.2, 0.8), 0.6);
        if (A > 900) compound(k, corner, clamp(Math.sqrt(A) / 60, 0.5, 1.4)); else { ahu(k, corner); condensers(k, corner, 4); }
      }
      if (sites.length < 5) border(k, clamp(Math.min(d.V, 60) * 0.09, 1, 3.2), A > 300 ? k.green : 0);
      if (left(k) > k.budget * 0.5) terrace(k, anchor ? near(anchor.u, anchor.v, 0.6) : middle, 11 * Math.min(1.3, scale + 0.2), 7.5 * Math.min(1.3, scale + 0.2));
      if (A > 2000 && sites.length < 4) terrace(k, null, 14, 9);
      landscape(k, clamp(k.green * 0.95 * density, 0.1, 1));
      break;
    }
    default: plantLayout(style);
  }

  if (mastK > 0 && mast > 0 && (kind === 'tanks' || kind === 'garden' || kind === 'pool' || (kind !== 'solar' && !anchor))) { const m = d.find(2, 2, rng, peripheral); if (m) mastAt(k, m, mast, 0, lights); }
  if (lights) beacons();

  function estateCores(lite: boolean) {
    const L = d.U, n = wantCore ? clamp(Math.round(L / 30), 1, 4) : 0;
    for (let i = 0; i < n; i++) { const cr = core(k, rng.range(3.2, 4), 6.5, 5.5, near((L * (i + 0.5)) / n, d.V / 2, 1), true); anchor ??= cr; }
    if (!n && !lite) { const t = d.fit(5, 4, 0.5, rng, middle); if (t) tank(k, (anchor = t), 2.5); }
    if (lite) return;
    // vent stacks spaced along the slab
    const nv = clamp(Math.round((L / 9) * density), 2, 10);
    for (let i = 0; i < nv; i++) { const v = d.find(1, 1, rng, near((L * (i + 0.5)) / nv, d.V * 0.5 + (i % 2 ? 1.5 : -1.5), 0.7)); if (v) stack(k, v, 1 + (i % 3) * 0.25); }
    if (A > 400 && rng.chance(0.6)) telecom(k);
    walkway(k);
    d.edgeRuns(1.1, 0.7, 6, 30, 1.5, [0], 1).forEach((e) => run(e, k, 'pipe', -1));
    if (H > 30 && rng.chance(0.6)) solar(k, 0.4 * density, 10, 1.5);
    else for (let i = 0; i < Math.floor(A / 400); i++) { const t = d.fit(5, 3.5, 0.6, rng, null); if (t) tank(k, t, 2.5); }
  }

  /** Add equipment in loose clusters until `frac` of the open deck is taken. */
  function fill(at: Score | null, frac: number) {
    const goal = d.used + (A - d.used) * frac * density, big = A > 1200 ? 2 : 1;
    let miss = 0; const first = anchor;
    let prev: R | null = null, where = at;
    for (let i = 0; i < 60 && miss < 3 && d.used < goal && left(k) > 40; i++) {
      const t = A > 4000 && !miss ? rng.range(0.36, 0.88) : rng.next(), rows = miss || left(k) < 250 ? 1 : A > 4000 ? 3 : big;
      const it = t < 0.35 ? ahu(k, where, rng.range(3.5, 7), rng.range(2.2, 3.2)) : t < 0.62 ? chiller(k, where, rng.int(2, 5), rows) : t < 0.9 ? condensers(k, where, rng.int(3, 8), rows) : exhaust(k, where, rng.range(2.2, 3.4), rng.range(1.6, 3));
      if (!it) { miss++; continue; }
      if (prev) link(k, prev, it, t < 0.4 ? 'duct' : 'pipe', 0.9);
      if (first && i % 2 === 0) link(k, first, it, 'duct', 1.1);
      prev = it;
      where = i % 4 === 3 ? at : near(it.u, it.v, 0.5);
    }
  }

  function plantLayout(st: Style) {
    const coreW = clamp(6 + H / 15, 5, 13), coreD = clamp(4.5 + H / 25, 4, 9), coreH = clamp(3 + H / 60, 3, 5);
    if (st === 'utility' || A < 90) {
      if (wantCore && A > 90) anchor = core(k, 2.9, 4.5, 3.6, middle);
      else hatch(k, middle);
      if (rng.chance(0.5)) cylTanks(k, peripheral, rng.int(1, 2), 0.8);
      if (A > 30) condensers(k, peripheral, rng.int(2, 5));
      if (A > 150) { ahu(k, peripheral, 3.5, 2.2); fill(null, 0.2); }
      if (!k.items.length) { const v = d.find(0.9, 0.9, rng); if (v) stack(k, v, 0.9); }
      return;
    }
    if (st === 'screened') {
      if (H > 45 && A > 400) bmu(k);
      if (wantCore) anchor = core(k, coreH, coreW, coreD, middle, false, mast);
      const n = anchor ? near(anchor.u, anchor.v, 0.8) : middle;
      const cp = compound(k, n, clamp(Math.sqrt(A) / 32, 0.55, 1.5));
      if (!cp) coolingTowers(k, n, 2, 3);
      if (cp && anchor) link(k, anchor, cp, 'duct', 1.2);
      if (A > 1800) compound(k, peripheral, scale * 0.9);
      if (rng.chance(0.6)) { const t = d.fit(6, 4, 0.6, rng, n); if (t) tank(k, t, 2.5); }
      fill(cp ? near(cp.u, cp.v, 0.4) : n, 0.3);
      if (p.kit === 'condo') landscape(k, 0.4);
      else if (rng.chance(0.3)) solar(k, 0.3, 10);
      return;
    }
    if (st === 'estate') { estateCores(false); return; }
    if (wantCore) anchor = core(k, coreH, coreW, coreD, middle, rng.chance(0.2) && !mast, mast);
    // service runs parallel to the parapet
    if (A > 350) d.edgeRuns(1.3, 0.9, 8, 45, 1.5, [0, 1], A > 1200 ? 4 : 2).forEach((e, i) => run(e, k, i % 2 ? 'duct' : 'pipe', -1));
    const n = anchor ? near(anchor.u, anchor.v, 0.6) : middle;
    if (A > 350) { const ct = coolingTowers(k, n, clamp(Math.round(A / 300), 2, 6), clamp(2.6 + A / 900, 2.8, 4.5)); if (ct && anchor) link(k, anchor, ct, 'pipe', 1); }
    const t = d.fit(rng.range(4, 7), rng.range(3, 4.5), 0.6, rng, n); if (t) tank(k, t, 2.5);
    if (A > 2000 || (A > 700 && rng.chance(0.8))) for (let i = 0; i < (A > 4000 ? 3 : A > 2500 ? 2 : 1); i++) { const h = k.d.largest(clamp(Math.sqrt(A) * 0.45, 10, 30), clamp(Math.sqrt(A) * 0.2, 6, 11), 3); if (h && Math.min(h.hu, h.hv) > 2.5) hall(k, near(h.u, h.v, 1), h.hu * 2 - 1, h.hv * 2 - 1); }
    walkway(k);
    fill(A > 1500 ? null : (anchor ? near(anchor.u, anchor.v, 0.15) : middle), A > 1200 ? 0.7 : 0.55);
    if (!wantCore) hatch(k, middle);
    if (A > 500 && rng.chance(0.25)) telecom(k);
  }

  function beacons() {
    // farthest points on the hull, just inside the parapet
    const cx = d.U / 2, cy = d.V / 2, ring = d.rings[0]?.p ?? [], pts: Vec2[] = [];
    for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], ring[i + 1]]);
    if (!pts.length) return;
    pts.sort((a, b) => Math.hypot(b[0] - cx, b[1] - cy) - Math.hypot(a[0] - cx, a[1] - cy));
    const cand = pts.filter((_, i) => i % Math.ceil(pts.length / 40) === 0);
    const got: Vec2[] = [];
    for (let i = 0; i < 4; i++) {
      let best: Vec2 | null = null, bs = 4;
      for (const q of cand) {
        const sc = got.length ? Math.min(...got.map((g) => Math.hypot(g[0] - q[0], g[1] - q[1]))) : 10;
        if (sc <= bs) continue;
        const l = Math.hypot(cx - q[0], cy - q[1]) || 1, u = q[0] + ((cx - q[0]) / l) * 1.3, v = q[1] + ((cy - q[1]) / l) * 1.3;
        if (d.exact({ u, v, hu: 0.32, hv: 0.32 }, 0.35)) { bs = sc; best = [u, v]; if (!got.length) break; }
      }
      if (!best) break;
      got.push(best); beacon(k, best[0], best[1], Math.max(0.6, (r.parapet || 0) + 0.5));
    }
  }

  // ---- draw ----
  const g = ctx.g, pen = new Pen(g, d, r.y), start = g.triCount, slot = g.baseSlot;
  // Crown and wash glow belong to the facade; keep equipment dark.
  if (p.glowMode !== 'none') g.baseSlot = ctx.spec(p, { glowMode: 'none', height: r.part.top });
  const lod0 = ctx.lod === 0, cap = lod0 ? Math.min(ROOF_BUDGET[0], Math.round(cap0 * clamp(ctx.detail, 0.4, 1))) : Math.round(ROOF_BUDGET[1] * clamp(ctx.detail + 0.2, 0.6, 1) * Math.max(0.5, share));
  const items = lod0 ? k.items : k.items.filter((i) => i.far > 0).sort((a, b) => weight(b) - weight(a));
  // Spend extra detail only while the remaining items can still be drawn.
  let owed = lod0 ? k.spent : 0;
  for (const it of items) {
    const room = cap - (g.triCount - start);
    if (room < 2) break;
    owed -= it.cost;
    const m = g.mark();
    let q = lod0 ? (room - owed > it.cost * 1.8 ? 2 : 1) : 0;
    for (;;) {
      pen.at(it.r, it.h0); pen.ground = it.gr; it.draw(pen, it.r, q);
      if (g.triCount - start <= cap) break;
      g.rollback(m);
      if (!q) break;
      q--;
    }
  }
  g.baseSlot = slot; g.ao = 1;
}
/** Reject caps whose triangulation would spill outside the outline. */
function capOk(poly: Vec2[], cut: Vec2[][]) {
  const t = triangulate(poly, cut), want = areaOf(poly) - cut.reduce((n, h) => n + areaOf(h), 0); let got = 0;
  for (let i = 0; i < t.idx.length; i += 3) got += areaOf([t.pts[t.idx[i]], t.pts[t.idx[i + 1]], t.pts[t.idx[i + 2]]]);
  return Math.abs(got - want) < want * 0.002;
}
const weight = (i: Kit['items'][number]) => (i.far === 6 && i.cost === 10 ? 1e6 : (i.r.hu * i.r.hv + 4) / (i.far / 4 + 1));

function stack(k: Kit, r: R, h: number) {
  add(k, r, (p, r, q) => {
    if (!q) return;
    const w = Math.min(0.3, r.hu * 0.6);
    p.S('concrete', '#6f6c66'); p.cbox(0, 0, 0, w * 2.4, w * 2.4, 0.25);
    p.S('paint', '#a9a8a2'); p.cyl(0, 0, 0.25, w * 0.55, h, 6, w * 0.55, false);
    p.S('metal', '#6a6d6f'); p.cyl(0, 0, h + 0.25, w, 0.3, 6, w * 0.4);
  }, 34, 0, 1);
}

function telecom(k: Kit) {
  const r = k.d.find(4.5, 3.2, k.rng); if (!r) return;
  add(k, r, (p, r, q) => {
    if (!q) { p.S('paint', '#a8aaa6'); p.box(-r.hu, -r.hv, 0, r.hu, r.hv, 2); return; }
    p.S('metal', '#6c7072'); p.box(-r.hu, -r.hv, 0.4, r.hu, r.hv, 0.5, 95);
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.tube([a * (r.hu - 0.2), b * (r.hv - 0.2), 0], [a * (r.hu - 0.2), b * (r.hv - 0.2), 0.45], 0.1);
    p.S('paint', '#b4b6b2'); for (let i = 0; i < 3; i++) p.cbox(-1.4 + i * 0.95, 0.7, 0.5, 0.8, 0.8, 1.5);
  }, 110, 10);
  mastAt(k, sub(r, 1.5, -0.7, 0.7, 0.7), 5, 0.5, false);
}

function walkway(k: Kit) {
  for (let i = 0; i < 2; i++) {
    const v = k.d.V * k.rng.range(0.2, 0.8), s = k.d.rows(v, 1.2, 8)[0]; if (!s) continue;
    const r: R = { u: (s[0] + s[1]) / 2, v, hu: (s[1] - s[0]) / 2 - 0.5, hv: 0.55 };
    add(k, r, (p, r, q) => { if (q) { p.S('paving', '#8c8982'); p.top(-r.hu, -r.hv, r.hu, r.hv, 0.06); } }, 2, 0, 0.4);
  }
}

const layer: RooftopLayer = { build: dress, knobs: ROOF_KNOBS };
export default layer;
