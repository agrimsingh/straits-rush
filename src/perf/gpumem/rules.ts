import * as THREE from 'three';
import { standsFinal } from '../mem/crowds/standsRule';
import { gpuMemOn } from './flags';

export interface Rule {
  /** Lowest PSNR in dB the compressed copy may have. */ minDb: number;
  /** Channels are independent data. */ data?: boolean;
  /** Alpha is a separate mask and colour under it is read. */ mask?: boolean;
  /** The shader ignores alpha. */ opaque?: boolean;
  /** Keep the mip levels the owner built. */ chain?: boolean;
  /** The owner never reads or repaints the pixels, so they can go once packed. */ drop?: boolean;
  /** As `drop`, and the compressed levels go too, but only where copies may be released. */ final?: boolean;
}

const COLOR: Rule = { minDb: 35 };
/**
 * Colour atlases of the city and trackside. Data maps stay raw: small errors there switch lit windows
 * and markings. Karts and landmarks are left to their owners.
 */
const COLOR_KEYS = new Set(['dAtlas', 'cpTex', 'rpAtlas', 'uAtlas', 'uSigns', 'scAtlas', 'cbSigns']);
const COLOR_MAPS = /^(sky-|lookdev|roads|trackside|marine|dress|edge)/;

const PHOTO: Rule = { minDb: 32 }, OPAQUE: Rule = { minDb: 32, opaque: true }, MASKED: Rule = { minDb: 32, mask: true };
/**
 * Further photographic atlases, by material and uniform. Several hold gamma-encoded colour in a linear
 * texture. `?gpumem=-more` leaves these out.
 */
const MORE: Record<string, Rule> = {
  'bayfront-photo|bTiles': { ...PHOTO, drop: true },
  'roads-it-bayfront-bake|bAtlas': MASKED,
  'circuit-b-solid|cbTex': { ...MASKED, drop: true }, 'circuit-b-veil|cbTex': { ...MASKED, drop: true },
  'circuit-c-solid|cTex': { ...OPAQUE, drop: true }, 'circuit-c-veil|cTex': { ...OPAQUE, drop: true },
  'nightform-b-leaf|nbMap': { minDb: 32, chain: true, final: true },
  'nightform-b-bark|nbMap': { minDb: 32, chain: true, final: true },
  'standrig-fans|map': OPAQUE,
  'stands-mass|map': OPAQUE,
  'foliage-leaf|tA': PHOTO, 'foliage-shell|tA': OPAQUE, 'foliage-bark|tA': OPAQUE,
  'it-street-b-kit|kAtlas': OPAQUE,
};
const more = gpuMemOn('more');

export function ruleFor(key: string, mat: string, t: THREE.Texture): Rule | null {
  if (mat.startsWith('landmark') || t.userData?.shared) return null;
  const extra = more ? MORE[`${mat}|${key}`] : undefined;
  if (extra) return standsFinal(key, mat, t) ? { ...extra, final: true } : extra;
  if (THREE.ColorManagement.getTransfer(t.colorSpace) !== THREE.SRGBTransfer) return null;
  if (COLOR_KEYS.has(key)) return COLOR;
  return (key === 'map' || key === 'emissiveMap') && COLOR_MAPS.test(mat) ? COLOR : null;
}
