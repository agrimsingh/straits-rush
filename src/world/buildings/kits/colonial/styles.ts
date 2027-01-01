import { Rng, clamp, hashStr, jitterHex, obb } from '../../core/geom';
import type { Knob, Override, Params, Pattern, Roofline, SrcBuilding, XValue } from '../../core/types';

export const STYLES = ['palladian', 'arcade', 'bungalow', 'deco', 'interwar', 'chapel', 'monument'] as const;
export type Style = (typeof STYLES)[number];

export const KNOBS: Record<string, Knob> = {
  portico: { values: ['auto', 'none', 'pediment', 'porch', 'colonnade', 'verandah'], default: 'auto', doc: 'front centrepiece: pedimented portico, carriage porch, full-width colonnade; verandah opens the upper floors' },
  eaves: { min: 0, max: 2.2, default: 0.6, doc: 'roof overhang in metres' },
  jack: { min: 0, max: 1, default: 0, doc: '>=0.5 adds a raised jack roof on the main hip' },
  shutters: { min: 0, max: 1, default: 0, doc: 'share of windows with louvred shutters' },
  rainbow: { min: 0, max: 1, default: 0, doc: 'multicoloured shutters across bays' },
  tower: { values: ['auto', 'none', 'spire', 'cupola', 'belfry', 'clock', 'lantern'], default: 'auto', doc: 'modest tower or rooftop lantern' },
  ornament: { min: 0, max: 1, default: 0.6, doc: 'rustication, quoins, brackets, balusters' },
  centerpiece: { values: ['none', 'tinted'], default: 'none', doc: '`tinted` raises a colonnaded pavilion over long fronts, with frame-coloured columns and accent-coloured eaves' },
  hall: { values: ['none', 'pier', 'club', 'streamline', 'cinema', 'station', 'mission', 'cathedral', 'chambers', 'suites', 'clan', 'gatehouse'], default: 'none', doc: '`cinema`: rounded triangular former cinema with a glazed drum between the flank facing `front` and the next. `station`: brick wedge with a domed entrance corner toward `front`. `mission`: church block with four corner towers and a Chinese roof over `front`. `cathedral`: Gothic cathedral with spire, assembled from its mapped parts. `chambers`: colonnaded customs house with giant pilasters, an attic band and a domed corner rotunda. `suites`: four-storey shuttered block between rusticated piers with an arched carriage entrance. `clan`: row of Chinese halls between scalloped gables, entered from the short end toward `front`. `gatehouse`: mosque whose small mapped gate, or front, carries twin tiered minarets. `pier`: one-storey arcaded hall under a gabled roof on a lit clerestory, `front` toward the gable end. `club`: bungalow clubhouse with bracketed eaves, columned porch, raised plinth and low end wings. `streamline`: smoothly curved deco house with a glazed extension toward `front`' },
  civic: { values: ['none', 'floodlit', 'rusticated', 'temple', 'rotunda', 'clocktower', 'link'], default: 'none', doc: 'per-part civic treatment. `floodlit`: walls washed up their full height in `glow`, porticos kept on every part. `rusticated`: the same over an `accent`-coloured ground storey with white trim. `temple`: the part is a portico of free columns on a `gf`-high podium under a pediment (`bay` spacing, `group` 2 pairs the end columns, `win` width >= 0.7 glazes the back wall). `rotunda`: drum, floodlit dome and lantern. `clocktower`: full-size clock tower with an arched entrance bay. `link`: glazed link under a flat canopy' },
  form: { values: ['none', 'stripped', 'mosque', 'modern'], default: 'none', doc: 'treatment over the base style. `stripped`: inter-war block with broad steel windows in recessed vertical strips over deep ground-floor openings. `mosque`: paired minarets and a crenellated frontispiece. `modern`: post-war church block with a cross-bearing fin' },
  arch: { values: ['auto', 'round', 'pointed', 'flat'], default: 'auto', doc: 'head of openings' },
};

export const RAINBOW = ['#555a94', '#4a6a9c', '#5890a4', '#568e80', '#5e9062', '#c8a856', '#c08258', '#ae5a4e'];

// wall trim frame accent [mat]
type Pal = [string, string, string, string, ('brick' | 'stone' | 'timber')?];
const W = '#d6d4cd';
const PAL: Record<Style, Pal[]> = {
  palladian: [['#d2c094', W, '#d0cec6', '#bdb6a6'], ['#cfcdc5', W, '#44584a', '#aaa69c'], ['#c6bfae', '#d4cfc4', '#3f4a50', '#a39c8e', 'stone'], ['#d1c9b5', W, '#5c4a3a', '#b5ad9b']],
  arcade: [['#cfcdc6', W, '#3f5c48', '#a8a498'], ['#cfc6b0', '#d8d3c6', '#66543f', '#bfa676'], ['#d1bf8e', '#d8d2c1', '#3d5a42', '#b8ad94'], ['#cbbfb0', '#d6d1c6', '#7a4334', '#a9806a']],
  bungalow: [['#d2d0c9', '#33312e', '#cdcac2', '#33312e'], ['#d3d1cb', '#8d8a83', '#d2d0c9', '#8d8a83'], ['#cfc8b6', '#d8d4ca', '#41604b', '#8a5a44'], ['#8a5c48', '#d4cfc4', '#cfcac0', '#6b4636', 'brick'], ['#c9c2ae', '#5e4634', '#5a7a63', '#5e4634']],
  deco: [['#cfd0cc', '#8ea2ab', '#52676f', '#a06c64'], ['#cfc8b5', '#d8d5cc', '#3c3f41', '#3c3f41'], ['#7f5b47', '#d2cdbf', '#cfcabe', '#5c4334', 'brick'], ['#c8c9b4', '#d8d6cc', '#4f6a5c', '#7d9483']],
  interwar: [['#d0d0cc', '#d8d8d4', '#4c5450', '#a8a8a4'], ['#cbc8c0', '#d6d4ce', '#5a5048', '#aaa69e', 'stone'], ['#d2cec4', W, '#46525a', '#aeaaa0']],
  monument: [['#d6d5d0', '#dcdbd6', '#8a7a58', '#b4b3ae', 'stone']],
  chapel: [['#d3d2cd', '#dad9d4', '#bdbbb4', '#b08a45'], ['#d2cab6', '#d9d5ca', '#8a6a48', '#a89878'], ['#cfcfcb', '#d8d7d2', '#4f6558', '#b3b1aa']],
};
const STRIPPED: Pal[] = [['#dcdcd8', '#e0e0dc', '#6a6e6c', '#b4b4b0'], ['#dad8d0', '#e0ded8', '#5e5650', '#b0aca4'], ['#d8dad9', '#e0e1e0', '#56606a', '#aeb2b4']];
const MOSQUE: Pal[] = [['#f0dcc0', '#f2e6d2', '#5a4a3a', '#b4846e'], ['#d8d8b4', '#e8e4d0', '#4a5a40', '#8c9668'], ['#e6e2d6', '#eae8e0', '#4f6a58', '#b8ac94']];
const MODERN: Pal[] = [['#d4d0c4', '#dad8d0', '#8a8e8c', '#b8a48c'], ['#d0d2cc', '#dadad4', '#6a7478', '#9aa6a4']];
const CLAY = ['#a0624a', '#94593f', '#a8705a', '#8a5a50', '#9c6a52'];

interface Base { floor: number; gf: number; bay: number; win: [number, number]; sill: number; pattern: Pattern; split: [number, number]; group?: number; arcade: number; roofline: Roofline; x: Record<string, XValue> }
const BASE: Record<Style, Base> = {
  palladian: { floor: 5.2, gf: 5, bay: 4.4, win: [0.34, 0.6], sill: 0.15, pattern: 'arched', split: [2, 3], arcade: 3, roofline: 'hip', x: { portico: 'pediment', eaves: 0, ornament: 0.8, arch: 'round' } },
  arcade: { floor: 4.7, gf: 4.7, bay: 4, win: [0.4, 0.6], sill: 0.16, pattern: 'arched', split: [2, 3], arcade: 2.8, roofline: 'hip', x: { portico: 'none', eaves: 0.6, ornament: 0.6, shutters: 0.3, arch: 'round' } },
  bungalow: { floor: 4.1, gf: 4, bay: 4, win: [0.33, 0.66], sill: 0.14, pattern: 'punched', split: [2, 3], arcade: 0, roofline: 'hip', x: { portico: 'porch', eaves: 1.3, jack: 1, shutters: 0.8, ornament: 0.5, arch: 'flat' } },
  deco: { floor: 3.9, gf: 4.3, bay: 4.2, win: [0.74, 0.48], sill: 0.25, pattern: 'punched', split: [2, 2], group: 3, arcade: 0, roofline: 'parapet', x: { portico: 'none', eaves: 0, ornament: 0.6, arch: 'flat' } },
  interwar: { floor: 4.4, gf: 4.6, bay: 5.8, win: [0.8, 0.6], sill: 0.2, pattern: 'punched', split: [2, 3], group: 3, arcade: 0, roofline: 'parapet', x: { portico: 'none', eaves: 0, ornament: 0.7, shutters: 0.5, arch: 'flat' } },
  monument: { floor: 6, gf: 5, bay: 4, win: [0, 0], sill: 0, pattern: 'blank', split: [1, 1], arcade: 0, roofline: 'flat', x: { portico: 'none', eaves: 0, ornament: 0.5, arch: 'flat' } },
  chapel: { floor: 8, gf: 5.5, bay: 4.6, win: [0.36, 0.56], sill: 0.24, pattern: 'arched', split: [2, 4], arcade: 3, roofline: 'gable', x: { portico: 'none', eaves: 0.4, tower: 'spire', ornament: 0.7, arch: 'pointed' } },
};

/** Known heritage buildings: [style, storeys, outward bearing of the main front (0 = auto), params]. */
export interface Known { s: Style; n?: number; f?: number; h?: number; c?: string; p?: Partial<Params> }
const kc = (wall: string, trim: string, frame: string, accent: string) => `${wall} ${trim} ${frame} ${accent}`;
const K: [RegExp, Known][] = [
  [/^The Arts House/, { s: 'palladian', n: 2, f: 128, c: kc('#d3bf8c', W, '#d2d0c9', '#c4bcae'), p: { glowMode: 'wash', roof: '#9c5d48', x: { tower: 'lantern', ornament: 1 } } }],
  [/Old Civil District Court/, { s: 'palladian', n: 2, f: 127, c: kc('#d2c49e', W, '#d2d0c9', '#c4bcae') }],
  [/Capitol Kempinski/, { s: 'arcade', n: 3, f: 32, c: kc('#d0d0cc', '#dad9d3', '#c9c7c0', '#9a978f'), p: { roofline: 'parapet', roofMat: 'membrane', roof: '#85827b', arcade: 3.2, group: 2, win: [0.66, 0.6], pattern: 'punched', glowMode: 'wash', x: { portico: 'pediment', eaves: 0, shutters: 0, ornament: 1, arch: 'round' } } }],
  [/Capitol Building/, { s: 'arcade', n: 3, c: kc('#d0d0cc', '#dad9d3', '#c9c7c0', '#9a978f'), p: { group: 2, win: [0.62, 0.6], x: { shutters: 0, ornament: 0.9 } } }],
  [/Capitol Theatre/, { s: 'interwar', n: 6, c: kc('#cfcabf', '#d8d5cd', '#6a6a66', '#b0aa9e'), p: { lit: 0.5, x: { shutters: 0 } } }],
  [/Cricket Club/, { s: 'bungalow', n: 2, f: 210, h: 17, c: kc('#d4d2cc', '#8c8982', '#5e6c74', '#8c8982'), p: { group: 1, bay: 4.4, win: [0.36, 0.5], sill: 0.2, split: [2, 3], wear: 0.5, roof: '#a8654e', lit: 0.55, glowMode: 'wash', glow: '#ffd09a', x: { hall: 'club', jack: 0, eaves: 1.5, shutters: 0.8, ornament: 0.75, portico: 'porch' } } }],
  [/Hill Street Police/, { s: 'interwar', n: 6, f: 118, c: kc('#c2c4c4', '#cecec9', '#3f6f6a', '#a6a7a4'), p: { roof: '#7d8a78', glow: '#ffc78a', x: { rainbow: 1, shutters: 0.8, ornament: 1 } } }],
  [/Fort Canning Centre/, { s: 'arcade', n: 2, f: 258, c: kc('#d3c08f', '#d8d2c2', '#d4d0c4', '#b8ad94'), p: { glow: '#ffd2a0', roof: '#94604a', arcade: 2.6, group: 1, x: { portico: 'verandah', eaves: 1.1, shutters: 0, arch: 'flat' } } }],
  [/Armenian Heritage Gallery/, { s: 'bungalow', n: 2, f: 117, c: kc('#d3d2cd', '#302f2e', '#cfcdc8', '#302f2e'), p: { roof: '#8a5550', roofH: 3.2, x: { portico: 'colonnade', shutters: 1, jack: 1, eaves: 1.2 }, arcade: 2.8 } }],
  [/Armenian Church/, { s: 'chapel', f: 118, c: kc('#d5d4cf', '#dad9d4', '#bdbbb5', '#b9b7b1'), p: { roofMat: 'clay', roof: '#8a5a52', roofline: 'hip', roofH: 3, win: [0.3, 0.5], bay: 3.4, arcade: 3, x: { portico: 'colonnade', arch: 'round', tower: 'spire' } } }],
  [/CHIJMES Hall/, { s: 'chapel', f: 305, c: kc('#d4d4d0', '#dadad6', '#c4c4c0', '#b8864a'), p: { label: 'IHS', glow: '#ffe0c0' } }],
  [/Former Dormitories/, { s: 'arcade', n: 2, c: kc('#cec6b2', '#d8d2c3', '#b8b0a0', '#c2a676'), p: { pattern: 'punched', roof: '#9a5c40', x: { portico: 'pediment', shutters: 0, eaves: 0.8 } } }],
  [/Caldwell House/, { s: 'palladian', n: 2, c: kc('#cfc8b6', '#d8d3c7', '#5d6a58', '#c2a676') }],
  [/Peranakan Museum/, { s: 'arcade', n: 3, f: 120, c: kc('#b9c2b6', '#d5d4ca', '#cfcfc6', '#c8b68c'), p: { roofline: 'parapet', roofMat: 'membrane', roof: '#85827b', arcade: 0, x: { eaves: 0, shutters: 0, ornament: 1 } } }],
  [/Central Fire Station/, { s: 'arcade', n: 3, c: kc('#94503e', W, '#d2d0c9', '#d4d1c9'), p: { mat: 'brick', roof: '#7a5a50', arcade: 2.6, x: { tower: 'cupola', ornament: 1, shutters: 0.4 } } }],
  [/Masonic Hall|Children's Museum|College of Medicine|Old St Joseph/, { s: 'palladian', n: 3, c: kc('#d1cfc8', W, '#4a4e50', '#b5b2aa') }],
  [/Old City Hall|Old Supreme Court/, { s: 'palladian', n: 4, f: 119, c: kc('#bcb5a6', '#c9c2b3', '#4a4c4c', '#a39c8e'), p: { mat: 'stone', roof: '#6a6a64', x: { portico: 'colonnade' } } }],
  [/National Museum|Raffles|Asian Civilisations|Victoria Theatre/, { s: 'palladian', c: kc('#d2d0c9', W, '#4a5a52', '#b8b4aa') }],
  [/Cathedral of the Good Shepherd/, { s: 'chapel', f: 307, c: kc('#d2c8b0', '#d8d4ca', '#5a4c40', '#bcae94'), p: { roofMat: 'clay', roof: '#9c6048', x: { arch: 'round' } } }],
  [/Saints Peter and Paul/, { s: 'chapel', c: kc('#d4cfbf', '#dad7cf', '#5c7a60', '#c0b48f') }],
  [/Catholic Archdiocese/, { s: 'bungalow', n: 2, c: kc('#d2cab6', '#d8d4ca', '#5a6a58', '#b8ae98'), p: { x: { jack: 0, portico: 'colonnade' }, arcade: 2.6 } }],
  [/Old Customs House/, { s: 'deco', n: 2, c: kc('#d0d0cc', '#d8d8d4', '#4a5054', '#8c9498'), p: { x: { ornament: 0.4 } } }],
  [/Waterboat House/, { s: 'deco', n: 3, f: 80, c: kc('#bdbdb8', '#cccbc6', '#b9bab6', '#7d8588'), p: { pattern: 'ribbon', win: [0.96, 0.45], sill: 0.3, group: 1, bay: 3.2, split: [2, 1], recess: 0.35, top: 'garden', lit: 0.75, interior: 'food', glowMode: 'wash', glow: '#ffcf96', label: 'THE FULLERTON WATERBOAT HOUSE', x: { ornament: 0.9, hall: 'streamline' } } }],
  [/Cenotaph/, { s: 'monument', c: kc('#d8d7d2', '#dcdbd6', '#8a7a58', '#b4b3ae'), p: { mat: 'granite', label: 'OUR GLORIOUS DEAD' } }],
  [/The Quadrant/, { s: 'deco', n: 3, c: kc('#cfcfca', '#c0bfb9', '#3c4043', '#6f7478') }],
  [/Clifford Pier$/, { s: 'arcade', n: 1, f: 93, h: 10.6, c: kc('#d2d0c8', '#d8d7d0', '#bdb9b0', '#b5b0a6'), p: { roofline: 'gable', roofH: 5, roof: '#b0674f', bay: 7, win: [0.65, 0.75], sill: 0.08, split: [2, 2], arcade: 0, gf: 4.6, lit: 0.85, warm: 1, interior: 'food', base: 'plain', glowMode: 'wash', glow: '#f0c080', x: { hall: 'pier', portico: 'none', shutters: 0, eaves: 0.5, ornament: 0.8 } } }],
  [/Recreation Club/, { s: 'palladian', n: 2, f: 207, c: kc('#cbc6bc', '#d6d2ca', '#b08a74', '#4f8078'), p: { roofMat: 'slate', roof: '#5a5f66', roofH: 2.8, pattern: 'punched', bay: 4.6, win: [0.4, 0.34], sill: 0.32, split: [2, 2], arcade: 0, base: 'plain', glowMode: 'wash', glow: '#c8a478', lit: 0.55, x: { centerpiece: 'tinted', arch: 'flat', eaves: 1 } } }],
  [/NCO Club|Old Command Block/, { s: 'bungalow', n: 2, c: kc('#cfd0cc', '#6e7074', '#3a3c40', '#6e7074'), p: { x: { jack: 0, portico: 'verandah', shutters: 0.2 }, arcade: 2.4 } }],
  [/MacDonald House/, { s: 'deco', n: 8, c: kc('#8a5442', '#c8bfb0', '#4a4c4c', '#b9ae9c'), p: { mat: 'brick' } }],
  [/Ogilvy|Family Justice Courts/, { s: 'interwar', p: { x: { shutters: 0 } } }],
  [/^Maxwell Chambers Suites$/, { s: 'interwar', n: 4, f: 53, h: 19, c: kc('#dcd8d0', '#e2ded6', '#6a4a3c', '#a8a49c'), p: { roofline: 'hip', roofMat: 'clay', roof: '#9a5e48', roofH: 2.6, glass: '#4a4c4c', base: 'plain', arcade: 0, top: 'none', lit: 0.5, glowMode: 'wash', glow: '#ffe2c0', label: 'MAXWELL CHAMBERS SUITES', x: { hall: 'suites', shutters: 0.8 } } }],
  [/^Maxwell Chambers$/, { s: 'interwar', n: 4, f: 51, h: 18, c: kc('#e2e2de', '#e6e6e2', '#4c5450', '#b4b4b0'), p: { roofline: 'hip', roofMat: 'clay', roof: '#a8604a', roofH: 2.1, glass: '#3e4648', base: 'plain', arcade: 0, top: 'none', lit: 0.45, glowMode: 'wash', glow: '#ffe4c4', label: 'MAXWELL CHAMBERS', x: { hall: 'chambers', form: 'stripped', shutters: 0 } } }],
  [/^Old Thong Chai/, { s: 'palladian', n: 2, f: 125, h: 12, c: kc('#e4e2dc', '#e6e4de', '#6a2622', '#b08a3c'), p: { roofline: 'gable', roofMat: 'clay', roof: '#55565a', roofH: 3.6, base: 'plain', arcade: 0, glowMode: 'wash', glow: '#ffd8a8', label: 'THONG CHAI', x: { hall: 'clan', portico: 'none' } } }],
  [/^Masjid Jamae/, { s: 'arcade', n: 2, f: 119, h: 10, c: kc('#8fae84', '#e4e6dc', '#3e5a44', '#a08a50'), p: { roofline: 'hip', roofMat: 'clay', roof: '#8e5a48', roofH: 2.5, base: 'plain', arcade: 0, lit: 0.7, glowMode: 'wash', glow: '#fff0d8', label: 'MASJID JAMAE', x: { hall: 'gatehouse', form: 'mosque', portico: 'none', tower: 'none' } } }],
  [/Flutes at the Fort/, { s: 'bungalow', n: 2 }],
  [/Ascott Raffles/, { s: 'deco', c: kc('#c4b39a', '#d2c8b4', '#5a5048', '#8a7a66'), p: { mat: 'stone', win: [0.7, 0.5], glowMode: 'wash', lit: 0.5 } }],
  [/^Fairfield Methodist Church/, { s: 'deco', n: 4, f: 55, h: 20.5, c: kc('#f8f6f0', '#d8b040', '#eef0ee', '#e8c4ac'), p: { glass: '#5c86b4', roof: '#8a8780', top: 'plant', lit: 0.12, warm: 0.5, glowMode: 'wash', glow: '#fff0dc', label: 'FAIRFIELD METHODIST CHURCH', wear: 0.15, x: { hall: 'cinema' } } }],
  [/^Jinrikisha Station/, { s: 'arcade', n: 2, f: 36, h: 12.8, c: kc('#9e7a66', '#d8d5cc', '#d6d4cc', '#8fa89c'), p: { mat: 'brick', roofH: 2.8, roof: '#a65e44', glass: '#4c5a60', pattern: 'punched', arcade: 0, base: 'plain', lit: 0.75, glowMode: 'wash', glow: '#ffb060', label: '1903', x: { hall: 'station' } } }],
  [/^Telok Ayer Chinese Methodist Church/, { s: 'chapel', f: 184, h: 21, c: kc('#dad8d2', '#dcdad4', '#6e3a36', '#c8923c'), p: { roofMat: 'clay', roof: '#a65a48', wear: 0.2, arcade: 0, base: 'plain', glowMode: 'wash', glow: '#ffd8a8', label: 'CHINESE METHODIST CHURCH', x: { hall: 'mission', tower: 'none' } } }],
  [/^Saint Andrew's Cathedral/, { s: 'chapel', f: 209, h: 63, c: kc('#d8d8d4', '#dcdcd8', '#d8d8d4', '#c8c8c4'), p: { roofMat: 'slate', roof: '#5c5e62', glass: '#6a4a2a', arcade: 0, base: 'plain', glowMode: 'wash', glow: '#ffb060', x: { hall: 'cathedral' } } }],
  [/The Fullerton Hotel/, { s: 'palladian', p: { x: { portico: 'colonnade' } } }],
];

const kcache = new Map<string, Known | null>();
export function known(src: SrcBuilding): Known | null {
  let k = kcache.get(src.id);
  if (k !== undefined) return k;
  k = null;
  const n = src.name ?? '';
  for (let i = K.length - 1; i >= 0; i--) if (K[i][0].test(n)) { k = K[i][1]; break; }
  if (!k && src.site === 'CHIJMES') k = { s: 'arcade', n: src.area > 1400 ? 1 : 2, c: kc('#d2d0ca', '#dad9d4', '#9a968e', '#b7b1a5'), p: { roof: '#9a5c40', arcade: 0, x: { shutters: 0 } } };
  if (!k && src.site === 'Parliament House') k = { s: 'palladian', c: kc('#d2cfc7', W, '#8a8d8c', '#b6b2a8'), p: { x: { portico: 'colonnade', arch: 'flat' } } };
  if (!k && src.year === 1899 && src.c[0] > 40 && src.c[0] < 260 && src.c[1] < -1250) k = { s: 'arcade', c: kc('#d2d0c9', W, '#4a5a52', '#b8b4aa') };
  kcache.set(src.id, k);
  return k;
}
export const isStyle = (s: unknown): s is Style => (STYLES as readonly string[]).includes(s as string);

const isMosque = (s: SrcBuilding) => /masjid|mosque|durgha|dargah|surau|keramat|muslim/i.test(`${s.type} ${s.name ?? ''}`);
/** Annexes behind a mosque share its name but do not face its street. */
const frontsAddress = (s: SrcBuilding) => !s.street || s.parts.some((q) => q.edges?.some((e) => e.street === s.street));
/** Post-war churches, and undated ones mapped with four or more storeys, are blocks rather than naves. */
const isModernChurch = (s: SrcBuilding, h: number) => { const y = s.year ?? 0, lv = s.levels ?? 0; return s.parts.length === 1 && !/cathedral/i.test(s.name ?? '') && (y >= 1940 ? lv >= 3 || h > 14 : !y && lv >= 4 && h > 14); };

function pickStyle(s: SrcBuilding, h: number, r: Rng): Style {
  const name = s.name ?? '', t = `${s.type} ${s.use ?? ''}`, y = s.year ?? 0, lv = s.levels ?? 0;
  if (/memorial/.test(t)) return 'monument';
  if (isMosque(s) || /synagogue|temple/i.test(t + name)) return 'arcade';
  if ((/church|chapel/i.test(t + name) || s.typology === 'worship') && isModernChurch(s, h)) return 'deco';
  if (/church|cathedral|chapel/i.test(t + name) || ((s.typology === 'worship' || /worship/.test(t)) && !/religious/.test(s.type))) return 'chapel';
  if (/^(house|detached|bungalow|semidetached_house)$/.test(s.type)) return 'bungalow';
  if (h > 30) return 'interwar';
  if (s.area > 3000 && y >= 1920) return 'arcade';
  if (y >= 1950 && y < 1975) return 'deco';
  if (y >= 1930 && y < 1975) return y >= 1935 || lv <= 2 ? (r.chance(0.7) ? 'deco' : 'interwar') : lv >= 4 || h > 16 ? 'interwar' : r.pick(['arcade', 'deco', 'arcade'] as const);
  if (h > 22 || (lv >= 4 && h > 13)) return y >= 1920 || !y ? 'interwar' : 'palladian';
  if (/museum|court|government|civic|theatre|hall|archives|\bgallery|institution/i.test(t + ' ' + name) && s.area > 400 && h < 30) return 'palladian';
  // narrow terraced lots in the old town are arcaded blocks, not free-standing houses
  if (s.area < 450 && h < 12 && !s.places?.length) return s.conserved && /chinatown|tanjong-pagar|cbd/.test(s.district) && s.parts[0]?.edges?.some((e) => e.abut >= 3) ? 'arcade' : 'bungalow';
  if (y >= 1924 && r.chance(0.3)) return 'deco';
  const q = r.next();
  return q < (s.district === 'civic' ? 0.3 : 0.15) ? 'palladian' : q < 0.9 || h > 13 ? 'arcade' : 'bungalow';
}

/** Civic landmarks carry no shopfronts, whatever tenants are mapped inside. */
export const civic = (s: SrcBuilding) => /Supreme Court|City Hall|Victoria Theatre|Museum|Parliament|The Arts House|Cathedral|Cenotaph|National Gallery|Court$/i.test(s.name ?? '') || s.site === 'Parliament House';

/** Whether restaurants, bars and shops justify storefronts. */
export function commercial(s: SrcBuilding, st: Style) {
  if (st === 'chapel' || st === 'monument' || /Clifford Pier$|Waterboat House/.test(s.name ?? '') || civic(s) || s.typology === 'worship') return 0;
  const n = (s.places ?? []).filter((p) => p.food || /restaurant|cafe|bar|pub|bakery|shop|retail|fast|dessert|coffee|conv|store/i.test(p.cat)).length;
  return n >= (st === 'palladian' ? 4 : 3) || (n > 0 && /commercial|retail/.test(s.type)) ? n : 0;
}

export const PITCH: Record<Style, number> = { palladian: 0.45, arcade: 0.5, bungalow: 0.55, deco: 0.45, interwar: 0.42, chapel: 0.95, monument: 0.5 };

export function colonialDefaults(s: SrcBuilding, h: number, r0: Rng, hint: Override): Partial<Params> {
  const kn = known(s);
  // terraced slivers and site clusters share one look
  const r = s.site || s.area < 160 ? new Rng(hashStr(s.site ?? `${Math.round(s.c[0] / 80)},${Math.round(s.c[1] / 80)}`)) : r0;
  const auto = kn?.s ?? pickStyle(s, h, r);
  const st: Style = isStyle(hint.style) ? hint.style : auto;
  const use = kn && kn.s === st ? kn : null;
  const B = BASE[st], extra = use?.p ?? {};
  const fr = new Rng(hashStr(s.id) ^ 0x2f0a);
  // overrides that shape the facade keep the plain style; colour-only ones keep the generated form
  const handShaped = (['pattern', 'win', 'bay', 'sill', 'split', 'group', 'arcade', 'roofline', 'recess'] as const).some((q) => hint[q] !== undefined) || Object.keys(hint.x ?? {}).length > 0;
  const autoForm = use ? String(extra.x?.form ?? 'none') : handShaped ? 'none' : st === 'arcade' && isMosque(s) && frontsAddress(s) ? 'mosque' : st === 'deco' && (s.typology === 'worship' || /church|chapel/i.test(`${s.type} ${s.name ?? ''}`)) ? 'modern' : st === 'interwar' && h < 26 && fr.chance(0.65) ? 'stripped' : 'none';
  let form = typeof hint.x?.form === 'string' ? hint.x.form : autoForm;
  if (form === 'stripped' && ((hint.group ?? 1) > 1 || Number(hint.x?.rainbow) > 0)) form = 'none';
  const base = r.pick(PAL[st]);
  const pal: Pal = use?.c ? (use.c.split(' ') as Pal) : form === 'stripped' ? fr.pick(STRIPPED) : form === 'mosque' ? fr.pick(MOSQUE) : form === 'modern' ? fr.pick(MODERN) : base;
  const x: Record<string, XValue> = { ...B.x, form };
  const hotel = /hotel/.test(s.type + (s.use ?? ''));
  const comm = commercial(s, st);
  const o = obb(s.poly), per = s.poly.reduce((a, q, i) => { const n = s.poly[(i + 1) % s.poly.length]; return a + Math.hypot(n[0] - q[0], n[1] - q[1]); }, 0);
  const span = Math.min(o.hv, (2 * s.area) / Math.max(per, 1) * 1.35);
  let roofline: Roofline = extra.roofline ?? B.roofline;
  let pattern = extra.pattern ?? B.pattern;
  let group = extra.group ?? B.group ?? 1, win = extra.win ?? B.win;
  if (hint.group === undefined && ((hint.win && hint.win[0] < 0.55) || (hint.pattern && !/punched|arched|shutter/.test(hint.pattern)))) group = 1;
  if (!use) {
    if (st === 'arcade') { if (r.chance(0.45)) x.portico = 'verandah'; else if (r.chance(0.5)) x.shutters = 0.7; if (r.chance(0.35)) x.portico = 'pediment'; }
    if (st === 'bungalow' && r.chance(0.4)) x.jack = 0;
    if (st === 'chapel' && r.chance(0.3)) { x.arch = 'round'; x.tower = 'cupola'; }
    if (st === 'interwar' && r.chance(0.5)) x.shutters = 0;
    if (st === 'palladian' && r.chance(0.4)) x.tower = 'lantern';
    if (st === 'deco' && group > 1 && r.chance(0.5)) { group = 2; win = [0.66, 0.5]; }
    if (/synagogue/i.test(s.type)) { roofline = 'gable'; pattern = 'arched'; }
  } else Object.assign(x, extra.x);
  x.form = form;
  const shaped: Partial<Params> = {};
  if (form === 'stripped') { group = 1; win = [0.5, 0.6]; pattern = 'punched'; x.shutters = 0; x.arch = 'flat'; Object.assign(shaped, { bay: fr.range(4.6, 5.6), sill: 0.22, split: [4, 3], recess: 0.25, arcade: 0, wear: 0.18 }); }
  if (form === 'mosque') { roofline = 'parapet'; pattern = 'arched'; x.portico = 'none'; x.shutters = 0; x.arch = 'pointed'; x.tower = 'none'; x.eaves = 0; x.ornament = 0.8; win = [0.3, 0.55]; Object.assign(shaped, { arcade: 0, top: 'none', sill: 0.2, base: 'plain', bay: 4.6 }); }
  if (form === 'modern') { group = 1; win = [0.4, 0.7]; Object.assign(shaped, { bay: 3.2, sill: 0.15, split: [2, 3], interior: 'civic', top: 'none' }); }
  if (Number(hint.x?.shutters) >= 0.6 || Number(hint.x?.rainbow) > 0) pattern = pattern === 'arched' ? pattern : 'shutter';
  const slate = st === 'chapel' && x.arch === 'pointed';
  const flat = roofline === 'parapet' || roofline === 'flat';

  // vertical stack: keep storey heights plausible
  let roofH = flat ? 0 : extra.roofH ?? clamp(span * PITCH[st], 1.4, st === 'chapel' ? 7 : 4.5);
  if (st === 'chapel' && extra.roofH === undefined) roofH = Math.min(roofH, Math.max(2.5, h * 0.4));
  let n = use?.n ?? Math.round(s.levels ?? 0);
  const y = s.year ?? 0;
  if (st === 'chapel' || st === 'monument') n = 1;
  else if (form === 'mosque') n = clamp(n || Math.round(h / 5), 1, 2);
  else if (form === 'modern' && n >= 2) n = Math.min(n, 8);
  // estimated heights carry no storey count; pre-war houses of this kind rarely pass two
  else if (!n && !use && s.hSrc === 2 && y && y < 1920 && h <= 20 && !/office|hotel/.test(s.type)) n = h > 16 && s.area > 1500 ? 3 : 2;
  else {
    if (n < 1 || (!use?.n && (h / n < 2.9 || h / n > 9))) n = Math.max(1, Math.round((h - roofH * 0.6) / B.floor));
    // a roof inside a very tight body would squash the storeys
    if (roofH && (h - roofH) / n < 3.2) roofH = clamp(h - n * 3.4, 1.2, roofH);
  }
  n = Math.min(n, 30);
  const body = Math.max(2.6, h - roofH);
  const floor = st === 'chapel' ? clamp(body, 2.4, 12) : clamp(body / n, 2.4, 12);
  const gf = st === 'chapel' ? clamp(body * 0.6, 3, 5.5) : floor;
  let arcade = extra.arcade ?? B.arcade;
  if (s.area < 200 || per < 60 || span < 5 || body < 3.4 || (st === 'chapel' && x.arch !== 'pointed')) arcade = extra.arcade ?? 0;
  if (!use && st === 'bungalow' && r.chance(0.3) && s.area > 250) { arcade = 2.4; x.portico = 'colonnade'; }
  const lit = st === 'chapel' ? 0.55 : hotel || comm ? 0.45 : st === 'bungalow' ? 0.3 : 0.28;
  const grand = form !== 'none' || st === 'palladian' || st === 'chapel' || st === 'interwar' || st === 'monument' || (s.conserved && s.area > 500 && r.chance(0.6));
  if ((hint.roofline === 'flat' || hint.roofline === 'parapet') && !extra.roof) roofline = hint.roofline;
  const roofCol = extra.roof ?? (flat ? '#83817b' : slate ? '#55595f' : jitterHex(r.pick(CLAY), r, 6));
  const j = use ? 0 : 4;
  return {
    style: st, floors: n, floor, gf, bay: B.bay, win, sill: B.sill, pattern, split: B.split, group, recess: 0.3,
    mat: pal[4] ?? 'plaster', wall: use ? pal[0] : jitterHex(pal[0], r, j), trim: pal[1], frame: pal[2], accent: pal[3], glass: '#3c4446',
    wear: st === 'deco' ? 0.35 : r.range(0.22, 0.34), roofline, roofH, roofMat: flat ? 'membrane' : slate ? 'slate' : 'clay', roof: roofCol,
    top: flat && st !== 'monument' ? 'auto' : 'none', base: st === 'monument' ? 'blank' : comm ? 'shops' : st === 'bungalow' ? 'plain' : arcade ? 'arcade' : 'plain', arcade,
    lit, warm: 0.88, glow: '#f0c08a', glowMode: grand ? 'wash' : 'none', interior: hotel ? 'hotel' : st === 'bungalow' ? 'home' : st === 'interwar' || st === 'deco' ? 'office' : 'civic',
    label: '', ...shaped, ...extra, x: { ...x, floors: n },
  };
}
