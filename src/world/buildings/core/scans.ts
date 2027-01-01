// Scanned materials and interior images of the hero library, as seen by procedural kits.
import type { Material } from './types';

/** Scanned surfaces. Names follow the hero library; append only (at most 126). */
export const SCANS = [
  'concrete', 'concrete-board', 'granite', 'granite-polished', 'limestone', 'marble', 'plaster', 'tile',
  'aluminium', 'steel-brushed', 'steel-dark', 'bronze', 'paint', 'louvre', 'perforated', 'timber',
  'roof', 'paving', 'foliage', 'soil', 'fabric', 'spandrel', 'emissive', 'glass-clear',
  'clay-roof', 'brick', 'plaster-rough', 'terracotta-floor', 'timber-painted', 'corrugated', 'panel',
] as const;
export type Scan = (typeof SCANS)[number];

/** Interior image sets. Names follow the hero library; append only (at most 14). */
export const ROOM_SETS = ['office', 'office-open', 'meeting', 'lobby', 'shop', 'cafe', 'restaurant', 'hotel', 'plant', 'dark', 'home', 'kopitiam'] as const;
export type RoomSet = (typeof ROOM_SETS)[number];

/** Code stored per vertex or facade: 0 automatic, 1..n explicit, SCAN_OFF / ROOM_OFF off. */
export const SCAN_OFF = 127;
export const ROOM_OFF = 15;
export const scanCode = (s: Scan | 'none' | undefined) => (!s ? 0 : s === 'none' ? SCAN_OFF : SCANS.indexOf(s) + 1);
export const roomCode = (s: RoomSet | 'none' | undefined) => (!s ? 0 : s === 'none' ? ROOM_OFF : ROOM_SETS.indexOf(s) + 1);

/** Procedural stand-in used far away and when the library is absent. */
export const SCAN_BASE: Record<Scan, Material> = {
  concrete: 'concrete', 'concrete-board': 'concrete', granite: 'granite', 'granite-polished': 'granite', limestone: 'stone', marble: 'granite',
  plaster: 'plaster', tile: 'tile', aluminium: 'metal', 'steel-brushed': 'metal', 'steel-dark': 'metal', bronze: 'metal', paint: 'paint',
  louvre: 'louvre', perforated: 'metal', timber: 'timber', roof: 'gravel', paving: 'paving', foliage: 'foliage', soil: 'gravel',
  fabric: 'fabric', spandrel: 'metal', emissive: 'paint', 'glass-clear': 'glass',
  'clay-roof': 'clay', brick: 'brick', 'plaster-rough': 'plaster', 'terracotta-floor': 'paving', 'timber-painted': 'timber', corrugated: 'metal', panel: 'paint',
};

/** Older entries that stand in for an explicit choice the loaded library lacks. Unlisted scans keep their procedural stand-in. */
export const SCAN_FALLBACK: Partial<Record<Scan, Scan>> = { 'plaster-rough': 'plaster', 'terracotta-floor': 'paving', panel: 'paint' };
export const ROOM_FALLBACK: Partial<Record<RoomSet, RoomSet>> = { home: 'hotel', kopitiam: 'cafe' };

/**
 * Default scan for each procedural material: [scan, strength, share of the procedural pattern kept].
 * Jointed materials keep their own layout and take fine grain from a continuous scan.
 */
export type ScanMap = [Scan, number, number];
export const DEFAULT_SCAN: Partial<Record<Material, ScanMap>> = {
  concrete: ['concrete', 1.2, 0.8], plaster: ['plaster', 0.8, 0.6], stone: ['plaster', 1.2, 1], granite: ['granite-polished', 0.8, 1],
  brick: ['concrete', 1.0, 1], tile: ['paint', 1.0, 1], metal: ['aluminium', 1.2, 0.9], timber: ['timber', 1, 0],
  membrane: ['concrete', 1.2, 0.8], clay: ['concrete', 1.0, 1], slate: ['concrete', 1.0, 1], gravel: ['roof', 1.2, 0],
  fabric: ['fabric', 1.5, 0.5], paint: ['paint', 1.0, 0.5], rubber: ['roof', 0.5, 0.6],
  louvre: ['aluminium', 1.2, 1], shutter: ['paint', 1.2, 1], paving: ['paving', 1.2, 0], grass: ['roof', 0.8, 0.8], rustic: ['plaster', 1.4, 1],
};
/** Replaces DEFAULT_SCAN when the loaded library has the named scan. */
export const PREFERRED_SCAN: Partial<Record<Material, ScanMap>> = {
  brick: ['brick', 1, 0], clay: ['clay-roof', 1, 0],
};

/** Per-vertex modes of modelled facade geometry. */
export const FM_WALL = 1, FM_GLASS = 2, FM_GLASS_BARS = 3, FM_CAPPED = 4;
/** Reveal of a modelled opening. uv lies inside the opening; tint r = depth share, g = wall heading, b = 1 on the head. */
export const FM_REVEAL = 5;
