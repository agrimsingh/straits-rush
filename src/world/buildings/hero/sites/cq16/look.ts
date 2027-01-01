// Colours and night occupancy of 16 Collyer Quay, read from 2025–2026 photos.
import type { Hex } from '../../../core/types';
import type { HeroSurface } from '../../api';
import { panel, r2, tune } from '../../skyface/kit';

export const LOOK = {
  glass: tune<Hex>('cq.glass', '#3a5878'),
  refl: tune('cq.refl', 0.65),
  span: tune<Hex>('cq.span', '#6a84a0'),
  span2: tune<Hex>('cq.span2', '#64809c'),
  stripe: tune<Hex>('cq.stripe', '#93a8bd'),
  gain: tune('cq.gain', 2.6),
  /** Ambient light caught by the drum's cladding. */
  drum: tune('cq.dg', 0.035),
};
const WG = tune('cq.wg', 0.06);
/** White frame with a trace of spill at night, so the grid still reads. */
export const frameWhite: HeroSurface = panel('#f4f6f8', { rough: 0.5, ao: 1.6, glow: WG, glowColor: '#c8d4f0' });
export const frameSoffit: HeroSurface = panel('#d4dae2', { rough: 0.5, ao: 1.5, glow: r2(WG * 0.7), glowColor: '#c8d4f0' });
export const signFront: HeroSurface = { mat: 'emissive', tint: '#f4f5f6', glow: tune('cq.sg', 2.8), glowColor: '#f0f4ff' };
export const signSide: HeroSurface = { mat: 'emissive', tint: '#c0c4cc', glow: 0.8, glowColor: '#d0dcff' };

// Rooms whose blinds stay half drawn by day, by storey and bay: [first room, last room].
const HALF: Record<string, [number, number]> = {
  '27/4': [0, 1], '27/5': [1, 1], '27/1': [1, 1], '25/4': [1, 1], '25/5': [1, 1], '23/5': [1, 1], '21/4': [0, 1],
  '21/1': [0, 1], '21/0': [1, 1], '17/2': [0, 1], '15/1': [0, 0], '15/6': [0, 1], '12/0': [0, 1], '12/7': [1, 1],
  '9/1': [0, 1], '6/2': [1, 1], '6/6': [0, 1], '4/0': [0, 0], '19/2': [0, 1], '18/1': [0, 1], '10/7': [0, 1],
  '3/1': [0, 1], '26/0': [0, 0], '24/9': [0, 1], '20/10': [0, 1], '14/11': [0, 1], '8/9': [0, 1], '13/8': [0, 1],
};
// Rooms lit at night by storey and bay: [first room, last room, level, kelvin]. Bays 0-2 east, 4-5 upper north,
// 6-7 lower north, 15 the glazed side of the drum. After 2024–2026 photos: about a fifth of the east face and
// an eighth of the north face, in short runs of neutral white.
type Lit = [number, number, number, number];
const NIGHT: Record<string, Lit> = {
  // Upper north face.
  '27/4': [0, 0, 0.9, 5600], '25/4': [1, 1, 0.6, 7000], '23/5': [1, 1, 0.7, 5400], '21/4': [0, 1, 0.8, 5400],
  // East face.
  '27/1': [0, 1, 0.9, 5600], '26/0': [0, 1, 0.8, 5600], '24/1': [1, 1, 0.7, 6000],
  '22/0': [0, 1, 0.8, 5200], '21/1': [0, 1, 0.8, 5400],
  '19/2': [0, 1, 0.7, 5200], '17/2': [0, 1, 0.8, 5400],
  '16/0': [0, 1, 0.9, 5800], '16/1': [0, 1, 0.8, 5800], '15/1': [0, 1, 0.8, 5800],
  '12/0': [0, 1, 0.8, 5200], '9/1': [0, 1, 0.9, 5600],
  '6/0': [0, 1, 0.8, 5600], '4/0': [0, 1, 0.7, 5600], '3/1': [0, 1, 0.7, 5200],
  // Lower north face.
  '17/6': [0, 1, 0.8, 5400], '15/7': [0, 1, 0.8, 5600], '12/7': [1, 1, 0.6, 5200], '10/6': [0, 1, 0.7, 5400], '6/6': [0, 1, 0.8, 5400], '4/7': [0, 1, 0.7, 5600],
  // West face and drum.
  '26/10': [0, 1, 0.8, 5600], '24/9': [0, 1, 0.8, 5600], '22/11': [0, 1, 0.7, 5200], '20/10': [0, 1, 0.8, 5400], '17/9': [0, 1, 0.7, 5600],
  '14/11': [0, 1, 0.7, 5600], '13/8': [0, 1, 0.7, 5400], '11/10': [0, 1, 0.8, 5200], '8/9': [0, 1, 0.8, 5200], '5/8': [0, 1, 0.7, 5600], '4/11': [0, 1, 0.7, 5400],
  '23/15': [0, 2, 0.7, 5400], '16/15': [1, 3, 0.7, 5600], '10/15': [0, 2, 0.7, 5200], '5/15': [1, 3, 0.7, 5600],
};
const find = <T extends number[]>(tab: Record<string, T>, i: number, key: number) => { const l = tab[`${i}/${Math.floor(key / 4)}`], r = key % 4; return l && r >= l[0] && r <= l[1] ? l : null; };
export const halfDrawn = (i: number, key: number) => !!find(HALF, i, key);
export function litAt(i: number, key: number): { lit: number; k: number } | null {
  const l = find(NIGHT, i, key);
  return l ? { lit: r2(l[2] * LOOK.gain), k: l[3] } : null;
}
export function shareAt(i: number, key: number) {
  const l = NIGHT[`${i}/${key}`];
  return l ? { lit: r2(l[2] * LOOK.gain), k: l[3], share: (l[1] - l[0] + 1) / 2 } : { lit: 0, k: 4500, share: 0 };
}
