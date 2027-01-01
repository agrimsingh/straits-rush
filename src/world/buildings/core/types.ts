// Shared types for the procedural buildings layer. Pure data: no three.js, no DOM.
export type Vec2 = [number, number]; // [x, z]
export type Vec3 = [number, number, number];
export type BuildingId = string;
export type FrontageId = string;
export type DoorId = string;
export type Names = { en?: string; zh?: string; ms?: string; ta?: string };
export type Hex = string; // '#rrggbb' sRGB
export type Lod = 0 | 1 | 2;

export const KIT_IDS = ['glass', 'concrete', 'colonial', 'shophouse', 'condo', 'hdb', 'mall', 'utility'] as const;
export type KitId = (typeof KIT_IDS)[number];

export const PATTERNS = ['grid', 'ribbon', 'vertical', 'punched', 'mullion', 'fins', 'bands', 'arched', 'diagrid', 'louvre', 'blank', 'balcony', 'corridor', 'shutter'] as const;
export type Pattern = (typeof PATTERNS)[number];

/** Surface materials understood by the shared shader. Index = shader id; append only. */
export const MATERIALS = [
  'concrete', 'plaster', 'stone', 'granite', 'brick', 'tile', 'metal', 'timber',
  'membrane', 'clay', 'slate', 'gravel', 'foliage', 'water', 'glass', 'fabric',
  'paint', 'solar', 'rubber', 'louvre', 'shutter', 'paving', 'grass', 'rustic',
] as const;
export type Material = (typeof MATERIALS)[number];
export type WallMat = 'glass' | 'concrete' | 'plaster' | 'stone' | 'granite' | 'brick' | 'tile' | 'metal' | 'timber';

export const ROOFLINES = ['flat', 'parapet', 'crown', 'stepped', 'slanted', 'curved', 'spire', 'gable', 'hip', 'pyramidal', 'mansard', 'pediment', 'sawtooth', 'dome'] as const;
export type Roofline = (typeof ROOFLINES)[number];
export type RoofMat = 'membrane' | 'clay' | 'slate' | 'metal' | 'gravel' | 'green' | 'glass';
export type RoofTop = 'auto' | 'none' | 'plant' | 'tanks' | 'garden' | 'pool' | 'helipad' | 'solar';
export type BaseKind = 'auto' | 'shops' | 'lobby' | 'arcade' | 'void' | 'plain' | 'blank';
export const GLOW_MODES = ['none', 'crown', 'wash', 'edges', 'bands', 'soffit'] as const;
export type GlowMode = (typeof GLOW_MODES)[number];
export const INTERIORS = ['office', 'home', 'hotel', 'shop', 'food', 'lobby', 'civic', 'carpark', 'dark'] as const;
export type Interior = (typeof INTERIORS)[number];
export type District = 'marina-bay' | 'gardens' | 'cbd' | 'civic' | 'river' | 'chinatown' | 'tanjong-pagar' | 'outram' | 'bugis' | 'other';

export interface ShopOverride { n: string; zh?: string; ms?: string; ta?: string; c?: string; e?: number }
export interface MassOverride { poly?: Vec2[]; inset?: number; y0: number; y1: number }
export type XValue = number | string | boolean;
export type Knob = { min: number; max: number; default: number; doc?: string } | { values: string[]; default: string; doc?: string } | { default: boolean; doc?: string };

/** Fully resolved parameters of one massing part. See README.md. */
export interface Params {
  kit: KitId; style: string;
  floors: number; floor: number; gf: number; bay: number;
  win: [number, number]; sill: number; pattern: Pattern; group: number; split: [number, number];
  fins: [number, number]; ledge: number; recess: number;
  mat: WallMat;
  wall: Hex; trim: Hex; frame: Hex; glass: Hex; roof: Hex; accent: Hex;
  wear: number;
  roofline: Roofline; roofH: number; roofMat: RoofMat; top: RoofTop;
  base: BaseKind; arcade: number;
  lit: number; warm: number; glow: Hex; glowMode: GlowMode; interior: Interior;
  label: string;
  x: Record<string, XValue>;
}

/** Compact fitted override. */
export interface Override extends Partial<Params> {
  at?: Vec2; conf?: number; hide?: boolean; h?: number; addH?: number;
  /** part overrides only: height of the part's underside above ground */
  y0?: number; front?: number;
  shops?: ShopOverride[]; mass?: MassOverride[]; parts?: Record<string, Override>;
}
export interface OverrideFile { group: string; version: number; buildings: Record<BuildingId, Override>; sites?: Record<string, Override> }

// ---------- Source data (decoded from the bake) ----------
export interface Place { x: number; z: number; name: string; names?: Names; cat: string; src: NameSource; food?: boolean; cuisine?: string; brand?: boolean }
export type NameSource = 'osm' | 'overture' | 'official' | 'fitted' | 'none';

/** Per-edge context baked offline for one ground-level edge. */
export interface EdgeCtx {
  /** height (above ground) up to which a neighbour abuts this edge; 0 = exposed */
  abut: number;
  /** the neighbour behind `abut` was removed at runtime; `abut` keeps its baked value so layouts stay put */
  exposed?: boolean;
  /** distance from edge midpoint outward to the nearest street edge, metres (99 = none) */
  road: number;
  /** 0 none, 1 service/lane, 2 walkway or pedestrian street, 3 local road, 4 main road, 5 waterfront */
  roadClass: number;
  street: string | null;
}

export interface SrcPart {
  id: string; poly: Vec2[]; holes: Vec2[][]; y0: number; y1: number; // relative to ground
  levels?: number; roofShape?: string; roofH?: number; color?: string; mat?: string; roofColor?: string; roofMat?: string; name?: string;
  /** one entry per edge of `poly` */
  edges: EdgeCtx[];
  kit?: KitId;
  /** compass bearing the roof slopes down toward */
  roofDir?: number;
  /** roof ridge runs 'along' or 'across' the long axis */
  roofAlong?: 'along' | 'across';
  /** door-side edges curated by geo, parallel to `edges` */
  frontEdges?: number[];
}

export interface SrcBuilding {
  id: BuildingId; poly: Vec2[]; holes: Vec2[][]; c: Vec2; tile: string; area: number;
  h: number; hSrc: 0 | 1 | 2; // 0 measured, 1 levels, 2 estimated
  levels?: number; name?: string; names?: Names; type: string; use?: string; landuse?: string; site?: string;
  year?: number; num?: string; street?: string; addr?: string; construction?: boolean; layer?: number;
  color?: string; mat?: string; roofColor?: string; roofMat?: string;
  district: District;
  ground: number; // absolute ground Y
  parts: SrcPart[];
  places?: Place[];
  /** curated classification from geo v1 */
  kit?: KitId;
  /** glass-tower brutalist colonial shophouse condo hdb modern-midrise mall worship hawker industrial landed canopy station construction utility */
  typology?: string;
  conserved?: boolean; fiveFootWay?: boolean;
  /** URA conservation area and coarse era such as '1970s' */
  conservation?: string; era?: string;
  /** construction progress 0..1 */
  progress?: number;
}

// ---------- Resolved ----------
export interface Edge {
  i: number;
  a: Vec2; b: Vec2;        // a is left, b is right when seen from outside
  len: number;
  t: Vec2;                 // unit direction a->b
  n: Vec2;                 // outward normal
  bearing: number;         // compass bearing of n, degrees
  ctx: EdgeCtx;
  /** how exposed / important: 0 party wall .. 1 primary front */
  rank: number;
  front: boolean;          // the primary facade edge
  hole: boolean;
  /** accumulated perimeter distance at a, useful for continuous uvs on curves */
  s0: number;
  /** true when this edge is a short segment of a smooth curve */
  curved: boolean;
}

export interface OBB { c: Vec2; u: Vec2; v: Vec2; hu: number; hv: number } // u = long axis, half extents

export interface Part {
  id: string; index: number;
  poly: Vec2[]; holes: Vec2[][];
  /** absolute Y of base and top */
  y0: number; y1: number;
  /** relative heights */
  base: number; top: number;
  onGround: boolean;
  area: number; obb: OBB;
  edges: Edge[];      // outer ring
  holeEdges: Edge[];
  p: Params;
  src: SrcPart;
  /** other parts covering some of this roof */
  covered: Vec2[][];
}

export interface Building {
  id: BuildingId; src: SrcBuilding; p: Params; parts: Part[];
  groundY: number; h: number; seed: number; fitted: boolean; hidden: boolean;
  override?: Override;
  /** runtime step override for flush arcades */
  flush?: number;
  /** main ground part index */
  main: number;
}

// ---------- Frontages ----------
export type FrontageKind = 'shop' | 'food' | 'lobby' | 'residence' | 'service';
export interface Door { id: DoorId; frontageId: FrontageId; buildingId: BuildingId; kind: 'main' | 'shop' | 'service'; position: Vec3; heading: number; width: number; height: number; approach: Vec3; along: number }
export interface Frontage {
  id: FrontageId; buildingId: BuildingId; index: number; part: number; edge: number;
  kind: FrontageKind; name: string | null; names: Names; nameSource: NameSource; category: string | null; cuisine?: string; brand?: boolean;
  street: string | null; mainStreet: boolean;
  a: Vec3; b: Vec3; center: Vec3; normal: Vec2; t: Vec2; heading: number;
  /** start offset along the part edge */
  s: number;
  width: number; recess: number;
  opening: { from: number; to: number; sill: number; top: number };
  /** free band above the opening available for signage, absolute metres above floor */
  sign: { bottom: number; top: number };
  floorY: number; ceiling: number; maxDepth: number;
  volume: { footprint: Vec2[]; minY: number; maxY: number };
  doors: Door[]; openable: boolean; seed: number;
}
export interface Anchor { id: string; buildingId: BuildingId; kind: 'roof' | 'entrance' | 'void-deck' | 'arcade' | 'sign' | 'passage'; position: Vec3; heading: number; radius?: number }
export interface LightEmitter { position: Vec3; color: Hex; intensity: number; radius: number; kind: 'shop' | 'lobby' | 'arcade' | 'void-deck' | 'sign' }

/** Ground-floor plan a kit returns. Core turns it into frontages. */
export interface GroundPlan {
  /** ground level ceiling of the arcade / ground storey top, above ground */
  height: number;
  recess: number;          // setback of frontages
  maxRecess?: number;      // limit measured by the kit behind its own front edge; replaces core's estimate
  step?: number;           // floor above ground (default 0.15)
  unit?: number;           // preferred unit width (0 = one per edge)
  edgeUnit?: (e: Edge) => number; // per-edge replacement for `unit`
  /** solid blocks outside the footprint, such as canopy posts; top is above ground */
  posts?: { ring: Vec2[]; top: number }[];
  /** replaces the default ground and upper collider outline, e.g. an inset construction frame */
  solid?: Vec2[];
  kind?: FrontageKind | ((e: Edge) => FrontageKind | null);
  /** per-unit override of `kind`; return null to leave the unit out */
  unitKind?: (e: Edge, i: number, count: number) => FrontageKind | null;
  edges?: 'front' | 'street' | 'exposed' | 'none' | ((e: Edge) => boolean);
  pier?: number;           // solid width each side of opening
  openingTop?: number;     // above floor
  depth?: number;
  walkable?: boolean;      // full void deck: whole ground floor is passable
}
