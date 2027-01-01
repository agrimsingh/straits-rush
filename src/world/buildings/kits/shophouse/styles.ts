import { Rng, clamp, hashStr, jitterHex, mixHex, shadeHex } from '../../core/geom';
import type { Hex, Knob, Override, Params, Pattern, SrcBuilding } from '../../core/types';
import { houseOf, rowOf } from './survey';
import type { House, Row } from './survey';

export const STYLES = ['late', 'early', 'transitional', 'transitional2', 'deco', 'modern', 'riverside', 'godown'] as const;
export type Style = (typeof STYLES)[number];
export const CROWNS = ['eave', 'parapet', 'balustrade', 'pediment', 'stepped', 'gable'] as const;
export type Crown = (typeof CROWNS)[number];

export const KNOBS: Record<string, Knob> = {
  unit: { min: 3.5, max: 12, default: 5.2, doc: 'target width of each unit in a merged terrace (m)' },
  ornament: { min: 0, max: 1, default: 0.6, doc: 'amount of plaster relief, tiles and mouldings' },
  open: { min: 0, max: 1, default: 0.45, doc: 'share of timber shutters swung open' },
  awning: { min: 0, max: 1, default: 0.2, doc: 'chance of a canopy over the five-foot way mouth (tiled on older styles, canvas later)' },
  crown: { values: ['auto', ...CROWNS], default: 'auto', doc: 'treatment where the front meets the roof' },
  well: { values: ['auto', 'open', 'glazed', 'none'], default: 'auto', doc: 'air well behind the front block' },
  rear: { values: ['auto', 'low', 'terrace', 'full'], default: 'auto', doc: 'rear block: lower pitched, one-storey deck extension, or full height' },
  unity: { min: 0, max: 1, default: 0.3, doc: 'how strongly neighbouring units share style and paint' },
  backlane: { min: 0, max: 1, default: 0.7, doc: 'density of AC units, pipes and ducts at the rear' },
};

interface StyleDef {
  group: number; win: [number, number]; sill: number; pattern: Pattern; split: [number, number];
  ornament: number; open: number; awning: number; crowns: [Crown, number][]; flat: number;
}
export const DEF: Record<Style, StyleDef> = {
  early: { group: 2, win: [0.86, 0.46], sill: 0.27, pattern: 'shutter', split: [2, 2], ornament: 0.1, open: 0.4, awning: 0.2, crowns: [['eave', 1]], flat: 0 },
  transitional: { group: 2, win: [0.88, 0.66], sill: 0.15, pattern: 'shutter', split: [2, 3], ornament: 0.5, open: 0.4, awning: 0.3, crowns: [['eave', 8], ['parapet', 1], ['pediment', 1]], flat: 0 },
  late: { group: 3, win: [0.88, 0.68], sill: 0.15, pattern: 'shutter', split: [2, 3], ornament: 0.9, open: 0.4, awning: 0.35, crowns: [['eave', 8], ['balustrade', 2], ['pediment', 2], ['parapet', 1]], flat: 0 },
  transitional2: { group: 3, win: [0.86, 0.62], sill: 0.18, pattern: 'punched', split: [2, 3], ornament: 0.4, open: 0.3, awning: 0.2, crowns: [['eave', 4], ['parapet', 3], ['pediment', 1], ['stepped', 1]], flat: 0.05 },
  deco: { group: 3, win: [0.84, 0.6], sill: 0.2, pattern: 'punched', split: [2, 3], ornament: 0.5, open: 0, awning: 0.15, crowns: [['stepped', 5], ['parapet', 2], ['pediment', 1]], flat: 0.4 },
  modern: { group: 1, win: [0.86, 0.6], sill: 0.24, pattern: 'punched', split: [4, 2], ornament: 0.2, open: 0, awning: 0.1, crowns: [['parapet', 1]], flat: 1 },
  riverside: { group: 2, win: [0.95, 0.64], sill: 0.16, pattern: 'punched', split: [3, 3], ornament: 0.4, open: 0.5, awning: 1, crowns: [['eave', 4], ['parapet', 3], ['pediment', 3], ['stepped', 2], ['balustrade', 1]], flat: 0.12 },
  godown: { group: 2, win: [0.8, 0.6], sill: 0.2, pattern: 'shutter', split: [2, 2], ornament: 0.3, open: 0.4, awning: 0.3, crowns: [['gable', 3], ['eave', 2]], flat: 0 },
};

// wall trim shutters accent
type Scheme = [Hex, Hex, Hex, Hex];
const S = (rows: string): Scheme[] => rows.trim().split(/\s+/).map((r) => r.split('/').map((c) => '#' + c) as Scheme);
const PALETTES: Record<string, Scheme[]> = {
  chinatown: S(`c99a3c/dccfae/9a3428/2f6a5c 6fa9a6/dcd8cc/2f6b68/c8a45a c8873c/a04430/d8d2c2/7a3a2c d6d0c0/e0dccf/6a3a2c/b9a283
    c98f84/e0d6c8/4b666a/b0603e a8584a/dcd0bc/5a3230/cda85a 5f8fb0/dcd8cc/2f5a8a/c8a060 d0c08a/e0dccf/3f6a4c/a8553a
    dcd8cc/e2ded4/3a6aa8/3a6aa8 8aa58a/dcd8cc/7a4a3a/c8a060`),
  pasoh: S(`d8d4ca/e2ded4/d4d0c6/8a8478 7fb2ae/e0dcd0/d8d4ca/3f7a78 a8503e/e0dcd0/d8d4ca/7a3a2c d6d2c8/e2ded4/4a5a64/9a5a48
    c9b48c/e0dccf/5a4030/a57a52 9fb4c0/e0dcd2/d8d4ca/4a6680 d2cbbd/8e4a3e/6a3a30/c8a060 b8c4a8/e0dcd0/4a6a50/b08a50`),
  telok: S(`d8d4ca/e2ded4/d6d2c8/a8a090 d4cfc2/e0dccf/5a4030/a89878 d0c4a4/e0dccf/3f5446/a57a52 9a4a38/e0dcd2/d8d4ca/6b3325
    d6d3cc/e2dfd8/46403c/a49c90 cfc6b4/e0dccf/3e5a5e/8f7a62 dcd8ce/e2ded4/d8d4ca/b0a890 c8c8bc/e0dccf/cfcbc0/8a8a74`),
  pagar: S(`a8bcc4/e2e0da/d8d6d0/4a6680 d8d6d0/e2e0da/56606a/a3604a d2c6b0/e2ded4/6a4a38/a35a48 d6d4cc/e2e0da/d4d2ca/8a6a5a
    d4cfc4/8e5a4e/d6d2c8/8e5a4e c4ccd0/e2e0da/3f4f66/c2a46a dcdad4/e4e2dc/d6d4cc/9a948a b4c0b0/e0dcd2/465a4e/9a8562`),
  blair: S(`a9c4c0/e2ded4/e0dcd2/c08a70 d6b8a8/e2ded4/6a8a84/7a9a90 d8cc9c/e2ded4/5a7a68/b07050 b4c4d4/e2ded4/e0dcd2/c8a060
    c4cca8/e2ded4/8a5a48/a8b080 d8d2c4/e4e0d6/4a6a7a/c09070`),
  // Boat Quay: mostly pale walls with darker joinery
  quay: S(`e4e2dc/e4e2dc/4a3a30/b0aaa0 e2dccb/e6e2d8/5a4030/a89878 e4e2dc/dcdad4/3a3c40/8a3a34 dcdad4/e4e2dc/6a4a38/a8a49c
    e4dcc0/e4dcc0/4a5a50/c0b090 d8d6d0/e2e0da/3a3c40/6a6a68 dcd6c4/e2ded4/7a3a30/7a3a30 d6d3cc/c4c0b8/4c5058/8e3a3a
    d8ccb0/e2ded4/5a6a4a/a8703a e0d4c8/e4e0da/4a4448/b89a80 cfd6d4/e2e0da/3e5244/8aa0a0 d8c890/e0dccf/3f5a48/8a5a3a
    6a9a9a/e0dccf/d4d2ca/8a4434 c8a0a8/e0dcd2/5e4642/a8843e b86a50/e0d8c8/d8d2c4/6a3a2c a8b8a0/e0dccf/3e5244/b89a5a cfae6c/e0dccf/3f5a48/8a5a3a 9aaec0/e0dcd2/d8d4ca/4a5a70`),
  clarke: S(`d4c68c/e0dccf/7a5a48/b06a78 c4a08c/e0dccf/5a8482/94606a 8fa9b8/e0dccf/4f6a84/c9a85a c7b0a8/e0dccf/6f6a80/a8705a a8b89a/e0dccf/5f7258/c09060`),
  glam: S(`cda040/e0d8c0/356a68/a04a3a 6fa49a/e0dccf/c9a040/b55a48 c27c84/e0d8cc/3e5e7a/d0b060 86a6c0/e0dccf/d8d4c8/c98a4a
    a4b870/e0dccf/4a6a50/b0603a d4c8ac/5f8a80/5f8a80/c06040 d8d2c0/e2ded2/7a4a30/c8a040`),
  beach: S(`d4ccb8/e0dccf/4e6450/a8845a c8b48a/e0dccf/6a4a3a/9a6a50 d6d4cc/e2e0da/48566a/a85a48 b8c4b8/e0dccf/3e5e5c/c0a070 c9a88e/e0dccf/5a4a40/6a8a80`),
  // measured from street photographs: mostly white and cream, with a few strong colours
  bridge: S(`e4e2dc/e4e2dc/d8d8d4/b0aca4 e2e0da/4aa8ac/dcdede/4aa8ac e0d8c4/e0d8c4/8a3a34/b04a4a d8a060/a84a48/d4d8d8/a84a48
    e4e2dc/2f6a3a/3a4440/2f6a3a dcc49a/dcc49a/a83a40/a83a40 a8a8aa/7a7a7c/7a3a3c/7a3a3c e4e2dc/9a8a68/8a8478/9a8a68
    3a9ac8/3a9ac8/3a8ab8/d8e4e8 e2b4c0/e2b4c0/8a4a5a/d0a0ac`),
  circular: S(`e4e2dc/e4e2dc/3a3430/c8c8c4 e6dcc4/e6dcc4/1f6a74/1f6a74 e4e2dc/e4e2dc/8a8a8c/c8c8c4 c8cccc/c8cccc/5a7a7a/8a9a9a
    e6dcc4/e6dcc4/d8d8d4/d0c4a8 e4e2dc/2a5a60/1f5a5c/2a5a60 d8c8a0/e0d8c4/5a4030/a88a60 e4e2dc/e4e2dc/7a3a30/7a3a30`),
  canal: S(`e4e2dc/e4e2dc/3a3a3c/d0d0cc e6d0c8/e8e4e0/e0e0dc/d0b0a8 dcdcdc/dcdcdc/3a3a3c/c0c0c0 dcc890/dcc890/5a4030/c0a878
    e4e2dc/c4d8bc/5a4a40/c4d8bc b85a68/b85a68/5a3a3a/a04a58 d8c8a0/3a3a3a/3a3a3a/3a3a3a`),
  ayer: S(`e6e4de/e8e6e0/3e7a78/3e7a78 e6e4de/e8e6e0/dcdad4/b8b4ac e6e4de/e8e6e0/8a4a50/8a4a50 e6e4de/e8e6e0/5a8ab8/5a8ab8
    e6dcc4/e8e2d4/a83a34/a83a34 e6e4de/e8e6e0/8a5a3a/b8a890`),
  generic: S(`d2c8b0/e0dccf/4e6450/a8845a b8c8c0/e0dccf/3e5e5c/c0a070 cfae94/e0dccf/6a4a3a/9a6a50 d6d4cc/e0ded8/48566a/a85a48 ccc09a/e0dccf/5a4a40/6a8a80 d8d6d0/e2e0da/d4d2ca/9a948a`),
};
const ZONE_MIX: Record<string, [Style, number][]> = {
  chinatown: [['late', 42], ['transitional', 16], ['transitional2', 24], ['deco', 10], ['early', 3], ['modern', 5]],
  pasoh: [['late', 46], ['transitional', 16], ['transitional2', 22], ['deco', 12], ['early', 2], ['modern', 2]],
  telok: [['late', 40], ['transitional', 26], ['transitional2', 16], ['early', 8], ['deco', 8], ['modern', 2]],
  pagar: [['late', 38], ['transitional', 18], ['transitional2', 26], ['deco', 12], ['early', 3], ['modern', 3]],
  blair: [['late', 70], ['transitional', 12], ['transitional2', 12], ['deco', 6]],
  quay: [['late', 28], ['transitional', 14], ['transitional2', 22], ['deco', 14], ['modern', 12], ['riverside', 10]],
  clarke: [['godown', 1]],
  glam: [['late', 40], ['transitional', 30], ['early', 15], ['transitional2', 15]],
  beach: [['late', 30], ['transitional', 10], ['transitional2', 30], ['deco', 20], ['modern', 10]],
  bridge: [['late', 40], ['transitional', 12], ['transitional2', 28], ['deco', 14], ['modern', 6]],
  circular: [['transitional2', 40], ['transitional', 20], ['late', 15], ['modern', 15], ['deco', 10]],
  canal: [['transitional2', 45], ['modern', 25], ['transitional', 15], ['late', 10], ['deco', 5]],
  ayer: [['late', 50], ['transitional', 40], ['transitional2', 10]],
  generic: [['late', 35], ['transitional', 10], ['transitional2', 25], ['deco', 15], ['modern', 10], ['early', 5]],
};
/** District character: eave bias, canopy bias, share of solid ground fronts, wear, night wash share. */
interface Char { eave: number; awn: number; solid: number; wear: number; wash: number; unity: number }
const CHARS: Record<string, Char> = {
  chinatown: { eave: 1.2, awn: 1.6, solid: 0.08, wear: 0.4, wash: 0.25, unity: 0.1 },
  pasoh: { eave: 1.3, awn: 1.2, solid: 0.35, wear: 0.3, wash: 0.4, unity: 0.1 },
  telok: { eave: 1.8, awn: 1.6, solid: 0.55, wear: 0.38, wash: 0.3, unity: 0.3 },
  pagar: { eave: 1.8, awn: 0.8, solid: 0.2, wear: 0.35, wash: 0.3, unity: 0.12 },
  blair: { eave: 1.2, awn: 1.3, solid: 1, wear: 0.25, wash: 0.05, unity: 0.4 },
  quay: { eave: 1, awn: 1.3, solid: 0.05, wear: 0.2, wash: 0.35, unity: 0 },
  clarke: { eave: 1, awn: 1, solid: 0, wear: 0.3, wash: 1, unity: 1 },
  glam: { eave: 1.6, awn: 1.5, solid: 0.1, wear: 0.5, wash: 0.2, unity: 0.12 },
  beach: { eave: 0.9, awn: 1, solid: 0.15, wear: 0.45, wash: 0.15, unity: 0.4 },
  bridge: { eave: 0.5, awn: 1, solid: 0, wear: 0.3, wash: 0.2, unity: 0.1 },
  circular: { eave: 0.8, awn: 1, solid: 0, wear: 0.3, wash: 0.3, unity: 0.1 },
  canal: { eave: 0.5, awn: 1, solid: 0, wear: 0.3, wash: 0.1, unity: 0.1 },
  ayer: { eave: 3, awn: 1, solid: 0, wear: 0.25, wash: 0.3, unity: 0.4 },
  generic: { eave: 1.2, awn: 1, solid: 0.25, wear: 0.4, wash: 0.1, unity: 0.35 },
};
export const charOf = (zone: string) => CHARS[zone] ?? CHARS.generic;

// URA's reference examples for each period style
const KNOWN: Record<string, Style> = { 'Erskine Road 9': 'early', 'Telok Ayer Street 120': 'transitional', 'Bukit Pasoh Road 21': 'late', 'Stanley Street 10': 'transitional2', 'Bukit Pasoh Road 30': 'deco', 'New Bridge Road 285': 'modern' };
const ROOFS = ['#a05e44', '#965640', '#a86a4e', '#8c5442', '#9a6450', '#7e5446', '#b0745a', '#86604e', '#a45a3c', '#7a5a50'];

const QUAY_ROOFS = ['#d8703a', '#cc6634', '#dc7c44', '#c46234', '#d47448'];

export const knob = (p: Params, k: string) => { const v = Number(p.x?.[k]); return Number.isFinite(v) ? v : (KNOBS[k].default as number); };
export const isStyle = (s: string | undefined): s is Style => (STYLES as readonly string[]).includes(s ?? '');

export function weighted<T>(r: Rng, l: [T, number][]): T {
  let t = r.next() * l.reduce((a, q) => a + q[1], 0);
  for (const [v, w] of l) if ((t -= w) < 0) return v;
  return l[0][0];
}

export const streetOf = (s: SrcBuilding) => s.street ?? s.parts[0]?.edges.find((e) => e.street && e.abut < 2)?.street ?? '';

export function zoneOf(s: SrcBuilding): string {
  const [x, z] = s.c, st = s.street ?? '', ca = s.conservation ?? '';
  const row = rowOf(s);
  if (row) return row;
  if (ca) {
    if (/Telok Ayer/.test(ca)) return 'telok';
    if (/China Square/.test(ca)) return 'telok';
    if (/Kreta Ayer/.test(ca)) return 'chinatown';
    if (/Bukit Pasoh/.test(ca)) return 'pasoh';
    if (/Tanjong Pagar|Cantonment/.test(ca)) return 'pagar';
    if (/Blair/.test(ca)) return 'blair';
    if (/Kampong Glam/.test(ca)) return 'glam';
    if (/Clarke/.test(ca)) return 'clarke';
    if (/Boat Quay|Circular/.test(ca)) return 'quay';
    if (/Beach Road/.test(ca)) return 'beach';
    if (/Emerald/.test(ca)) return 'blair';
    return 'generic';
  }
  if (x > -960 && x < -680 && z > -930 && z < -720 && (s.area > 250 || /River Valley|Clarke/.test(st))) return 'clarke';
  if (/Telok Ayer|Amoy|Boon Tat|Club Street|Ann Siang|Gemmill|Cross Street$|Erskine|Stanley|McCallum/.test(st) && !/Upper/.test(st) && s.district !== 'cbd' || (x > -860 && x < -420 && z > 20 && z < 420)) return 'telok';
  if (s.district === 'river') return 'quay';
  if (s.district === 'chinatown') return x < -1150 || z > 280 ? 'pagar' : 'chinatown';
  if (s.district === 'tanjong-pagar' || s.district === 'outram') return 'pagar';
  if (s.district === 'bugis' && z < -1800 && x > 400) return 'glam';
  if (s.district === 'cbd') return 'telok';
  return 'generic';
}

export const isHome = (s: SrcBuilding) => /house|residential/.test((s.use ?? '') + s.type) || /Blair|Everton|Spottiswoode/.test(s.street ?? '') || /Blair Plain|Emerald/.test(s.conservation ?? '');
export const isNight = (s: SrcBuilding) => /Club Street|Ann Siang|Keong Saik|Circular|Duxton|Tanjong Pagar|Boat Quay|Haji|Mohamed Sultan|Neil Road/.test(streetOf(s));

/** Houses fronting the Boat Quay promenade. */
export const isQuay = (s: SrcBuilding) => s.street === 'Boat Quay' || (s.street !== 'North Boat Quay' && s.area < 400 && !!s.parts[0]?.edges.some((e) => e.street === 'Boat Quay' && e.abut < 2 && e.roadClass >= 3));

/** Lowest eave of a re-stacked Boat Quay house, and the area where a neighbour may be one. */
export const QUAY_EAVE = 6.2;
export const nearQuay = (s: SrcBuilding) => isQuay(s) || (s.c[0] > -470 && s.c[0] < -300 && s.c[1] > -660 && s.c[1] < -280);

/** Storey count and storey heights. Geo heights for shophouses mostly describe the eaves, so the roof may rise above. */
export function stack(s: SrcBuilding, h: number, style: Style, o: Override = {}) {
  const strict = o.h !== undefined;
  const flatRoof = o.roofline ? /flat|parapet|crown/.test(o.roofline) : false;
  let floors = o.floors ?? s.levels ?? 0;
  if (!floors && h < 5.5 && s.hSrc === 2 && !strict && s.district === 'bugis') { floors = 2; h = 7.2; }
  if (style === 'godown' && !o.floors) floors = h < 6 ? 1 : h > 17 ? 3 : 2;
  const free = !strict && !o.floors && !o.floor && !o.gf, seen = houseOf(s), row = rowOf(s);
  if (seen && free && (!isStyle(o.style) || o.style === seen.style)) return { floors: seen.floors, gf: seen.gf ?? 4.2, floor: seen.floor ?? 4, rh: flatRoof ? 0 : o.roofH ?? (isQuay(s) ? 3.2 : 2.4) };
  // Circular Road and North Canal Road share Boat Quay's uniform 15 m record but are mostly three storeys
  if ((row === 'circular' || row === 'canal') && free && style !== 'godown' && h >= 13 && h < 17) {
    const v = new Rng(hashStr(s.id) ^ 0x51ed);
    return { floors: v.chance(0.15) ? 4 : 3, gf: 4, floor: v.range(3.5, 3.9), rh: flatRoof ? 0 : o.roofH ?? v.range(2, 2.8) };
  }
  // Boat Quay is recorded as one uniform 15 m row; the real front mixes two and three storeys
  if (isQuay(s) && !strict && !o.floors && !o.floor && !o.gf && h >= 9 && h < 17) {
    const v = new Rng(hashStr(s.id) ^ 0x51ed), x = v.next();
    floors = x < 0.38 ? 2 : x < 0.93 ? 3 : 4;
    const gf = 4.2, floor = v.range(3.3, 4.3);
    return { floors, gf, floor, rh: flatRoof ? 0 : o.roofH ?? v.range(1.8, 3.2) };
  }
  if (!floors) floors = h < 5.5 ? 1 : h < 9 ? 2 : h < 13.5 ? 3 : h < 17 ? 4 : Math.round(h / 3.6);
  floors = clamp(Math.round(floors), 1, 12);
  let rh = flatRoof ? 0 : o.roofH ?? (style === 'godown' ? 3.6 : floors === 1 ? 1.8 : 2.6);
  // unless a fitter fixed the height, keep storeys in a believable range
  let eave = strict ? h - rh : clamp(h, floors * 3.6, floors * (style === 'godown' ? 5 : 4.3));
  if (!strict && style !== 'godown' && h > eave + rh) eave = Math.max(eave, h - rh);
  if (!strict && floors === 1) eave = clamp(h, 3.4, 5);
  if (floors === 1 && strict) { rh = Math.min(rh, h * 0.3); eave = h - rh; }
  const typical = floors === 1 ? eave : (eave + 0.3) / floors;
  let gf = o.gf ?? (o.floor && floors > 1 ? Math.max(3.2, eave - o.floor * (floors - 1)) : clamp(typical + 0.05, 3.3, style === 'godown' ? 5 : 4.6));
  if (floors === 1) gf = o.gf ?? clamp(eave, 3.2, 5.5);
  const floor = o.floor ?? (floors > 1 ? clamp((eave - gf) / (floors - 1), 2.8, 6) : 3.8);
  return { floors, gf, floor, rh };
}

export function look(style: Style, zone: string, r: Rng, floors: number) {
  const d = DEF[style], pal = PALETTES[zone] ?? PALETTES.generic, ch = charOf(zone);
  let [wall, trim, frame, accent] = r.pick(pal);
  const kept = zone === 'bridge' || zone === 'circular' || zone === 'canal' || zone === 'ayer';
  if (!kept && style === 'early') { wall = mixHex(wall, '#cfc6ae', 0.6); trim = mixHex(wall, '#8a7c66', 0.25); frame = mixHex(frame, '#5a4634', 0.6); }
  if (!kept && style === 'transitional2') { wall = mixHex(wall, '#c8c4ba', 0.3); accent = mixHex(accent, wall, 0.35); }
  if (!kept && style === 'deco') { wall = mixHex(wall, r.pick(['#d6d0c2', '#c9ccb8', '#cdbfa8']), 0.45); accent = mixHex(accent, '#7a3e34', 0.3); frame = r.chance(0.5) ? frame : '#4a4a48'; }
  if (!kept && style === 'modern') { wall = mixHex(wall, '#c4c2bc', 0.55); frame = r.pick(['#5a5e60', '#8a8c8a', '#4a5048']); }
  const crowns = d.crowns.map(([c, w]) => [c, c === 'eave' ? w * ch.eave : w] as [Crown, number]);
  const crown: Crown = floors >= 5 && d.crowns[0][0] === 'eave' && r.chance(0.4) ? 'parapet' : weighted(r, crowns);
  return { wall: jitterHex(wall, r, 4), trim, frame, accent, roof: jitterHex(r.pick(zone === 'quay' ? QUAY_ROOFS : ROOFS), r, 8), crown };
}

/** Per-house variation of window rhythm and ornament within a style. */
function vary(style: Style, r: Rng) {
  const d = DEF[style];
  let group = d.group, split = d.split, ornament = d.ornament;
  const win: [number, number] = [d.win[0], d.win[1]]; let sill = d.sill;
  if (style === 'godown' || style === 'modern') return { group, win, sill, split, ornament };
  const x = r.next();
  if (style === 'riverside') { group = x < 0.4 ? 2 : x < 0.85 ? 3 : 1; split = group === 3 ? [2, 3] : group === 1 ? [4, 3] : r.pick<[number, number]>([[2, 3], [3, 3], [2, 2]]); if (group === 1) win[0] = 0.7; }
  else if (style === 'late' && x < 0.25) group = 2;
  else if (style === 'transitional' && x < 0.3) group = 3;
  else if (style === 'transitional2' && x < 0.35) group = 2;
  win[1] = clamp(d.win[1] + r.range(-0.06, 0.05), 0.4, 0.74);
  sill = clamp(d.sill + r.range(-0.02, 0.05), 0.12, 0.3);
  if (style === 'late') ornament = r.chance(0.3) ? 0.55 : r.range(0.75, 1);
  return { group, win, sill, split, ornament };
}

const ROW_AWN: Record<Exclude<Row, 'quay'>, number> = { bridge: 0.5, circular: 0.85, canal: 0.15, ayer: 0.6 };

export function defaults(s: SrcBuilding, h: number, r: Rng, o: Override): Partial<Params> {
  const zone = zoneOf(s), st = s.street ?? '', ch = charOf(zone);
  // neighbours in the same ~30 m cell often belong to one terrace
  const cell = new Rng(hashStr(`${st}|${Math.floor(s.c[0] / 28)}|${Math.floor(s.c[1] / 28)}`));
  const unity = typeof o.x?.unity === 'number' ? o.x.unity : ch.unity;
  const pick = r.chance(unity) ? cell : r;
  let style: Style = weighted(pick, ZONE_MIX[zone]);
  const known = KNOWN[`${st} ${s.num}`], seen = houseOf(s), row = rowOf(s);
  if (known) style = known;
  else if (seen) style = seen.style;
  else if (isQuay(s) || st === 'North Boat Quay') style = 'riverside';
  else if ((s.area > 900 && s.district === 'river') || (s.area > 600 && /Warehouse|Workshop/i.test(s.name ?? ''))) style = 'godown';
  else if ((s.levels ?? 0) >= 5 || h >= 17.5) style = r.chance(0.6) ? 'modern' : 'deco';
  else if (s.year && s.year > 1900 && s.year < 1980) style = s.year < 1910 ? 'transitional' : s.year < 1932 ? 'late' : s.year < 1938 ? 'transitional2' : s.year < 1952 ? 'deco' : 'modern';
  else if (s.era && /19[5-9]0s|2000s|contemporary/.test(s.era) && !s.conservation) style = 'modern';
  else if (style === 'early' && (s.levels ?? 2) > 2) style = 'transitional';
  if (s.area > 450 && style === 'modern') style = 'transitional2';
  const worship = !seen && (/place_of_worship/.test(s.use ?? '') || s.typology === 'worship');
  if (worship) style = 'transitional';
  if (isStyle(o.style)) style = o.style;
  const d = DEF[style], k = stack(s, h, style, o);
  const L = look(style, zone, pick, k.floors);
  const V = vary(style, r);
  let flat = r.chance(d.flat) && s.area < 450;
  const own = seen && (!isStyle(o.style) || o.style === seen.style) ? seen : undefined;
  if (own) {
    [L.wall, L.trim, L.frame, L.accent] = own.c; L.crown = own.crown; flat = !!own.flat; if (own.roof) L.roof = own.roof;
    V.group = own.group; V.win = own.win ?? d.win; V.sill = own.sill ?? d.sill; V.split = own.split ?? d.split; V.ornament = own.orn ?? d.ornament;
  }
  if (worship && !o.style) { Object.assign(L, { wall: '#c8b89c', trim: '#d6cfbf', frame: '#7e3528', accent: '#9a6a3a', crown: 'eave' }); flat = false; }
  if (o.roofline) flat = /flat|parapet|crown/.test(o.roofline);
  const crown = flat && (L.crown === 'eave' || L.crown === 'gable') ? 'parapet' : L.crown;
  const night = style === 'riverside' || style === 'godown' || isNight(s);
  const home = isHome(s);
  const wash = style === 'godown' ? zone === 'clarke' : r.chance(ch.wash + (night ? 0.15 : 0));
  return {
    style, gf: k.gf, floor: k.floor, bay: style === 'godown' ? 6.5 : 5.2,
    group: V.group, win: V.win, sill: V.sill, pattern: own?.pattern ?? d.pattern, split: V.split, recess: style === 'modern' ? 0.3 : style === 'early' ? 0.2 : 0.26,
    fins: [0, style === 'modern' ? 0.45 : 0], ledge: style === 'modern' ? 0.6 : style === 'deco' ? 0.35 : 0,
    mat: 'plaster', wall: L.wall, trim: L.trim, frame: L.frame, accent: L.accent, glass: '#4a5556',
    roof: flat ? r.pick(['#85827a', '#7c7a74', '#8e8a80']) : L.roof, roofMat: flat ? 'membrane' : 'clay',
    roofline: flat ? 'parapet' : 'gable', roofH: flat ? 0 : k.rh,
    wear: clamp(ch.wear + r.range(-0.15, 0.2) + (style === 'early' ? 0.1 : 0), 0.1, 0.8), base: worship ? 'plain' : 'auto', arcade: worship ? 0 : style === 'godown' ? 2.2 : 2.5,
    interior: /hotel|hostel/i.test((s.use ?? '') + s.type + (s.name ?? '')) ? 'hotel' : 'home',
    lit: night ? r.range(0.4, 0.6) : home ? r.range(0.3, 0.45) : r.range(0.3, 0.5), warm: r.range(0.6, 0.95),
    glow: style === 'godown' ? '#a87a40' : '#a89478', glowMode: wash ? 'wash' : 'none',
    top: 'none', label: '',
    x: { unit: own?.whole ? 12 : style === 'godown' ? 6.5 : 5.2, ornament: V.ornament, open: own?.open ?? d.open, awning: worship ? 0 : own ? (own.awn ? 1 : 0) : row && row !== 'quay' ? ROW_AWN[row] : Math.min(1, d.awning * (/Temple|Pagoda/.test(st) ? 4 : /Amoy|Smith/.test(st) ? 2.2 : ch.awn)), crown, unity: style === 'godown' || worship || own ? 1 : unity },
  };
}

/** Per-unit appearance inside a merged terrace. */
export interface Unit { style: Style; wall: Hex; trim: Hex; frame: Hex; accent: Hex; roof: Hex; crown: Crown; group: number; win: [number, number]; sill: number; pattern: Pattern; split: [number, number]; ornament: number; seed: number; zone: string; row?: Row | null; house?: House }

export function baseUnit(p: Params, seed: number, zone = 'generic'): Unit {
  const style = isStyle(p.style) ? p.style : 'late';
  let crown = p.x.crown as Crown;
  if (!(CROWNS as readonly string[]).includes(crown)) crown = p.roofline === 'pediment' ? 'pediment' : p.roofline === 'stepped' ? 'stepped' : p.roofline === 'parapet' ? 'parapet' : DEF[style].crowns[0][0];
  return { style, wall: p.wall, trim: p.trim, frame: p.frame, accent: p.accent, roof: p.roof, crown, group: clamp(Math.round(p.group), 1, 6), win: p.win, sill: p.sill, pattern: p.pattern, split: p.split, ornament: knob(p, 'ornament'), seed, zone };
}

/** A surveyed unit with part of its record replaced, for a differing top floor. */
export function partUnit(u: Unit, o: Partial<House>, salt: number): Unit {
  const house: House = { ...u.house!, top: undefined, ...o };
  const [wall, trim, frame, accent] = o.c ?? [u.wall, u.trim, u.frame, u.accent];
  return { ...u, house, wall, trim, frame, accent, seed: (u.seed + salt) | 0, crown: o.crown ?? u.crown, group: o.group ?? u.group, win: o.win ?? u.win, sill: o.sill ?? u.sill, split: o.split ?? u.split, pattern: o.pattern ?? u.pattern, ornament: o.orn ?? u.ornament };
}

export function variantUnit(p: Params, s: SrcBuilding, o: Override, seed: number, i: number, floors: number): Unit {
  const zone = zoneOf(s), b = baseUnit(p, seed, zone), seen = houseOf(s);
  b.row = rowOf(s);
  if (seen && seen.style === b.style) { b.house = seen; return i === 0 ? b : { ...b, seed }; }
  if (i === 0) return b;
  const r = new Rng(seed), unity = knob(p, 'unity');
  if (r.chance(unity * 0.8) || b.style === 'godown') return { ...b, roof: p.roofMat === 'clay' && !o.roof ? shadeHex(p.roof, r.range(0.9, 1.08)) : p.roof, seed };
  let style: Style = b.style;
  if (!o.style && !KNOWN[`${s.street} ${s.num}`] && style !== 'riverside' && r.chance(0.45)) { style = weighted(r, ZONE_MIX[zone]); if (style === 'early' && floors > 2) style = 'transitional'; }
  const L = look(style, zone, r, floors), d = DEF[style], V = vary(style, r), flat = p.roofH <= 0;
  return {
    style, seed, zone, row: b.row, wall: o.wall ?? L.wall, trim: o.trim ?? L.trim, frame: o.frame ?? L.frame, accent: o.accent ?? L.accent,
    roof: o.roof ?? (flat || p.roofMat !== 'clay' ? p.roof : L.roof),
    crown: o.x?.crown && o.x.crown !== 'auto' ? b.crown : flat && L.crown === 'eave' ? 'parapet' : L.crown,
    group: o.group ?? V.group, win: o.win ?? V.win, sill: o.sill ?? V.sill, pattern: o.pattern ?? d.pattern, split: o.split ?? V.split,
    ornament: typeof o.x?.ornament === 'number' ? o.x.ornament : V.ornament,
  };
}
