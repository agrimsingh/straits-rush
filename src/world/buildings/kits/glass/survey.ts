// Hand-checked fits of the towers that fill the most of the chase frame, one address at a time.
// Each entry was read off street and landmark photographs of that building and then trimmed against
// renders from the same cameras. Entries supersede fitted params; deleting one restores the earlier look.
import type { FacadeSpec } from '../../core/facade';
import type { Scan } from '../../core/scans';
import type { Building, Hex, Material, Params, Part } from '../../core/types';
import type { Trade } from './tenants';
import type { Form } from './form';

/** Geometry drawn for one surveyed address. */
export type Skin = 'george' | 'ioi' | 'ura' | 'asia' | 'millenia' | 'ntuc' | 'eighteen' | 'ocean';

/** Ground storey of a surveyed address. */
export interface Ground {
  /** height of the storey and depth of its arcade */
  gf?: number; recess?: number;
  /** the arcade runs along every exposed wall */
  wrap?: boolean;
  /** cladding of walls and piers */
  clad: Hex; mat?: Material; scan?: Scan;
  soffit?: Hex;
  /** arcade columns, or piers on flush walls */
  col?: { round?: boolean; w: number; pitch: number; col: Hex; mat?: Material };
  /** lobby glazing */
  glass?: Hex; reflect?: number; emit?: number; warm?: number; frame?: Hex;
  /** share of side walls let to shops; 0 keeps full-height lobby glazing all round */
  shops: number;
  /** zone over the shopfronts: 0 glazed, 1 louvred, 2 solid with windows */
  upper?: number; upperCol?: Hex;
  /** brightness of modelled rooms */
  gain?: number;
  /** albedo scale of the storey's plain surfaces */
  tone?: number;
  /** trades of the shops beside the lobby */
  side?: Trade[];
  canopy?: boolean; monument?: boolean; hedges?: boolean;
  /** stone surround of an office entrance: heavy piers between recessed bays, or one frame round the glazing */
  entry?: 'piers' | 'frame';
  /** height of the stone beam over the glazing */
  beam?: number;
  /** number of steps up to the glazing */
  steps?: number;
  /** fit-out of the modelled lobby */
  hall?: Hall;
  /** lettering over the entrance */
  name?: string;
  /** one broad pier carrying the name at the end of the entrance front */
  pier?: Hex;
}

/** Fit-out of a modelled office lobby. */
export interface Hall {
  /** floor, walls, feature wall */
  pal: [Hex, Hex, Hex];
  ceil?: Hex;
  /** timber battens on the back wall */
  timber?: boolean;
  /** ceiling strips run across the front rather than into the room */
  across?: boolean;
  seat?: Hex;
}

export interface Survey {
  skin?: Skin;
  /** params for every glass part */
  p?: Partial<Params>;
  /** params for some parts only */
  part?: (q: Part) => Partial<Params> | undefined;
  /** head-on reflectance of the main glazing */
  f0?: number;
  fx?: Partial<FacadeSpec>;
  /** replaces the building's form; `keep` layers onto the earlier one */
  form?: Form; keep?: boolean;
  /** strength of pane-group variation; 0 turns it off */
  contrast?: number;
  /** occlusion at the foot of the tower */
  ao?: number;
  ground?: Ground;
}

const QUIET = { plant: 0, terrace: 0, frit: 0, glassSide: 0 };
const curtain = (glass: Hex, wall: Hex, frame: Hex, trim: Hex, o: Partial<Params> = {}): Partial<Params> => ({
  mat: 'glass', pattern: 'mullion', glass, wall, frame, trim, bay: 3, win: [0.98, 0.84], sill: 0.08, split: [2, 1], group: 1, fins: [0, 0], ledge: 0, recess: 0.03, x: QUIET, ...o,
});
const calmFx: Partial<FacadeSpec> = { structure: 0, frit: 0, strips: 0, glassSpandrel: true, autoRelief: false, blinds: 0.15, panelVar: 0.4, capDepth: 0.08, gradient: 0.1 };

const ASIA: Survey = {
  skin: 'asia', f0: 0.2, contrast: 0.5,
  p: curtain('#244e6a', '#1e3e54', '#4e6278', '#d8dcdc', { win: [0.98, 0.86] }),
  fx: { ...calmFx, neighbours: 0.4, capDepth: 0.03 },
  form: { plain: true, cap: 0.8, capCol: '#3a4654', lit: 0.28 },
  ground: { clad: '#4a4c4e', glass: '#3a4046', reflect: 1, shops: 0.5 },
};

export const SURVEY: Record<string, Survey> = {
  // One George Street: one grey-blue grid over tower and podium, an open floor between them, a corner
  // terrace, and a tall clear lobby behind heavy round columns
  w47300930: {
    skin: 'george', f0: 0.58, contrast: 0.25, ao: 1,
    p: curtain('#6e7e8c', '#74808a', '#84909a', '#8a949c', { win: [0.98, 0.8], sill: 0.1, split: [2, 2], x: { ...QUIET, terrace: 1 } }),
    fx: { ...calmFx, frameW: 1, capDepth: 0.05, neighbours: 0.05, panelVar: 0.15, blinds: 0.05, warm: 0.6, emit: 0.35 },
    form: { cap: 1.2, capCol: '#5c6670', ink: '#f4f2ee', lit: 0.06, notch: 'corner', sign: { h: 7, at: 1, drop: 3, faces: [121, 301], top: true } },
    ground: { wrap: true, clad: '#8a8e92', mat: 'paint', soffit: '#a8acae', col: { round: true, w: 1.5, pitch: 10, col: '#a8acb0' }, glass: '#4e6a6c', reflect: 1.3, emit: 0.08, warm: 0.6, frame: '#6a7074', shops: 0, gain: 0.3, tone: 1.1, hedges: true },
  },
  // IOI Central Boulevard: reflective blue-green towers with a planted open floor, over a planted podium
  w1206694672: {
    skin: 'ioi', f0: 0.52, contrast: 0.6,
    p: curtain('#5a8c9c', '#4e7888', '#8aa0aa', '#7a8c94', { win: [0.98, 0.86], split: [2, 1] }),
    fx: { ...calmFx, capDepth: 0.15, neighbours: 0.1 },
    form: { cap: 2, capCol: '#6a7c84', lip: 0.3, plain: true },
    ground: { clad: '#7a6654', mat: 'timber', soffit: '#8a6c50', glass: '#4a5458', reflect: 1.1, shops: 0.7, upper: 0, upperCol: '#6a5848', side: ['cafe', 'mart', 'boutique'] },
  },
  // URA Centre: pale grey granite punched with wide windows, a louvred north-west end and a low podium
  // with a louvred teal band under an overhanging roof canopy
  w47345221: {
    skin: 'ura', f0: 0.3, contrast: 0.5, ao: 1,
    p: { mat: 'granite', pattern: 'punched', wall: '#eef2f6', trim: '#f2f4f8', frame: '#6a7074', glass: '#5a7a84', bay: 4.2, win: [0.62, 0.5], sill: 0.28, split: [3, 1], group: 1, recess: 0.2, fins: [0, 0], ledge: 0, roofline: 'flat', roofH: 0, x: QUIET },
    fx: { structure: 0, frit: 0, glassSpandrel: false, autoRelief: false, relief: 1, blinds: 0.3, scan: 'granite', grime: 0.6 },
    form: { cap: 1.5, capCol: '#e8ecf0', plain: true },
    ground: { gf: 5, recess: 2.4, wrap: true, clad: '#e4e8ec', mat: 'granite', scan: 'granite', soffit: '#c8ccd0', col: { w: 1.6, pitch: 8.4, col: '#e8ecf0', mat: 'granite' }, tone: 1.1, glass: '#5a6a6e', reflect: 1.4, emit: 0.45, warm: 0.4, frame: '#8a8e90', shops: 0, gain: 1.1 },
  },
  // SBF Center: fewer lit offices and a grey granite ground floor
  w48948265: {
    keep: true, form: { lit: 0.08 }, fx: { emit: 0.35 },
    ground: { clad: '#9a9c9e', mat: 'granite', scan: 'granite', soffit: '#a0a2a4', col: { w: 1.3, pitch: 9, col: '#a4a6a8', mat: 'granite' }, glass: '#56626c', reflect: 1.6, emit: 0.04, warm: 0.3, shops: 0.3, upper: 0, upperCol: '#9a9c9e', gain: 0.2, tone: 1.2, side: ['dining', 'quick', 'cafe'] },
  },
  // Asia Square: deep blue glass scattered with pale horizontal dashes
  w407941850: ASIA,
  w407941851: ASIA,
  // Millenia Tower: beige grid, rounded glazed corners under the pyramid
  w48035153: {
    skin: 'millenia', f0: 0.2, contrast: 0.4, keep: true,
    p: { wall: '#b4a690', trim: '#b8aa94', glass: '#4a5e70', frame: '#6a645c', bay: 3.3, win: [0.6, 0.5], sill: 0.27, split: [1, 1], roof: '#a08c70', x: QUIET },
    fx: { structure: 0, autoRelief: false, scan: 'limestone', blinds: 0.2 },
    form: { cap: 0, plain: true },
    ground: { clad: '#b0a28c', mat: 'stone', scan: 'limestone', col: { w: 1.6, pitch: 8, col: '#b4a690', mat: 'stone' }, glass: '#4a4c4c', shops: 0.4, canopy: true },
  },
  // CapitaSky: bluer glass and a dark lobby
  w45098519: {
    keep: true, f0: 0.2, fx: { glass: '#46687a', neighbours: 0.5 },
    ground: { clad: '#4a4e52', mat: 'paint', glass: '#2a363c', reflect: 0.8, emit: 0.35, warm: 0.6, frame: '#2e3236', shops: 0, gain: 0.35, tone: 0.75 },
  },
  // NTUC Centre: smooth green-teal curtain wall over a warm-lit base
  w172915350: {
    skin: 'ntuc', f0: 0.55, contrast: 0.8, ao: 1,
    p: curtain('#668e8a', '#608482', '#8aa8a2', '#6a8a84', { win: [0.98, 0.88], split: [2, 2] }),
    fx: { ...calmFx, neighbours: 0.15, frameW: 0.8, capDepth: 0.03, warm: 0.7 },
    form: { crown: 'portal', lit: 0.3, plain: true },
    ground: { gf: 12, wrap: true, recess: 3, clad: '#7a7c7a', mat: 'granite', soffit: '#c8a878', glass: '#5e6a62', reflect: 1.4, emit: 0.6, warm: 0.9, frame: '#6a6e6c', shops: 0, gain: 1.6, tone: 1.25 },
  },
  // 18 Robinson: staggered silver dashes on the tower, clear glass in a pale frame on the podium
  w424896147: {
    skin: 'eighteen', f0: 0.36, contrast: 0.5, ao: 1,
    p: curtain('#6a7684', '#5a6470', '#a8aeb4', '#c8ccd0', { win: [0.98, 0.88] }),
    part: (q) => (q.top < 45 ? { glass: '#5a8488', wall: '#8aa8a8', frame: '#b0b8b8', trim: '#d0d2d0', win: [0.98, 0.8], sill: 0.1 } : undefined),
    fx: { ...calmFx, neighbours: 0.3 },
    form: { cap: 0, plain: true },
    ground: { clad: '#c4c6c6', mat: 'paint', glass: '#56625e', reflect: 1.4, emit: 0.5, warm: 0.7, frame: '#9a9ea0', shops: 0, gain: 0.9, tone: 0.92 },
  },
  // ---- Robinson Road: each address keeps its own office entrance ----
  // 120 Robinson Road: heavy grey piers between recessed bays, steps up to a cool lobby
  w172024966: {
    keep: true, form: { skirt: 0 },
    ground: { gf: 7.6, recess: 2.2, wrap: true, entry: 'piers', beam: 1.1, steps: 3, clad: '#8c9094', mat: 'granite', scan: 'granite', soffit: '#a4a8ac', col: { w: 1.5, pitch: 7, col: '#94989c', mat: 'granite' }, glass: '#5a6874', reflect: 1.1, emit: 0.55, warm: 0.3, frame: '#5a6066', shops: 0, gain: 0.62, name: '120 Robinson Road',
      hall: { pal: ['#7c8084', '#c0c4c8', '#4a5058'], ceil: '#a8acb0', seat: '#3a4a5e' } },
  },
  // 71 Robinson: tall glazing inside a grey stone frame
  w47345029: {
    keep: true, form: { skirt: 0 },
    ground: { gf: 10.4, recess: 2.6, wrap: true, entry: 'frame', beam: 1.4, steps: 2, clad: '#7e8286', mat: 'granite', scan: 'granite', soffit: '#9a9ea2', col: { w: 1.3, pitch: 13.5, col: '#868a8e', mat: 'granite' }, glass: '#5a6a74', reflect: 1.1, emit: 0.35, warm: 0.3, frame: '#6a7074', shops: 0, gain: 0.4, name: '71 Robinson Road',
      hall: { pal: ['#7e8286', '#a8acb0', '#3a4048'], ceil: '#94989c', across: true, seat: '#5a6470' } },
  },
  // Oxley Tower: an open colonnade of round columns before a recessed lobby
  w172270395: {
    keep: true,
    ground: { recess: 3, wrap: true, beam: 0.8, steps: 2, clad: '#8a8e92', mat: 'paint', soffit: '#b4b8bc', col: { round: true, w: 1.2, pitch: 9, col: '#a0a4a8' }, glass: '#5a6670', reflect: 1.2, emit: 0.5, warm: 0.3, frame: '#8a8e92', shops: 0, gain: 0.58, name: '138 Robinson Road',
      hall: { pal: ['#9a9ea2', '#c8ccd0', '#8a9098'], ceil: '#c0c4c8', seat: '#46505c' } },
  },
  // Mercure ICON: glazing set back under the screen, beside one stone pier
  w1061737632: {
    keep: true,
    ground: { recess: 3.6, clad: '#6a6662', mat: 'stone', scan: 'granite', soffit: '#4a4642', glass: '#4a4c4e', reflect: 1, emit: 0.6, warm: 0.4, frame: '#2e2e2e', shops: 0, gain: 1.0, pier: '#a89c8c', name: 'ICON HOTEL',
      hall: { pal: ['#8a8a8a', '#b4b4b4', '#7a6a5a'], ceil: '#8a8a8a', across: true, seat: '#6e665c' } },
  },
  // Capital Square: a recessed lobby lined in warm timber behind round columns
  w172002784: {
    keep: true,
    ground: { recess: 3.6, wrap: true, clad: '#a89c98', mat: 'granite', scan: 'granite', soffit: '#c4c2be', col: { round: true, w: 0.9, pitch: 9, col: '#a8acae' }, glass: '#5a544c', reflect: 1.1, emit: 0.6, warm: 0.85, frame: '#6a6660', shops: 0, gain: 1.2, hedges: true,
      hall: { pal: ['#a89c8c', '#c8b49a', '#b08050'], ceil: '#a87c50', timber: true, seat: '#6e5a48' } },
  },
  // One Upper Pickering: reflective glass behind slim columns
  w393410566: {
    keep: true,
    ground: { clad: '#8a8c8e', mat: 'concrete', soffit: '#9a9c9e', col: { round: true, w: 0.8, pitch: 9, col: '#c4c6c8' }, glass: '#4a5862', reflect: 2.4, emit: 0.4, warm: 0.5, frame: '#1e2022', shops: 0, hedges: true },
  },
  // Ocean Financial Centre: pale blue-green glass with fine floor bands over round steel columns
  w172915346: {
    skin: 'ocean', f0: 0.42, contrast: 0.5, ao: 0.9,
    p: curtain('#74908e', '#aab6b4', '#a8b4b8', '#b4c0c4', { win: [0.98, 0.8], sill: 0.1 }),
    fx: { ...calmFx, glassSpandrel: false, neighbours: 0.2 },
    form: { plain: true, lines: 3, lineCol: '#1f5cff', run: [90, 120], lit: 0.25, over: { glowMode: 'bands', glow: '#4f86ff' } },
    ground: { clad: '#5a5e60', mat: 'paint', soffit: '#b0b2b2', col: { round: true, w: 1.1, pitch: 9, col: '#b0b4b6' }, glass: '#3e4a4e', reflect: 1.1, emit: 0.4, warm: 0.6, frame: '#8a8e90', shops: 0, gain: 0.6, tone: 0.85 },
  },
};

export const surveyed = (id: string) => Object.prototype.hasOwnProperty.call(SURVEY, id);
export const surveyOf = (b: Building): Survey | undefined => (b.p.kit === 'glass' && surveyed(b.id) ? SURVEY[b.id] : undefined);

/** Params of one part with its survey applied. */
export function surveyParams(s: Survey, q: Part, p: Params): Params {
  const a = s.p ?? {}, c = s.part?.(q) ?? {};
  return { ...p, ...a, ...c, x: { ...p.x, ...a.x, ...c.x } };
}
