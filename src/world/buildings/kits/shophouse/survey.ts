// Character of the streets along the Chinatown and river tracks, and houses recorded from street photographs.
import type { FontFace } from '../../core/sink';
import type { Hex, Pattern, SrcBuilding } from '../../core/types';
import type { Fit } from './fitout';
import type { RoomName } from './interiors';
import type { Crown, Style } from './styles';
import { CHINATOWN, H, QUAY } from './survey-streets';

/** Quiet streets where signs stay small and the walkway stays in shade. */
export const isQuiet = (street: string | null | undefined) => /^(Amoy|Stanley|Gemmill|Boon Tat)/.test(street ?? '');

/** Trading streets with their own habits. */
export type Row = 'bridge' | 'circular' | 'canal' | 'quay' | 'ayer';

export function rowOf(s: SrcBuilding): Row | null {
  const st = s.street ?? '', [x, z] = s.c;
  if (st === 'South Bridge Road') return z > -80 && z < 200 ? 'bridge' : null;
  if ((st === 'Telok Ayer Street' && z < 170) || (st === 'Club Street' && x > -720) || (st === 'Neil Road' && z < 340)) return 'ayer';
  if (QUAY[s.id]) return 'quay';
  if (st === 'Circular Road') return 'circular';
  if (st === 'North Canal Road') return 'canal';
  if (st === 'Boat Quay') return 'quay';
  return null;
}

/** Where the name goes: a board on the apron, letters fixed to the wall, a board on the beam, or nowhere. */
export type SignAt = 'apron' | 'wall' | 'beam' | 'none';
/** Things left in the five-foot way. */
export type Prop = 'bin' | 'bins' | 'pots' | 'grove' | 'cafe' | 'cover' | 'menu' | 'rack';

export interface House {
  style: Style; floors: number; gf?: number; floor?: number;
  /** wall, trim, joinery, accent */
  c: [Hex, Hex, Hex, Hex];
  crown: Crown; group: number; win?: [number, number]; sill?: number; split?: [number, number];
  pattern?: Pattern; arch?: 'round' | 'seg'; open?: number; orn?: number; pier?: Hex;
  /** coloured surround behind the windows */
  surround?: Hex;
  /** width of that surround in metres, for a single wide window */
  rim?: number;
  /** opaque infill of the window, such as closed timber panels */
  pane?: Hex;
  /** the side of the corner house is a blank wall */
  blank?: boolean;
  /** name printed on the awning slope */
  slope?: string;
  /** balustraded balcony on the top floor */
  loggia?: boolean;
  /** sunshade over each window */
  hood?: boolean;
  flat?: boolean;
  /** canvas colour, 'tile' for a green tiled canopy, or absent for none */
  awn?: Hex | 'tile';
  /** canvas hung beneath a tiled canopy */
  under?: Hex;
  ink?: Hex;
  sign?: SignAt; board?: [Hex, Hex]; signW?: number; signH?: number;
  name?: string; sub?: string; face?: FontFace; blade?: string; bladeAt?: 'L' | 'R';
  /** second paint colour over the first-floor windows */
  panel?: Hex;
  /** lettering above the first-floor windows */
  upper?: string; upperInk?: Hex;
  fit?: Fit;
  /** pre-rendered room behind the front, by its name in the rooms catalogue */
  room?: RoomName;
  props?: Prop[]; cover?: Hex;
  /** metres the top floor stands behind the front */
  back?: number;
  /** how the top floor differs */
  top?: Partial<House>;
  /** colour of the sunshade, 'tile' for a green tiled one, 'stripe' for a striped blind */
  shade?: Hex | 'tile' | 'stripe';
  /** baluster colour */
  rail?: Hex;
  /** raised jack roof on the ridge */
  jack?: boolean;
  roof?: Hex; flank?: Hex;
  /** lettering on the parapet */
  crest?: string;
  bladeC?: [Hex, Hex];
  /** one front across the whole lot */
  whole?: boolean;
  /** no dining shelter across the promenade */
  bare?: boolean;
}

const W: Hex = '#e8e6e0';

const onCheong = H('transitional2', 4, 'W 2f6a3a 2c3430 2f6a3a', 'parapet', 2, { gf: 4.3, floor: 3.7, win: [0.7, 0.6], sill: 0.24, split: [2, 4], orn: 0.35, flat: true, awn: '#1f5a52', sign: 'apron', signW: 0.3, signH: 1.0, board: ['#2f6a3a', '#e0c070'], name: '安昌', sub: 'On Cheong', fit: 'jewel', props: ['bin'] });
const tinSing = (crown: Crown, o: Partial<House> = {}) => H('transitional2', 2, 'W e8b830 4fae8e 2f7a5a', crown, 2, { gf: 4.0, floor: 3.8, pattern: 'shutter', open: 0, orn: 0.4, win: [0.95, 0.5], sill: 0.22, sign: 'none', fit: 'jewel', name: 'Tin Sing Goldsmiths', ...o });
const euYanSang = H('late', 3, 'e8e0cc e8e0cc 7a2a30 b04a4a', 'parapet', 3, { gf: 4.4, floor: 4.3, arch: 'round', open: 1, orn: 0.8, sign: 'none', fit: 'office', name: 'The Great Room', props: ['bin'] });
const endHouse = H('transitional2', 3, 'C C 1f5a5c 1f5a5c', 'eave', 3, { gf: 4.0, floor: 3.8, loggia: true, open: 1, pattern: 'shutter', orn: 0.3, win: [0.9, 0.66], sill: 0.14, awn: '#b8b0a4', ink: '#b8b0a4', sign: 'none', fit: 'bar' });

/**
 * Keyed by geo id. On Circular Road the footprints sit one lot from the street numbers,
 * so each record follows the footprint that matches the photographed house.
 */
export const SURVEY: Record<string, House> = {
  // South Bridge Road, odd side
  w172768812: H('deco', 2, 'W W e0deda c8484a', 'stepped', 3, { pane: '#f0eee8', split: [2, 2], gf: 4.2, floor: 5.0, win: [0.8, 0.3], sill: 0.14, orn: 0.2, panel: '#c8484a', sign: 'beam', board: ['#c42a38', '#f4f0ea'], signH: 1.0, name: 'Kenko', sub: 'Massage · Reflexology · Spa', upper: 'Kenko', upperInk: '#f6f2ec', face: 'script', fit: 'salon', props: ['bins'] }),
  w172768838: H('transitional2', 2, 'd23c40 d23c40 8a4a30 d23c40', 'parapet', 1, { gf: 4.2, floor: 5.0, win: [0.66, 0.32], sill: 0.2, split: [5, 3], orn: 0.2, sign: 'wall', board: ['#d23c40', '#f0d040'], signH: 1.0, name: '无名缘米粉', sub: 'Warming Rice Noodle', pane: '#8a4a30', upper: '擂茶', upperInk: '#b8d870', fit: 'kopi' }),
  w172768842: tinSing('parapet', { upper: 'Tin Sing Goldsmiths', upperInk: '#8a6a30', props: ['bin'] }),
  w172768852: tinSing('pediment', { upper: '天成金莊', upperInk: '#6a4a2a' }),
  w172768855: tinSing('parapet'),
  w172769012: H('late', 3, 'e6dcc4 e6dcc4 d8d8d4 b8ac98', 'parapet', 2, { gf: 4.3, floor: 3.9, open: 0, orn: 0.5, sign: 'none', fit: 'office' }),
  w172769013: H('late', 3, '2a9ad0 2a9ad0 2a8ac0 d8e4e8', 'parapet', 2, { gf: 4.3, floor: 3.9, open: 0, orn: 0.6, sign: 'beam', board: ['#e0e0dc', '#2a2a2a'], name: 'Atasbid', sub: 'Online Auction', face: 'bold', fit: 'textile', props: ['grove'] }),
  w172769014: H('late', 3, '2a9ad0 2a9ad0 2a8ac0 d8e4e8', 'parapet', 2, { gf: 4.3, floor: 3.9, open: 0, orn: 0.6, sign: 'wall', board: ['#2a9ad0', '#e8eef0'], name: '德教會紫經閣', signW: 0.75, signH: 0.6, fit: 'office', props: ['pots'] }),
  w172769030: { ...onCheong, props: ['bin', 'pots'] },
  w172769032: { ...onCheong, blade: '安昌', bladeAt: 'L' },
  w172769034: H('transitional', 3, 'dcc49a dcc49a a83a40 a83a40', 'eave', 3, { gf: 4.3, floor: 4.0, open: 0, orn: 0.2, sill: 0.28, win: [0.9, 0.55], pier: '#8a5a50', awn: '#9a5a50', ink: '#d8c8b0', sign: 'apron', signH: 1.3, board: ['#9a7a70', '#d8c090'], name: '發當 HENG FATT', sub: 'Pawnshop Pte Ltd', fit: 'jewel' }),
  w172769036: H('late', 2, 'W 9a8a68 8a8478 9a8a68', 'eave', 3, { gf: 4.3, floor: 4.4, arch: 'seg', open: 0, orn: 0.6, surround: '#9a8a68', slope: '金裕源', pier: '#9a8458', sill: 0.26, win: [0.86, 0.6], awn: '#24222c', ink: '#d8b060', sign: 'apron', signW: 0.5, signH: 1.0, board: ['#a08a80', '#f0ece4'], name: '金裕源', sub: 'Kim Joo Guan', blade: '金裕源', bladeAt: 'R', fit: 'jewel', props: ['bin'] }),
  w172769039: H('transitional2', 3, 'W W e8e8e4 c8c8c4', 'parapet', 2, { gf: 4.3, floor: 3.5, win: [0.75, 0.5], sill: 0.3, split: [2, 3], orn: 0.1, hood: true, awn: '#6e5c58', ink: '#e8e0d8', slope: 'Madame Ooze', sign: 'wall', signH: 0.7, signW: 0.55, board: [W, '#8a8884'], name: 'Atelier', face: 'script', fit: 'cafe', props: ['bin', 'cafe'] }),
  w172769063: H('transitional', 3, 'e8e0cc e8e0cc 8a3030 d8d0bc', 'parapet', 1, { gf: 4.4, floor: 4.3, pattern: 'punched', win: [0.6, 0.4], sill: 0.25, split: [6, 3], orn: 0.3, sign: 'wall', signH: 0.5, board: ['#e8e0cc', '#b09a60'], name: 'The Great Room', fit: 'office' }),
  w172769067: euYanSang, w172769070: { ...euYanSang, props: [] }, w172769085: { ...euYanSang, props: [] },
  w172769087: H('modern', 3, 'W W 4a4e50 5a7a4a', 'parapet', 1, { gf: 4.2, floor: 3.8 }),
  w172769089: H('transitional', 3, 'W e8e8e4 4a4e50 b0b0ac', 'parapet', 2, { gf: 4.2, floor: 4.0, arch: 'round', open: 1, orn: 0.3 }),
  w172769091: H('late', 3, 'W 4fb0b4 e4e6e6 4fb0b4', 'parapet', 3, { gf: 4.2, floor: 4.2, arch: 'seg', open: 0, orn: 0.5, pier: '#d8dad8', awn: '#5a5654', sign: 'wall', signH: 0.35, signW: 0.6, board: [W, '#3a3a3a'], name: 'Goken Aesthetics Practice', face: 'bold', fit: 'salon' }),
  w172769094: H('late', 3, 'W 4fb0b4 e4e6e6 4fb0b4', 'parapet', 3, { gf: 4.2, floor: 4.2, arch: 'seg', open: 0, orn: 0.5, pier: '#d8dad8', awn: '#b4aca0', ink: '#b4aca0', sign: 'none', fit: 'cafe', props: ['bins', 'pots'] }),
  w172769111: H('late', 3, 'd8a060 a84a48 d4d8d8 a84a48', 'parapet', 2, { gf: 4.4, floor: 4.6, arch: 'seg', open: 0, orn: 0.6, surround: '#a84a48', sill: 0.16, win: [0.98, 0.66], awn: '#1c4a9a', ink: '#f0e8c8', sign: 'none', blade: '德信藥行', bladeAt: 'R', board: ['#6a2a30', '#f0e8d8'], name: 'Teck Soon', fit: 'herbs', props: ['rack'] }),
  w172769113: H('transitional', 2, 'e8b4c4 e8b4c4 8a4a5a d8a0b0', 'eave', 2, { blank: true, gf: 4.0, floor: 4.2, open: 0, orn: 0.2, sign: 'none' }),
  // even side
  w172769031: H('transitional', 2, 'a8a8a8 a8a8a8 7a3a3a 7a3a3a', 'eave', 2, { gf: 4.0, floor: 4.2, open: 0, orn: 0.2, awn: '#2a2a2c', sign: 'none', ink: '#2a2a2c', fit: 'cafe' }),
  w172769033: H('deco', 2, '8e9094 6a6c70 7a3a3a 8e9094', 'stepped', 2, { gf: 4.0, floor: 4.2, orn: 0.2 }),
  w172769035: H('transitional2', 2, '949496 6e6e70 7a3a3c 7a3a3c', 'eave', 2, { gf: 3.8, floor: 4.0, orn: 0.1, win: [0.8, 0.42], sill: 0.3, split: [2, 4], awn: '#a09c98', ink: '#a09c98', sign: 'none', blade: 'TAILORS', bladeAt: 'R', board: ['#e8e4dc', '#3a3a50'], fit: 'cafe', props: ['grove'] }),
  w172769037: H('deco', 2, 'b8683f 5e6064 8a3a34 5a7a5a', 'stepped', 1, { gf: 3.8, floor: 4.4, win: [0.72, 0.44], sill: 0.12, split: [6, 3], orn: 0.2, sign: 'beam', signH: 0.9, board: ['#3a4450', '#e8dcc8'], name: 'September', sub: 'Coffee', upper: '八馬茶業', upperInk: '#f0ece4', fit: 'cafe', props: ['bin'] }),
  w172769055: H('deco', 2, 'c4c6c8 5e6064 8a3a34 7a8a84', 'stepped', 1, { gf: 3.8, floor: 4.6, win: [0.6, 0.28], sill: 0.34, split: [6, 1], orn: 0.2, sign: 'wall', signH: 0.45, board: ['#c4c6c8', '#b03a40'], name: '杏花村汾酒', upper: '中國汾酒 China Fenjiu', upperInk: '#b03a40', fit: 'provisions' }),
  // Circular Road
  w172775266: H('transitional2', 3, 'W W 8a8a8c c8c8c8', 'parapet', 3, { gf: 4.0, floor: 3.8, orn: 0.2, awn: '#2c2c2e', sign: 'none', name: 'Proost', sub: 'Bar · Bistro', fit: 'bar' }),
  w172775268: H('transitional2', 3, 'c4c8c8 c4c8c8 6a8a8a 8a9a9a', 'pediment', 1, { gf: 4.0, floor: 3.8, win: [0.7, 0.45], sill: 0.25, split: [5, 2], hood: true, orn: 0.2, awn: '#2c2c2e', sign: 'none', name: 'XII Bar', fit: 'bar' }),
  w172775270: H('transitional2', 3, 'C C c8c8c4 d8ccb0', 'parapet', 1, { gf: 4.0, floor: 3.8, win: [0.7, 0.4], sill: 0.28, split: [6, 3], orn: 0.2, awn: '#3a3c44', sign: 'none', fit: 'dining' }),
  w172775272: H('transitional2', 3, 'C C d8d8d4 d8ccb0', 'eave', 2, { gf: 4.0, floor: 3.8, win: [0.75, 0.36], sill: 0.16, split: [2, 2], orn: 0.1, awn: '#b8343e', ink: '#f6f0ea', slope: 'wild child', sign: 'none', name: 'wild child', face: 'script', upper: '星綸 Sing Lun', upperInk: '#6a6e70', fit: 'dining', props: ['cover'], cover: '#4a3e44' }),
  w172775283: H('transitional', 3, 'C C 1c5e68 1c5e68', 'eave', 3, { gf: 4.0, floor: 3.8, arch: 'round', open: 0, orn: 0.3, win: [0.95, 0.66], loggia: true, awn: 'tile', under: '#2a3278', ink: '#f0ece0', sign: 'none', name: 'Quay House', fit: 'dining', props: ['cover'], cover: '#1c3c3a' }),
  w172775285: H('transitional2', 3, 'C C 1a6068 1a6068', 'eave', 1, { gf: 4.0, floor: 3.8, win: [0.52, 0.6], sill: 0.2, split: [4, 2], orn: 0.3, surround: '#1a6068', loggia: true, awn: 'tile', under: '#1a6a70', ink: '#f0ece0', sign: 'none', name: 'Kulnari', fit: 'bar', props: ['cover'], cover: '#1c3c3a' }),
  w172775289: endHouse,
  w126012528: { ...endHouse, awn: undefined, sign: undefined, fit: undefined },
  // North Canal Road
  w172775367: H('transitional2', 3, 'ecd4cc f0ece8 f0ece8 d8b8b0', 'eave', 1, { gf: 4.0, floor: 3.6, win: [0.75, 0.45], sill: 0.28, split: [4, 2], orn: 0.3, sign: 'apron', signH: 1.0, board: ['#f0ece8', '#c03030'], name: '源生 馬標燕窩', sub: 'Guan Sang Co · Horse Brand', fit: 'provisions' }),
  w172775371: H('transitional2', 3, 'W d8dcd4 5a4a40 c8dcc0', 'parapet', 1, { gf: 4.0, floor: 3.6, orn: 0.1, panel: '#b8d0ae', win: [0.8, 0.36], sill: 0.26, split: [5, 2], sign: 'apron', signH: 0.85, board: ['#3a9a40', '#f0e8c0'], name: 'Aayisha Briyani House', face: 'script', fit: 'dining' }),
  w172775158: H('transitional2', 3, 'W W 3a3a3c d8d8d8', 'parapet', 1, { gf: 4.0, floor: 3.6, orn: 0.1, hood: true, win: [0.75, 0.36], sill: 0.28, split: [4, 2], sign: 'none', upper: '成', upperInk: '#2a2a2a', fit: 'cafe' }),
  w172775166: H('transitional', 3, 'e0c890 e0c890 5a4030 c8b080', 'eave', 2, { gf: 4.0, floor: 3.6, open: 0, orn: 0.2 }),
  w172775174: H('modern', 3, 'd8c8a0 2a2a2a 2a2a2a 2a2a2a', 'parapet', 1, { gf: 4.0, floor: 3.8, sign: 'beam', board: ['#222224', '#f0f0f0'], name: 'The Offshore', fit: 'cafe' }),
  w172775182: H('transitional2', 3, 'dcdcdc dcdcdc 3a3a3c c0c0c0', 'parapet', 1, { gf: 4.0, floor: 3.8, sign: 'beam', board: ['#c83a2a', '#f4f0e8'], name: 'Hock Lam Beef', fit: 'kopi' }),
  w172775342: H('transitional', 3, 'b85a68 b85a68 5a3a3a a04a58', 'eave', 2, { gf: 4.0, floor: 3.6, open: 0, orn: 0.2 }),
  w126514915: H('late', 3, 'W W d8d8d4 c8c0b0', 'eave', 3, { gf: 4.2, floor: 4.0, arch: 'round', open: 0, orn: 0.6, sign: 'none' }),
  w126514941: H('late', 3, 'W W d8d8d4 c8c0b0', 'eave', 2, { gf: 4.2, floor: 4.0, arch: 'round', open: 0, orn: 0.5, awn: 'tile', sign: 'none' }),
  w172021029: H('transitional2', 3, 'W W 3a3a3c d8d8d4', 'parapet', 2, { gf: 4.2, floor: 4.0, orn: 0.2, sign: 'none' }),
  ...QUAY, ...CHINATOWN,
};

export const houseOf = (s: SrcBuilding): House | undefined => SURVEY[s.id];

/** Lowest eave among lowered houses near `s`, so neighbours keep their party walls down to it. */
export function loweredEave(s: SrcBuilding): number {
  const [x, z] = s.c;
  if (x > -640 && x < -420 && z > -440 && z < -320) return 10.5; // North Canal Road
  if (x > -870 && x < -820 && z > 65 && z < 105) return 12; // 255 South Bridge Road
  if (x > -570 && x < -500 && z > 90 && z < 150) return 7.5; // Telok Ayer Street
  return 99;
}

/** Boat Quay houses with room for a dining shelter across the 14 m promenade; the southern tip meets the road. */
export const hasShelter = (s: SrcBuilding) => !SURVEY[s.id]?.bare && s.c[1] < -318 && s.c[1] > -640 && s.c[0] < -345;
export const SHELTER = { from: 6, to: 11, eave: 3.5, rise: 0.5 };
