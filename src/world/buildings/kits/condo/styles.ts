import { Rng, clamp, hashStr, jitterHex } from '../../core/geom';
import type { Hex, Knob, Override, Params, SrcBuilding } from '../../core/types';

export const STYLES = ['slab', 'classic', 'modern', 'luxury', 'serviced', 'lowrise'] as const;
export type Style = (typeof STYLES)[number];
export const styleOf = (s: string): Style => ((STYLES as readonly string[]).includes(s) ? (s as Style) : 'slab');

export const KNOBS: Record<string, Knob> = {
  balc: { min: 0, max: 3, default: 1.8, doc: 'Balcony projection in metres' },
  balcShare: { min: 0, max: 1, default: 0.4, doc: 'Share of facade modules that are stacked balconies' },
  rail: { values: ['glass', 'metal', 'solid'], default: 'glass', doc: 'Balustrade type' },
  ac: { min: 0, max: 1, default: 0.6, doc: 'Frequency of screened A/C ledges' },
  crown: { values: ['auto', 'none', 'frame', 'pergola', 'tiled', 'stepped', 'lantern', 'blade', 'lattice'], default: 'auto', doc: 'Roof feature; auto follows roofline' },
  podium: { min: 0, max: 8, default: 0, doc: 'Car-park decks between lobby and flats on a single-mass building' },
  sky: { min: 0, max: 4, default: 0, doc: 'Sky-garden breaks up the tower' },
  green: { min: 0, max: 1, default: 0.4, doc: 'Planting in planters and on decks' },
  skin: { values: ['auto', 'stack', 'curtain', 'banded', 'stagger', 'wave', 'screen', 'ribs', 'checker', 'slot', 'boxes', 'sail'], default: 'auto', doc: 'Tower skin: stack = balcony columns, curtain = uniform glass, banded = flush loggia bands, stagger = irregular horizontal strips, wave = scalloped frames, screen = tapering outer lattice, ribs = full-height framing, checker = offset multi-storey cells, slot = one dark glazed column per face, boxes = staggered multi-storey balcony boxes, sail = calm grid split by one pale strip' },
  litSky: { min: 0, max: 1, default: 1, doc: 'Dusk light level of sky-garden breaks' },
  setback: { min: 0, max: 8, default: 0, doc: 'Metres the upper fifth of a tower steps back' },
  roofDir: { min: -1, max: 360, default: -1, doc: 'Compass bearing a slanted or lattice crown slopes down toward; -1 = auto' },
};

// wall, trim, accent, glass, frame
type Pal = [Hex, Hex, Hex, Hex, Hex];
const PAL: Record<Style, Pal[]> = {
  classic: [
    ['#cfc8b8', '#dad6cc', '#b8a58a', '#4c5a5e', '#c9c7c0'], ['#d3d1c9', '#dad8d0', '#b9a877', '#51605f', '#8a8c88'],
    ['#c9b6a4', '#d8d1c4', '#a8826c', '#4b5655', '#cfcac0'], ['#c8c3b2', '#d6d3c8', '#9a9884', '#485856', '#6f7470'],
  ],
  slab: [
    ['#cbc9c1', '#d8d6cf', '#6f7c78', '#4f5f60', '#8c9090'], ['#c8bba6', '#d6d0c4', '#8a7462', '#55615f', '#7a7670'],
    ['#bfc3c2', '#d5d6d2', '#5d6a78', '#4c5b66', '#8a8e92'], ['#c4ccc8', '#d8d8d4', '#8d9a9e', '#50605f', '#5a5e60'],
    ['#cbbfa9', '#b9b0a0', '#6d655c', '#4f5856', '#6a665f'],
  ],
  modern: [
    ['#b9b6ae', '#cfcdc7', '#454a50', '#4a565e', '#3a3d40'], ['#a9aba8', '#c9c9c5', '#5a5048', '#4b585c', '#34373a'],
    ['#bdb7ac', '#66686a', '#7d6652', '#4d5a60', '#35383a'], ['#c6c5c0', '#d4d3ce', '#5c6670', '#4b5a64', '#40444a'],
    ['#8f8d88', '#b5b1a8', '#3f4245', '#4a5560', '#303336'],
  ],
  luxury: [
    ['#9da2a4', '#b8b9b6', '#6f7478', '#5a6e7e', '#a3a6a8'], ['#8a8f92', '#a6a9ab', '#55595c', '#66788a', '#8d9194'],
    ['#5c5f62', '#7a7c7e', '#3e4144', '#5d6a70', '#4a4c4f'], ['#9a9186', '#b3aa9c', '#6b6156', '#5c6664', '#8a7a66'],
    ['#a8aba8', '#c8c9c6', '#70767a', '#4f6168', '#b0b2b0'],
  ],
  serviced: [['#c9c4b8', '#d6d3ca', '#7a6f62', '#4a5a60', '#5c5a56'], ['#b8b5ae', '#cfccc5', '#6a6158', '#4c5a62', '#46484a']],
  lowrise: [
    ['#d2cfc6', '#8a7b6a', '#6d5545', '#46525a', '#3c3e40'], ['#c4b8a8', '#d6d2c8', '#55585c', '#47535a', '#40444a'],
    ['#cfcac0', '#7d3f33', '#5d4036', '#44484a', '#5a3e32'], ['#bfc0bb', '#d4d4d0', '#5e6062', '#4a565c', '#3a3c3e'],
  ],
};
const TILES: Hex[] = ['#a05e48', '#8c5a4a', '#9a6850', '#56705f', '#7a5c50'];

const ERAS: [Style, RegExp][] = [
  ['luxury', /Marina Bay (Residences|Suites)|One Shenton|V on Shenton|Altez|The Clift|South Beach|Canninghill|OUE Twin Peaks|Lumiere|One Pearl Bank|Newport|Sky ?Suites|Icon Village|One Marina Gardens|Promenade Peak|Midtown Bay|Robinson Suites/i],
  ['serviced', /Serviced|Ascott|Somerset [A-Z]|Oakwood|Citadines|Fraser|Great World|Dorsett|Shangri|Habyt|Condotel|Park Avenue/i],
  ['modern', /Rivière|Rivergate|River (Green|Modern)|Irwell Hill|Avenir|Martin Modern|The M$|Belle Vue|Futura|8 Saint Thomas|Robertson Opus|Espada|Starlight Suites|Luma|Leonie Parc|Concourse Skyline|Grange Infinite|Martin Place|The Watermark|One Bernam|TMW Maxwell|Collective|The Landmark|Boutiq|Lloyd Sixty|Spottiswoode|Sky Everton|Onze|76 Shenton|St\. Thomas Suites|Centennia|Paterson Suites|Lumos|Wharf Residence|River Place|Sophia Residence|336 River|One Devonshire|Rise @ Oxley|Haus On Handy|Hill House|The Botanic/i],
  ['classic', /Costa Rhu|Riverwalk|Aspen Heights|Riveria|Pebble Bay|Sanctuary Green|Water Place|UE Square|Mirage Tower|Mill Point|Melrose Park|Yong An Park|Horizon Towers|Leonie (Gardens|Towers|Condotel)|Euro-Asia Court|Emerald Park|The Imperial|Sam Kiang|Harvest Mansion|Orchard Court|Kellock Lodge|Rivershire|Beaumont|Wilmer|The Regency|Arcadia|The Abode/i],
  ['slab', /Urbana|Oleanas|Tiara|Cosmopolitan|Trillium|Regalia|Regency House|Claremont|Metz|Paterson|Grange|Beacon|Arris|Pier at Robertson|La Crystal|Leonie Hill/i],
];

/** Hand-picked looks for the towers residents recognise. */
const KNOWN: [RegExp, Partial<Params>][] = [
  [/Marina One/i, { pattern: 'ribbon', win: [0.98, 0.5], sill: 0.3, wall: '#b4b0a6', trim: '#c8c4ba', frame: '#8a8478', accent: '#6a645a', glass: '#4c5658', roofline: 'parapet', roofH: 0, fins: [0, 0], glowMode: 'none', x: { balc: 2, balcShare: 0.9, rail: 'solid', sky: 0, crown: 'none', podium: 0, green: 0.8 } }],
  [/Marina Bay Residences/i, { roofline: 'slanted', roofH: 16, mat: 'glass', pattern: 'mullion', fins: [0, 0], trim: '#7d93a8', wall: '#4f6378', frame: '#8fa2b4', accent: '#4b5d70', glass: '#4f6f90', glowMode: 'crown', glow: '#cfdcff', lit: 0.2, warm: 0.35, x: { balc: 0.6, balcShare: 0.1, sky: 0, skin: 'banded', roofDir: 236 } }],
  [/Marina Bay Suites/i, { mat: 'glass', pattern: 'mullion', roofline: 'flat', roofH: 0, fins: [0, 0], ledge: 0.3, wall: '#8f9aa4', trim: '#c4c8ca', frame: '#9aa0a4', accent: '#7d8d9a', glass: '#566c84', glowMode: 'none', lit: 0.2, warm: 0.6, x: { balc: 0.6, balcShare: 0.1, crown: 'none', sky: 0, skin: 'stagger' } }],
  [/South Beach/i, { fins: [0, 0], pattern: 'mullion', wall: '#a4a8aa', trim: '#b8bbbc', frame: '#aeb3b6', accent: '#5d666e', glass: '#56677c', roofH: 16, glowMode: 'crown', glow: '#ffe6c8', lit: 0.18, warm: 0.6, x: { balc: 0.8, balcShare: 0.25, sky: 3, crown: 'frame', skin: 'screen', green: 0.3 } }],
  [/One Shenton/i, { fins: [0, 0.8], pattern: 'grid', trim: '#8b8d8e', wall: '#707172', frame: '#8c8e90', accent: '#6a5d52', glass: '#5a6268', roofH: 12, glowMode: 'soffit', glow: '#ffb866', x: { balc: 1.5, balcShare: 0.45, sky: 2, skin: 'ribs', crown: 'stepped' } }],
  [/V on Shenton/i, { pattern: 'grid', fins: [0, 0], win: [0.94, 0.7], sill: 0.2, roofline: 'crown', roofH: 14, ledge: 0.9, wall: '#a3a4a2', trim: '#cfd0cc', frame: '#9c9e9e', accent: '#4a4c4e', glass: '#3c444a', glowMode: 'soffit', glow: '#ffd9a8', lit: 0.2, x: { balc: 1.6, balcShare: 0.65, sky: 2, crown: 'frame', green: 0.5, skin: 'wave' } }],
  [/The Sail @ Marina Bay/i, { mat: 'glass', pattern: 'grid', fins: [0, 0], roofline: 'slanted', roofH: 14, wall: '#7c8894', trim: '#9aa4ae', frame: '#8a96a2', accent: '#6a7682', glass: '#56697e', glowMode: 'crown', glow: '#d8e4ff', lit: 0.2, warm: 0.7, x: { skin: 'sail', sky: 0, podium: 0, crown: 'auto' } }],
  [/Altez/i, { pattern: 'grid', wall: '#6d7276', trim: '#a4a8aa', frame: '#b4b8ba', accent: '#45494c', glass: '#55626a', roofH: 14, glowMode: 'none', x: { balcShare: 0.5, sky: 1, skin: 'checker', crown: 'lattice' } }],
  [/Sky ?Suites/i, { pattern: 'mullion', wall: '#5c6064', trim: '#b9bcbc', frame: '#c2c4c4', accent: '#3f4346', glass: '#56646e', roofH: 16, glowMode: 'none', x: { sky: 2, skin: 'wave', crown: 'blade' } }],
  [/The Clift/i, { pattern: 'grid', wall: '#55585a', trim: '#8a8478', frame: '#3c3f42', accent: '#4a4c4e', glass: '#4e5a60', roofH: 10, glowMode: 'none', x: { balc: 1.4, balcShare: 0.4, sky: 2, skin: 'stagger', crown: 'blade' } }],
  [/Canninghill/i, { roofH: 12, glowMode: 'none', glass: '#3e4a50', x: { skin: 'ribs', crown: 'lantern' } }],
  [/Midtown Bay/i, { wall: '#8c8f90', trim: '#c8c8c4', frame: '#b8b8b4', roofH: 8, glowMode: 'none', glass: '#6a7070', x: { skin: 'stagger', crown: 'lantern' } }],
  [/Concourse Skyline/i, { wall: '#c4c6c2', trim: '#d4d4ce', accent: '#6a7880', glass: '#5a6e7a', glowMode: 'none', x: { crown: 'stepped' } }],
  [/Costa Rhu/i, { roofline: 'hip', roofMat: 'clay', roof: '#9c5c4a', wall: '#d2cfc6', trim: '#dad8d1', accent: '#c2b090', frame: '#cfcdc6', x: { balc: 1.2, balcShare: 0.2, rail: 'solid', ac: 0.1, green: 0.2 } }],
  [/Riverwalk/i, { roofline: 'parapet', roofH: 6, roofMat: 'membrane', roof: '#8f8d88', wall: '#d2cfc4', win: [0.5, 0.5], trim: '#dad8d0', accent: '#cfc6ae', frame: '#8d8a82', glowMode: 'wash', x: { crown: 'lantern', rail: 'solid', skin: 'slot', balc: 1.3, balcShare: 0.35 } }],
  [/Riveria|Mill Point/i, { roofline: 'hip', roofMat: 'clay', roof: '#587565' }],
  [/Horizon Towers|Leonie Gardens|Yong An Park|Melrose Park|The Imperial|Euro-Asia|Orchard Court/i, { roofline: 'parapet', roofH: 0, roofMat: 'membrane', roof: '#85827c', x: { crown: 'none', balc: 1.5, rail: 'solid', balcShare: 0.5, ac: 0.3, green: 0.3 } }],
];

const nameOf = (s: SrcBuilding) => `${s.name ?? ''} ${s.site ?? ''}`.trim();
export const isKnown = (s: SrcBuilding) => /Robinson Suites/i.test(nameOf(s)) || KNOWN.some(([re]) => re.test(nameOf(s)));

function pickStyle(s: SrcBuilding, h: number, r: Rng): Style {
  const n = nameOf(s).replace(/\s+/g, ' ');
  if (h < 17) return 'lowrise';
  if (/house|detached/.test(s.type) && h < 20) return 'lowrise';
  if (/serviced|ascott/i.test(n)) return 'serviced';
  for (const [st, re] of ERAS) if (re.test(n) || re.test(s.site ?? '')) return st;
  const tiled = s.roofMat === 'roof_tiles' || s.parts.some((p) => /gabled|hipped|pyramidal/.test(p.roofShape ?? ''));
  if (tiled) return h > 110 ? 'modern' : 'classic';
  if (s.roofMat === 'grass') return h > 130 ? 'luxury' : 'modern';
  if (s.mat === 'glass' || ((s.district === 'cbd' || s.district === 'marina-bay') && h > 120) || h > 145) return 'luxury';
  if (s.year) return s.year < 1999 ? 'classic' : s.year < 2011 ? 'slab' : 'modern';
  const k = r.next() + (s.mat === 'concrete' ? -0.2 : 0) + (/mansion|lodge|court|gardens?$/i.test(n) ? -0.25 : 0) + (s.roofMat || /suites|residences|\d/i.test(n) || h > 80 ? 0.2 : 0);
  return k < 0.25 ? 'classic' : k < 0.65 ? 'slab' : 'modern';
}

/** Blocks of one estate share a look. */
export function estateSeed(s: SrcBuilding): number {
  return hashStr(s.site || s.name || (s.h < 17 ? `${Math.floor(s.c[0] / 90)}_${Math.floor(s.c[1] / 90)}` : s.id));
}

export function condoDefaults(s: SrcBuilding, h: number, _rng: Rng, hint: Override): Partial<Params> {
  const r = new Rng(estateSeed(s));
  const auto = pickStyle(s, h, r);
  const style = hint.style && (STYLES as readonly string[]).includes(hint.style) ? (hint.style as Style) : auto;
  const [wall, trim, accent, glass, frame] = PAL[style][r.int(0, PAL[style].length - 1)];
  const o: Partial<Params> & { x: Record<string, number | string> } = {
    style, wall: jitterHex(wall, r, 3), trim, accent, glass, frame, mat: 'plaster', floor: 3.1, gf: h > 60 ? 7 : h > 30 ? 6 : 4.5,
    bay: 3.8, win: [0.68, 0.58], sill: 0.2, pattern: 'punched', group: 1, split: [2, 1], recess: 0.25, wear: 0.35,
    roof: r.pick(['#7d7b76', '#8a877f', '#716f6b']), roofMat: 'membrane', roofline: 'crown', roofH: 5, top: 'auto', base: 'lobby', arcade: 3.5,
    lit: r.range(0.16, 0.26), warm: r.range(0.55, 0.9), glow: '#ffc98a', glowMode: 'none', interior: 'home', label: (s.name ?? s.site ?? '').replace(/^Former .*/, ''), x: {},
  };
  const pod = h > 70 && s.parts.length === 1 && s.area > 1100 && r.chance(0.3) ? 3 : 0;
  const set = (v: Partial<Params>) => Object.assign(o, v);
  switch (style) {
    case 'classic':
      set({ floor: 3.0, bay: 3.9, win: [0.6, 0.55], sill: 0.25, split: [2, 2], wear: 0.5, roofline: 'hip', roofH: 5, roofMat: 'clay', roof: r.pick(TILES), arcade: 3, glowMode: r.chance(0.4) ? 'wash' : 'none', glow: '#ffbd78',
        x: { balc: 1.4, balcShare: r.range(0.2, 0.35), rail: r.chance(0.6) ? 'solid' : 'metal', ac: 0.3, crown: 'auto', podium: pod, sky: 0, green: 0.3 } });
      break;
    case 'slab':
      set({ floor: 3.0, bay: 4, win: [0.7, 0.62], sill: 0.2, split: [3, 1], wear: 0.35, roofH: r.range(4, 6),
        x: { balc: r.range(1.7, 2.2), balcShare: r.range(0.35, 0.5), rail: r.pick(['glass', 'glass', 'metal']), ac: 0.7, crown: r.chance(0.7) ? 'frame' : 'pergola', podium: pod, sky: h > 100 ? 1 : 0, green: 0.35 } });
      break;
    case 'modern':
      set({ floor: 3.15, bay: 4.2, pattern: 'grid', win: [0.84, 0.78], sill: 0.1, split: [3, 1], wear: 0.18, ledge: 0.6, recess: 0.4, roofH: r.range(4.5, 7), glowMode: 'soffit',
        x: { balc: r.range(1.8, 2.4), balcShare: r.range(0.4, 0.55), rail: 'glass', ac: 0.8, crown: r.chance(0.5) ? 'pergola' : 'frame', podium: pod, sky: h > 95 ? 1 : 0, green: r.range(0.4, 0.8) } });
      break;
    case 'luxury':
      set({ floor: 3.4, gf: 8, bay: 4.5, mat: 'glass', pattern: r.pick(['grid', 'mullion', 'grid'] as const), win: [0.92, 0.84], sill: 0.08, split: [3, 1], wear: 0.1, ledge: 0.7,
        fins: r.chance(0.4) ? [0, 0.6] : [0, 0], roofH: clamp(h * 0.05, 6, 12), arcade: 4.5, glowMode: r.pick(['crown', 'crown', 'soffit'] as const), glow: r.pick(['#ffd7a8', '#f1e6d8', '#dfe8ff']), warm: 0.68,
        x: { balc: r.range(1.3, 1.9), balcShare: r.range(0.35, 0.6), rail: 'glass', ac: 0.35, crown: 'frame', podium: h > 100 && s.parts.length === 1 && s.area > 1400 ? 3 : 0, sky: h > 130 ? r.int(1, 2) : 0, green: 0.45 } });
      break;
    case 'serviced':
      set({ floor: 3.2, gf: 6.5, bay: 4.5, win: [0.72, 0.62], sill: 0.2, wear: 0.25, interior: 'hotel', lit: 0.4, warm: 0.85, roofline: 'crown', roofH: 4, arcade: 4,
        x: { balc: 1.1, balcShare: 0.5, rail: r.pick(['glass', 'metal']), ac: 0.2, crown: 'pergola', podium: 0, sky: 0, green: 0.4 } });
      break;
    case 'lowrise': {
      const walk = s.area > 260 || h > 12.5, pitched = r.chance(walk ? 0.35 : 0.45);
      const pal = PAL.lowrise[pitched ? r.pick([0, 2, 1]) : r.pick([0, 1, 3])];
      set({ wall: pal[0], trim: pal[1], accent: pal[2], glass: pal[3], frame: pal[4], floor: walk ? 3.1 : 3.4, gf: walk ? 3.6 : 3.8, bay: walk ? 4 : 3.4,
        pattern: pitched ? 'punched' : 'grid', win: pitched ? [0.6, 0.52] : [0.78, 0.72], sill: pitched ? 0.28 : 0.12, wear: pitched ? 0.4 : 0.22,
        roofline: pitched ? 'hip' : 'parapet', roofH: pitched ? 2.6 : 0, roofMat: pitched ? 'clay' : 'membrane', roof: pitched ? r.pick(TILES) : '#827f79', base: 'plain', arcade: walk ? 1.5 : 2.2,
        x: { balc: 1.3, balcShare: 0.35, rail: pitched ? 'metal' : 'glass', ac: 0.4, crown: 'auto', podium: 0, sky: 0, green: 0.55 } });
      break;
    }
  }
  let known = false;
  if (style !== auto && style === 'modern' && /Robinson Suites/i.test(nameOf(s))) { known = true; o.x.skin = 'boxes'; }
  if (style === auto) {
    const n = nameOf(s);
    for (const [re, k] of KNOWN) if (re.test(n)) { known = true; const { x, ...rest } = k; Object.assign(o, rest, { x: { ...o.x, ...x } }); }
  }
  // Unfitted towers get a varied silhouette; fitted ones keep the look they were fitted against.
  if (!known && !Object.keys(hint).length && h > 60 && (style === 'luxury' || style === 'modern' || style === 'slab')) {
    const v = new Rng(estateSeed(s) ^ 0x5f3a);
    if (style === 'luxury') { o.x.crown = v.pick(['frame', 'stepped', 'lantern', 'blade', 'lattice']); o.x.skin = v.pick(['stack', 'stack', 'curtain', 'ribs', 'checker', 'banded']); }
    else if (v.chance(0.5)) o.x.crown = v.pick(['stepped', 'lantern', 'blade']);
    if (style !== 'slab' && v.chance(0.5)) o.x.setback = v.range(2.5, 5);
    if (o.x.crown !== 'frame' && o.x.crown !== 'pergola') { o.roofH = clamp(h * v.range(0.06, 0.1), 6, 16); o.roofline = 'crown'; }
    // Crown lighting is reserved for fitted and named towers.
    if (o.glowMode === 'crown' || o.glowMode === 'soffit') o.glowMode = 'none';
    o.x.litSky = 0.4;
    if (style === 'luxury') { o.glass = v.pick(['#3a4248', '#7c8690', '#3f6290', '#5a5e5a', '#4c5c6c', '#6c6458']); }
  }
  if (!known && !Object.keys(hint).length && (o.glowMode === 'crown' || o.glowMode === 'soffit')) o.glowMode = 'none';
  o.roofH = Math.min(o.roofH!, Math.max(1.5, h * 0.2));
  for (const k in o.x) if (typeof o.x[k] === 'number') o.x[k] = Math.round((o.x[k] as number) * 100) / 100;
  return o;
}
