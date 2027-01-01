// Matches surface tints to the photographic tiles, whose neutral copies are stored a little below white.
import type { Hex } from '../../../core/types';
import type { HeroMesh } from '../../api';
import { TINTED } from './regions';

/** Mean of tinted tiles as stored. */
const STORED = 0.42 * 1.9;
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toS = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function scaleHex(h: Hex, k: number): Hex {
  const n = parseInt(h.slice(1), 16);
  return '#' + [16, 8, 0].map((s) => Math.round(Math.min(1, toS(toLin(((n >> s) & 255) / 255) * k)) * 255).toString(16).padStart(2, '0')).join('') as Hex;
}

/** Lift tints of tinted tiles so their stored mean lands on the authored colour. */
export function forSculpt(m: HeroMesh) {
  m.surfs = m.surfs.map((s) => {
    const name = typeof s.sculpt === 'string' ? s.sculpt : s.sculpt?.tile;
    return name && s.tint && TINTED.has(name) ? { ...s, tint: scaleHex(s.tint, 1 / STORED) } : s;
  });
  for (const mod of m.modules.values()) forSculpt(mod.mesh);
}
