import { DAY, LAMPS, NIGHT, setKitLook, type KitLook, type KitUniforms } from '../hedges/material';
import type { ClumpKit } from './clumps';

export const CLUMP_PACK = 'clumps.pack.bin';

type V4 = [number, number, number, number];
/**
 * `light`: accent gain, fill, accent rolloff, share of garden light left deep inside.
 * `shade`: floor and ceiling of the occlusion the garden light reads, its gain, and where highlights ease off at night.
 */
export interface Look { kit: Pick<ClumpKit, 'grow' | 'gain' | 'tall' | 'every'>; night: Partial<KitLook>; light: V4; shade: V4 }
const LOOK: Look = { kit: { grow: 1.15, gain: 1, tall: 1, every: 9 }, night: { gain: 0.85, ao: 0.35, deep: 0.25, sat: 1.15, contrast: 1.3 }, light: [1.4, 0.02, 1.1, 0.03], shade: [0.1, 0.9, 0.8, 0.1] };

export function applyClumpLook(u: KitUniforms, l: Look) {
  setKitLook(u, DAY, { ...NIGHT, ...l.night }, LAMPS);
  u.vkClump.value.set(...l.light); u.vkClump2.value.set(...l.shade);
}

/** `?beds=0` keeps the earlier beds. */
export function clumpLook(flag: string | null, track: string): Look | null {
  return flag === '0' || track !== 'supertree-loop' ? null : LOOK;
}
