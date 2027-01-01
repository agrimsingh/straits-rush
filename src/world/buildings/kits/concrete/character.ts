// Individual character of generic mid-rise blocks. Schemes, crowns and palettes follow what street
// photographs of the central districts show: pale walls, flat roofs and a good share of glazing.
import { CALIB_DRESS } from '../../core/calib-dress';
import { LUT, rgbOf } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, hashStr, hexToRgb, jitterHex, mixHex, rgbToHex, shadeHex } from '../../core/geom';
import type { Scan } from '../../core/scans';
import type { Building, District, Hex, Override, Params, Part, Pattern, SrcBuilding, WallMat, XValue } from '../../core/types';
import { heroOf } from './heroes';
import { styleOf, useOf } from './styles';
import type { Form, Style } from './styles';
import { surveyOf } from './survey';
import type { Dress, Survey } from './survey';

export const SCHEMES = ['bands', 'bays', 'eggcrate', 'blades', 'gallery', 'oriel', 'portal', 'screen', 'checker', 'punched', 'curtain', 'lattice', 'strips', 'panels', 'shutters', 'arches'] as const;
export type Scheme = (typeof SCHEMES)[number];
export const TOPPERS = ['pergola', 'attic', 'hat', 'comb', 'pediment', 'plant', 'hip', 'turret', 'cornice', 'flat', 'gable'] as const;
export type Topper = (typeof TOPPERS)[number];

export const schemeOf = (p: Params): Scheme | null => ((SCHEMES as readonly XValue[]).includes(p.x.scheme) ? (p.x.scheme as Scheme) : null);
export const topperOf = (p: Params): Topper | null => ((TOPPERS as readonly XValue[]).includes(p.x.topper) ? (p.x.topper as Topper) : null);

type Zone = 'old' | 'cbd' | 'river' | 'civic' | 'bay' | 'outer';
const ZONE: Record<District, Zone> = { chinatown: 'old', outram: 'old', 'tanjong-pagar': 'old', cbd: 'cbd', river: 'river', civic: 'civic', 'marina-bay': 'bay', gardens: 'bay', bugis: 'outer', other: 'outer' };
const zoneOf = (s: SrcBuilding): Zone => ZONE[s.district] ?? 'outer';

// Wall colours sampled from photographed blocks: mostly white and light grey.
const WALLS: Record<Zone, Hex[]> = {
  old: ['#dcdcd8', '#d6d4cc', '#cfd2d2', '#dcd6c8', '#c4c6c6', '#d8d0c4', '#e0e0dc', '#b8bcbe'],
  cbd: ['#d8dadc', '#c8cacc', '#d4d2cc', '#b4b8bc', '#dcdcdc', '#c8c2b8', '#9ea2a6'],
  river: ['#e0e0dc', '#d8d8d4', '#dcd4c6', '#cfd2d2', '#d4c8b8', '#c0c4c6'],
  civic: ['#dcdcd8', '#d6d2c8', '#cfd2d2', '#d8d4cc'],
  bay: ['#dadcde', '#c8cacc', '#d6d4ce', '#b0b4b8'],
  outer: ['#dcdcd8', '#d8d2c4', '#c8ccd0', '#d6c8bc', '#c4c8c4', '#dcd6c0'],
};
const ACCENTS = ['#8a8e92', '#6a7076', '#a0a4a6', '#8a4a44', '#5a7a78', '#9a8a74'];
const GLASS = ['#3e6a64', '#3e5a78', '#46525e', '#4a6e6e', '#343c46', '#54708a', '#3c6458'];
const PANE = ['#4a5660', '#46585c', '#4c5664', '#50585c'];

const MIX: Record<Zone, [Scheme, number][]> = {
  old: [['punched', 3], ['bands', 3], ['lattice', 2.5], ['curtain', 2], ['strips', 1.2], ['bays', 1], ['gallery', 0.8], ['eggcrate', 0.6], ['shutters', 0.6]],
  cbd: [['curtain', 5], ['bands', 2.5], ['lattice', 2], ['strips', 2], ['bays', 1], ['blades', 0.8], ['eggcrate', 0.6], ['punched', 0.6]],
  river: [['curtain', 3], ['punched', 2.5], ['lattice', 2], ['bands', 2], ['strips', 1], ['bays', 1], ['gallery', 0.8], ['screen', 0.6], ['shutters', 0.5]],
  civic: [['lattice', 3], ['punched', 3], ['bands', 2], ['bays', 1.5], ['strips', 1.2], ['eggcrate', 1]],
  bay: [['curtain', 3], ['bands', 2], ['lattice', 2], ['strips', 1.5], ['screen', 1]],
  outer: [['bands', 3], ['punched', 3], ['lattice', 2], ['curtain', 1.5], ['bays', 1.2], ['gallery', 1], ['strips', 1], ['eggcrate', 0.6]],
};
const BY_STYLE: Partial<Record<Style, Scheme[]>> = {
  ribbon: ['bands', 'lattice', 'punched'], brutalist: ['eggcrate', 'bays', 'lattice'], fins: ['blades', 'strips', 'screen'],
  clad: ['strips', 'lattice', 'bands', 'curtain'], hotel: ['gallery', 'lattice', 'punched', 'eggcrate'], institutional: ['bands', 'lattice', 'eggcrate', 'punched'],
};

interface Recipe { form: Form; pat: Pattern; bay: number[]; win: [number, number][]; sill: number; split: [number, number]; dep: [number, number]; ac: number }
const RECIPES: Record<Scheme, Recipe> = {
  bands: { form: 'ledge', pat: 'ribbon', bay: [3, 4.5, 6], win: [[0.97, 0.5], [0.97, 0.56], [0.97, 0.45]], sill: 0.26, split: [3, 1], dep: [0.35, 0.7], ac: 0.08 },
  bays: { form: 'fin', pat: 'grid', bay: [2.6, 3, 3.4], win: [[0.8, 0.66], [0.84, 0.7]], sill: 0.2, split: [2, 1], dep: [0.5, 0.8], ac: 0.05 },
  eggcrate: { form: 'coffer', pat: 'grid', bay: [3, 3.6, 4.2], win: [[0.8, 0.7], [0.76, 0.66]], sill: 0.18, split: [2, 1], dep: [0.6, 0.9], ac: 0 },
  blades: { form: 'fin', pat: 'vertical', bay: [1.8, 2.2, 2.6], win: [[0.72, 0.94]], sill: 0.03, split: [1, 2], dep: [0.5, 0.7], ac: 0 },
  gallery: { form: 'ledge', pat: 'grid', bay: [3.6, 4.2, 4.8], win: [[0.82, 0.74], [0.86, 0.78]], sill: 0.08, split: [3, 1], dep: [1.1, 1.4], ac: 0.1 },
  oriel: { form: 'hood', pat: 'grid', bay: [3.2, 3.6, 4], win: [[0.7, 0.62], [0.74, 0.66]], sill: 0.2, split: [2, 1], dep: [0.7, 0.9], ac: 0.05 },
  portal: { form: 'strip', pat: 'grid', bay: [3, 3.6, 4.5], win: [[0.88, 0.74], [0.9, 0.8]], sill: 0.14, split: [3, 1], dep: [0.7, 1.0], ac: 0 },
  screen: { form: 'fin', pat: 'grid', bay: [3, 3.6], win: [[0.92, 0.8]], sill: 0.12, split: [2, 1], dep: [0.5, 0.7], ac: 0 },
  checker: { form: 'coffer', pat: 'grid', bay: [3.4, 3.8, 4.2], win: [[0.74, 0.64]], sill: 0.2, split: [2, 1], dep: [0.4, 0.6], ac: 0 },
  punched: { form: 'strip', pat: 'punched', bay: [2.8, 3.2, 3.8], win: [[0.56, 0.58], [0.66, 0.54], [0.5, 0.62]], sill: 0.24, split: [2, 1], dep: [0.2, 0.35], ac: 0.15 },
  curtain: { form: 'flat', pat: 'mullion', bay: [1.5, 1.5, 3], win: [[0.97, 0.92], [0.97, 0.86]], sill: 0.04, split: [1, 2], dep: [0.2, 0.35], ac: 0 },
  lattice: { form: 'strip', pat: 'grid', bay: [3, 3.6, 4.5], win: [[0.8, 0.7], [0.84, 0.74], [0.76, 0.66]], sill: 0.16, split: [2, 1], dep: [0.25, 0.5], ac: 0.04 },
  strips: { form: 'strip', pat: 'vertical', bay: [2.2, 2.6, 3], win: [[0.6, 0.94], [0.66, 0.94], [0.55, 0.94]], sill: 0.03, split: [1, 2], dep: [0.25, 0.45], ac: 0 },
  panels: { form: 'strip', pat: 'punched', bay: [3], win: [[0.3, 0.7]], sill: 0.15, split: [1, 1], dep: [0.1, 0.2], ac: 0 },
  shutters: { form: 'strip', pat: 'punched', bay: [2.8, 3.2], win: [[0.42, 0.62]], sill: 0.22, split: [1, 2], dep: [0.2, 0.25], ac: 0.06 },
  arches: { form: 'strip', pat: 'arched', bay: [3.6, 4.5], win: [[0.7, 0.7]], sill: 0.18, split: [2, 1], dep: [0.3, 0.4], ac: 0 },
};

/** Recognisable complexes whose colours and rhythm are well known. */
interface Known { scheme: Scheme; topper: Topper; pal: [Hex, Hex, Hex, Hex]; parts?: Record<string, Partial<Params> & { scheme?: Scheme }> }
const KNOWN: Record<string, Known> = {
  // People's Park Complex: yellow slab over a green podium.
  w44414589: { scheme: 'bands', topper: 'plant', pal: ['#d2c29a', '#dcd0b0', '#a8987a', '#4a463c'],
    parts: { w326926558: { wall: '#d2c29a', trim: '#dcd0b0', bay: 3, win: [0.97, 0.46], sill: 0.3 }, w699177556: { wall: '#a0ae96', trim: '#c4cabc', accent: '#70866c', scheme: 'bays' } } },
  // Chinatown Complex: pale blue and white housing over a colourful market podium.
  w47298646: { scheme: 'gallery', topper: 'flat', pal: ['#b4c8dc', '#e6e8e6', '#64788e', '#44505c'],
    parts: { 'w47298646.base': { wall: '#d0c4a6', trim: '#dcd6c4', accent: '#9a6458', scheme: 'checker' }, r11876104: { wall: '#8e9eb2', trim: '#d8d2bc', accent: '#b4a070', scheme: 'checker' } } },
  // MAS Building: rose granite with vertical strips.
  w43755573: { scheme: 'blades', topper: 'plant', pal: ['#a0847c', '#b49a92', '#5e4a48', '#4a3c3c'] },
  // Singapore Conference Hall: cream block with a finned screen.
  w47345022: { scheme: 'blades', topper: 'hat', pal: ['#d6ccb4', '#e2dccb', '#7a6a55', '#44494a'] },
  // InterContinental: pale classical podium and tower.
  r21057404: { scheme: 'punched', topper: 'cornice', pal: ['#d8ccb4', '#e4dccb', '#8a7458', '#46504e'] },
};

const seedOf = (s: SrcBuilding) => hashStr(s.site || s.id) ^ 0x2c9e11;
/** Consecutive map ids usually belong to neighbours, so stepping through them spreads choices along a street. */
function spread(s: SrcBuilding, salt: number) {
  const m = /(\d+)$/.exec(s.site ? '' : s.id);
  const n = m ? Number(m[1].slice(-6)) : hashStr(s.site || s.id);
  return (n * 0.6180339887 + (hashStr(String(salt)) % 997) / 997) % 1;
}
const pickAt = <T>(l: T[], u: number) => l[Math.floor(u * l.length) % l.length];
function weighted<T>(w: [T, number][], u: number): T {
  let q = u * w.reduce((a, x) => a + x[1], 0);
  for (const [k, v] of w) if ((q -= v) <= 0) return k;
  return w[w.length - 1][0];
}
const LOOK_KEYS: (keyof Params)[] = ['pattern', 'wall', 'trim', 'win', 'bay', 'sill', 'fins', 'ledge', 'mat', 'glass', 'roofline', 'recess'];

/** True when a fitter shaped this building, so the classic generator keeps drawing it. */
export function shaped(o: Override): boolean {
  if (LOOK_KEYS.some((k) => o[k] !== undefined)) return true;
  if (o.parts && Object.keys(o.parts).length) return true;
  return !!o.x && ['form', 'relief', 'core', 'crown', 'deckBand', 'slots', 'segments', 'ends', 'accentCrown'].some((k) => o.x![k] !== undefined);
}

const linLum = (c: Hex) => { const [r, g, b] = rgbOf(c); return 0.3 * LUT[r] + 0.5 * LUT[g] + 0.2 * LUT[b]; };
/** Glass tint and `reflect` that give about the wanted head-on reflectance, keeping the hue. */
export function glazing(c: Hex, f0: number, curtain: boolean): { glass: Hex; reflect: number } {
  const k = curtain ? 1 : 0.62, want = clamp((f0 / k - 0.04) / 2 + 0.03, 0.05, 0.3);
  const t = hexToRgb(c);
  let s = 1, out = c;
  for (let i = 0; i < 4; i++) { out = rgbToHex(clamp(t[0] * s, 8, 240), clamp(t[1] * s, 8, 240), clamp(t[2] * s, 8, 240)); s *= Math.pow(want / Math.max(0.005, linLum(out)), 1 / 2.3); }
  const q = f0 / (clamp(0.04 + (linLum(out) - 0.03) * 2, 0.035, 0.6) * k);
  return { glass: out, reflect: +clamp(q <= 1 ? q : 1 + (q - 1) * 2, 0.4, 2.4).toFixed(2) };
}

/** Whether the shader treats this dress as a curtain wall. */
export const isCurtain = (d: Dress) => d.scheme === 'curtain' || (d.scheme === 'lattice' && !!d.span);

/** Fill in a dress from its scheme's recipe. */
function complete(d: Dress, r: Rng): Required<Pick<Dress, 'trim' | 'accent' | 'frame' | 'f0' | 'mat' | 'pat' | 'bay' | 'win' | 'sill' | 'split' | 'dep' | 'ac' | 'v'>> & Dress {
  const R = RECIPES[d.scheme], bay = d.bay ?? r.pick(R.bay);
  const split = d.split ?? (d.scheme === 'curtain' && bay > 2 ? [2, 2] as [number, number] : R.split);
  return {
    ...d, trim: d.trim ?? shadeHex(d.wall, 1.04), accent: d.accent ?? shadeHex(d.wall, 0.7), frame: d.frame ?? '#7a7e82',
    f0: d.f0 ?? (d.scheme === 'curtain' ? 0.28 : 0.17), mat: d.mat ?? 'plaster', pat: d.pat ?? R.pat, bay, win: d.win ?? r.pick(R.win),
    sill: d.sill ?? R.sill, split, dep: d.dep ?? +r.range(R.dep[0], R.dep[1]).toFixed(2), ac: d.ac ?? R.ac, v: d.v ?? r.next(),
  };
}
export type Full = ReturnType<typeof complete>;

function generic(s: SrcBuilding, h: number, o: Override, st: Style, asked: Scheme | null): Dress & { topper: Topper } {
  const r = new Rng(seedOf(s)), zone = zoneOf(s), use = useOf(s, h), known = KNOWN[s.id];
  let mix = MIX[zone];
  if (o.style && BY_STYLE[st]) mix = BY_STYLE[st]!.map((k) => [k, 1]);
  else if (use === 'hotel') mix = [['lattice', 3], ['punched', 2.5], ['gallery', 2], ['curtain', 1.5], ['strips', 1], ['eggcrate', 1]];
  else if (st === 'institutional') mix = BY_STYLE.institutional!.map((k) => [k, 1]);
  if (h < 13) mix = mix.filter(([k]) => k !== 'blades' && k !== 'eggcrate' && k !== 'strips').concat([['punched', 1.5]]);
  if (h > 30) mix = mix.filter(([k]) => k !== 'shutters' && k !== 'gallery' || use === 'hotel');
  if (!mix.length) mix = [['punched', 1]];
  const scheme = asked ?? known?.scheme ?? weighted(mix, spread(s, 3));
  const glazed = scheme === 'curtain';
  const wall = known ? known.pal[0] : jitterHex(pickAt(WALLS[zone], spread(s, 7)), r, 3);
  const trim = known ? known.pal[1] : shadeHex(wall, 1.03);
  const accent = known ? known.pal[2] : scheme === 'shutters' ? r.pick(['#8e5a58', '#5e7466', '#72604f', '#66727e']) : r.pick(ACCENTS);
  const glass = known ? known.pal[3] : glazed ? pickAt(GLASS, spread(s, 13)) : r.pick(PANE);
  const clad = zone === 'cbd' || zone === 'bay' || h > 35;
  const mat: WallMat = glazed ? 'metal' : clad && r.chance(0.6) ? (r.chance(0.3) ? 'granite' : 'metal') : 'plaster';
  const u = r.next();
  const d: Dress & { topper: Topper } = {
    scheme, wall, trim, accent, glass, mat, scan: mat === 'metal' && !glazed ? 'paint' : undefined,
    frame: glazed ? r.pick(['#9aa0a4', '#6a7076', '#b4b8ba']) : r.pick(['#5a5e62', '#8a8e90', '#a8acae', '#4a4e52']),
    f0: glazed ? +r.range(0.24, 0.34).toFixed(2) : +r.range(0.18, 0.25).toFixed(2),
    topper: known?.topper ?? (h > 40 && r.chance(0.3) ? 'plant' : h > 14 && h < 30 && r.chance(0.12) ? 'attic' : 'flat'),
  };
  if (h >= 45) d.ac = RECIPES[scheme].ac * 0.4;
  if (glazed) {
    if (u < 0.3) Object.assign(d, { margin: 1, every: r.pick([9, 12]), pier: 1.2 });
    else if (u < 0.45) Object.assign(d, { margin: 1.5, head: 1 });
    else if (u < 0.6) Object.assign(d, { bandEvery: r.pick([4, 6]), bandH: 1.2 });
    else if (u < 0.75) Object.assign(d, { span: shadeHex(wall, 0.95), win: [0.97, 0.7], fx: { freeSpandrel: true } });
  } else if (scheme === 'lattice') {
    d.margin = r.pick([0.5, 0.8, 1.2]);
    if (u < 0.25) Object.assign(d, { bay: 1.6, win: [0.86, 0.88], sill: 0.06, split: [1, 2], every: 12, pier: 1.4, dep: 0.15, ac: 0 });
    else if (u < 0.55) Object.assign(d, { every: 12, pier: 1.2 });
  } else if (scheme === 'strips') d.margin = r.pick([0.6, 1, 1.5]);
  return d;
}

const paramsOf = (d: Full): Partial<Params> => ({
  pattern: d.pat, bay: d.bay, win: [d.win[0], d.win[1]], sill: Math.min(d.sill, 1 - d.win[1]), split: d.split, group: 1,
  recess: d.scheme === 'curtain' ? 0.05 : 0.15, mat: d.scheme === 'curtain' ? 'glass' : d.mat, wall: d.wall, trim: d.trim, accent: d.accent, glass: d.glass, frame: d.frame,
});

/** Lay an individual scheme, crown and palette over the classic defaults. */
export function applyCharacter(s: SrcBuilding, h: number, o: Override, p: Partial<Params>): Partial<Params> {
  const x = { ...p.x };
  const asked = (SCHEMES as readonly XValue[]).includes(o.x?.scheme as XValue) ? (o.x!.scheme as Scheme) : null;
  if (!asked && (heroOf(s.id) || shaped(o) || o.x?.scheme === 'none')) return p;
  const st = styleOf(p.style ?? 'ribbon'), use = useOf(s, h), sv = asked ? undefined : surveyOf(s.id);
  if (!asked && !sv && (st === 'carpark' || use === 'fire' || use === 'utility' || use === 'works' || s.typology === 'worship' || s.typology === 'utility' || s.typology === 'industrial' || /linkway|station|pit building|museum/i.test(s.name ?? '') || h < 9 || s.area < 70)) return p;
  const r = new Rng(seedOf(s) ^ 0x51);
  const src = sv ?? generic(s, h, o, st, asked), d = complete(src, r);
  const topper = src.topper ?? 'flat';
  Object.assign(p, paramsOf(d), { wear: +r.range(0.2, 0.32).toFixed(2) });
  if (s.color && !KNOWN[s.id] && !sv) p.trim = mixHex(p.wall!, '#e0e0de', 0.4);
  if (d.scheme === 'curtain' && !sv && p.interior === 'office' && h > 20) p.base = 'lobby';
  if (sv) {
    Object.assign(p, sv.p ?? {});
    if (sv.roof) p.roof = sv.roof;
    if (sv.cap) { p.accent = sv.cap; x.accentCrown = true; }
  }
  Object.assign(x, { scheme: d.scheme, topper, form: RECIPES[d.scheme].form, relief: d.dep, core: 0.1,
    crown: sv?.crown ?? (topper === 'attic' ? 4 : !sv && h > 35 ? 2.5 : 0), ac: d.ac, ends: !sv && (d.scheme === 'gallery' || d.scheme === 'bands') && r.chance(0.4) });
  if (sv?.canopy !== undefined) x.canopy = sv.canopy;
  if (sv) x.rear = false;
  p.x = x;
  return p;
}

/** The survey entry in force for a resolved building. */
export function surveyed(b: Building): Survey | undefined {
  const sv = surveyOf(b.id);
  if (!sv && b.override?.x?.calibDress) { const cd = CALIB_DRESS[b.id]; return cd && b.p.x.scheme === cd.scheme ? cd : undefined; }
  return sv && b.p.x.scheme === sv.scheme && b.override?.x?.scheme === undefined ? sv : undefined;
}

/** Per-part dress and the survey colours that OSM tints would otherwise replace. */
export function adjustSurvey(part: Part, src: SrcBuilding, o: Override) {
  const sv = surveyOf(src.id);
  if (!sv || part.p.x.scheme !== sv.scheme || o.x?.scheme !== undefined || o.parts?.[part.id]) return;
  const d = complete({ ...sv, ...sv.parts?.[part.id] }, new Rng(seedOf(src) ^ 0x51));
  const q = paramsOf(d) as Record<string, unknown>, p = part.p as unknown as Record<string, unknown>;
  for (const k in q) if ((o as Record<string, unknown>)[k] === undefined) p[k] = q[k];
  if (sv.cap && o.accent === undefined) part.p.accent = sv.cap;
  if (sv.p?.gf && o.gf === undefined) part.p.gf = sv.p.gf;
  if (sv.p?.floor && o.floor === undefined) part.p.floor = sv.p.floor;
  if (sv.roof && o.roof === undefined) part.p.roof = sv.roof;
  part.p.x.scheme = d.scheme; part.p.x.form = RECIPES[d.scheme].form; part.p.x.relief = d.dep; part.p.x.ac = d.ac;
  if (sv.special) part.p.x.wallDress = 0;
}

/** Dress of one part, honouring any fitted fields already in `p`. */
export function dressOf(b: Building, partId: string, p: Params): Full {
  const scheme = schemeOf(p)!, sv = surveyed(b), o = b.override ?? {};
  const r = new Rng(seedOf(b.src) ^ 0x51);
  let base: Dress;
  if (sv) base = { ...sv, ...sv.parts?.[partId] };
  else {
    const asked = (SCHEMES as readonly XValue[]).includes(o.x?.scheme as XValue) ? (o.x!.scheme as Scheme) : null;
    base = generic(b.src, b.h, o, styleOf(p.style), asked);
    if (base.scheme !== scheme) base = { scheme, wall: p.wall, glass: p.glass };
  }
  const d = complete(base, r);
  const num = (v: XValue, f: number) => (typeof v === 'number' ? v : f);
  return { ...d, scheme, wall: p.wall, trim: p.trim, accent: sv?.cap ? d.accent : p.accent, glass: p.glass, frame: p.frame, mat: p.mat === 'glass' ? (d.mat === 'glass' ? 'metal' : d.mat) : p.mat,
    pat: p.pattern, bay: p.bay, win: p.win, sill: p.sill, split: p.split, dep: clamp(num(p.x.relief, d.dep), 0, 1.6), ac: clamp(num(p.x.ac, d.ac), 0, 1) };
}

/** Alternate dress for one wall of a surveyed building. */
export function faceOf(b: Building, d: Full, o: Partial<Dress>): Full {
  const keep: Partial<Dress> = o.scheme && o.scheme !== d.scheme ? { wall: d.wall, glass: d.glass } : d;
  return complete({ ...keep, ...o } as Dress, new Rng(seedOf(b.src) ^ 0x51));
}

/** Per-part colours of known complexes, and most of the pale palette that the shared skyline toning removes. */
export function retone(s: SrcBuilding, partId: string, p: Params, o: Override | undefined): Params {
  if (!schemeOf(p) || o?.wall || o?.glass || surveyOf(s.id)) return p;
  const k = KNOWN[s.id];
  if (k) {
    const { scheme, ...rest } = k.parts?.[partId] ?? {};
    const q: Params = { ...p, wall: k.pal[0], trim: k.pal[1], ...rest };
    if (scheme) { const R = RECIPES[scheme]; Object.assign(q, { pattern: R.pat, bay: R.bay[1] ?? R.bay[0], win: R.win[0], sill: R.sill, split: R.split, x: { ...p.x, scheme, form: R.form, relief: R.dep[0] } }); }
    return q;
  }
  if (s.color || s.parts.some((q) => q.id === partId && q.color)) return p;
  const wall = jitterHex(pickAt(WALLS[zoneOf(s)], spread(s, 7)), new Rng(seedOf(s)), 3);
  if (wall === p.wall) return p;
  return { ...p, wall: mixHex(p.wall, wall, 0.8), trim: mixHex(p.trim, shadeHex(wall, 1.03), 0.8), ...(p.mat === 'glass' ? { glass: mixHex(p.glass, pickAt(GLASS, spread(s, 13)), 0.6) } : {}) };
}

/**
 * A faint cool spill from street lighting over the lower storeys. The shader's own street bounce is
 * amber, and photographed walls at night read closer to neutral.
 */
export function streetLight(p: Params, o: Override | undefined): Partial<FacadeSpec> {
  if (p.glowMode !== 'none' || o?.glowMode !== undefined || o?.glow !== undefined) return {};
  return { glowMode: 'wash', glow: '#10284c', glowK: 1.1 };
}

export const finishOf = (d: Full): Scan | undefined => d.scan ?? (d.mat === 'stone' ? 'limestone' : undefined);

export const charRng = (seed: number, salt: number) => new Rng((seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0);

/** Shader settings that carry a dress at every distance. */
export function dressSpec(d: Full, interior: string): Partial<FacadeSpec> {
  const curtain = isCurtain(d), glazed = d.scheme === 'curtain';
  const mat = curtain ? 'metal' : d.mat === 'metal' || d.mat === 'glass' ? 'plaster' : d.mat;
  const wall = d.span ?? (glazed ? shadeHex(d.glass, 0.8) : d.wall);
  return {
    pattern: d.pat, mat, bay: d.bay, win: d.win, sill: Math.min(d.sill, 1 - d.win[1]), split: d.split, group: 1,
    wall, trim: glazed && !d.fx?.frit ? d.frame : d.trim, frame: d.frame, ...glazing(d.glass, d.f0, curtain),
    recess: glazed ? 0.05 : 0.1, relief: curtain ? 1 : 0.6, grime: curtain ? 0.5 : 0.8, wear: curtain ? 0.1 : 0.25,
    wobble: curtain ? 0.35 : 0.25, panelVar: curtain ? 0.3 : 0.2, blinds: curtain ? 0.25 : 0.55, structure: 0,
    scan: glazed ? undefined : finishOf(d), ...(glazed ? { glassSpandrel: !d.span, capDepth: 0.1 } : {}),
    rooms: interior === 'office' ? (d.v < 0.5 ? 'office-open' : 'office') : interior === 'hotel' ? 'hotel' : undefined,
    ...d.fx,
  };
}
