/** Procedural pattern used when texture files are unavailable. */
export type Pattern =
  | 'grain' | 'mottle' | 'smooth' | 'brushed' | 'grid' | 'bond' | 'planks' | 'wood' | 'roof'
  | 'corrugated' | 'grass' | 'speckle' | 'weave' | 'seams' | 'boards';

export interface MaterialDef {
  id: string;
  description: string;
  /** Texture set; absent for shader-only glass. */
  set?: string;
  glass?: 'curtain' | 'window' | 'plain' | 'clear';
  /** sRGB colour for glass, or a recolour target for a shared texture set. */
  color?: number;
  metres?: number;
  roughness?: number;
  metalness: number;
  /** Stochastic offset/rotated sampling. */
  stochastic: boolean;
  /** Macro variation strength. */
  macro: number;
  /** Rain streak strength on walls. */
  streaks: number;
  porosity: number;
  puddle: number;
  normal: number;
  wet: boolean;
  pattern: Pattern;
  /** Pattern cells per tile (x, y), contrast, bump. */
  cells: [number, number, number, number];
}

type Def = Partial<MaterialDef> & { id: string; description: string };

const def = (d: Def): MaterialDef => ({
  metalness: 0, stochastic: false, macro: 1, streaks: 0.4, porosity: 0.5, puddle: 0.7, normal: 1, wet: false,
  pattern: 'mottle', cells: [8, 8, 0.15, 1], set: d.glass ? undefined : d.id, ...d,
});
const org = { stochastic: true };
const metal = { metalness: 1, porosity: 0, puddle: 0, macro: 0, streaks: 0 };

export const CATALOG: MaterialDef[] = [
  def({ id: 'asphalt', description: 'Neutral city asphalt with lane wear, seams and repairs', ...org, porosity: 0.8, puddle: 1, pattern: 'grain', cells: [128, 128, 0.25, 0.8] }),
  def({ id: 'asphalt-wet', set: 'asphalt', description: 'Permanently rain-soaked asphalt with standing water', ...org, wet: true, porosity: 0.8, puddle: 1, pattern: 'grain', cells: [128, 128, 0.25, 0.8] }),
  def({ id: 'asphalt-worn', description: 'Older, lighter asphalt with fine cracks', ...org, macro: 1, porosity: 0.9, puddle: 1, pattern: 'grain', cells: [96, 96, 0.35, 1] }),
  def({ id: 'road-paint', set: 'concrete', color: 0xbcbbb5, description: 'Worn thermoplastic road marking', metres: 1.2, ...org, roughness: 0.62, macro: 1, porosity: 0.2, puddle: 0.9, normal: 0.5, pattern: 'grain', cells: [96, 96, 0.2, 1] }),
  def({ id: 'concrete', description: 'Smooth cast concrete', ...org, macro: 0.8, streaks: 0.55, porosity: 0.65, pattern: 'mottle', cells: [6, 6, 0.08, 0.3] }),
  def({ id: 'concrete-board', description: 'Board-marked fair-faced concrete', streaks: 0.6, porosity: 0.65, pattern: 'planks', cells: [1, 12, 0.06, 0.5] }),
  def({ id: 'concrete-floor', description: 'Outdoor concrete slab and pavement', ...org, porosity: 0.65, puddle: 0.9, cells: [6, 6, 0.22, 1] }),
  def({ id: 'kerb', description: 'Precast concrete kerb', ...org, normal: 0.6, macro: 0.8, porosity: 0.6, puddle: 0.3, pattern: 'grain', cells: [80, 80, 0.2, 1] }),
  def({ id: 'paving', description: 'Grey concrete block footpath paving', macro: 0.8, porosity: 0.6, puddle: 1, pattern: 'bond', cells: [6, 12, 0.1, 1.5] }),
  def({ id: 'paving-brick', description: 'Red-brown clay pavers', macro: 0.8, porosity: 0.6, puddle: 1, pattern: 'bond', cells: [6, 12, 0.12, 1.5] }),
  def({ id: 'granite', description: 'Flamed grey granite paving and cladding slabs', macro: 0.7, streaks: 0.3, porosity: 0.3, puddle: 0.9, pattern: 'bond', cells: [4, 8, 0.06, 1] }),
  def({ id: 'granite-polished', description: 'Polished speckled granite for lobbies and stations', ...org, macro: 0.3, streaks: 0.1, porosity: 0.05, pattern: 'speckle', cells: [90, 90, 0.5, 0.05] }),
  def({ id: 'granite-sett', description: 'Granite sett / cobblestone paving', macro: 0.8, porosity: 0.4, puddle: 1, pattern: 'bond', cells: [10, 10, 0.25, 2] }),
  def({ id: 'stone', description: 'Pale ashlar stone blocks', streaks: 0.5, porosity: 0.5, pattern: 'bond', cells: [3, 6, 0.06, 1] }),
  def({ id: 'marble', description: 'Polished cream marble tiles', macro: 0.3, streaks: 0, porosity: 0.05, pattern: 'grid', cells: [3, 3, 0.1, 0.4] }),
  def({ id: 'terracotta-roof', description: 'Interlocking clay roof tiles', macro: 1, porosity: 0.6, puddle: 0.2, pattern: 'roof', cells: [8, 8, 0.1, 2] }),
  def({ id: 'brick', description: 'Red clay facing brick', streaks: 0.5, porosity: 0.7, pattern: 'bond', cells: [8, 24, 0.15, 1.5] }),
  def({ id: 'plaster', description: 'Smooth painted render, off-white', macro: 0.5, streaks: 0.8, porosity: 0.4, pattern: 'smooth', cells: [5, 5, 0.02, 0.15] }),
  def({ id: 'plaster-weathered', description: 'Stained, aged tropical render', ...org, macro: 1.3, streaks: 1, porosity: 0.6, cells: [6, 6, 0.15, 0.4] }),
  def({ id: 'timber', description: 'Varnished vertical hardwood boards', macro: 0.5, streaks: 0.2, porosity: 0.4, puddle: 0.4, pattern: 'boards', cells: [10, 1, 0.25, 0.8] }),
  def({ id: 'timber-deck', description: 'Weathered hardwood boardwalk decking', macro: 0.9, streaks: 0.3, porosity: 0.7, puddle: 0.5, pattern: 'planks', cells: [1, 12, 0.2, 1.2] }),
  def({ id: 'brushed-metal', description: 'Brushed steel / satin metal', ...metal, streaks: 0, pattern: 'brushed', cells: [4, 128, 0.06, 0.08] }),
  def({ id: 'stainless', description: 'Polished stainless steel', ...metal, pattern: 'smooth', cells: [4, 4, 0.01, 0.02] }),
  def({ id: 'painted-metal', description: 'Painted or powder-coated metal', macro: 0, streaks: 0, porosity: 0.05, puddle: 0.5, pattern: 'smooth', cells: [6, 6, 0.04, 0.2] }),
  def({ id: 'cast-iron', description: 'Dark cast iron', metalness: 0.85, macro: 0, streaks: 0.2, porosity: 0.1, puddle: 0.4, pattern: 'grain', cells: [100, 100, 0.25, 1] }),
  def({ id: 'aluminium', description: 'Anodised aluminium', ...metal, pattern: 'smooth', cells: [6, 6, 0.03, 0.1] }),
  def({ id: 'glass-curtain', description: 'Curtain wall: 1.5 x 4 m panels, mullions, spandrels, lit office interiors', glass: 'curtain', color: 0x5b6c75, metres: 6, roughness: 0.06, porosity: 0, puddle: 0 }),
  def({ id: 'glass-window', description: 'Frameless window pane with a warm room interior behind', glass: 'window', color: 0x3a4247, metres: 3.2, roughness: 0.06, porosity: 0, puddle: 0 }),
  def({ id: 'glass-plain', description: 'Plain reflective glazing without interior or grid', glass: 'plain', color: 0x4a555b, metres: 4, roughness: 0.06, porosity: 0, puddle: 0 }),
  def({ id: 'glass-clear', description: 'See-through glass for canopies and balustrades (transparent)', glass: 'clear', color: 0x8fa6a6, metres: 4, roughness: 0.06, porosity: 0, puddle: 0 }),
  def({ id: 'roof-membrane', description: 'Flat roof waterproofing membrane with seams', macro: 1.3, porosity: 0.3, puddle: 1, pattern: 'seams', cells: [2, 1, 0.2, 1] }),
  def({ id: 'roof-metal', description: 'Corrugated metal roofing', metalness: 0.6, macro: 0.8, streaks: 0.4, porosity: 0, puddle: 0.2, pattern: 'corrugated', cells: [32, 1, 0.1, 3] }),
  def({ id: 'grass', description: 'Mown tropical lawn with clumps and worn patches', ...org, macro: 1.2, porosity: 0.5, puddle: 0.2, pattern: 'grass', cells: [96, 96, 0.4, 1.2] }),
  def({ id: 'soil', description: 'Dark tropical topsoil', ...org, porosity: 1, puddle: 0.6, pattern: 'grain', cells: [48, 48, 0.4, 1.5] }),
  def({ id: 'sand', description: 'Beach sand', ...org, macro: 0.7, porosity: 1, puddle: 0.2, pattern: 'grain', cells: [128, 128, 0.15, 1] }),
  def({ id: 'rubber', description: 'Matte black rubber', macro: 0, streaks: 0, porosity: 0.05, puddle: 0, pattern: 'grain', cells: [128, 128, 0.1, 0.3] }),
  def({ id: 'carbon', description: '2x2 twill carbon fibre under resin', metalness: 0.3, macro: 0.1, streaks: 0, porosity: 0, puddle: 0.1, pattern: 'weave', cells: [8, 8, 0.6, 0.5] }),
  def({ id: 'paint', set: 'stainless', color: 0xa82420, description: 'Glossy automotive or enamel paint; set color', metres: 1, roughness: 0.2, metalness: 0.1, macro: 0.1, streaks: 0, porosity: 0, puddle: 0.3, normal: 0.5, pattern: 'smooth' }),
  def({ id: 'plastic', set: 'aluminium', color: 0x3f6f9a, description: 'Satin moulded plastic', roughness: 0.45, macro: 0.15, streaks: 0, porosity: 0, puddle: 0.3, pattern: 'smooth' }),
  def({ id: 'fabric', description: 'Woven fabric', macro: 0.2, streaks: 0, porosity: 0.8, puddle: 0, pattern: 'weave', cells: [64, 64, 0.2, 0.6] }),
  def({ id: 'foliage', set: 'grass', color: 0x41602a, description: 'Dense leafy foliage for hedges and canopies', ...org, metres: 3, roughness: 0.75, macro: 0.8, normal: 1.5, porosity: 0.2, puddle: 0, pattern: 'grass', cells: [48, 48, 0.5, 2] }),
  def({ id: 'bark', description: 'Tree bark', macro: 0.6, streaks: 0.3, porosity: 0.8, puddle: 0, pattern: 'planks', cells: [8, 4, 0.4, 3] }),
  def({ id: 'ceramic-tile', description: 'Glazed ceramic facade and wall tile', macro: 0.5, streaks: 0.4, porosity: 0.05, pattern: 'grid', cells: [24, 6, 0.06, 0.8] }),
  def({ id: 'terrazzo', description: 'Honed terrazzo flooring', macro: 0.4, streaks: 0.1, porosity: 0.1, pattern: 'speckle', cells: [70, 70, 0.45, 0.5] }),
];

/** Engine and common names mapped onto library ids. */
export const ALIASES: Record<string, string> = {
  pavement: 'paving', glass: 'glass-curtain', roof: 'terracotta-roof', metal: 'brushed-metal', steel: 'stainless',
  wood: 'timber', marking: 'road-paint', tile: 'ceramic-tile', clay: 'terracotta-roof', membrane: 'roof-membrane',
  road: 'asphalt', kerbstone: 'kerb', curb: 'kerb', aluminum: 'aluminium', iron: 'cast-iron', dirt: 'soil', cobble: 'granite-sett', 'asphaltworn': 'asphalt-worn',
  tarmac: 'asphalt', chrome: 'stainless',
};

export interface Traits {
  family: 'base' | 'laid' | 'wall' | 'wallLaid' | 'road' | 'grass' | 'prop';
  /** Units per tile (cols, rows, bond) and per-unit tone variation; negative variation forbids vertical flips. */
  lattice?: [number, number, number, number];
  param?: number;
  /** Stochastic sampling without rotation. */
  noRotate?: boolean;
  /** Default to object space so the texture stays attached to moving props. */
  prop?: boolean;
}

const wall: Traits = { family: 'wall' };
const laidWall = (c: number, r: number, b: number, v: number): Traits => ({ family: 'wallLaid', lattice: [c, r, b, v] });
const prop: Traits = { family: 'prop', prop: true };

const TRAITS: Record<string, Traits> = {
  asphalt: { family: 'road', param: 0 },
  'asphalt-wet': { family: 'road', param: 0 },
  'asphalt-worn': { family: 'road', param: 1 },
  'road-paint': { family: 'road', param: 2 },
  concrete: { family: 'wall', noRotate: true }, plaster: wall, 'plaster-weathered': wall,
  'concrete-board': laidWall(1, 12, 0, 0.02),
  brick: laidWall(8, 24, 0.5, 0.1),
  granite: laidWall(4, 8, 0.5, 0.04),
  stone: laidWall(3, 6, 0.5, 0.035),
  'ceramic-tile': laidWall(24, 6, 0, 0.04),
  paving: { family: 'laid', lattice: [6, 12, 0.5, 0.07] },
  'paving-brick': { family: 'laid', lattice: [6, 12, 0.5, 0.09] },
  'terracotta-roof': { family: 'laid', lattice: [8, 8, 0, -0.06] },
  'timber-deck': { family: 'laid', lattice: [1, 12, 0, 0.08], param: 1 },
  timber: { family: 'laid', lattice: [10, 1, 0, -0.08] },
  grass: { family: 'grass' },
  'brushed-metal': { ...prop, param: 0.35 },
  stainless: prop, aluminium: prop, 'cast-iron': prop, 'painted-metal': prop,
  rubber: prop, carbon: prop, paint: prop, plastic: prop, fabric: prop,
};

export const traitsOf = (id: string): Traits => TRAITS[id] ?? { family: 'base' };
