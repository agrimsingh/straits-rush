import { Rng, area, clamp, hashStr, jitterHex, shadeHex } from '../../core/geom';
import type { Knob, Override, Params, SrcBuilding } from '../../core/types';

export const STYLES = ['clad', 'atrium', 'tropical', 'strata', 'granite', 'hawker'] as const;
export type Style = (typeof STYLES)[number];
export const styleOf = (s: string | undefined): Style => ((STYLES as readonly string[]).includes(s ?? '') ? (s as Style) : 'clad');

export const KNOBS: Record<string, Knob> = {
  glaze: { min: 0, max: 1, default: 0.3, doc: 'share of upper facade segments that are glazed' },
  media: { min: 0, max: 3, default: 1, doc: 'number of abstract media screens' },
  signs: { min: 0, max: 1, default: 0.5, doc: 'density of signage and tenant boards' },
  green: { min: 0, max: 1, default: 0.1, doc: 'green walls and planting' },
  canopy: { min: 0, max: 12, default: 4, doc: 'entrance canopy depth in metres; 7+ is a supported drop-off' },
  dock: { min: 0, max: 4, default: 2, doc: 'loading bays on the rear wall' },
  sky: { min: 0, max: 1, default: 0.5, doc: 'roof skylights and garden share' },
  portal: { values: ['auto', 'flat', 'box', 'none'], default: 'auto', doc: 'entrance treatment: flush glazing or projecting glass volume' },
  podium: { values: ['auto', 'classic', 'fins', 'slots', 'bays', 'bands', 'ribbon'], default: 'auto', doc: 'measured podium composition; classic keeps the segmented composer' },
  feature: { values: ['none', 'band', 'screen', 'marina'], default: 'none', doc: 'composed facade: one broad glazing band in a clad skin, pale screens between tall piers, or the bespoke Marina Square' },
};
export const knob = (p: Params, k: string): number => {
  const d = KNOBS[k] as { min: number; max: number; default: number }, v = Number(p.x[k]);
  return clamp(Number.isFinite(v) ? v : d.default, d.min, d.max);
};

// wall trim frame glass accent
const PAL: Record<Style, string[]> = {
  clad: ['b3b1ab c6c5c0 4a4d50 56666e 2f496c', 'a9adb2 bfc2c5 5a6066 5c7690 8a2f2c', 'b8aa92 c8bba5 5b5046 56656a 6e3a2c', '666a6d 8d9194 2f3235 4c5d66 c7a24a', 'b9b6ae c9c6be 6b6e70 5a6a70 3d6b5e'],
  atrium: ['a7aaa8 c2c3bf 6c7376 4f6568 7d6a4a', '9a9e9d b5b8b4 8b9192 4a6068 3f6f8a', 'b7b0a3 c9c3b8 6a645c 5a6a6c 8c6a3e'],
  tropical: ['a06f58 b8846c 33363a 55626c 4c6234', '8a8178 b0a79c 3a3b3c 4f6264 56693a', '8c6a4c a98868 3b3a38 51646a 46603a', '9c9a92 b8b6ae 44474a 58707a 4f6a3c'],
  strata: ['b9b7b1 c9c7c1 6a5a55 44504f 8a4a40', 'c0b49c cfc6b2 5e5048 4a5654 3f6a80', 'a9aba4 bdbfb8 4f5450 3f4c4a a8642e'],
  granite: ['a5877c b89c90 4a4442 4a5658 7a4a40', '9a9a97 adaca8 3d3f40 46545c 5a4e42', 'b2a794 c2b8a6 5a554e 50606a 6a2e2a', '8c847c 9f978e 3a3a3a 44525a 8a6c40'],
  hawker: ['c4a678 cfc8b8 6a5a48 55605f a33a2c', 'bfbbae cfcbbf 5a5650 55605f 3f6b52', 'b9a58c cfc6b4 5d5248 55605f 2f5a86'],
};

type Preset = Partial<Params> & { pal?: number };
/** Familiar complexes: default style and palette so they read correctly before fitting. */
const KNOWN: [RegExp, Style, Preset?][] = [
  [/marina square/i, 'clad', { pal: 2, mat: 'metal', pattern: 'bands', wall: '#8c8274', trim: '#b3a58f', glass: '#5a6e7a', accent: '#34507e', arcade: 4, gf: 5.2, glowMode: 'wash', glow: '#c8a080', x: { portal: 'box', glaze: 0.3, media: 0, dock: 0, feature: 'marina' } }],
  [/raffles city/i, 'clad', { pal: 1, wall: '#b8bec4', trim: '#c6c8c8', glass: '#4c5e70', accent: '#3a3f46', mat: 'metal', pattern: 'ribbon', win: [0.97, 0.4], sill: 0.3, recess: 0.05, arcade: 2.5, floor: 7.5, label: 'Raffles City', x: { glaze: 0.5, media: 0, signs: 0.1, portal: 'flat', feature: 'band' } }],
  [/convention|exhibition/i, 'atrium', { pal: 1, wall: '#aeb1ae', frame: '#a4a8a6', glass: '#4a5f64', glow: '#8a90d0', glowMode: 'wash', roof: '#c4c4be', accent: '#9db8a4', arcade: 9, gf: 9, x: { canopy: 3, dock: 0, media: 0, glaze: 0.9, feature: 'screen' } }],
  [/suntec/i, 'atrium', { pal: 0, x: { glaze: 0.85 } }],
  [/millenia walk/i, 'granite', { pal: 0, roof: '#bdbab2', roofMat: 'metal', arcade: 4.5, x: { dock: 0, glaze: 0.5 } }],
  [/funan|orchard central/i, 'tropical', { pal: 0 }],
  [/cimb plaza/i, 'atrium', { pal: 0, wall: '#c8c9c5', trim: '#d0d0cc' }],
  [/asia square|midtown|canninghill|capitagreen|capitaspring|central boulevard|robertson|new bahru/i, 'tropical', { pal: 1 }],
  [/peninsula plaza/i, 'strata', { pal: 0, pattern: 'arched' }],
  [/peninsula shopping|people's park|people’s park|bras basah|chinatown complex|fortune cent|orchard plaza|orchard shopping|parklane|sunshine plaza|concorde|international plaza|peace cent|golden mile|textile cent|katong shopping|far east plaza|shenton house|tong eng/i, 'strata'],
  [/sgx|six battery|one raffles place|ocbc|hong leong|lippo/i, 'granite'],
  [/bugis\+|313@|orchard gateway|cineleisure|gr\.id|downtown galler|100am/i, 'clad', { x: { media: 2, signs: 0.8 } }],
  [/great world|plaza singapura|bugis junction/i, 'clad'],
  [/south beach|changi|shoppes/i, 'atrium'],
  [/maxwell food/i, 'hawker', { pal: 0, roof: '#a8846c', roofMat: 'metal' }],
  [/satay/i, 'hawker', { pal: 2, roof: '#5c5550', wall: '#8a7058' }],
];

/** True when the kit dresses this building from its by-name table. */
export const isKnown = (s: SrcBuilding) => { const t = KNOWN.filter(([, st]) => (st === 'hawker') === isHawker(s)); return t.some(([re]) => re.test(s.name ?? '')) || (!!s.site && !/golden shoe/i.test(s.site) && t.some(([re]) => re.test(s.site!))); };

const isHawker = (s: SrcBuilding) => s.typology ? s.typology === 'hawker' : /food_court|marketplace/.test(s.use ?? '') || /food cent|hawker/i.test(s.name ?? '');

function pickStyle(s: SrcBuilding, r: Rng): Style {
  const use = s.use ?? '', name = s.name ?? '', d = s.district;
  if (isHawker(s)) return 'hawker';
  if (/convention|exhibition|\bmice\b|conference|expo\b|arena|sports_hall/i.test(name + use)) return 'atrium';
  const mall = /mall|department/.test(use) || /mall|shopping/i.test(name) || s.type === 'retail';
  const y = s.year ?? (/^\d{4}s$/.test(s.era ?? '') ? Number(s.era!.slice(0, 4)) + 5 : s.era === 'contemporary' ? 2015 : 0);
  if (s.mat === 'glass') return y && y < 1995 ? 'granite' : r.chance(0.7) ? 'atrium' : 'tropical';
  if (!mall) { // office or residential podium
    if (s.typology === 'brutalist' || s.typology === 'hdb') return 'strata';
    if (s.typology === 'condo' && (!y || y > 2005)) return r.chance(0.6) ? 'tropical' : 'granite';
    if (y && y < 1980) return 'strata';
    if (y >= 2010) return r.chance(0.6) ? 'tropical' : 'atrium';
    if (s.mat === 'stone' || (y && y < 2006) || /tower|bank|centre|building/i.test(name)) return r.chance(0.75) ? 'granite' : 'atrium';
    return r.pick(['granite', 'atrium', 'tropical', 'granite'] as Style[]);
  }
  if (y && y < 1990) return 'strata';
  if (y >= 2012) return r.pick(['tropical', 'clad', 'atrium', 'tropical'] as Style[]);
  if (y >= 1998) return r.pick(['clad', 'clad', 'atrium'] as Style[]);
  if (d === 'marina-bay' || d === 'gardens') return r.pick(['clad', 'atrium', 'granite'] as Style[]);
  if (d === 'cbd') return r.pick(['clad', 'granite', 'atrium'] as Style[]);
  return r.pick(['strata', 'strata', 'clad', 'granite'] as Style[]);
}

/** Height of the podium body, ignoring towers above it. */
export function podiumHeight(s: SrcBuilding, h: number): number {
  if (s.parts.length < 2) return Math.min(h, h > 60 ? 20 : h);
  let best = 0, top = h;
  for (const p of s.parts) if (p.y0 < 1.5) { const a = area(p.poly); if (a > best) { best = a; top = p.y1; } }
  return top * (s.h > 0 ? h / s.h : 1);
}

export function mallDefaults(s: SrcBuilding, h: number, _r: Rng, hint: Override): Partial<Params> {
  // complexes split over several ids share their look
  const name = s.name ?? '';
  const r = new Rng(name ? hashStr(name) : _r.s);
  const table = KNOWN.filter(([, st]) => (st === 'hawker') === isHawker(s));
  const known = table.find(([re]) => re.test(name)) ?? (s.site && !/golden shoe/i.test(s.site) ? table.find(([re]) => re.test(s.site!)) : undefined);
  const auto = known ? known[1] : pickStyle(s, r);
  const podium = !known && !/mall|department/.test(s.use ?? '') && !/mall|shopping|plaza|galler/i.test(name) && s.type !== 'retail';
  const style = hint.style ? styleOf(hint.style) : auto;
  const { pal, ...pre }: Preset = known && known[1] === style ? known[2] ?? {} : {};
  const pals = PAL[style], [wall, trim, frame, glass, accent] = pals[pal ?? r.int(0, pals.length - 1)].split(' ').map((c) => '#' + c);
  const H = podiumHeight(s, h), A = s.area;
  const hall = /convention|exhibition|\bmice\b|theatre|conference/i.test(name + (s.use ?? ''));
  const base: Partial<Params> = {
    style, wall: known ? wall : jitterHex(wall, r, 5), trim, frame, glass, accent,
    roof: r.pick(['#8c8a84', '#83837f', '#938f86']), roofMat: 'membrane', roofline: 'parapet', roofH: 0,
    floor: 5, gf: 5.8, wear: 0.22, interior: 'shop', lit: 0.75, warm: 0.6, base: 'shops', top: 'plant',
    glow: '#ffe0bc', glowMode: 'wash', label: name.replace(/ Convention & Exhibition Centre/i, ''), group: 1, split: [2, 1], fins: [0, 0], ledge: 0,
  };
  const dock = A > 2500 ? (A > 8000 ? 3 : 2) : 0;
  let q: Partial<Params>;
  switch (style) {
    case 'clad':
      q = { mat: r.chance(0.55) || s.mat === 'metal' ? 'metal' : 'stone', pattern: 'blank', bay: 3, win: [0.8, 0.6], sill: 0.2, recess: 0.1, arcade: r.chance(0.75) ? 3.5 : 0,
        x: { glaze: r.range(0.3, 0.45), media: A > 3000 ? r.int(1, 2) : 0, signs: 0.6, green: 0.1, canopy: r.chance(0.3) ? 9 : 4.5, dock, sky: 0.5 } };
      break;
    case 'atrium':
      q = { mat: 'metal', pattern: 'grid', bay: 4.5, win: [0.94, 0.84], sill: 0.08, recess: 0.05, split: [3, 2], arcade: hall ? 7 : r.chance(0.8) ? 4.5 : 0,
        floor: hall ? 7 : 5.5, gf: hall ? 8 : 6, interior: hall ? 'lobby' : 'shop', lit: hall ? 0.6 : 0.8, warm: 0.5, wear: 0.15,
        x: { glaze: hall ? 0.65 : 0.8, media: hall ? 0 : r.int(0, 1), signs: 0.3, green: 0.15, canopy: 3.5, dock, sky: 0.7 } };
      if (hall) Object.assign(q, { glow: r.pick(['#ffd2a0', '#e8dcc8']), glowMode: 'wash' });
      break;
    case 'tropical':
      q = { mat: r.chance(0.5) || pal === 0 ? 'concrete' : 'timber', pattern: 'ribbon', bay: 4, win: [0.97, 0.42], sill: 0.4, recess: 0.4, ledge: 1, arcade: 3, wear: 0.18, top: 'garden', warm: 0.7,
        x: { glaze: 0.4, media: 0, signs: 0.35, green: r.range(0.35, 0.6), canopy: 3.5, dock, sky: 0.9 } };
      break;
    case 'strata':
      q = { mat: r.pick(['tile', 'concrete'] as const), pattern: r.pick(['vertical', 'punched', 'grid', 'vertical'] as const), floor: 3.9, gf: 4.6, bay: 3.6, win: [0.62, 0.62], sill: 0.22, recess: 0.5, split: [2, 2], group: r.chance(0.4) && !known ? 2 : 1,
        arcade: 2.8, wear: r.range(0.45, 0.65), lit: 0.55, warm: 0.35, glow: '#9a8c78', top: 'tanks', roof: '#7c7a74', fins: [0, 0.5],
        x: { glaze: 0.7, media: 0, signs: 0.9, green: 0, canopy: 1.5, dock: Math.min(dock, 1), sky: 0 } };
      break;
    case 'granite':
      q = { mat: 'granite', pattern: r.pick(['punched', 'vertical'] as const), bay: 4.5, floor: 5.5, gf: 7, win: [0.4, 0.6], sill: 0.2, recess: 0.4, split: [1, 3], arcade: 3.6, wear: 0.2,
        interior: 'lobby', lit: 0.85,
        x: { glaze: 0.45, media: 0, signs: 0.25, green: 0.1, canopy: r.chance(0.5) ? 9 : 4, dock: Math.min(dock, 2), sky: 0.35 } };
      break;
    case 'hawker':
      q = { mat: 'plaster', pattern: 'corridor', bay: 7, floor: 4, gf: 4.2, win: [0.9, 0.6], sill: 0.25, arcade: 0, wear: 0.45, interior: 'food', lit: 0.95, warm: 0.4,
        roofMat: 'metal', roof: r.pick(['#968c80', '#96664f', '#80867f', '#7f6a5a']), roofline: 'gable', roofH: clamp(H - 4.5, 2, 6), top: 'none', base: 'auto',
        x: { glaze: 0, media: 0, signs: 0.6, green: 0, canopy: 0, dock: 0, sky: 0 } };
      break;
  }
  // blind arches belong to a few well-known 1970s plazas; office podiums get calm concrete rhythms
  if (style === 'strata' && podium) { q.pattern = 'ribbon'; q.win = [0.94, 0.5]; q.sill = 0.3; q.group = 1; q.x!.signs = 0.3; }
  if (H < 9 && style !== 'hawker') base.gf = Math.min(q.gf ?? base.gf!, Math.max(3.6, H));
  if (!isHawker(s) && s.typology && s.typology !== 'mall' && s.kit !== 'mall' && !/mall|galler|plaza|square/i.test(name)) if (!/bank|centre|center|house|six battery|adelphi/i.test(name) || style === 'strata') base.label = '';
  if (pre.label === undefined && base.label && base.label.length > 26) base.label = base.label.replace(/, Singapore$/i, '').replace(/ Shopping (Centre|Center|Mall)$/i, '');
  // the kit covers its own walkways, so storefronts should not add awnings or blaze signs through canopies
  const shops: Record<string, number> = style === 'hawker' ? {} : { shopAwning: 0, closed: 0, signGlow: 1.4, signage: style === 'strata' ? 0.5 : 0.1 };
  const out = { ...base, ...q, ...pre, x: { ...shops, ...q.x, ...pre.x } };
  if (known && s.id !== 'w303311927' && out.x.feature === 'marina') out.x.feature = 'none';
  if (pre.wall && !pre.trim) out.trim = shadeHex(pre.wall, 1.08);
  return out;
}
