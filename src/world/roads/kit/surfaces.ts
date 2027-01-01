// Shared surface catalogue. Ids are indices into this table and are used by the uber material.
// Append only; never reorder. `color` is the base sRGB albedo used as a fallback and target.
// `tile` is the metres covered by one texture repeat (geometry UVs are always in metres).

export interface SurfaceDef { color: number; rough: number; metal: number; tile: number; wet?: number }

export const SURFACES = {
  asphalt: { color: 0x3d3d3e, rough: 0.88, metal: 0, tile: 4 },
  asphaltWorn: { color: 0x4a4947, rough: 0.9, metal: 0, tile: 4 },
  concrete: { color: 0x9a968e, rough: 0.85, metal: 0, tile: 3 },
  concreteWeathered: { color: 0x837f77, rough: 0.9, metal: 0, tile: 3 },
  kerb: { color: 0xa8a59d, rough: 0.8, metal: 0, tile: 1 },
  pavers: { color: 0x8c8780, rough: 0.85, metal: 0, tile: 2.4 },
  paversRed: { color: 0x8a5a4c, rough: 0.85, metal: 0, tile: 2.4 },
  granite: { color: 0x9d9a95, rough: 0.6, metal: 0, tile: 2.4 },
  graniteDark: { color: 0x5a5958, rough: 0.55, metal: 0, tile: 2.4 },
  cobble: { color: 0x77726b, rough: 0.85, metal: 0, tile: 2 },
  tactile: { color: 0xc8a23a, rough: 0.7, metal: 0, tile: 0.6 },
  timber: { color: 0x7a5c44, rough: 0.8, metal: 0, tile: 2 },
  grass: { color: 0x4f6232, rough: 0.95, metal: 0, tile: 3 },
  grassDry: { color: 0x6f6d40, rough: 0.95, metal: 0, tile: 3 },
  soil: { color: 0x5a4636, rough: 1, metal: 0, tile: 3 },
  gravel: { color: 0x857d72, rough: 0.95, metal: 0, tile: 2 },
  sand: { color: 0xb5a586, rough: 1, metal: 0, tile: 3 },
  rock: { color: 0x6e6a64, rough: 0.9, metal: 0, tile: 4 },
  seawall: { color: 0x8a857b, rough: 0.9, metal: 0, tile: 3 },
  seawallAlgae: { color: 0x4b4d3c, rough: 0.6, metal: 0, tile: 3 },
  cycleTrack: { color: 0x8e4a3e, rough: 0.85, metal: 0, tile: 4 },
  court: { color: 0x3f6a58, rough: 0.8, metal: 0, tile: 4 },
  hedge: { color: 0x3b5226, rough: 0.9, metal: 0, tile: 1.5 },
  grate: { color: 0x3a3836, rough: 0.6, metal: 0.6, tile: 1 },
  steel: { color: 0x9aa0a4, rough: 0.45, metal: 0.8, tile: 2 },
  steelDark: { color: 0x3c4043, rough: 0.5, metal: 0.6, tile: 2 },
  aluminium: { color: 0xb4b8ba, rough: 0.4, metal: 0.8, tile: 2 },
  paint: { color: 0xd0d0cc, rough: 0.5, metal: 0, tile: 2 },
  paintWorn: { color: 0xb8b4ac, rough: 0.65, metal: 0, tile: 2 },
  plastic: { color: 0xc8c8c8, rough: 0.45, metal: 0, tile: 1 },
  rubber: { color: 0x262626, rough: 0.9, metal: 0, tile: 1 },
  corrugated: { color: 0xa0a4a6, rough: 0.5, metal: 0.5, tile: 2 },
  roofing: { color: 0x8e9497, rough: 0.55, metal: 0.4, tile: 3 },
  hoarding: { color: 0xc4c4c0, rough: 0.7, metal: 0, tile: 2.4 },
  signGreen: { color: 0x1d6b45, rough: 0.4, metal: 0, tile: 2 },
  glassOpaque: { color: 0x2a3238, rough: 0.1, metal: 0.5, tile: 2 },
  /** Emissive via tint; strength in MeshBuilder.glow. Always on. */
  glow: { color: 0xffffff, rough: 0.5, metal: 0, tile: 1 },
  /** Emissive only at night. */
  nightGlow: { color: 0xd8d4c8, rough: 0.4, metal: 0, tile: 1 },
  stone: { color: 0xa89c88, rough: 0.85, metal: 0, tile: 2.5 },
  tile: { color: 0xb9b3a8, rough: 0.5, metal: 0, tile: 2 },
  foliageSoil: { color: 0x4c4a30, rough: 1, metal: 0, tile: 4 },
  hazard: { color: 0xc9a227, rough: 0.6, metal: 0, tile: 1 },
  /** Black and white painted kerb units, 0.75 m each; tint colours the white units. */
  kerbStriped: { color: 0xbcbcb8, rough: 0.65, metal: 0, tile: 1.5 },
  asphaltFresh: { color: 0x3a3a3b, rough: 0.78, metal: 0, tile: 2.5 },
  /** Cast concrete with saw-cut joints on a 3 m grid. */
  concreteSlab: { color: 0x908d86, rough: 0.85, metal: 0, tile: 3 },
  graniteBuff: { color: 0x958673, rough: 0.6, metal: 0, tile: 2.4 },
  stainless: { color: 0xc5c7c8, rough: 0.25, metal: 1, tile: 2 },
  castIron: { color: 0x454340, rough: 0.6, metal: 0.7, tile: 0.6 },
  /** Light neutral powder-coated metal; tint to colour. */
  paintedMetal: { color: 0xc4c4c0, rough: 0.45, metal: 0, tile: 1.5 },
  /** Fired clay for planters. */
  terracotta: { color: 0xa35a3a, rough: 0.8, metal: 0, tile: 1 },
  /** Hot-dip galvanised steel. */
  galvanised: { color: 0xa3a8ab, rough: 0.42, metal: 0.85, tile: 1 },
  /** Dark stone tactile paving for granite footpaths. */
  tactileDark: { color: 0x4a4947, rough: 0.6, metal: 0, tile: 0.6 },
  /** Fullerton Road paving: buff granite slabs with charcoal slabs and bands, grey strip at u < 0.9. u runs out from the kerb. */
  graniteMixed: { color: 0x8f8070, rough: 0.55, metal: 0, tile: 2.4 },
  /** Weathered dark granite kerb in 0.75 m units; same UV convention as kerb. */
  kerbStone: { color: 0x6e675e, rough: 0.7, metal: 0, tile: 2.25 },
  /** Light grey coursed stone for planter and waterfront walls. */
  stoneAshlar: { color: 0xa3a19b, rough: 0.7, metal: 0, tile: 2.4 },
  /** Smooth cast concrete for bus bays; joints are left to the geometry. */
  concreteBay: { color: 0x6f6b66, rough: 0.8, metal: 0, tile: 1.6 },
  /** Tarmac of the race surface; u is metres left of the centreline, v metres along the route. */
  asphaltRace: { color: 0x585756, rough: 0.82, metal: 0, tile: 2.5 },
} satisfies Record<string, SurfaceDef>;

export type SurfaceName = keyof typeof SURFACES;
export const SURFACE_NAMES = Object.keys(SURFACES) as SurfaceName[];
export const SURFACE_ID = Object.fromEntries(SURFACE_NAMES.map((n, i) => [n, i])) as Record<SurfaceName, number>;
