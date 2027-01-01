// Identity of towers without a bespoke hero form: glazing response, relief rhythm, podium treatment
// and a table of observed features for named buildings.
import { LUT, rgbOf } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, hexToRgb, mixHex, rgbToHex, shadeHex } from '../../core/geom';
import type { RoomSet, Scan } from '../../core/scans';
import type { Hex, Params } from '../../core/types';
import type { Form } from './form';
import type { Mass } from './massing';
import type { Feature } from './observed';
import type { Crown } from './form';
import type { Style } from './styles';

export type Podium = 'bays' | 'fins' | 'blades' | 'terraces' | 'facets' | 'lattice' | 'green' | 'classic' | 'screen' | 'stripes';
/** Rhythm of the curtain-wall relief. */
export type Rhythm = 'even' | 'paired' | 'major' | 'shelves' | 'dashes' | 'wave' | 'boxes';

export interface Character {
  /** head-on reflectance aimed for */
  f0?: number;
  /** reflectance pinned past the shared calibration, for towers matched to a photo */
  pin?: number;
  /** strength of the pane-group variation */
  contrast?: number;
  rhythm?: Rhythm;
  podium?: Podium;
  /** cladding of massing and podium */
  clad?: Hex; cladScan?: Scan;
  /** lining of recesses */
  lining?: Hex;
  /** open colonnaded breaks: [height above ground in m, floors] */
  breaks?: [number, number][];
  /** vee columns in breaks */
  vee?: boolean;
  /** diagonal braces over the glazing */
  brace?: Hex;
  /** climbing plants over the cladding */
  vines?: boolean;
  /** spacing of piers in metres */
  pitch?: number;
  /** params for an unfitted building */
  look?: Partial<Params>;
  /** facade controls */
  fx?: Partial<FacadeSpec>;
  /** secondary facade on the short ends */
  ends?: Partial<FacadeSpec>;
  form?: Form;
  /** structure standing on a flat roof */
  crown?: Crown;
  /** bespoke feature taken from photographs */
  feature?: Feature;
  /** continuous lit shopfront glazing around the ground storey */
  shopfront?: boolean;
  /** observed height of the ground storey */
  gf?: number;
  /** keep the mapped silhouette */
  keep?: boolean;
}

const stoneSide = (wall: Hex, glass: Hex): Partial<FacadeSpec> => ({ pattern: 'punched', mat: 'stone', wall, trim: shadeHex(wall, 1.06), frame: '#4a4642', glass, bay: 3, win: [0.55, 0.55], sill: 0.25, split: [1, 1], recess: 0.3, glassSpandrel: false, reflect: 1, structure: 0, frit: 0 });
const paleSide = (wall: Hex, glass: Hex): Partial<FacadeSpec> => ({ pattern: 'vertical', mat: 'metal', wall, trim: wall, frame: '#5a5e62', glass, bay: 3, win: [0.42, 0.94], split: [1, 2], recess: 0.3, glassSpandrel: false, reflect: 1, structure: 0, frit: 0 });

/** Observed features. Colours and patterns fitted in overrides/ are left alone. */
export const CHARACTER: Record<string, Character> = {
  // ---- fitted towers: only massing, rhythm and podium ----
  // High Street Centre: narrow cream core strip
  w243430457: { f0: 0.42, rhythm: 'even', clad: '#d8ccb0', cladScan: 'limestone', form: { mass: 'core' } },
  // Capital Square: pink-grey piers over green ribbon glazing
  w172002784: { clad: '#a99c9a', cladScan: 'granite', pitch: 13, podium: 'bays', form: { mass: 'piers', skirt: 2 } },
  // GSH Plaza: seamless dark blue
  w171999278: { f0: 0.3, rhythm: 'even', podium: 'fins', form: { mass: 'none' } },
  // AIA Tower: tan piers
  w47345003: { clad: '#b09c84', cladScan: 'limestone', pitch: 9, podium: 'classic', form: { mass: 'piers', skirt: 3 } },
  // One Finlayson Green: classical base
  w314352312: { clad: '#b8a48e', cladScan: 'limestone', podium: 'classic', fx: { pattern: 'punched', wall: '#b8a48e', trim: '#c0ac96', win: [0.5, 0.55], sill: 0.25, split: [2, 1], recess: 0.3 }, form: { mass: 'none', skirt: 2 } },
  // SBF Center: silver bands that step between floors over dark glass, above an open sky park
  w48948265: { f0: 0.2, pin: 0.13, feature: 'ribbons', clad: '#c6cacd', fx: { pattern: 'mullion', wall: '#2c343c', frame: '#7a828a', win: [0.98, 0.8], split: [2, 3], glassSpandrel: false, structure: 0, frit: 0, blinds: 0.05 }, form: { mass: 'none', cap: 0, lip: 0, over: { x: { plant: 0, terrace: 0, frit: 0.2, canopy: 6, crest: 'screen', glassSide: 0 } } } },
  // CapitaSky: tilted panes, scattered frame lights and a colonnaded sky terrace
  w45098519: { f0: 0.2, pin: 0.17, feature: 'pixels', clad: '#4a4e52', fx: { glass: '#46525e', frit: 0, panelVar: 0.9, wobble: 0.8, trim: '#8a8e92', frame: '#7a7e82', capDepth: 0.3, structure: 0, neighbours: 0.6, glassSpandrel: true }, form: { mass: 'none', cap: 0, lip: 0, lit: 0.15 } },
  // Robinson 77: beige stone on the Shenton Way side
  w47345028: { f0: 0.3, rhythm: 'even', podium: 'classic', clad: '#b3aa98', form: { mass: 'none', end: [121, 30], altSpec: stoneSide('#b3aa98', '#3e4c5a') } },
  // Oxley Tower: dark break two thirds up
  w172270395: { f0: 0.42, rhythm: 'even', podium: 'fins', form: { mass: 'none', belt: [0.66, 1, '#2a2e34'] } },
  // Springleaf Tower: pale piers and a colonnaded crown
  w47345217: { clad: '#9c9e9c', pitch: 11, podium: 'bays', fx: { wall: '#9a9c9a', trim: '#a2a4a2', win: [0.98, 0.68], sill: 0.16, recess: 0.5, relief: 1.8 }, form: { mass: 'piers', crown: 'colonnade', ledge: 1.1 } },
  // Oasia: red mesh overgrown with climbers
  w393100847: { vines: true, clad: '#964c3e', cladScan: 'perforated', lining: '#7a4a3a', podium: 'green', form: { mass: 'none', crest: 'cage', skirt: 2 } },
  // OUE Downtown: grey piers
  w172915340: { f0: 0.17, clad: '#6e7276', pitch: 9, podium: 'bays', form: { mass: 'piers' } },
  // Bank of East Asia: silver side blades
  w172915367: { f0: 0.2, clad: '#b4b8bc', rhythm: 'even', podium: 'classic', form: { mass: 'edges', skirt: 2 } },
  w47345018: { f0: 0.3, rhythm: 'major', podium: 'classic', clad: '#b0a898', form: { mass: 'none', skirt: 2 } },
  // Guoco Midtown: fine fins, open bays over a green podium
  w725743263: { f0: 0.28, rhythm: 'major', fx: { pattern: 'fins', capDepth: 0.5, wall: '#4a5058', warm: 0.05, tempMix: 0.4 }, breaks: [[30, 3]], lining: '#8a847c', podium: 'green', clad: '#4a4e52', form: { mass: 'none', skirt: 3, crown: 'colonnade' } },
  // National Library: two blocks split by a slot
  w44414539: { clad: '#d6d6d1', rhythm: 'shelves', podium: 'blades', form: { mass: 'channel', ledge: 0.9 } },
  w1075237479: { f0: 0.32, rhythm: 'even', podium: 'bays', clad: '#c4c2bc', form: { mass: 'none' } },
  // Pullman Hill Street: dark pergola
  w103110146: { clad: '#d6d6d1', podium: 'bays', form: { mass: 'channel', crest: 'cage', capCol: '#3e4a52' } },
  // Capitol: white bands
  w46594831: { clad: '#d6d6d1', rhythm: 'shelves', podium: 'fins', form: { mass: 'none', ledge: 0.7 } },
  w1057491643: { clad: '#d6d6d1', podium: 'bays', form: { mass: 'none', crest: 'cage' } },
  w1077992828: { clad: '#d6d6d1', podium: 'bays', form: { mass: 'none', ledge: 0.5 } },
  w560240322: { podium: 'facets', clad: '#b4b8b8', form: { mass: 'none' } },

  w448084975: { f0: 0.3, pin: 0.07, fx: { glass: '#3a3e42', wall: '#2e3134', frame: '#4a4e52', neighbours: 0.8 }, form: { mass: 'none' } },
  w172271707: { f0: 0.32, rhythm: 'even', form: { mass: 'none' } },

  // ---- unfitted towers along the tracks ----
  // Afro Asia i-Mark: a glass tower carried on a white diamond truss around a leaning glass lobby
  w45098517: { f0: 0.3, pin: 0.24, feature: 'diagrid', clad: '#d4d6d6', fx: { structure: 0, frit: 0, glassSpandrel: true, emit: 0.5, blinds: 0.05, neighbours: 0.3 }, look: { style: 'flush', mat: 'glass', pattern: 'mullion', glass: '#3e6290', wall: '#3a4a5c', frame: '#5a6470', trim: '#4a525c', bay: 3, win: [0.98, 0.88], split: [2, 1], roofline: 'flat', roofH: 0, x: { plant: 0, terrace: 0, glassSide: 0 } }, form: { mass: 'none', cap: 0, lip: 0, exact: true }, keep: true },
  // 78 Shenton Way: green-grey glass
  w172024966: { f0: 0.3, rhythm: 'shelves', podium: 'terraces', clad: '#b4bab6', look: { wall: '#a8b0ac', trim: '#b4bab6', glass: '#4c6a64', win: [0.98, 0.72] }, form: { mass: 'none', skirt: 2 }, keep: true },
  // Robinson 112: flush blue curtain wall over a heavy grey stone frame
  w172024969: { f0: 0.26, pin: 0.2, gf: 5, feature: 'stoneframe', clad: '#8c8882', cladScan: 'granite', fx: { structure: 0, frit: 0, glassSpandrel: true, blinds: 0.05 }, look: { style: 'flush', mat: 'glass', pattern: 'mullion', glass: '#3a5a84', wall: '#3a4c60', frame: '#7a848e', trim: '#6a727a', bay: 3, win: [0.98, 0.9], split: [2, 1], roofline: 'flat', roofH: 0, x: { plant: 0, terrace: 0, glassSide: 0 } }, form: { mass: 'none', cap: 0, lip: 0, exact: true }, keep: true },
  // 71 Robinson: teal curtain wall
  w47345029: { f0: 0.32, rhythm: 'paired', podium: 'fins', clad: '#a8b0b2', look: { style: 'mullion', pattern: 'mullion', glass: '#44707c', wall: '#3a5a64', frame: '#9aa8ac', trim: '#a8b0b2', fins: [0, 0.15], win: [0.98, 0.8] }, form: { skirt: 2 }, keep: true },
  // Mercure ICON: dark glass box, paired dark fins, a terracotta fin band and a perforated podium screen
  w1061737632: { f0: 0.2, pin: 0.14, gf: 5, feature: 'terracotta', rhythm: 'even', podium: 'screen', clad: '#a8a49c', look: { style: 'flush', pattern: 'mullion', glass: '#3e4648', wall: '#5a605a', frame: '#6a6e68', trim: '#3a3e40', win: [0.98, 0.74], roofline: 'flat', roofH: 0, x: { plant: 0, terrace: 0, glassSide: 0 } }, fx: { glassSpandrel: false, wall: '#4c524e', structure: 0, frit: 0, blinds: 0.12 }, form: { mass: 'none', skirt: 2, cap: 0, lip: 0, mark: 'MERCURE HOTEL', ink: '#f0f0ec', sign: { h: 3.4, at: 0.3, drop: 1.6, faces: [300, 120] } }, keep: true },
  w171995560: { clad: '#d0d0cc', podium: 'bays', look: { wall: '#d0d0cc', trim: '#d8d8d4', glass: '#3e4a54' }, form: { skirt: 1 }, keep: true },
  w172023460: { clad: '#c8ccc8', cladScan: 'granite', podium: 'bays', look: { style: 'framed', mat: 'granite', pattern: 'grid', wall: '#c8ccc8', trim: '#d0d4d0', frame: '#5a6464', glass: '#4a7a78', bay: 4.5, win: [0.7, 0.7], sill: 0.15, split: [3, 2], recess: 0.3 } },
  w934538830: { f0: 0.3, podium: 'fins', clad: '#c4c2bc', look: { glass: '#4a6480', wall: '#3e5066' } },

  // ---- unfitted towers ----
  // One Upper Pickering: a plain glass box on columns over a layered concrete podium
  w393410566: { f0: 0.3, pin: 0.2, feature: 'strata', clad: '#9a9ea2', fx: { structure: 0, frit: 0, glassSpandrel: false, wall: '#34465c', warm: 0.7, neighbours: 0.1, blinds: 0.03 }, look: { style: 'flush', mat: 'glass', pattern: 'mullion', glass: '#34588c', wall: '#34404e', frame: '#56626e', trim: '#3a4654', bay: 3, win: [0.98, 0.84], split: [2, 1], roofline: 'flat', roofH: 0, x: { plant: 0, terrace: 0, glassSide: 0, canopy: 0 } }, form: { mass: 'none', cap: 0, lip: 0, exact: true }, keep: true },
  // Keppel South Central: silver shading veil, one mid-tower sky terrace, raked open crown, trellis canopy
  w1228196509: { f0: 0.3, pin: 0.3, feature: 'veil', rhythm: 'even', podium: 'terraces', clad: '#c4c8ca', lining: '#8a6a4c', breaks: [[100, 3]], fx: { warm: 0.2, structure: 0, glassSpandrel: true }, look: { style: 'flush', pattern: 'mullion', glass: '#56708a', wall: '#46566a', frame: '#a8aeb2', trim: '#c4c8ca', win: [0.98, 0.84], roofline: 'crown', roofH: 16, x: { terrace: 0, plant: 0, glassSide: 0 } }, form: { mass: 'none', cap: 0, lip: 0 }, keep: true },
  // Shaw Towers
  w1419179267: { f0: 0.3, rhythm: 'wave', podium: 'terraces', clad: '#c4c6c4', look: { glass: '#587080', wall: '#4a5862', frame: '#c8cac8', trim: '#c4c6c4' }, form: { mass: 'none' } },
  // Lippo Centre: rose granite with punched windows
  w172915343: { clad: '#9a7a70', cladScan: 'granite', podium: 'classic', look: { pattern: 'punched', mat: 'granite', wall: '#9a7a70', trim: '#a8887e', frame: '#3e3a38', glass: '#3c4a58', bay: 3, win: [0.55, 0.55], sill: 0.25, split: [1, 1], roofline: 'parapet', roofH: 0 }, form: { mass: 'none', top: 'tiers', cap: 4 } },
  // Mapletree Anson: blue glass with staggered sloping ledges
  w171995554: { f0: 0.32, pin: 0.3, contrast: 0.4, feature: 'ledges', podium: 'fins', clad: '#b8c4cc', look: { style: 'flush', pattern: 'mullion', glass: '#4a6c94', wall: '#3a5a80', frame: '#7a8a9a', trim: '#a8b4c0', bay: 3, win: [0.98, 0.8], split: [2, 1], ledge: 0, fins: [0, 0], roofline: 'parapet', roofH: 0, x: { glassSide: 0 } }, fx: { glassSpandrel: true, structure: 0, neighbours: 0.2, blinds: 0.1, panelVar: 0.3, capDepth: 0 }, form: { mass: 'none', exact: true }, keep: true },
  // EON Shenton: faceted grey podium
  w447362688: { f0: 0.28, rhythm: 'paired', podium: 'facets', clad: '#a4a6a6', look: { glass: '#4e6070', wall: '#404a54', frame: '#9a9ea0', trim: '#a4a6a6', roofline: 'parapet', roofH: 0 }, form: { mass: 'edges' }, keep: true },
  // Hub Synergy Point: faceted teal podium
  w172023452: { f0: 0.3, rhythm: 'even', podium: 'facets', clad: '#5e8a88', look: { glass: '#4a7478', wall: '#3c5c60', frame: '#8aa0a0', trim: '#5e8a88' }, form: { mass: 'none' }, keep: true },
  // 6 Raffles Quay: blue reflective glass with pale bands over a beige and black stone base
  w47345004: { f0: 0.36, pin: 0.42, contrast: 2.6, rhythm: 'even', podium: 'stripes', clad: '#b4a48c', cladScan: 'granite', fx: { neighbours: 0.6, glassSpandrel: false, wall: '#d0c8b6', structure: 0, blinds: 0.1, panelVar: 0.8 }, look: { style: 'flush', pattern: 'mullion', glass: '#50588e', wall: '#b0a898', frame: '#8a8e98', trim: '#b0a898', win: [0.98, 0.6], fins: [0, 0], roofline: 'parapet', roofH: 0, x: { glassSide: 0, plant: 0 } }, form: { mass: 'none', skirt: 5, cap: 1.5, lip: 0 }, keep: true },
  // Twenty Anson: flush grey-blue curtain wall with dark bands over a champagne lattice podium
  w172269374: { f0: 0.3, pin: 0.36, contrast: 0.4, gf: 4.6, shopfront: true, feature: 'banded', podium: 'lattice', clad: '#c8bca4', look: { style: 'flush', pattern: 'mullion', glass: '#4a5e78', wall: '#2a3038', frame: '#5a6470', trim: '#9a9c9e', bay: 3, win: [0.98, 0.92], sill: 0.04, split: [2, 1], ledge: 0, fins: [0, 0], x: { frit: 0.2 } }, fx: { glassSpandrel: false, wall: '#4a586a', structure: 0, neighbours: 0.25, blinds: 0.1, panelVar: 0.3 }, form: { mass: 'none', cap: 0.8, lip: 0 }, keep: true },
  // Police Cantonment Complex: blue mirror glass over a white podium
  w32507125: { f0: 0.42, gf: 4.5, rhythm: 'even', podium: 'bays', clad: '#d4d6d6', look: { style: 'flush', glass: '#3a5c98', wall: '#34507e', frame: '#6a80a0', trim: '#c8ccd0', roofline: 'parapet', roofH: 0 }, form: { mass: 'none' }, keep: true },
  // UE Square: pale granite and blue glass
  w320637212: { f0: 0.3, clad: '#c0b8b4', cladScan: 'granite', podium: 'bays', look: { style: 'framed', mat: 'granite', pattern: 'ribbon', wall: '#c0b8b4', trim: '#c8c0bc', frame: '#5a6068', glass: '#4a6488', win: [0.98, 0.55], sill: 0.22 }, form: { mass: 'none', cap: 3 }, keep: true },
  // URA Centre: grey stone frame
  w47345221: { clad: '#a8a8a6', cladScan: 'granite', podium: 'bays', pitch: 10, look: { pattern: 'grid', wall: '#a8a8a6', trim: '#b4b4b2', glass: '#4a6068', bay: 4.5, win: [0.78, 0.62], sill: 0.2, split: [3, 1] }, form: { mass: 'piers', skirt: 2 }, keep: true },
  // Bank of Singapore Centre: green-teal glass
  w171999341: { f0: 0.32, rhythm: 'even', podium: 'fins', clad: '#c8c8c4', look: { glass: '#3e6c68', wall: '#345652', frame: '#8aa09c', trim: '#a8b0ac', roofline: 'parapet', roofH: 0 }, form: { mass: 'none', skirt: 2 }, keep: true },
  // Mövenpick: dark glass between pale verticals
  w987029193: { f0: 0.22, rhythm: 'major', clad: '#c8c8c4', pitch: 9, podium: 'bays', look: { style: 'mullion', pattern: 'mullion', glass: '#3c4650', wall: '#30363c', frame: '#8a8e92', trim: '#c8c8c4', bay: 3, win: [0.98, 0.8], split: [2, 1], ledge: 0, roofline: 'parapet', roofH: 0 }, form: { mass: 'piers' }, keep: true },
  // Orchid Hotel: cream walls
  w172023450: { clad: '#d0c4a8', cladScan: 'plaster', podium: 'bays', look: { style: 'framed', mat: 'concrete', pattern: 'punched', wall: '#d0c4a8', trim: '#d8ccb0', frame: '#6a645a', glass: '#4a6470', bay: 3.6, win: [0.6, 0.55], sill: 0.25, split: [2, 1] }, form: { mass: 'none' }, keep: true },
  // Carlton City: grey vertical fins
  w463865745: { f0: 0.26, rhythm: 'even', podium: 'fins', clad: '#8a8c8e', look: { style: 'fins', pattern: 'fins', glass: '#4a5864', wall: '#3e464e', frame: '#9a9c9e', trim: '#8a8c8e', fins: [1.5, 0.6], roofline: 'parapet', roofH: 0 }, form: { mass: 'none' }, keep: true },
  // TAHIR Building: dark frame around clear glass
  w172270428: { f0: 0.26, rhythm: 'paired', podium: 'bays', clad: '#4a4c50', look: { style: 'mullion', glass: '#4c5c68', wall: '#3a424a', frame: '#5a5e62', trim: '#4a4c50', roofline: 'parapet', roofH: 0 }, form: { mass: 'portal' }, keep: true },
  // Royal One Phillip: red granite
  w172002560: { clad: '#8a5e54', cladScan: 'granite', podium: 'classic', look: { wall: '#8a5e54', trim: '#96706a', glass: '#3a4650' }, form: { mass: 'none', skirt: 2 }, keep: true },
  // Malacca Centre: teal glass
  w171999297: { f0: 0.32, rhythm: 'even', clad: '#c8cccc', look: { style: 'flush', mat: 'glass', pattern: 'mullion', glass: '#3e7078', wall: '#345c62', frame: '#90a8aa', trim: '#c8cccc', bay: 3, win: [0.98, 0.84], split: [2, 1], recess: 0.03 } },
  // RB Capita: reddish podium under glass
  w171999314: { f0: 0.3, rhythm: 'major', podium: 'bays', clad: '#8a5a48', cladScan: 'granite', look: { style: 'mullion', mat: 'glass', pattern: 'mullion', glass: '#50687e', wall: '#445466', frame: '#a0a8b0', trim: '#8a5a48', bay: 3, win: [0.98, 0.78], split: [2, 1], recess: 0.05 }, form: { mass: 'none', skirt: 3 }, keep: true },
  // The House of Eden: teal curtain wall in a pale frame
  w172000306: { f0: 0.32, rhythm: 'even', podium: 'bays', clad: '#c4c6c4', look: { style: 'mullion', pattern: 'mullion', glass: '#3e7078', wall: '#345c62', frame: '#90a8aa', trim: '#c4c6c4', bay: 3, win: [0.98, 0.84], split: [2, 1], recess: 0.05, ledge: 0, fins: [0, 0] }, form: { mass: 'edges' }, keep: true },
  // Orchard Gateway: white framed glass
  w182822197: { f0: 0.3, rhythm: 'shelves', podium: 'fins', clad: '#d0d0cc', look: { wall: '#c8c8c4', trim: '#d0d0cc', glass: '#56707e' }, form: { mass: 'portal', top: 'pergola' } },
};

export interface Resolved extends Character {
  f0: number; rhythm: Rhythm; podium: Podium; clad: Hex; cladScan: Scan; lining: Hex; rooms: RoomSet; fx: Partial<FacadeSpec>;
  /** whether this building's colours are free to choose */
  free: boolean;
}

// Weighted toward what Singapore office towers show: plain shafts with cores, piers or edge strips.
const MASS_BY: Record<Style, Mass[]> = {
  flush: ['none', 'none', 'core', 'edges'],
  mullion: ['none', 'edges', 'channel', 'core', 'portal', 'oriel'],
  fins: ['none', 'edges', 'channel', 'portal'],
  framed: ['piers', 'portal', 'channel', 'core', 'piers'],
  sunshade: ['none', 'piers', 'channel', 'edges'],
  'sky-garden': ['none'],
};
const RHYTHM_BY: Record<Style, Rhythm[]> = {
  flush: ['even'],
  mullion: ['even', 'even', 'paired', 'major', 'shelves'],
  fins: ['even', 'even', 'paired', 'major'],
  framed: ['even', 'major'],
  sunshade: ['shelves', 'even'],
  'sky-garden': ['paired', 'even'],
};
const PODIUM_BY: Record<Style, Podium[]> = {
  // horizontal banding outnumbers vertical emphasis about 4 to 3 in route photos
  flush: ['bays', 'blades', 'bays', 'fins'],
  mullion: ['bays', 'blades', 'terraces', 'fins', 'bays'],
  fins: ['fins', 'terraces', 'bays', 'blades'],
  framed: ['classic', 'classic', 'bays'],
  sunshade: ['blades', 'terraces', 'bays'],
  'sky-garden': ['terraces', 'green', 'blades'],
};

/** Most roofs carry screened plant; a few carry gardens, frames or aerials. */
const ROOFS: Crown[] = ['plant', 'plant', 'steps', 'plant', 'garden', 'steps', 'gantry', 'mast'];

const lum = (c: Hex) => { const [r, g, b] = rgbOf(c); return 0.3 * LUT[r] + 0.5 * LUT[g] + 0.2 * LUT[b]; };

/**
 * Glass tint and `reflect` that land near a chosen head-on reflectance. The tint keeps its hue; its
 * value moves only as far as the shader's response needs.
 */
export function glazing(c: Hex, f0: number, curtain: boolean, sat = 0.85): { glass: Hex; reflect: number } {
  const k = curtain ? 1 : 0.62, want = clamp((f0 / k - 0.04) / 2 + 0.03, 0.05, 0.3);
  const [r, g, b] = hexToRgb(c), m = (r + g + b) / 3, t = [r, g, b].map((v) => Math.max(4, m + (v - m) * sat));
  let s = 1, out: Hex = c;
  for (let i = 0; i < 4; i++) { out = rgbToHex(clamp(t[0] * s, 8, 240), clamp(t[1] * s, 8, 240), clamp(t[2] * s, 8, 240)); s *= Math.pow(want / Math.max(0.005, lum(out)), 1 / 2.3); }
  const coat = clamp(0.04 + (lum(out) - 0.03) * 2, 0.035, 0.6) * k, q = f0 / coat;
  return { glass: out, reflect: clamp(q <= 1 ? q : 1 + (q - 1) * 2, 0.5, 2.2) };
}

/** Reflectance suggested by an authored tint, compressed into a believable range. */
export function f0Of(c: Hex, curtain: boolean) {
  const v = 0.04 + (lum(c) - 0.03) * 2;
  return curtain ? clamp(0.27 + (v - 0.27) * 0.55, 0.17, 0.42) : clamp(v * 0.62, 0.1, 0.2);
}

export function scanFor(c: Hex, metal: boolean): Scan {
  const [r, g, b] = hexToRgb(c), l = (r + g + b) / 3;
  if (metal) return r > b + 18 ? 'bronze' : l < 90 ? 'steel-dark' : 'aluminium';
  return r > b + 14 && l > 140 ? 'limestone' : 'granite';
}

export function resolveCharacter(id: string, style: Style, p: Params, seed: number, h: number, free: boolean): Resolved {
  const c = CHARACTER[id] ?? {}, r = new Rng(seed ^ 0x7f4a7c15), metal = p.mat === 'glass' || p.mat === 'metal';
  const curtain = p.mat === 'glass' && p.pattern !== 'bands';
  const mass = r.pick(MASS_BY[style]), rhythm = r.pick(RHYTHM_BY[style]), podium = r.pick(PODIUM_BY[style]);
  const jitter = r.range(-0.06, 0.07), cladPick = r.int(0, 5);
  const genClad = !metal ? mixHex(p.wall, p.trim, 0.5) : cladPick === 0 ? '#b8b0a4' : cladPick === 1 ? mixHex(p.trim, '#d8dad8', 0.6) : cladPick === 2 ? mixHex(p.glass, '#3a3c40', 0.6) : cladPick === 3 ? '#9a948c' : p.trim;
  const clad = c.clad ?? genClad;
  const cladScan = c.cladScan ?? scanFor(clad, metal && (c.clad !== undefined || cladPick !== 0));
  const lining = c.lining ?? r.pick(['#a08060', '#8a6a50', '#b0aaa0', '#6a6c6e', '#9a8468']);
  const rooms: RoomSet = p.interior === 'hotel' ? 'hotel' : r.pick(['office', 'office-open', 'office-open', 'meeting'] as const);
  const brk = r.chance(0.15) && h > 90 && style !== 'framed' && style !== 'flush' ? [[h * r.range(0.35, 0.65), r.int(2, 3)] as [number, number]] : undefined;
  const ends = r.chance(0.3) && curtain && style !== 'sky-garden' ? (r.chance(0.5) ? paleSide(clad, p.glass) : { pattern: 'fins' as const, frame: clad, capDepth: 0.5, frit: 0 }) : undefined;
  const fx: Partial<FacadeSpec> = {
    wobble: r.range(0.3, 0.6), panelVar: r.range(0.18, 0.36), gradient: r.range(0.1, 0.5),
    blinds: p.interior === 'office' ? r.range(0.12, 0.3) : 0.4,
    rooms, relief: 1.3,
    ...(curtain ? { capDepth: style === 'flush' ? 0.05 : style === 'fins' ? 0.5 : r.range(0.12, 0.3), structure: style === 'flush' ? 0 : r.pick([0, 3, 4, 4, 6]) } : {}),
    ...c.fx,
  };
  const own = !!CHARACTER[id];
  return {
    ...c, free, clad, crown: c.crown ?? (own ? undefined : ROOFS[(seed >>> 17) % ROOFS.length]), cladScan, lining, rooms, fx,
    f0: c.f0 ?? clamp(f0Of(p.glass, curtain) + (curtain && free ? jitter : 0), 0.1, 0.45),
    rhythm: c.rhythm ?? (own ? 'even' : rhythm), podium: c.podium ?? podium,
    breaks: c.breaks ?? (own ? undefined : brk), ends: c.ends ?? (own || !free ? undefined : ends),
    form: { mass: own ? 'none' : mass, ...c.form },
  };
}

/** Apply an observed look without overriding anything a fitter set. */
export function applyLook(p: Params, look: Partial<Params> | undefined, fixed: (k: keyof Params) => boolean, fixedX: (k: string) => boolean): Params {
  if (!look) return p;
  const q: Params = { ...p, x: { ...p.x } };
  for (const k of Object.keys(look) as (keyof Params)[]) {
    if (k === 'x') { for (const [n, v] of Object.entries(look.x!)) if (!fixedX(n)) q.x[n] = v; } else if (!fixed(k)) (q as unknown as Record<string, unknown>)[k] = look[k];
  }
  return q;
}
