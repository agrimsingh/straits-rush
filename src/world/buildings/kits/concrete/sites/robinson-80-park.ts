// Car park floors of 80 Robinson Road, shared by the tower and its south-west wing so that the bands run on
// across the joint between the two mapped blocks. Each floor reads, from the bottom up: a white fascia, a strip
// of teal glass, a band of pale louvres and a second strip of glass.
import type { FacadeSpec } from '../../../core/facade';
import { shadeHex } from '../../../core/geom';
import { F_BOTTOM, F_FRONT } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Hex } from '../../../core/types';
import { glazing } from '../character';
import { S, TH } from './pen';
import type { Pen } from './pen';

export const PARK_FLOOR = 3;

/** Tones of the cladding and glazing of 80 Robinson Road. Glow and dusk levels are those of the tower. */
export const R80 = { white: '#b4b6b4', glow: 0.12, lou: '#9a9c98', glass: '#3a8aa0', f0: 0.4, frame: '#5a7078', depth: 0.35 };

// heights inside one floor
const FASCIA = 0.72, LOU0 = 1.38, LOU1 = 2.34;

export const parkSpec = (over: Partial<FacadeSpec> = {}): Partial<FacadeSpec> => ({
  pattern: 'mullion', mat: 'metal', wall: '#24343a', trim: '#24343a', ...glazing(R80.glass, R80.f0, true), frame: R80.frame, frameW: 0.8,
  bay: 1.5, floor: PARK_FLOOR, win: [0.97, 0.97], sill: 0.015, recess: 0.05, split: [1, 1], glassSpandrel: true, frit: 0,
  interior: 'office', lit: 0, emit: 0.6, warm: 0.4, blinds: 0.04, wobble: 0.35, grime: 0.3, wear: 0.08, panelVar: 0.5, seed: 80,
  neighbours: 0.8, duskDim: 0.1, gradient: 0, ...over,
});

export const cladding = (P: Pen, k = 1, col: Hex = R80.white) => P.use(S('paint', shadeHex(col, k), 'panel', { glow: R80.glow }));

/** `n` car park floors from `h0` over [s0, s1] of wall `w`. */
export function carPark(P: Pen, w: Frame, slot: number, s0: number, s1: number, h0: number, n: number, k = 1) {
  const g = P.g, L = s1 - s0, h1 = h0 + n * PARK_FLOOR, back = -R80.depth;
  if (L < 0.1) return;
  const bays = Math.max(1, Math.round(L / 1.5)), st = L / bays;
  g.facadeRect(w, slot, 1.5, s0, h0, s1, h1, back, h0, 0.95, 0.95);
  cladding(P, k);
  for (let i = 0; i < n; i++) { const y = h0 + i * PARK_FLOOR; P.trim(w, s0, y, back, s1, y + FASCIA, 0.1, TH); }
  cladding(P, k, R80.lou);
  for (let i = 0; i < n; i++) { const y = h0 + i * PARK_FLOOR; P.trim(w, s0, y + LOU0, back, s1, y + LOU1, 0.02, TH); }
  if (!P.near) return;
  // louvre blades
  P.use(S('paint', shadeHex(R80.lou, k * 0.8), 'paint', { glow: R80.glow }));
  for (let i = 0; i < n; i++) {
    const y = h0 + i * PARK_FLOOR;
    for (let h = y + LOU0 + 0.14; h < y + LOU1 - 0.08; h += 0.16) P.rect(w, s0, h, s1, h + 0.04, 0.03);
  }
  // panel joints and the slim mullions between the strips
  P.use(S('paint', shadeHex(R80.white, k * 0.8), 'paint', { glow: R80.glow }));
  for (let b = 1; b < bays; b++) {
    const x = s0 + b * st;
    for (let i = 0; i < n; i++) {
      const y = h0 + i * PARK_FLOOR;
      P.rect(w, x - 0.02, y, x + 0.02, y + FASCIA, 0.11);
      P.rect(w, x - 0.03, y + LOU0, x + 0.03, y + LOU1, 0.035);
    }
  }
  P.use(S('paint', shadeHex(R80.frame, k), 'paint', { glow: R80.glow * 0.6 }));
  for (let b = 1; b < bays; b++) { const x = s0 + b * st; P.rect(w, x - 0.03, h0, x + 0.03, h1, back + 0.03); }
  // shadow line under each fascia
  P.use(S('paint', shadeHex(R80.white, k * 0.7), 'paint', { glow: R80.glow * 0.6 }));
  for (let i = 0; i < n; i++) { const y = h0 + i * PARK_FLOOR; P.trim(w, s0, y + FASCIA - 0.08, 0.1, s1, y + FASCIA - 0.05, 0.115, F_FRONT | F_BOTTOM); }
}
