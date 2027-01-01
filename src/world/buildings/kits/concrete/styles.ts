// Style selection and per-style defaults for 1960s–90s Singapore concrete buildings.
import { tame } from '../../core/classify';
import type { Rng } from '../../core/geom';
import { jitterHex, mixHex, shadeHex } from '../../core/geom';
import type { Building, Hex, Knob, Override, Params, SrcBuilding } from '../../core/types';

export const STYLES = ['ribbon', 'brutalist', 'fins', 'clad', 'hotel', 'carpark', 'institutional'] as const;
export type Style = (typeof STYLES)[number];
export const FORMS = ['auto', 'coffer', 'hood', 'fin', 'ledge', 'strip', 'deck', 'flat'] as const;
export type Form = Exclude<(typeof FORMS)[number], 'auto'>;

export const KNOBS: Record<string, Knob> = {
  form: { values: [...FORMS], default: 'auto', doc: 'relief geometry: coffer=egg-crate, hood=projecting bay-window hoods, fin, ledge=sunshade slabs, strip=shallow cladding piers/bands, deck=open car park, flat' },
  relief: { min: 0, max: 1.6, default: 0.5, doc: 'depth of precast relief in m (fins[1] and ledge override it per axis)' },
  core: { min: 0, max: 1, default: 0.2, doc: 'size of blank core walls; 0.6+ repeats core strips along walls over 45 m. A fitted accent colours them' },
  crown: { min: 0, max: 10, default: 0, doc: 'height of solid fascia at the top, in m' },
  ac: { min: 0, max: 1, default: 0.2, doc: 'density of AC condensers' },
  canopy: { min: 0, max: 8, default: 0, doc: 'entrance canopy projection in m; 5+ is a supported drop-off' },
  ends: { default: false, doc: 'short end walls of a slab are mostly solid' },
  rear: { default: true, doc: 'plainer, more weathered service facade at the back' },
  deckBand: { min: 0, max: 6, default: 0, doc: 'storeys of glazed observation band under the crown, tinted by accent' },
  slots: { min: 0, max: 30, default: 0, doc: 'a dark recessed slot storey every N floors (3+)' },
  segments: { min: 0, max: 40, default: 0, doc: 'spacing in m of full-height solid piers along long faces (5+)' },
  accentCrown: { default: false, doc: 'paint the crown fascia in the accent colour' },
  scheme: { values: ['none', 'bands', 'bays', 'eggcrate', 'blades', 'gallery', 'oriel', 'portal', 'screen', 'checker', 'punched', 'curtain', 'lattice', 'strips', 'panels', 'shutters', 'arches'], default: 'none', doc: 'composed mid-rise facade with deep relief; none keeps the classic `form` relief' },
  topper: { values: ['none', 'pergola', 'attic', 'hat', 'comb', 'pediment', 'plant', 'hip', 'turret', 'cornice', 'flat', 'gable'], default: 'none', doc: 'roof crown silhouette of a composed facade' },
  signColor: { values: ['auto', 'red', 'white', 'gold', 'yellow', 'blue', 'green', 'dark'], default: 'auto', doc: 'colour of the lit roof sign' },
};

export const styleOf = (s: string): Style => ((STYLES as readonly string[]).includes(s) ? (s as Style) : 'ribbon');

type Pal = [wall: Hex, trim: Hex, glass: Hex, accent: Hex];
const PAL: Record<Style, Pal[]> = {
  ribbon: [['#c2b89f', '#cdc5b0', '#4a4f4c', '#7a9a6c'], ['#bdbab2', '#cbc8c0', '#46525a', '#5d7389'], ['#c9b88f', '#d2c7a8', '#4f4a42', '#9a5a44'],
    ['#aeaca4', '#c2c0b8', '#42504e', '#8c6f4e'], ['#c8c6be', '#d2d0c8', '#4b5860', '#6d8a86'], ['#b6a48c', '#c8b9a2', '#4a4540', '#7b6450']],
  brutalist: [['#b0a08c', '#c9bdae', '#4f463d', '#b3924a'], ['#a29e96', '#b5b1a8', '#454b4c', '#8a6a48'], ['#b9b2a2', '#ccc6b8', '#44494b', '#a8743c'], ['#9d968a', '#b3ac9f', '#43474a', '#6f7f6a']],
  fins: [['#c6c3bc', '#d0cdc5', '#464b4d', '#6b5d50'], ['#c2b9a6', '#cfc7b6', '#4b4740', '#7a6a55'], ['#b3b4b1', '#c6c6c2', '#46535a', '#55606a'], ['#cbc6b8', '#d2d0c4', '#4d5250', '#84714e']],
  clad: [['#8e7772', '#a08a84', '#4a4446', '#5e4a48'], ['#8d8b87', '#a3a19c', '#45525a', '#5a5856'], ['#b1a48f', '#c2b7a4', '#4a4f52', '#6e6252'],
    ['#c9c6be', '#d2d0c8', '#42505e', '#3f4a55'], ['#bfb6a4', '#cdc5b5', '#4c4a48', '#7d6a58']],
  hotel: [['#cdcbc4', '#d2d2cd', '#47576a', '#8a7a62'], ['#c4b49c', '#d0c3ae', '#4d4c4a', '#7a6450'], ['#c9c8c4', '#d2d2cf', '#4a565e', '#55707e'], ['#d0c8b6', '#d2d2c4', '#4c504c', '#6e8068']],
  carpark: [['#c8c5bd', '#cfccc4', '#4a4a48', '#b89a48'], ['#c4c1b9', '#cdcbc4', '#4a4a48', '#9a5c62'], ['#bebfba', '#cbcbc6', '#4a4a48', '#4f6f94']],
  institutional: [['#c7ccc8', '#d2d4cf', '#41494e', '#4d7f78'], ['#cfcab8', '#d2d2c4', '#46494a', '#a8583e'], ['#c2c6c4', '#cfd1ce', '#424c54', '#476c94'], ['#cfc6a6', '#d2d1bb', '#4c4a44', '#5e5048']],
};

export type Use = 'park' | 'hotel' | 'fire' | 'school' | 'health' | 'civic' | 'utility' | 'works' | 'office';
export function useOf(s: SrcBuilding, h = s.h): Use {
  const t = `${s.type} ${s.use ?? ''}`.toLowerCase(), n = `${s.name ?? ''} ${s.site ?? ''}`.toLowerCase();
  if ((/parking|carpark/.test(t) || /car ?park/.test(n)) && h < 45) return 'park';
  if (/fire_station/.test(t) || /fire (station|post|centre)/.test(n)) return 'fire';
  if (/substation|ventilation|pump ?house|reservoir|^utility|exchange\b.*(singtel)|singtel.*exchange|network hub|intake/.test(n) || /service|power|transformer/.test(t)) return 'utility';
  if (/hospital|clinic|doctors/.test(t) || /hospital|medical centre|polyclinic|eye centre|dental centre|cancer centre|heart centre/.test(n)) return 'health';
  if (/hotel|hostel/.test(t) || /\bhotel\b|sheraton|hilton|marriott|pan pacific|conrad|ascott|citadines|\binn\b|hyatt|by fraser|somerset|resort/.test(n)) return 'hotel';
  if (/school|university|college|kindergarten/.test(t) || /school|college|campus|academy|institute/.test(n)) return 'school';
  if (/police|government|public|civic|courthouse|library|conference|sports|clubhouse|community|museum|arts_centre|theatre/.test(t) || /police|courts\b|justice court|district court|library|community (club|centre)|archives|conference hall|sports|board\b|registry|mnd |ministry/.test(n)) return 'civic';
  if (/industrial|warehouse/.test(t) || s.landuse === 'industrial' || /workshop|depot|terminal|godown/.test(n)) return 'works';
  return 'office';
}

function pickStyle(s: SrcBuilding, h: number, r: Rng, use: Use): Style {
  if (use === 'park') return 'carpark';
  if (use === 'hotel') return r.chance(0.25) ? 'brutalist' : 'hotel';
  if (use !== 'office') return 'institutional';
  if (s.mat === 'stone' || s.mat === 'granite') return 'clad';
  const central = s.district === 'cbd' || s.district === 'tanjong-pagar' || s.district === 'river';
  if (h < 14) return r.pick<Style>(['ribbon', 'ribbon', 'clad', 'brutalist']);
  const w: [Style, number][] = central
    ? [['clad', 4], ['ribbon', 2.5], ['fins', 2], ['brutalist', 2]]
    : [['ribbon', 4.5], ['brutalist', 1.6], ['fins', 2], ['clad', 1.6]];
  let q = r.next() * w.reduce((a, x) => a + x[1], 0);
  for (const [k, v] of w) if ((q -= v) <= 0) return k;
  return 'ribbon';
}

const lighten = (c: Hex, k = 0.35) => mixHex(c, '#d2d2d0', k);

export function concreteDefaults(s: SrcBuilding, h: number, r: Rng, o: Override): Partial<Params> {
  const use = useOf(s, h);
  const auto = pickStyle(s, h, r, use);
  const st = o.style ? styleOf(o.style) : auto;
  const central = s.district === 'cbd' || s.district === 'civic' || s.district === 'marina-bay';
  let pi = r.int(0, PAL[st].length - 1);
  if (st === 'clad' && o.mat) pi = o.mat === 'tile' ? 3 : o.mat === 'granite' ? r.int(0, 1) : pi;
  let [wall, trim, glass, accent] = PAL[st][pi];
  wall = jitterHex(wall, r, 5);
  // Keep trim in step with the tint core applies to the wall.
  const wall0 = o.wall ?? (s.color ? tame(s.color, wall, 0.55) : wall);
  if (wall0 !== wall) trim = o.wall && o.mat && /granite|stone/.test(o.mat) ? shadeHex(wall0, 1.08) : lighten(wall0, 0.3);
  const shaded = central ? 0 : 0.12;
  const wear = Math.min(0.8, r.range(0.3, 0.5) + shaded + (h > 50 ? -0.08 : 0));
  let floor = 3.7;
  const p: Partial<Params> = {
    style: st, floor, gf: 4.6, bay: 3.6, mat: 'concrete', wall, trim, glass, accent, frame: r.pick(['#4a4a48', '#77797a', '#5a524a', '#8e908e']),
    roof: jitterHex(r.pick(['#7d7b76', '#85837c', '#77766f']), r, 5), wear, roofline: 'parapet', top: 'auto', base: 'auto',
    lit: r.range(0.22, 0.34), warm: r.range(0.25, 0.45), interior: 'office', split: [2, 1], recess: 0.3, label: (s.name ?? '').length <= 28 && h > 12 ? s.name ?? '' : '',
  };
  const big = s.area > 500 && h > 16;
  const arcade = big && r.chance(0.65) ? +r.range(2.6, 3.6).toFixed(1) : 0;
  const x: Record<string, number | string | boolean> = { form: 'ledge', relief: 0.5, core: 0.15, crown: 0, ac: 0.1, canopy: 0, ends: false, rear: h < 60 };
  const crown = h > 45 ? +(r.range(3.5, 6)).toFixed(1) : 0;
  p.arcade = arcade;
  switch (st) {
    case 'ribbon': {
      const low = h < 16 && r.chance(0.5);
      Object.assign(p, low
        ? { pattern: 'punched', bay: 3.6, win: [0.72, 0.5], sill: 0.27, split: [3, 1] }
        : { pattern: 'ribbon', bay: r.pick([3, 3.6, 4.5]), win: [0.97, +r.range(0.42, 0.52).toFixed(2)], sill: 0.28, split: [2, 1] });
      p.mat = r.chance(0.4) ? 'plaster' : 'concrete';
      Object.assign(x, { form: low && r.chance(0.4) ? 'strip' : 'ledge', relief: r.pick([0.4, 0.5, 0.7]), ac: h < 40 ? 0.3 : 0.12, crown: h > 50 ? 3 : 0, ends: r.chance(0.5) });
      break;
    }
    case 'brutalist': {
      const hood = r.chance(0.35);
      Object.assign(p, { pattern: 'grid', bay: r.pick([2.4, 3, 3.6, 4]), win: hood ? [0.62, 0.55] : [0.78, 0.7], sill: hood ? 0.25 : 0.14, floor: 3.6, split: [2, 1] });
      Object.assign(x, { form: hood ? 'hood' : 'coffer', relief: hood ? 0.8 : r.pick([0.7, 0.9, 1.1]), core: 0.3, crown: crown || 2, ends: r.chance(0.5), ac: 0 });
      if (use === 'hotel') Object.assign(p, { interior: 'hotel', floor: 3.3, lit: 0.48, warm: 0.85, base: 'lobby' }), x.canopy = 5;
      break;
    }
    case 'fins': {
      const cut = r.chance(0.4);
      Object.assign(p, { pattern: cut ? 'grid' : 'vertical', bay: r.pick([1.5, 1.6, 1.8, 2.4]), win: [0.74, cut ? 0.74 : 0.94], sill: cut ? 0.16 : 0.03, split: [1, 1], mat: r.chance(0.5) ? 'tile' : 'concrete' });
      Object.assign(x, { form: 'fin', relief: r.pick([0.5, 0.65, 0.8]), core: 0.25, crown: crown * 0.6, ac: 0, ends: r.chance(0.6) });
      break;
    }
    case 'clad': {
      const v = r.int(0, 2);
      Object.assign(p, v === 0 ? { pattern: 'vertical', bay: r.pick([2.4, 3]), win: [0.55, 0.94], sill: 0.03, split: [1, 2] }
        : v === 1 ? { pattern: 'bands', bay: 4.5, win: [0.98, 0.48], sill: 0.26, split: [3, 1] }
        : { pattern: 'punched', bay: 3.6, win: [0.62, 0.58], sill: 0.24, split: [2, 1] });
      Object.assign(p, { mat: pi >= 3 ? 'tile' : 'granite', floor: 3.9, gf: 5.2, wear: wear * 0.6, recess: 0.25, base: h > 40 && r.chance(0.6) ? 'lobby' : 'auto' });
      Object.assign(x, { form: 'strip', relief: 0.25, core: 0.3, crown, ac: 0, canopy: p.base === 'lobby' ? 2.5 : 0 });
      break;
    }
    case 'hotel': {
      const bal = r.chance(0.5);
      Object.assign(p, { pattern: bal ? 'balcony' : 'grid', bay: 4, floor: 3.3, gf: 5.5, win: bal ? [0.9, 0.84] : [0.88, 0.66], sill: bal ? 0.08 : 0.22, split: [2, 1],
        mat: r.chance(0.5) ? 'plaster' : 'concrete', interior: 'hotel', lit: r.range(0.42, 0.58), warm: 0.85, base: (s.places?.length ?? 0) > 6 && r.chance(0.5) ? 'shops' : 'lobby', wear: Math.max(0.28, wear * 0.75) });
      Object.assign(x, { form: r.chance(0.6) ? 'coffer' : 'ledge', relief: r.pick([0.6, 0.8, 1]), core: 0.25, crown, ac: h < 30 ? 0.15 : 0, canopy: h > 15 ? 5 : 2, ends: true });
      break;
    }
    case 'carpark': {
      const lv = r.chance(0.3);
      Object.assign(p, { pattern: lv ? 'louvre' : 'ribbon', bay: 8, floor: 3.1, gf: 3.4, win: [0.97, 0.62], sill: 0.2, recess: 0.6, mat: 'plaster', frame: lv ? shadeHex(wall, 0.8) : '#6d6d6a',
        interior: 'carpark', lit: 0.95, warm: 0.15, base: 'plain', arcade: 0, top: 'none', roof: '#6f6e6b', wear: 0.5, split: [1, 1] });
      Object.assign(x, { form: lv ? 'strip' : 'deck', relief: lv ? 0.4 : 1.4, core: 0.3, ac: 0, rear: false });
      break;
    }
    case 'institutional': {
      Object.assign(p, { pattern: 'ribbon', bay: 3.6, floor: 3.8, gf: 4.4, win: [0.97, 0.42], sill: 0.29, split: [3, 1], mat: 'plaster', interior: 'civic', lit: 0.14, warm: 0.3, base: 'plain', arcade: big && use !== 'utility' ? 2.6 : 0, frame: '#8a8d8c' });
      Object.assign(x, { form: 'ledge', relief: r.pick([0.8, 1, 1.1]), core: 0.2, ac: 0.25, canopy: 4, ends: true });
      if (use === 'health') Object.assign(p, { floor: 4, lit: 0.36, warm: 0.35 }), x.ac = 0.05;
      else if (use === 'civic') {
        Object.assign(p, { pattern: 'grid', bay: 3, win: [0.7, 0.68], sill: 0.18, split: [2, 1], floor: 4.2, lit: 0.2, mat: 'concrete', base: 'lobby' });
        Object.assign(x, { form: r.pick(['fin', 'coffer', 'ledge']), relief: 0.8, core: 0.45, ac: 0.05 });
      } else if (use === 'fire') {
        Object.assign(p, { wall: '#85898a', trim: '#9a9d9d', accent: '#9c2c27', pattern: 'grid', bay: 6, win: [0.8, 0.5], sill: 0.3, split: [4, 1], gf: 5.5, arcade: 0, lit: 0.4 });
        Object.assign(x, { form: 'ledge', relief: 0.6, core: 0.5, canopy: 0, ac: 0.1 });
      } else if (use === 'utility' || use === 'works') {
        const u = use === 'utility';
        Object.assign(p, { pattern: u ? 'blank' : 'ribbon', win: [0.97, 0.25], sill: 0.6, bay: 6, lit: 0.08, wear: 0.6, arcade: 0, label: u ? '' : p.label, wall: jitterHex('#aaa69c', r, 8), trim: '#b8b4aa' });
        if (s.mat === 'brick') Object.assign(p, { mat: 'brick', wall: '#9a6a55', trim: '#b5afa4' });
        Object.assign(x, { form: u ? 'strip' : 'ledge', relief: 0.4, ac: u ? 0 : 0.2, canopy: 0, core: 0.5 });
      }
      break;
    }
  }
  // Credible storey heights from the survey.
  if (s.levels && s.levels > 1 && s.hSrc === 0 && st !== 'carpark') {
    floor = (h - (p.gf ?? 4.6)) / (s.levels - 1);
    if (floor > 2.9 && floor < 4.8) p.floor = Math.round(floor * 20) / 20;
  }
  if (h < (p.gf ?? 4.6) + 2.5) { p.arcade = 0; x.canopy = Math.min(Number(x.canopy), 1.5); }
  // An override that swaps the pattern should not inherit an unsuitable form unless it names one.
  if (st !== 'carpark' && ((o.pattern && o.pattern !== p.pattern) || (o.fins && o.fins[1] > 0) || (o.ledge && o.ledge > 0))) x.form = 'auto';
  else if (o.pattern && o.pattern !== p.pattern) x.form = 'auto';
  if ((o.fins?.[1] ?? 0) > 0 && (o.ledge ?? 0) > 0 && st !== 'carpark') x.form = 'coffer';
  p.wear = Math.round((p.wear ?? 0.4) * 100) / 100; p.lit = Math.round((p.lit ?? 0.3) * 100) / 100;
  p.x = x;
  return p;
}

/** Car parks, fire stations and plant rooms get appliance or roller doors instead of storefronts. */
export function serviceOnly(b: Building, p: Params) {
  if (p.base !== 'plain') return false;
  const st = styleOf(p.style), u = useOf(b.src, b.h);
  return st === 'carpark' || (st === 'institutional' && (u === 'fire' || u === 'utility' || u === 'works'));
}
