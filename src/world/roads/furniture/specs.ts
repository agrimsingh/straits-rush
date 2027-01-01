import type { PropKind } from '../kit/clearance';
// Dimensions of every furniture model. Pure data shared by placement, geometry and collision.
// Model frame: origin on the ground, front faces -Z, +X to the right.

export interface LampSpec {
  /** mounting height */
  h: number;
  /** arm reach */
  reach: number;
  arms: 0 | 1 | 2;
  color: number;
  radius: number;
  /** extra low arm for the footway behind */
  low?: boolean;
}

/** The renderer scales its presets with range: 'street' reaches 9.5 m at 26 m and 'arcade' 3.4 m at 12 m. */
const street = (h: number) => Math.round((26 * h) / 9.5);
const low = (h: number) => Math.round((12 * h) / 3.4);

export const LAMPS = {
  ltaSingle: { h: 10, reach: 2.0, arms: 1, color: 0xf4f4f0, radius: street(10) },
  ltaTwin: { h: 11, reach: 2.2, arms: 2, color: 0xf4f4f0, radius: street(11) },
  ltaCombo: { h: 10, reach: 2.0, arms: 1, low: true, color: 0xf4f4f0, radius: street(10) },
  ltaSmall: { h: 7.5, reach: 1.3, arms: 1, color: 0xffeed6, radius: street(7.5) },
  bayBraced: { h: 11, reach: 2.8, arms: 1, color: 0xf2f6ff, radius: street(11) },
  bayTwin: { h: 11, reach: 2.8, arms: 2, color: 0xf2f6ff, radius: street(11) },
  curved: { h: 11, reach: 3.6, arms: 1, color: 0xffeedd, radius: street(11) },
  curvedTwin: { h: 11, reach: 3.6, arms: 2, color: 0xffeedd, radius: street(11) },
  crank: { h: 10, reach: 2.6, arms: 1, low: true, color: 0xf2f4ff, radius: street(10) },
  crankTwin: { h: 10, reach: 2.6, arms: 2, color: 0xf2f4ff, radius: street(10) },
  civic: { h: 9, reach: 1.6, arms: 1, color: 0xffe4c0, radius: street(9) },
  heritage: { h: 5.5, reach: 0.9, arms: 1, color: 0xffc98a, radius: street(5.5) },
  mast: { h: 12, reach: 2.4, arms: 1, color: 0xf4f6ff, radius: street(12) },
  mastTwin: { h: 12, reach: 2.6, arms: 2, color: 0xf4f6ff, radius: street(12) },
  foot: { h: 4.2, reach: 0, arms: 0, color: 0xffd7a6, radius: low(4.2) },
  lantern: { h: 3.8, reach: 0, arms: 0, color: 0xffc484, radius: low(3.8) },
  promenade: { h: 5.5, reach: 0.8, arms: 2, color: 0xffc888, radius: low(6.8) },
} satisfies Record<string, LampSpec>;
export type LampKind = keyof typeof LAMPS;
export const isLamp = (k: string): k is LampKind => k in LAMPS;

export type ShelterStyle = 'modern' | 'tshape' | 'pitched' | 'timber';

export type SmallKind = 'busPole' | 'taxi' | 'bollard' | 'bollardSteel' | 'chevron' | 'bollardStone' | 'bin' | 'recycle' | 'bench' | 'benchBay' | 'pots' | 'glowPost' | 'totem' | 'roadwork' | 'cones'
  | 'hydrant' | 'postBox' | 'cabinet' | 'cabinetSmall' | 'bikeRack' | 'bikeBox' | 'planter' | 'planterRound' | 'mirror' | 'fountain' | 'lifeRing';
export type ItemKind = LampKind | 'shelter' | SmallKind | KitKind;

/** Footprint radius, half-length of the capsule axis, and height per model. */
export const SIZES: Record<SmallKind, [r: number, half: number, h: number]> = {
  busPole: [0.35, 0, 2.95], taxi: [0.35, 0, 2.8],
  bollard: [0.14, 0, 0.9], bollardSteel: [0.1, 0, 0.9], chevron: [0.14, 0, 0.9], bollardStone: [0.25, 0, 0.8],
  bin: [0.35, 0, 0.95], recycle: [0.4, 0.4, 1.05], bench: [0.4, 0.6, 0.85], benchBay: [0.4, 0.8, 0.85], pots: [0.5, 1.5, 1.4], glowPost: [0.12, 0, 0.6], totem: [0.4, 0, 2.6], roadwork: [0.35, 0.9, 1.0], cones: [0.3, 1.1, 0.75],
  hydrant: [0.28, 0, 0.85], postBox: [0.38, 0, 1.5], cabinet: [0.4, 0.35, 1.5], cabinetSmall: [0.35, 0, 1.15],
  bikeRack: [0.95, 1.6, 1.05], bikeBox: [1.0, 1.8, 1.05], planter: [0.5, 0.9, 1.15], planterRound: [0.8, 0, 1.2],
  mirror: [0.3, 0, 2.8], fountain: [0.3, 0, 1.0], lifeRing: [0.4, 0, 1.5],
};
/** Detailed kit used inside the Fullerton Road stretch. */
export const KIT_SIZES = {
  kLamp: [0.3, 0, 11], kLampTwin: [0.3, 0, 11], kFoot: [0.2, 0, 4.4], kBollard: [0.13, 0, 0.9], kStone: [0.25, 0, 0.76],
  kBin: [0.26, 0, 1], kRecycle: [0.26, 0.5, 1], kCabinet: [0.42, 0.45, 1.7], kPillar: [0.36, 0, 1.25], kController: [0.3, 0, 1.85],
  kHydrant: [0.28, 0, 0.9], kGlow: [0.12, 0, 0.66], kBikes: [1.0, 1.3, 1.05],
} satisfies Record<string, [number, number, number]>;
export type KitKind = keyof typeof KIT_SIZES;
export const isKit = (k: string): k is KitKind => k in KIT_SIZES;
export const isKitLamp = (k: string) => k === 'kLamp' || k === 'kLampTwin';
/** Mask target that removes an item. */
export const targetOf = (k: ItemKind): PropKind => (isLamp(k) || isKitLamp(k) || k === 'kFoot' ? 'lamps' : 'furniture');
export const sizeOf = (k: ItemKind): [number, number, number] => (isLamp(k) ? [0.3, 0, LAMPS[k].h] : k === 'shelter' ? [1.4, 0, 3.4] : isKit(k) ? KIT_SIZES[k] : SIZES[k]);

/** Shelter bay length. The roof spans local z in [-depth/2, depth/2]. */
export const BAY = 3.0;
export const SHELTER_ROOF = 2.85;
/** Distance from the kerb line to the roof's front edge. */
export const SHELTER_SETBACK = 0.9;
/** Local z of the column line. */
export const columnZ = (style: ShelterStyle, depth: number) => (style === 'tshape' ? 0.35 : depth / 2 - 0.3);

/** Local model offset to world. */
export function toWorld(x: number, z: number, h: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(h), s = Math.sin(h);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

export type LineKind = 'kRail' | 'kGuard' | 'rail' | 'railDark' | 'beam' | 'concrete' | 'hoarding' | 'hoardingTall' | 'fence';
export const LINE_SIZE: Record<LineKind, { h: number; r: number }> = {
  kRail: { h: 1.1, r: 0.08 }, kGuard: { h: 0.8, r: 0.2 },
  rail: { h: 1.1, r: 0.1 }, railDark: { h: 1.1, r: 0.1 }, beam: { h: 0.8, r: 0.2 }, concrete: { h: 0.9, r: 0.3 },
  hoarding: { h: 2.4, r: 0.12 }, hoardingTall: { h: 4, r: 0.15 }, fence: { h: 2, r: 0.1 },
};

/**
 * Centre of the lit lens of a lamp model in its own frame: [height, reach toward -Z]. `far` is the
 * simplified model drawn in the middle distance. Twin lamps report their front head.
 */
export function lensOf(k: string, far = false): [number, number] {
  if (k === 'kLamp' || k === 'kLampTwin') return far ? lensOf('curved', true) : [10.6, 3.14];
  if (k === 'kFoot') return lensOf('foot', far);
  if (k === 'postTop') return [4.0, 0];
  const L: LampSpec = LAMPS[k as LampKind];
  if (far) {
    if (k === 'promenade') return [L.h - 0.15, 0];
    return L.arms ? [L.h - 0.1, L.reach + 0.2] : [L.h - 0.07, 0];
  }
  switch (k) {
    case 'curved': case 'curvedTwin': return [10.6, 3.14];
    case 'crank': case 'crankTwin': return [L.h, L.reach - 0.07];
    case 'civic': return [L.h - 0.4, L.reach];
    case 'heritage': return [L.h - 0.12, L.reach];
    case 'lantern': return [L.h - 0.07, 0];
    case 'foot': return [4.28, 0.63];
    case 'promenade': return [L.h - 0.08, 0.8];
    default: return [L.h + 0.05, L.reach + 0.14];
  }
}
