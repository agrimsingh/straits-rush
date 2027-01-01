// Data that describes one podium. Heights are metres above ground, spans are metres along an edge from its left end.
import type { RoomSet, Scan } from '../../../core/scans';
import type { FontFace } from '../../../core/sink';
import type { Hex, Interior, Material, Params } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import type { Mix } from '../../storefronts/names';

/** A palette role or a literal colour. Roles follow the resolved params, so calibrated colours still apply. */
export type Role = 'wall' | 'trim' | 'accent' | 'frame' | 'glass' | 'dark' | 'pier' | 'alt';
export type Col = Role | Hex;

export interface Finish {
  mat: Material; scan?: Scan; /** panel module [w, h] */ panel?: [number, number];
  /** second material for sills, ledges and surrounds */
  ledge?: { mat: Material; scan?: Scan; col?: Col };
}

export interface Glazing {
  col?: Col; frame?: Col; reflect?: number; interior?: Interior; rooms?: RoomSet;
  lit?: number; emit?: number; warm?: number; floor?: number; bay?: number; split?: [number, number];
  /** share of each storey that is glass in curtain glazing */ open?: number; spandrel?: Col;
}

export type CladKind = 'solid' | 'ribbon' | 'bays' | 'fins' | 'curtain' | 'checker' | 'louvre' | 'gallery';

/** One horizontal band of cladding. */
export interface Layer {
  kind: CladKind;
  /** bottom and top; `h1` omitted runs to the roof */
  h0: number; h1?: number;
  col?: Col; mat?: Material;
  /** projection of the solid face from the wall line */
  out?: number;
  /** rhythm along the wall */
  pitch?: number;
  /** bays, gallery: width of the opening. fins: width of one fin */
  w?: number;
  /** bays: opening [bottom, top] inside the layer, repeated every `storey` when given */
  win?: [number, number]; storey?: number;
  /** depth of reveals or fins */
  depth?: number;
  /** solid margin at each end of the span */
  margin?: number;
  glaze?: Glazing;
  /** checker: second colour */
  col2?: Col;
  /** mullion spacing inside openings */
  mullion?: number;
  /** projection of the hood or ledge over openings; 0 leaves it off */
  hood?: number;
  /** width and projection of a raised surround around each opening */
  surround?: [number, number];
  /** solid: width of raised panels separated by shadow gaps; 0 keeps one face */
  plates?: number;
}

/** Vertical piers running over the layers. */
export interface Piers { pitch: number; w: number; out: number; h0: number; h1?: number; col?: Col; mat?: Material; stripe?: Col; glow?: number }

/** A projecting string course or cornice. */
export interface Course { h: number; th: number; out: number; col?: Col; mat?: Material }

export interface Cladding {
  layers: Layer[]; piers?: Piers; courses?: Course[];
  /** projection of the coping at the roof edge; 0 leaves it off */
  coping?: number;
}

export interface Column { kind: 'square' | 'round' | 'fluted'; w: number; col?: Col; mat?: Material; pitch?: number; inset?: number }

export type CanopyKind = 'slab' | 'glass' | 'barrel' | 'fan' | 'coffer' | 'pergola';
export interface Canopy {
  kind: CanopyKind;
  /** underside height and projection beyond the wall line */
  h: number; depth: number;
  /** fascia thickness; for `barrel` the height of the rolled nose */
  th?: number;
  col?: Col; mat?: Material; soffit?: Col; soffitMat?: Material;
  /** extra width each side of the entrance */
  over?: number;
  posts?: Column;
  /** spacing of the ribs under the soffit */
  ribs?: number;
  /** `fan`: sweep in degrees */
  sweep?: number;
  /** inner end behind the wall line; defaults to the arcade depth */
  back?: number;
}

export type EntranceKind = 'flush' | 'portal' | 'glazed' | 'recessed' | 'portico';
export interface Entrance {
  kind: EntranceKind;
  /** centre along the edge and width */
  at: number; w: number;
  /** top of the feature above ground */
  top?: number;
  /** portal projection or recess depth */
  depth?: number;
  col?: Col; mat?: Material;
  /** how far the doors sit behind the glazing line */
  vestibule?: number;
  columns?: Column;
  pediment?: boolean;
  room?: RoomId;
  canopy?: Canopy;
  /** lettering carried by the entrance; true uses the building label */
  sign?: string | boolean;
  ink?: Col;
}

export type SignStyle = 'board' | 'letters' | 'mixed';
export interface Ground {
  /** top of the ground storey and clear height of openings */
  h: number; open: number;
  recess: number;
  /** unit width and full pier width between openings */
  unit: number; pier: number;
  /** how far piers stand proud of the glazing line */
  reveal?: number;
  /** how far shop glazing sits behind the wall face */
  setback?: number;
  /** continuous canopy along tenanted frontages */
  canopy?: Canopy;
  wall?: Col; pierCol?: Col; pierMat?: Material; head?: Col; soffit?: Col; soffitMat?: Material;
  columns?: Column;
  /** downstand beam along the arcade edge */
  beam?: number;
  sign?: SignStyle;
  /** height of the sign band; it may rise above `h` */
  fascia?: number;
  /** tenant mix and share of invented tenants that serve food */
  mix?: Mix; food?: number;
  /** share of units carrying a sign */
  signed?: number;
  /** brightness of interiors */
  light?: number;
  lobby?: RoomId;
  /** share of food units with a fabric awning */
  awning?: number;
}

export interface Board {
  kind: 'billboard' | 'screen' | 'name' | 'tenant';
  at: number; h: number; w: number; ht: number;
  out?: number; text?: string; ink?: Col; bg?: Col; face?: FontFace;
  /** emblem drawn left of the lettering */
  mark?: Col;
  seed?: number;
}

/** Use of the ground storey over a span. */
export type Use = 'shop' | 'food' | 'lobby' | 'blank' | 'carpark';

/** Treatment of part of one edge. */
export interface Span {
  from?: number; to?: number;
  clad?: Cladding; use?: Use; unit?: number; canopy?: Canopy;
  /** ground piers and wall for this span */
  ground?: Partial<Ground>;
}

export interface Face {
  /** edge index, or the outward bearing of the edges this applies to */
  edge?: number | number[]; bearing?: number;
  spans?: Span[]; entrances?: Entrance[]; boards?: Board[];
  /** false leaves the face flush with no tenants */
  active?: boolean;
}

/** An open plaza around tower footprints, for sites whose mapped podium is really a covered square. */
export interface Plaza {
  /** depth of the glazed skirt around each tower and its height */
  skirt: number; h: number; wall: Col;
  /** glazing that carries the skirt up to the mapped height */
  riser?: Glazing;
  /** coffered roof spanning between the first two towers */
  roof: { h: number; th: number; col: Col; cell: number; inset: [number, number]; cols: Column; colPitch: number; /** shaded paving under the roof */ floor?: Col; /** share of cells that are skylights */ sky?: number; /** glazed screen hanging from the open ends down to `h0` */ screen?: { h0: number; glaze: Glazing }; /** video walls on the tower faces */ media?: boolean };
  /** canopy along the skirt */
  eave?: Canopy;
}

export interface Podium {
  /** params written over the resolved ones */
  params?: Partial<Params>;
  dark?: Hex; pier?: Hex; alt?: Hex;
  finish: Finish;
  glaze: Glazing;
  ground: Ground;
  clad: Cladding;
  /** cladding of rear and service faces */
  rear?: Cladding;
  faces?: Face[];
  /** measured roof height */
  top?: number;
  /** this mass is wholly inside another and is not drawn */
  hidden?: boolean;
  plaza?: Plaza;
  /** cladding used for the cheap distant stand-in */
  far?: { win: [number, number]; bay: number; floor: number; sill: number; pattern?: Params['pattern'] };
  /** names that are the building itself rather than tenants */
  notTenants?: string[];
  /** edges that carry tenants; default all exposed street edges */
  allRound?: boolean;
}
