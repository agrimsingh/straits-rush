import type { SurfaceName } from '../kit/surfaces';
import type { LayerName } from './scans';

/** Wear families; decide which macro layer and response a surface uses. */
export const Wear = { asphalt: 0, hard: 1, lawn: 2, object: 3, soil: 4 } as const;
export type Wear = (typeof Wear)[keyof typeof Wear];
/** Analytic overlays for patterns that have no texture layer. */
export const Pattern = { none: 0, ribs: 1, hazard: 2, kerb: 3, joints: 4 } as const;
export type Pattern = (typeof Pattern)[keyof typeof Pattern];

export interface Look {
  layer: LayerName;
  wear: Wear;
  /** Average albedo override: sRGB hex or linear triplet. Defaults to the catalogue colour. */
  color?: number | [number, number, number];
  rough?: number;
  metal?: number;
  /** Metres per repeat on the earlier scale; scans.ts converts it. */
  metres?: number;
  normal?: number;
  /** Albedo detail contrast, 1 = the family's default. */
  contrast?: number;
  /** Strength of weathering and macro variation. */
  amount?: number;
  wet?: number;
  porosity?: number;
  puddle?: number;
  /** Algae growth 0..1, concentrated near the waterline. */
  algae?: number;
  /** Map in world space on near-horizontal faces. */
  world?: boolean;
  pattern?: Pattern;
  kind?: Kind;
}

/** Ageing model applied on top of the wear family. */
export const Kind = { plain: 0, kerb: 1, cast: 2, slab: 3 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

type L = Omit<Look, 'layer' | 'wear'>;
const A = (layer: LayerName, o: L = {}): Look => ({ layer, wear: Wear.asphalt, world: true, porosity: 0.8, puddle: 1, wet: 1, amount: 1, ...o });
const H = (layer: LayerName, o: L = {}): Look => ({ layer, wear: Wear.hard, porosity: 0.6, puddle: 0.9, wet: 1, amount: 0.8, ...o });
const G = (layer: LayerName, o: L = {}): Look => ({ layer, wear: Wear.lawn, world: true, porosity: 0.5, puddle: 0.15, wet: 0.45, amount: 1, normal: 0.8, ...o });
const S = (layer: LayerName, o: L = {}): Look => ({ layer, wear: Wear.soil, world: true, porosity: 0.95, puddle: 0.5, wet: 0.9, amount: 0.9, ...o });
const O = (o: L & { layer?: LayerName } = {}): Look => ({ layer: 'generic', wear: Wear.object, porosity: 0.05, puddle: 0.3, wet: 1, amount: 0.5, normal: 0.5, ...o });

export const LOOKS: Partial<Record<SurfaceName, Look>> = {
  // Singapore's trunk roads are resurfaced often: light wear, small repairs.
  asphalt: A('asphalt', { color: [0.104, 0.102, 0.098], rough: 0.84, amount: 0.6, contrast: 0.75, normal: 0.7, metres: 2.2 }),
  asphaltWorn: A('asphaltWorn', { color: [0.125, 0.121, 0.113], rough: 0.88, porosity: 0.9, amount: 1.3 }),
  concrete: H('concrete', { contrast: 0.9, color: [0.28, 0.268, 0.242], world: true, porosity: 0.7, amount: 0.9, kind: Kind.cast }),
  concreteWeathered: H('concrete', { contrast: 0.85, color: [0.215, 0.205, 0.18], world: true, porosity: 0.7, amount: 1.25, algae: 0.25, metres: 3.1, normal: 1.4, kind: Kind.cast }),
  kerb: H('kerb', { kind: Kind.kerb, color: [0.28, 0.27, 0.248], rough: 0.8, puddle: 0.3, amount: 0.8, normal: 0.8 }),
  pavers: H('pavers', { color: [0.235, 0.222, 0.205], amount: 0.95 }),
  paversRed: H('pavers', { color: [0.2, 0.1, 0.075], amount: 0.95 }),
  granite: H('granite', { kind: Kind.slab, color: [0.26, 0.257, 0.247], rough: 0.48, porosity: 0.45, amount: 0.75 }),
  graniteDark: H('granite', { color: [0.095, 0.094, 0.092], rough: 0.42, porosity: 0.4, amount: 0.6, kind: Kind.slab }),
  cobble: H('cobble', { amount: 1, color: [0.18, 0.172, 0.16], rough: 0.75, porosity: 0.45, puddle: 1 }),
  tactile: H('tactile', { color: [0.43, 0.27, 0.035], rough: 0.68, porosity: 0.3, amount: 0.5, puddle: 0.6 }),
  timber: H('timber', { color: [0.17, 0.112, 0.072], rough: 0.75, porosity: 0.7, puddle: 0.4, amount: 1 }),
  // Mean matches the vegetation team's near-field blades.
  grass: G('grass', { color: [0.07, 0.11, 0.03], rough: 0.9 }),
  grassDry: G('grass', { color: [0.15, 0.145, 0.05], rough: 0.92, amount: 1.3 }),
  soil: S('soil', { color: [0.105, 0.068, 0.042], rough: 0.95 }),
  gravel: S('gravel', { puddle: 0.2, porosity: 0.8, amount: 0.6 }),
  sand: S('gravel', { color: [0.46, 0.38, 0.245], metres: 0.7, normal: 0.35, rough: 0.95, puddle: 0.1, amount: 0.6 }),
  rock: H('concrete', { color: [0.16, 0.15, 0.135], metres: 4, contrast: 2.2, normal: 3,  amount: 1.2, porosity: 0.5, puddle: 0.5, algae: 0.2 }),
  seawall: H('seawall', { amount: 1.2, algae: 0.75, porosity: 0.55 }),
  seawallAlgae: H('seawall', { rough: 0.6, amount: 1.4, algae: 1, porosity: 0.7, puddle: 0.6 }),
  cycleTrack: A('asphalt', { color: [0.25, 0.075, 0.055], rough: 0.8, amount: 0.35, porosity: 0.4, normal: 0.6 }),
  court: A('asphalt', { color: [0.065, 0.135, 0.1], rough: 0.75, amount: 0.25, porosity: 0.2, normal: 0.4 }),
  hedge: G('grass', { color: [0.045, 0.085, 0.022], metres: 3.2, rough: 0.8, normal: 1.6, porosity: 0.2, puddle: 0, wet: 0.5, amount: 0.5 }),
  grate: O({ layer: 'grate', color: [0.045, 0.04, 0.036], rough: 0.75, metal: 0.8, normal: 1, metres: 0.5 }),
  steel: O({ metal: 0.85, color: [0.36, 0.38, 0.4] }),
  steelDark: O({ metal: 0.5 }),
  aluminium: O({ metal: 0.85, amount: 0.3, normal: 0.3 }),
  paint: O({ amount: 0.35, normal: 0.3 }),
  paintWorn: O({ amount: 1.1, normal: 0.8, porosity: 0.15 }),
  plastic: O({ amount: 0.25, normal: 0.15 }),
  rubber: O({ layer: 'asphalt', rough: 0.9, metres: 1, amount: 0.3, puddle: 0.4 }),
  corrugated: O({ pattern: Pattern.ribs, amount: 0.6 }),
  roofing: O({ pattern: Pattern.ribs, amount: 0.9 }),
  hoarding: H('generic', { metres: 2.4, amount: 0.9, porosity: 0.3, pattern: Pattern.joints }),
  signGreen: O({ amount: 0.2, normal: 0.15 }),
  glassOpaque: O({ amount: 0.1, normal: 0.05, porosity: 0, puddle: 0 }),
  glow: O({ amount: 0, normal: 0, wet: 0, puddle: 0 }),
  nightGlow: O({ amount: 0, normal: 0, wet: 0, puddle: 0 }),
  stone: H('seawall', { metres: 2.2, normal: 0.6, porosity: 0.5, amount: 0.95 }),
  tile: H('granite', { rough: 0.4, metres: 1.2, porosity: 0.1, amount: 0.65, kind: Kind.slab }),
  foliageSoil: S('soil', { color: [0.085, 0.078, 0.038], metres: 2.6, amount: 1.4, puddle: 0.3 }),
  hazard: O({ pattern: Pattern.hazard, amount: 0.7 }),
  kerbStriped: H('kerb', { kind: Kind.kerb, color: [0.5, 0.495, 0.47], rough: 0.65, puddle: 0.3, amount: 0.7, porosity: 0.25, pattern: Pattern.kerb }),
  asphaltFresh: A('asphalt', { color: [0.058, 0.058, 0.059], rough: 0.78, amount: 0.2 }),
  concreteSlab: H('concrete', { contrast: 0.65, metres: 3, color: [0.28, 0.268, 0.242], porosity: 0.65, pattern: Pattern.joints, kind: Kind.cast, amount: 1 }),
  graniteBuff: H('granite', { kind: Kind.slab, color: [0.3, 0.235, 0.17], rough: 0.48, porosity: 0.45, amount: 0.75 }),
  stainless: O({ color: [0.56, 0.57, 0.58], metal: 1, rough: 0.25, amount: 0.15, normal: 0.1 }),
  paintedMetal: O({ color: [0.55, 0.55, 0.53], rough: 0.45, amount: 0.7, normal: 0.4 }),
  terracotta: O({ layer: 'concrete', color: [0.34, 0.11, 0.05], rough: 0.8, metres: 1, amount: 0.8, porosity: 0.6, normal: 0.6 }),
  galvanised: O({ color: [0.45, 0.47, 0.49], metal: 0.85, rough: 0.42, metres: 1, amount: 0.5, normal: 0.4 }),
  tactileDark: H('tactile', { color: [0.07, 0.069, 0.066], rough: 0.6, porosity: 0.4, amount: 0.5, puddle: 0.6 }),
  graniteMixed: H('granite', { kind: Kind.slab, color: [0.27, 0.215, 0.16], rough: 0.55, porosity: 0.45, amount: 0.75 }),
  kerbStone: H('kerb', { kind: Kind.kerb, color: [0.16, 0.145, 0.125], rough: 0.7, puddle: 0.3, amount: 0.8, normal: 0.8 }),
  stoneAshlar: H('seawall', { color: [0.36, 0.355, 0.33], metres: 2.4, normal: 0.6, rough: 0.7, porosity: 0.5, amount: 0.8 }),
  concreteBay: A('asphalt', { color: [0.205, 0.172, 0.148], rough: 0.8, amount: 0.5, porosity: 0.6, puddle: 0.6 }),
  asphaltRace: A('asphalt', { color: [0.098, 0.097, 0.095], rough: 0.82, amount: 0.9 }),
  castIron: O({ layer: 'asphalt', color: [0.06, 0.056, 0.052], metal: 0.7, rough: 0.6, metres: 0.6, amount: 0.6, normal: 0.8 }),
};
