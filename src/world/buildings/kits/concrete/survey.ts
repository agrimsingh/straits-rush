// Facades read from street photographs of buildings along the race routes.
import type { FacadeSpec } from '../../core/facade';
import type { Scan } from '../../core/scans';
import type { Hex, Params, Pattern, WallMat } from '../../core/types';
import type { Scheme, Topper } from './character';

/** Layout and finish of one composed facade. */
export interface Dress {
  scheme: Scheme;
  wall: Hex; trim?: Hex; accent?: Hex; glass: Hex; frame?: Hex;
  /** head-on reflectance of the glazing */
  f0?: number;
  mat?: WallMat; scan?: Scan;
  pat?: Pattern; bay?: number; win?: [number, number]; sill?: number; split?: [number, number];
  /** colour of the shader's spandrel between openings; glass spandrels when unset on curtain walls */
  span?: Hex;
  /** solid margin at each end of a wall, metres */
  margin?: number;
  /** spacing and width of full-height piers, metres */
  every?: number; pier?: number;
  /** relief depth, metres */
  dep?: number;
  /** a solid band every N storeys, and its height */
  bandEvery?: number; bandH?: number;
  /** solid storeys at the head and foot of the body */
  head?: number; foot?: number;
  /** fixed variation 0..1 for the older schemes */
  v?: number;
  ac?: number;
  /** share of curtain-wall panels replaced by opaque infill in the wall colour */
  infill?: number;
  fx?: Partial<FacadeSpec>;
}

export interface Survey extends Dress {
  topper?: Topper;
  /** other treatment on walls facing within 35 degrees of a bearing */
  faces?: { at: number; d: Partial<Dress> }[];
  parts?: Record<string, Partial<Dress>>;
  /** ground storey */
  ground?: Hex; groundMat?: WallMat; round?: boolean;
  /** colour of the crown fascia */
  cap?: Hex; crown?: number;
  /** name board over the ground floor */
  sign?: { text: string; fg: Hex; bg?: Hex; at?: number; h?: number; /** 0..1 along the wall */ pos?: number; y?: number };
  p?: Partial<Params>;
  canopy?: number;
  /** hand-drawn treatment */
  special?: 'bangkok' | 'honglim' | 'canopy';
  roof?: Hex;
}

const ALU = '#9aa0a4', DARK = '#3c4044', TEAL = '#3f6e68', SLATE = '#4a5662';

const glassWall = (glass: Hex, o: Partial<Survey> = {}): Survey => ({ scheme: 'curtain', wall: '#c8ccce', glass, frame: ALU, f0: 0.3, mat: 'metal', ...o });

export const SURVEY: Record<string, Survey> = {
  // Cecil Street and Robinson Road
  w171995559: { scheme: 'strips', special: 'bangkok', wall: '#e2e5e6', trim: '#e6e9ea', accent: '#b9c0c6', glass: '#2e3640', frame: '#30363c', f0: 0.1, mat: 'metal', scan: 'paint',
    ground: '#dcdee0', groundMat: 'metal', topper: 'flat', p: { label: '', base: 'lobby', arcade: 0, gf: 4.6, lit: 0.4, warm: 0.4 }, canopy: 0 },
  w504809533: { scheme: 'bands', wall: '#d6d8d8', trim: '#dcdede', accent: '#8a8e92', glass: '#3a4454', frame: '#3a3e44', f0: 0.17, mat: 'metal', scan: 'paint',
    bay: 3, win: [0.97, 0.55], sill: 0.25, split: [2, 1], dep: 0.5, v: 0.5, margin: 0.6, ground: '#cfd1d2', groundMat: 'metal', topper: 'flat', crown: 3, ac: 0,
    parts: { w1566584725: { win: [0.97, 0.68], sill: 0.16, dep: 0.15, margin: 0.3 } },
    p: { base: 'lobby', lit: 0.2 } },
  w172024968: glassWall('#343c46', { wall: '#4a4e54', frame: '#4a4e54', f0: 0.16, bay: 1.5, win: [0.97, 0.92], split: [1, 2], fx: { capDepth: 0.2, frameW: 1.3 }, ground: '#3a3c40', groundMat: 'granite',
    faces: [{ at: 212, d: { scheme: 'bands', wall: '#d0d0cc', trim: '#d6d6d2', mat: 'plaster', scan: 'paint', glass: '#3a4048', frame: DARK, bay: 3, win: [0.97, 0.5], sill: 0.28, split: [2, 1], dep: 0.4, v: 0.5, margin: 0.5, fx: {} } }],
    topper: 'flat', p: { base: 'lobby', arcade: 0 } }),
  w172024967: glassWall('#3c7078', { frame: '#b4bcbc', f0: 0.4, bay: 1.5, win: [0.97, 0.9], split: [1, 2], fx: { frameW: 1.6, capDepth: 0.12 }, ground: '#8a8c8c', round: true,
    p: { label: '', arcade: 2.7, base: 'lobby' } }),
  w172024972: glassWall('#3a6a70', { frame: '#8e9a9a', f0: 0.36, bay: 1.5, win: [0.97, 0.9], split: [1, 2], margin: 0.8, wall: '#a8acac', ground: '#7a7c7c', topper: 'flat', crown: 2.5, p: { base: 'lobby' } }),
  w172270415: { scheme: 'bands', wall: '#b8b8b4', trim: '#c4c4c0', glass: '#3a5660', frame: DARK, f0: 0.16, mat: 'granite', bay: 3, win: [0.97, 0.55], sill: 0.25, dep: 0.3, v: 0.5, margin: 0.4, p: { label: '' } },
  w172024974: glassWall('#4a726c', { frame: '#a8b2b0', f0: 0.3, bay: 1.5, win: [0.97, 0.94], split: [1, 2], fx: { capDepth: 0.25, frameW: 1.4 }, ground: '#9a9e9e', p: { arcade: 0 } }),
  w171995555: { scheme: 'strips', wall: '#cfcfca', trim: '#d6d6d2', glass: '#3a424a', frame: DARK, f0: 0.12, mat: 'metal', scan: 'paint', pat: 'punched', bay: 3, win: [0.22, 0.7], sill: 0.15, split: [1, 1], dep: 0.1, margin: 1.5, ground: '#c8c8c4', groundMat: 'metal', topper: 'flat', crown: 3 },
  w171995552: { scheme: 'bands', wall: '#cfd0cc', trim: '#d6d6d2', glass: '#2e3a50', frame: DARK, f0: 0.14, mat: 'metal', scan: 'paint', bay: 3, win: [0.97, 0.5], sill: 0.28, dep: 0.35, v: 0.5, margin: 1.2, ground: '#3c3e42', groundMat: 'granite', topper: 'flat', crown: 3, p: { base: 'lobby' } },
  w172024973: { scheme: 'strips', wall: '#c4c2bc', trim: '#ceccc6', glass: '#3c4a52', frame: DARK, f0: 0.14, mat: 'granite', bay: 2, win: [0.55, 0.94], dep: 0.45, margin: 1.5, topper: 'flat', crown: 3,
    parts: { 'w172024973.base': { scheme: 'bands', wall: '#c4c2bc', trim: '#ceccc6', glass: '#3c4a52', frame: DARK, f0: 0.16, mat: 'granite', bay: 3, win: [0.97, 0.6], sill: 0.2, split: [2, 1], dep: 0.3, v: 0.5, margin: 0.5 } } },
  w172270399: glassWall('#4a6468', { frame: '#8e9698', f0: 0.28, ground: '#6a6c6e' }),
  w172270393: glassWall('#3c4a58', { frame: '#6a7078', f0: 0.24, ground: '#6a6c6e' }),
  // The Globe and the RHB tower beside it
  w407955319: glassWall('#48607a', { wall: '#d4d8da', trim: '#d8dcde', frame: '#9aa6b2', f0: 0.34, bay: 1.5, win: [0.97, 0.94], split: [1, 2], margin: 0.6, every: 6, pier: 0.9, dep: 0.3, topper: 'flat', crown: 2, p: { label: '' } }),
  w172025313: glassWall('#3a4e6c', { wall: '#c4c8ca', frame: '#6a7684', f0: 0.28, bay: 1.5, win: [0.97, 0.94], split: [1, 2], foot: 0.35, head: 0.35, ground: '#6a6c6e', groundMat: 'granite', round: true, p: { label: '', base: 'lobby', arcade: 2.5 } }),
  w172915364: { scheme: 'eggcrate', wall: '#d8dad8', trim: '#dedede', glass: '#3e4650', frame: DARK, f0: 0.16, mat: 'metal', scan: 'paint', bay: 3.4, win: [0.84, 0.62], sill: 0.2, split: [2, 1], dep: 0.7, v: 0.3, margin: 0.6, topper: 'flat', crown: 4, p: { label: '' } },
  w172025316: { scheme: 'bands', wall: '#c8c8c4', trim: '#d0d0cc', glass: SLATE, frame: DARK, dep: 0.3, v: 0.5, margin: 0.5, p: { label: '' } },
  // Cross Street and Telok Ayer
  w125836771: glassWall('#2a6e70', { wall: '#aeb4b6', frame: '#5e8a8c', f0: 0.36, bay: 1.5, win: [0.98, 0.96], split: [1, 4], fx: { frameW: 0.8, capDepth: 0.04, panelVar: 0.2 }, ground: '#9aa0a2', groundMat: 'metal', round: true,
    faces: [{ at: 300, d: { frame: '#c8d0d2', split: [1, 2], fx: { frameW: 1.8, capDepth: 0.1, frit: 0.5 }, trim: '#7aa8b0' } }],
    p: { label: '', arcade: 3.2, base: 'lobby', gf: 6 } }),
  w713903742: { scheme: 'panels', wall: '#b49490', trim: '#a88884', accent: '#7a6260', glass: '#3a3430', frame: '#4a3a32', f0: 0.12, mat: 'metal', scan: 'paint', foot: 1, ground: '#5a4a44', groundMat: 'granite', topper: 'flat',
    p: { label: '', base: 'lobby', arcade: 3.5, gf: 5.5 }, canopy: 0 },
  w738897381: { scheme: 'lattice', wall: '#dcdcd6', trim: '#e2e2dc', glass: '#4a5056', frame: '#c8c8c4', f0: 0.12, mat: 'plaster', bay: 3.6, win: [0.86, 0.7], sill: 0.2, split: [3, 1], dep: 0.3, margin: 0.4 },
  w171999299: glassWall('#7a848c', { wall: '#c8ccce', trim: '#d4d6d8', frame: '#6a6e72', f0: 0.45, bay: 1.5, win: [0.97, 0.96], split: [1, 1], infill: 0.6,
    fx: { frameW: 1.1, panelVar: 0.4, capDepth: 0.1 }, ground: '#4a4c50', groundMat: 'granite', p: { label: '' } }),
  w171999300: glassWall('#6a4636', { wall: '#c8c4bc', frame: '#8a8078', span: '#5e3a2c', f0: 0.18, bay: 1.5, win: [0.97, 0.55], split: [1, 1], fx: { freeSpandrel: true, frameW: 1.1, capDepth: 0.06 },
    // the mapped footprint takes in the end bay of the KPB Building
    faces: [{ at: 123, d: { wall: '#c0c0bc', trim: '#c8c8c4', glass: '#2a5058', frame: '#5a767a', span: undefined, f0: 0.18, mat: 'granite', win: [0.97, 0.9], split: [1, 2], fx: {}, margin: 1.2, dep: 0.3, foot: 0.5 } }],
    ground: '#c8c4bc', groundMat: 'stone', sign: { text: 'IOB BUILDING', fg: '#f0f0ec', bg: '#1e4aa0', at: 213, h: 1.8, pos: 0.8, y: -0.2 }, p: { label: '', base: 'lobby' } }),
  w171999291: glassWall('#2a5058', { wall: '#c0c0bc', trim: '#c8c8c4', frame: '#5a767a', f0: 0.18, mat: 'granite', bay: 1.5, win: [0.97, 0.9], split: [1, 2], every: 9, pier: 1.6, margin: 1.2, dep: 0.3, foot: 0.5, ground: '#bcbcb8', p: { base: 'lobby' } }),
  // Maxwell and Tanjong Pagar
  w47345222: glassWall('#34508a', { wall: '#dcdedc', trim: '#e0e2e0', frame: '#b0b4bc', span: '#3a4660', f0: 0.3, mat: 'metal', scan: 'paint', bay: 4.5, win: [0.97, 0.86], split: [3, 1], fx: { frameW: 2, capDepth: 0.15, structure: 0 },
    margin: 5, head: 1, dep: 0.6, topper: 'plant', p: { interior: 'office', lit: 0.25, label: '' } }),
  w171987820: { scheme: 'lattice', wall: '#d4d6d6', trim: '#dcdede', glass: '#4a6a6a', frame: '#a0a8a8', f0: 0.18, mat: 'metal', scan: 'paint', bay: 4.5, win: [0.8, 0.7], sill: 0.18, split: [3, 1], dep: 0.4, margin: 1, every: 0, topper: 'flat', p: { floor: 4.2 } },
  w117058629: { scheme: 'lattice', wall: '#d0d0cc', trim: '#d8d8d4', glass: '#444c52', frame: '#8a8c8c', f0: 0.14, bay: 3.6, win: [0.8, 0.62], sill: 0.22, split: [3, 1], dep: 0.5, margin: 0.8 },
  w171987823: { scheme: 'lattice', wall: '#d0d0cc', trim: '#d8d8d4', glass: '#444c52', frame: '#8a8c8c', f0: 0.14, bay: 3.6, win: [0.8, 0.62], sill: 0.22, split: [3, 1], dep: 0.5, margin: 0.8 },
  w172023453: { scheme: 'punched', wall: '#d8cfc0', trim: '#e0d8cc', glass: '#4a5658', frame: '#8a8a86', f0: 0.14, bay: 3.2, win: [0.55, 0.6], sill: 0.22, v: 0.2, dep: 0.3 },
  // Canal Road and Upper Cross Street
  w126520593: glassWall('#3e4650', { wall: '#4e545a', frame: '#8a9096', f0: 0.24, bay: 1.5, win: [0.97, 0.94], split: [1, 2], head: 0.6, ground: '#26305a', groundMat: 'metal', topper: 'flat',
    faces: [{ at: 122, d: { scheme: 'punched', wall: '#d6d8d8', trim: '#dcdede', glass: '#4a545e', frame: '#6a6e72', f0: 0.14, mat: 'plaster', scan: 'paint', bay: 2.6, win: [0.5, 0.55], sill: 0.25, split: [1, 1], v: 0.1, dep: 0.15, head: 0, ac: 0.15 } },
      { at: 28, d: { scheme: 'punched', wall: '#d6d8d8', trim: '#dcdede', glass: '#4a545e', frame: '#6a6e72', f0: 0.14, mat: 'plaster', scan: 'paint', bay: 2.6, win: [0.5, 0.55], sill: 0.25, split: [1, 1], v: 0.1, dep: 0.15, head: 0, ac: 0.2 } }],
    p: { label: '', base: 'lobby' } }),
  w126520585: { scheme: 'shutters', wall: '#c6c4bc', trim: '#cccac2', accent: '#a8686c', glass: '#5a807c', frame: '#8a7a6c', f0: 0.3, mat: 'plaster', bay: 3.4, win: [0.4, 0.56], sill: 0.22, split: [1, 2], dep: 0.2, margin: 0.8, v: 0.8,
    topper: 'attic', crown: 4, ground: '#c4c2ba', groundMat: 'plaster', ac: 0.12, fx: { grime: 0.6, wear: 0.22, blinds: 0.9, relief: 0.4 },
    faces: [{ at: 301, d: { scheme: 'punched', wall: '#c6c4bc', trim: '#cccac2', glass: '#4a5a60', frame: '#7a7c7c', f0: 0.24, mat: 'plaster', bay: 3.2, win: [0.4, 0.45], sill: 0.28, v: 0.1, dep: 0.15, ac: 0.3 } }],
    p: { label: '', gf: 5.4, floor: 5.3, arcade: 2.4, base: 'plain' } },
  // Leung Kai Fook Building spans these two lots: white spandrels between green piers
  w126520575: { scheme: 'strips', pat: 'grid', wall: '#7aa894', trim: '#7aa894', accent: '#7aa894', glass: '#4a545e', frame: '#c8cccc', f0: 0.2, mat: 'plaster', bay: 2.6, win: [0.9, 0.5], sill: 0.32, split: [3, 1], dep: 0.25, margin: 0.35, ac: 0, fx: { wall: '#c4c6c4', trim: '#7aa894' }, ground: '#c8c6be', groundMat: 'plaster', p: { label: '', floor: 4.5 } },
  w338916092: { scheme: 'strips', pat: 'grid', wall: '#7aa894', trim: '#7aa894', accent: '#7aa894', glass: '#4a545e', frame: '#c8cccc', f0: 0.2, mat: 'plaster', bay: 2.6, win: [0.9, 0.5], sill: 0.32, split: [3, 1], dep: 0.25, margin: 0.35, ac: 0, fx: { wall: '#c4c6c4', trim: '#7aa894' }, ground: '#c8c6be', groundMat: 'plaster', p: { label: '', floor: 4.5 } },
  w126520586: { scheme: 'bands', wall: '#cccece', trim: '#d4d6d6', accent: '#8a8e92', glass: '#46505a', frame: '#5a5e62', f0: 0.2, mat: 'metal', scan: 'paint', bay: 3.4, win: [0.97, 0.5], sill: 0.3, split: [3, 1], dep: 0.3, v: 0.5, margin: 0.5, ac: 0, ground: '#c4c4c0', groundMat: 'granite', p: { label: '', floor: 4.5 } },
  w126520581: { scheme: 'punched', wall: '#c8c8c4', trim: '#d2d2ce', glass: '#46505a', frame: '#9a9c9c', f0: 0.14, bay: 3, win: [0.6, 0.55], sill: 0.25, v: 0.1, dep: 0.2, ac: 0.5, p: { label: '' } },
  w126520589: glassWall('#4a7a78', { wall: '#d0d0cc', frame: '#8aa0a0', f0: 0.28, margin: 0.4, p: { label: '' } }),
  w172781498: { scheme: 'punched', wall: '#d4d2cc', trim: '#dcdad4', glass: '#46505a', frame: '#8a8c8c', f0: 0.14, bay: 3, win: [0.55, 0.55], sill: 0.25, v: 0.1, dep: 0.2, ac: 0.3, p: { label: '' } },
  w126520591: { scheme: 'punched', wall: '#b8b6b2', trim: '#c4c2be', glass: '#46505a', frame: '#7a7c7c', f0: 0.14, bay: 3, win: [0.55, 0.55], sill: 0.25, v: 0.1, dep: 0.2, ac: 0.2, p: { label: '' } },
  w1276265206: { scheme: 'strips', wall: '#d0d2d2', trim: '#d8dada', glass: '#3e484e', frame: DARK, f0: 0.14, mat: 'metal', scan: 'paint', bay: 1.8, win: [0.6, 0.94], dep: 0.5, margin: 0.8, topper: 'flat' },
  w126514944: { scheme: 'punched', wall: '#dcdcd8', trim: '#e2e2de', glass: '#4a6a6a', frame: '#6a9a9a', f0: 0.14, bay: 3, win: [0.5, 0.62], sill: 0.22, v: 0.6, dep: 0.3 },
  w172021018: { scheme: 'screen', wall: '#c8cacc', trim: '#d0d2d4', accent: '#9a9ea2', glass: SLATE, frame: '#8a8e92', f0: 0.18, mat: 'metal', v: 0.35, dep: 0.5 },
  r2304417: { scheme: 'arches', special: 'honglim', wall: '#e8eae6', trim: '#e8eae6', accent: '#94a07c', glass: '#4a5450', frame: '#c8ccc8', f0: 0.12, mat: 'metal', scan: 'paint', bay: 6, ground: '#94a07c', groundMat: 'plaster',
    p: { floor: 4.6, gf: 6.8, arcade: 3, base: 'shops', label: '' } },
  w125836967: { scheme: 'gallery', wall: '#c8c4bc', trim: '#d2cec6', accent: '#8a8078', glass: '#4a4c4c', frame: '#6a6a68', f0: 0.1, mat: 'concrete', bay: 6, dep: 1.4, v: 0.75, ground: '#b8b4ac', groundMat: 'concrete', p: { floor: 4.2, label: '' } },
  // Riverside
  w172021054: glassWall('#3a6e6a', { wall: '#c8ccca', frame: '#4e6a68', f0: 0.3, bay: 1.5, win: [0.97, 0.94], split: [1, 2], fx: { frameW: 1.1 }, ground: '#c8ccca', groundMat: 'metal', p: { label: '', floor: 4 } }),
  w699163968: { scheme: 'punched', wall: '#dcdcd8', trim: '#e2e2de', accent: '#b08a60', glass: '#4a6a66', frame: '#8a8e8c', f0: 0.16, mat: 'metal', scan: 'paint', bay: 4, win: [0.7, 0.5], sill: 0.3, split: [3, 1], v: 0.1, dep: 0.2, ac: 0, ground: '#d4d4d0', groundMat: 'metal' },
  w47298734: { scheme: 'lattice', wall: '#d8d8d4', trim: '#dededc', glass: '#3e5a70', frame: '#8a9096', f0: 0.18, mat: 'metal', scan: 'paint', bay: 4, win: [0.75, 0.65], sill: 0.2, split: [3, 1], dep: 0.4, margin: 1.5, every: 16, pier: 2 },
  w699163971: { scheme: 'punched', wall: '#e0e0dc', trim: '#e4e4e0', accent: '#c8a080', glass: '#4a6468', frame: '#8a9090', f0: 0.14, mat: 'plaster', bay: 3.2, win: [0.6, 0.55], sill: 0.25, v: 0.6, dep: 0.3, topper: 'hip', roof: '#b07a5a', p: { floor: 3.6, label: '' } },
  w147102974: { scheme: 'punched', wall: '#e0e0dc', trim: '#e4e4e0', glass: '#4a6468', frame: '#8a9090', f0: 0.14, mat: 'plaster', bay: 3.2, win: [0.7, 0.6], sill: 0.22, v: 0.1, dep: 0.3, ground: '#d8d8d4', groundMat: 'plaster', p: { label: '' } },
  w47298696: { scheme: 'lattice', wall: '#d8ccc4', trim: '#e0d6ce', glass: '#4a6a6a', frame: '#a04a44', f0: 0.16, mat: 'plaster', bay: 3.6, win: [0.75, 0.6], sill: 0.22, split: [3, 1], dep: 0.3, margin: 0.8, fx: { frameW: 1.6 } },
  w45070916: { scheme: 'arches', wall: '#c8b49a', trim: '#d4c4ae', accent: '#8a6a58', glass: '#4a5a5a', frame: '#6a5a4a', f0: 0.14, mat: 'plaster', bay: 4, topper: 'gable', roof: '#8a6a58', ground: '#b8a48c', groundMat: 'plaster', p: { label: '' } },
  r9573323: { scheme: 'punched', special: 'canopy', wall: '#d8dadc', glass: SLATE, p: { label: '', base: 'void', top: 'none' } },
  w48178719: { scheme: 'bands', wall: '#dcdedc', trim: '#e2e4e2', glass: '#4a5a64', frame: '#9a9ea0', f0: 0.14, mat: 'metal', scan: 'paint', bay: 4.5, win: [0.97, 0.45], sill: 0.3, dep: 0.6, v: 0.5, margin: 0.3, ground: '#c8c8c4', groundMat: 'concrete' },
  w243430556: { scheme: 'bands', wall: '#d4ccbc', trim: '#dcd4c4', glass: '#3e4a54', frame: DARK, f0: 0.14, bay: 4, win: [0.97, 0.45], sill: 0.3, dep: 0.4, v: 0.5, margin: 1 },
  w764327106: { scheme: 'lattice', wall: '#d8dadc', trim: '#e0e2e4', glass: '#4a5e70', frame: '#8a9298', f0: 0.18, mat: 'metal', scan: 'paint', bay: 3, win: [0.7, 0.65], sill: 0.2, split: [2, 1], dep: 0.3, margin: 1, topper: 'flat', p: { label: '' } },
  // Chinatown
  r14314382: { scheme: 'bands', wall: '#d8d4c8', trim: '#dedad0', accent: '#8a3a3a', glass: '#3a3e42', frame: DARK, f0: 0.1, bay: 4.5, win: [0.97, 0.4], sill: 0.32, dep: 0.5, v: 0.5, margin: 2, cap: '#8a3a3a', crown: 4, topper: 'flat' },
  w47298610: { scheme: 'lattice', wall: '#d4d2cc', trim: '#dcdad4', glass: '#444a50', frame: '#7a7c7c', f0: 0.12, bay: 3.6, win: [0.78, 0.65], sill: 0.2, split: [2, 1], dep: 0.5, margin: 0.6 },
  w975274150: { scheme: 'lattice', wall: '#c8bca8', trim: '#d4c8b4', glass: '#3e4650', frame: DARK, f0: 0.14, mat: 'stone', bay: 3.6, win: [0.7, 0.72], sill: 0.15, split: [2, 1], dep: 0.6, margin: 1 },
  w602320158: { scheme: 'arches', wall: '#d8ccb4', trim: '#e0d6c2', accent: '#8a4a3a', glass: '#4a4c4c', frame: '#6a4a3a', f0: 0.1, bay: 4, topper: 'hip', roof: '#9a5a44' },
  w172270403: { scheme: 'lattice', wall: '#a8a8a6', trim: '#b4b4b2', glass: '#3e464e', frame: DARK, f0: 0.14, mat: 'granite', bay: 3.6, win: [0.8, 0.65], sill: 0.2, split: [3, 1], dep: 0.3, margin: 0.6 },
};

export const surveyOf = (id: string): Survey | undefined => SURVEY[id];
