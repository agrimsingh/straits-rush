/**
 * Vegetation species catalog. Pure data, Node-safe.
 * Nominal sizes describe the model at scale 1. Placement picks a scale near 0.7–1.4.
 */

export type PlantFamily = 'canopy' | 'palms' | 'understory' | 'hero' | 'potted';
export type PlantKind = 'tree' | 'palm' | 'shrub' | 'segment' | 'drape' | 'groundcover' | 'climber';

export interface SpeciesInfo {
  id: SpeciesId;
  family: PlantFamily;
  kind: PlantKind;
  /** Scientific name of the main species represented. */
  latin: string;
  /** Nominal height in metres (for drapes: hanging length). */
  height: number;
  /** Nominal crown diameter in metres (for segments: depth across local Z). */
  crown: number;
  /** For segments, drapes and climbers: nominal length along local X. 0 otherwise. */
  length: number;
  /** Number of distinct variants. */
  variants: number;
  /** Diameter of the collision trunk at 1 m, 0 = no collider. */
  trunk: number;
  /** Shipped assets and models must exist for this species in the first base layer. */
  core: boolean;
  /** Used when a non-core species has no model yet. */
  fallback?: string;
}

type Row = [family: PlantFamily, kind: PlantKind, latin: string, height: number, crown: number, length: number, variants: number, trunk: number, core: boolean, fallback?: string];

// Append only. The order is stable, so indexes into SPECIES_IDS may be serialized.
const ROWS = {
  // --- broadleaf canopy -------------------------------------------------
  'rain-tree': ['canopy', 'tree', 'Samanea saman', 18, 26, 0, 3, 1.0, true],
  'angsana': ['canopy', 'tree', 'Pterocarpus indicus', 17, 16, 0, 3, 0.7, true],
  'tembusu': ['canopy', 'tree', 'Cyrtophyllum fragrans', 16, 12, 0, 2, 0.6, true],
  'yellow-flame': ['canopy', 'tree', 'Peltophorum pterocarpum', 14, 13, 0, 2, 0.55, true],
  'sea-almond': ['canopy', 'tree', 'Terminalia catappa', 13, 12, 0, 2, 0.5, true],
  'mahogany': ['canopy', 'tree', 'Khaya senegalensis', 18, 13, 0, 2, 0.7, true],
  'trumpet-tree': ['canopy', 'tree', 'Tabebuia rosea', 13, 9, 0, 2, 0.4, false, 'angsana'],
  'banyan': ['canopy', 'tree', 'Ficus benjamina', 18, 22, 0, 1, 1.6, false, 'rain-tree'],
  'casuarina': ['canopy', 'tree', 'Casuarina equisetifolia', 20, 9, 0, 1, 0.5, false, 'tembusu'],
  'young-street-tree': ['canopy', 'tree', 'Hopea odorata', 8, 4.5, 0, 2, 0.18, false, 'mahogany'],
  'pulai': ['canopy', 'tree', 'Alstonia angustiloba', 20, 11, 0, 1, 0.6, false, 'sea-almond'],
  'gelam': ['canopy', 'tree', 'Melaleuca cajuputi', 13, 7, 0, 1, 0.4, false, 'tembusu'],
  // --- palms and ornamentals -------------------------------------------
  'royal-palm': ['palms', 'palm', 'Roystonea regia', 16, 8, 0, 2, 0.55, true],
  'alexandra-palm': ['palms', 'palm', 'Archontophoenix alexandrae', 11, 5.5, 0, 2, 0.25, true],
  'coconut-palm': ['palms', 'palm', 'Cocos nucifera', 12, 8, 0, 3, 0.32, true],
  'foxtail-palm': ['palms', 'palm', 'Wodyetia bifurcata', 9, 5.5, 0, 2, 0.28, true],
  'red-sealing-wax-palm': ['palms', 'palm', 'Cyrtostachys renda', 6, 4, 0, 2, 0.3, true],
  'travellers-palm': ['palms', 'palm', 'Ravenala madagascariensis', 8, 7, 0, 2, 0.35, true],
  'frangipani': ['palms', 'tree', 'Plumeria obtusa', 5.5, 6, 0, 3, 0.25, true],
  'golden-cane-palm': ['palms', 'palm', 'Dypsis lutescens', 4.5, 3.5, 0, 2, 0, false, 'red-sealing-wax-palm'],
  'macarthur-palm': ['palms', 'palm', 'Ptychosperma macarthurii', 7, 4, 0, 2, 0.25, false, 'red-sealing-wax-palm'],
  'fan-palm': ['palms', 'palm', 'Saribus rotundifolius', 8, 4.5, 0, 2, 0.25, false, 'foxtail-palm'],
  'bucida': ['palms', 'tree', 'Terminalia buceras', 7, 5.5, 0, 2, 0.22, false, 'frangipani'],
  'nikau-palm': ['palms', 'palm', 'Rhopalostylis sapida', 8, 4, 0, 1, 0.25, false, 'alexandra-palm'],
  // --- shrubs, hedges, beds, groundcover --------------------------------
  'bougainvillea': ['understory', 'shrub', 'Bougainvillea glabra', 1.6, 2.2, 0, 3, 0, true],
  'bougainvillea-drape': ['understory', 'drape', 'Bougainvillea glabra', 2.0, 1.0, 2.5, 2, 0, true],
  'ixora': ['understory', 'shrub', 'Ixora coccinea', 1.0, 1.3, 0, 3, 0, true],
  'heliconia': ['understory', 'shrub', 'Heliconia psittacorum', 1.4, 1.3, 0, 2, 0, true],
  'ti-plant': ['understory', 'shrub', 'Cordyline fruticosa', 1.5, 1.0, 0, 3, 0, true],
  'hedge-low': ['understory', 'segment', 'Murraya paniculata', 0.8, 0.8, 3, 2, 0, true],
  'hedge-tall': ['understory', 'segment', 'Syzygium myrtifolium', 1.8, 1.0, 3, 2, 0, true],
  'bed-layered': ['understory', 'segment', 'mixed roadside bed', 1.3, 1.8, 4, 4, 0, true],
  'broadleaf-cluster': ['understory', 'shrub', 'Philodendron / Alocasia', 1.3, 1.8, 0, 3, 0, true],
  'groundcover': ['understory', 'groundcover', 'Ophiopogon / Liriope', 0.35, 1.6, 0, 3, 0, true],
  'fern-clump': ['understory', 'shrub', 'Nephrolepis biserrata', 0.7, 1.2, 0, 2, 0, false, 'broadleaf-cluster'],
  'hibiscus': ['understory', 'shrub', 'Hibiscus rosa-sinensis', 1.6, 1.6, 0, 2, 0, false, 'ixora'],
  'flower-bed': ['understory', 'groundcover', 'mixed seasonal bedding', 0.45, 1.8, 0, 3, 0, false, 'groundcover'],
  'ornamental-grass': ['understory', 'shrub', 'Pennisetum / Dianella', 0.9, 1.1, 0, 2, 0, false, 'groundcover'],
  'creeper-wall': ['understory', 'climber', 'Ficus pumila / mixed creepers', 3, 0.4, 3, 2, 0, false, 'bougainvillea-drape'],
  'wild-scrub': ['understory', 'shrub', 'mixed secondary scrub', 2.8, 3.2, 0, 2, 0, false, 'broadleaf-cluster'],
  // --- authored hero planting (Fullerton Road first) ---------------------
  'hero-spreading-tree': ['hero', 'tree', 'Pterocarpus indicus', 20, 18, 0, 3, 0.8, false, 'angsana'],
  'hero-street-tree': ['hero', 'tree', 'Khaya senegalensis', 18, 11, 0, 3, 0.55, false, 'mahogany'],
  'hero-small-tree': ['hero', 'tree', 'Syzygium grande', 10, 6, 0, 2, 0.3, false, 'mahogany'],
  'hero-hedge': ['hero', 'segment', 'Murraya paniculata', 0.8, 1.0, 3, 2, 0, false, 'hedge-low'],
  'hero-bed': ['hero', 'segment', 'mixed shrub bed', 0.9, 2.2, 4, 3, 0, false, 'bed-layered'],
  'hero-shrub': ['hero', 'shrub', 'mixed clipped shrub', 1.0, 1.4, 0, 3, 0, false, 'ixora'],
  // --- compact potted plants; origin at the soil, the caller draws the pot ---
  'potted-dracaena': ['potted', 'shrub', 'Dracaena fragrans', 1.1, 0.7, 0, 2, 0, false, 'ti-plant'],
  'potted-monstera': ['potted', 'shrub', 'Monstera deliciosa', 0.85, 0.75, 0, 2, 0, false, 'broadleaf-cluster'],
  'potted-ficus': ['potted', 'shrub', 'Ficus microcarpa', 1.1, 0.6, 0, 2, 0, false, 'ixora'],
  'potted-snake-plant': ['potted', 'shrub', 'Dracaena trifasciata', 0.7, 0.45, 0, 2, 0, false, 'ti-plant'],
  // --- mature street trees recorded along the race corridors ------------
  'hopea': ['canopy', 'tree', 'Hopea odorata', 14, 9, 0, 2, 0.45, false, 'mahogany'],
  'sterculia': ['canopy', 'tree', 'Sterculia parviflora', 12, 7.5, 0, 2, 0.38, false, 'mahogany'],
} satisfies Record<string, Row>;

export type SpeciesId = keyof typeof ROWS;
export const SPECIES_IDS = Object.keys(ROWS) as SpeciesId[];

export const SPECIES = Object.fromEntries(
  SPECIES_IDS.map((id) => {
    const [family, kind, latin, height, crown, length, variants, trunk, core, fallback] = ROWS[id] as Row;
    const info: SpeciesInfo = { id, family, kind, latin, height, crown, length, variants, trunk, core };
    if (fallback) info.fallback = fallback;
    return [id, info];
  }),
) as Record<SpeciesId, SpeciesInfo>;

const INDEX = new Map<string, number>(SPECIES_IDS.map((id, i) => [id, i]));
export const speciesIndex = (id: SpeciesId): number => INDEX.get(id)!;
export const isSpecies = (id: string): id is SpeciesId => INDEX.has(id);

/** Per-instance triangle ceilings for LOD0, LOD1, LOD2. */
export const TRI_BUDGET: Record<PlantKind, [number, number, number]> = {
  tree: [12000, 3500, 900],
  palm: [6000, 1800, 500],
  shrub: [1600, 500, 120],
  segment: [2400, 700, 160],
  drape: [1600, 500, 120],
  groundcover: [500, 160, 40],
  climber: [1600, 500, 120],
};

/** Medium-tier switch distances in metres: end of LOD0, end of LOD1, end of LOD2 (then impostor or cull). */
export const LOD_DISTANCES: Record<PlantKind, [number, number, number]> = {
  tree: [45, 110, 220],
  palm: [40, 100, 200],
  shrub: [22, 55, 110],
  segment: [22, 55, 120],
  drape: [25, 60, 130],
  groundcover: [15, 35, 70],
  climber: [25, 60, 130],
};
