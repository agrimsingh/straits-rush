/**
 * Broadleaf trees missing on stretches the corridor planting survey skips, judged from street photos. Race dressing
 * and authored streetscapes own the ground here, so every trunk is set by hand.
 */
import type { SpeciesId } from '../../core/catalog';
import type { Row, Stretch } from '../types';

const one = (s: number, side: 1 | -1, e: number, sp: SpeciesId, h: number, crown: number): Row =>
  ({ s0: s, s1: s, side, e: [e, e], species: [sp], h: [h, h], crown: [crown, crown], gap: 10, fixed: true, tarmac: true });

/** A tree beside the night circuit, with its own light level. */
const night = (s: number, side: 1 | -1, e: number, sp: SpeciesId, h: number, crown: number, beat: number): Row =>
  ({ ...one(s, side, e, sp, h, crown), step: 6, beat });

// The Promontory, where the circuit leaves the causeway. A tree belt closes the inland edge of the promenade and
// two trees fill the gap on the right.
const promontory: Stretch = {
  id: 'promontory',
  rows: [
    night(2013.4, -1, 5.1, 'rain-tree', 14.5, 19, 0.25),
    night(2027, -1, 16.2, 'angsana', 16, 14, 0.55),
    night(2026.9, 1, 19.6, 'rain-tree', 15, 20, 0.35),
    night(2039.6, 1, 18.2, 'rain-tree', 14.5, 18, 0.35),
    night(2033.9, 1, 30.2, 'angsana', 16, 14, 0.5),
  ],
};

// Chulia Street at South Canal Road. One spreading tree stands behind the crowd before the shophouses.
const chulia: Stretch = {
  id: 'chulia',
  rows: [
    { ...one(1957, -1, 7.5, 'rain-tree', 14.5, 17), variant: 0, heading: 1 },
  ],
};

export const MORE: Record<string, Stretch[]> = {
  'marina-night': [promontory],
  'river-run': [chulia],
};
