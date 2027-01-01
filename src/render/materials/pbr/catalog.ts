import { DECALS, SCAN_LAYERS, SCANS, type DecalDef, type ScanDef } from './table';

export type ScanName = keyof typeof SCANS;
export type DecalName = keyof typeof DECALS;
export const SCAN_NAMES = Object.keys(SCANS) as ScanName[];
export const DECAL_NAMES = Object.keys(DECALS) as DecalName[];
export const scanDefs: ScanDef[] = SCAN_NAMES.map((n) => SCANS[n]);
export const decalDefs: DecalDef[] = DECAL_NAMES.map((n) => DECALS[n]);
/** The look that owns each texture layer. */
export const layerDefs: ScanDef[] = Array.from({ length: SCAN_LAYERS }, (_, i) => scanDefs.find((d) => d.layer === i)!);

/** Other teams' names for the same surfaces. */
export const SCAN_ALIASES: Record<string, ScanName> = {
  asphalt: 'asphalt-city', tarmac: 'asphalt-race', 'asphalt-wet': 'asphalt-city', concrete_barrier: 'concrete-barrier',
  'painted-concrete': 'concrete-white', 'white-concrete': 'concrete-white', grc: 'grc-panel', 'fibre-cement': 'grc-panel',
  'ceramic-tile': 'tile', pavement: 'paving', 'terracotta-roof': 'terracotta', 'timber-deck': 'timber', wood: 'timber',
  'roof-membrane': 'roof', membrane: 'roof', dirt: 'soil', metal: 'brushed-metal', steel: 'brushed-metal',
  render: 'plaster-weathered', 'metal-brushed': 'brushed-metal', 'metal-painted': 'painted-metal', veneer: 'timber-grain',
};

/** Landmark kit scan ids (wip/landmarks-bake) mapped to the closest shared scan. */
export const LANDMARK_SCANS: Record<string, ScanName> = {
  'shanghai-plaster': 'shanghai-plaster', 'cast-stone': 'cast-stone', render: 'plaster-weathered', concrete: 'concrete',
  'clay-tile': 'clay-tile', granite: 'granite-grain', paving: 'granite', membrane: 'roof', 'metal-brushed': 'brushed-metal',
  'metal-painted': 'painted-metal', timber: 'timber-grain', fabric: 'fabric',
};

const scanIdx = new Map<string, number>(SCAN_NAMES.map((n, i) => [n, i]));
const decalIdx = new Map<string, number>(DECAL_NAMES.map((n, i) => [n, i]));

export const glslName = (n: string) => n.toUpperCase().replace(/-/g, '_');

/** Index for GLSL, or -1 when unknown. */
export function scanIndex(name: string): number {
  return scanIdx.get(name) ?? scanIdx.get(Object.prototype.hasOwnProperty.call(SCAN_ALIASES, name) ? SCAN_ALIASES[name]! : '') ?? -1;
}
export function decalIndex(name: string): number { return decalIdx.get(name) ?? -1; }
