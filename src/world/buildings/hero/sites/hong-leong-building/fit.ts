import type { Hex } from '../../../core/types';

/** Proportions and tones fitted to the photos. */
export interface Fit {
  major: number; minor: number; corner: number;
  /** Recess of the glazing behind the major piers, and of the minor piers. */
  recess: number; step: number;
  /** Height of the spandrel within each floor. */
  split: number;
  white: Hex; flank: Hex;
  /** Glazing tint and reflection, scaled where neighbours are mirrored (`low`) and on the Raffles Quay face (`se`). */
  glass: Hex; refl: number; low: number; se: number;
  /** Night light level, shift in kelvin, and how far light falls off below the ceiling. */
  lit: number; kelvin: number; fall: number;
  /** Podium granite and screens: tone of the mesh, slot density, night wash and its even share. */
  granite: Hex; sheet: Hex; mesh: number; slots: number; wash: number; even: number;
  /** Pavilion light level and scale of the gold figure. */
  pav: number; fig: number;
  /** Daylight refit: tile set, granite and course tones, bounce on the shaded screens, lean of each band. */
  atlas: string; stone: Hex; course: Hex; lift: number; glift: number; lean: number;
  /** Daylight grading of the tower, pavilion and ribbon glazing, and the tone of the bronze and the gold figure. */
  grade: number; steady: number; pgrade: number; rgrade: number; bronze: number; gold: Hex;
}

export const FIT: Fit = {
  major: 1.2, minor: 0.5, corner: 1.6,
  recess: 0.45, step: 0.2,
  split: 1.4,
  white: '#c8ccd0', flank: '#9a9ea4',
  glass: '#2c5468', refl: 0.18, low: 0.4, se: 0.6,
  lit: 0.6, kelvin: 700, fall: 0.3,
  granite: '#6a6c70', sheet: '#b4b2ac', mesh: 0.62, slots: 1, wash: 0.55, even: 0.07,
  pav: 0.38, fig: 0.9,
  atlas: 'f02f/sculpt.json', stone: '#565a60', course: '#6e7072', lift: 0.8, glift: 0.2, lean: 0.75,
  grade: 0.75, steady: 0.35, pgrade: 1.1, rgrade: 0.5, bronze: 0.6, gold: '#b07a20',
};
