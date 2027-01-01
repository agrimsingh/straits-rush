// What the edges of the start straight and the shore promenade carry, read off the photographs matched to them.
import type { V } from './kit';

export type Rim = 'paving' | 'sealo' | 'sea';
export type Group = 'bed' | 'clumps' | 'cycad' | 'flowers' | 'roll' | 'sign' | 'board';

export interface Scheme {
  rim: Rim; depth: number; crown: number;
  /** Width of the paved strip before the rim. */
  strip: number;
  /** Groups laid in turn along the open stretches. */
  groups: Group[];
  len: number;
  low: string[]; mid: string[]; back: string[]; tall: string[];
  /** Highest leaf above the road. */
  roof: number;
}

export const STONE: V = [0.48, 0.465, 0.435], WOOD: V = [0.56, 0.37, 0.24];

// Seaward: a pale strip, low strappy cover, burgundy clumps and the odd cycad before the rail.
const sea: Scheme = {
  rim: 'sealo', strip: 0.7, depth: 3.6, crown: 0.2, groups: ['clumps', 'cycad', 'flowers', 'clumps', 'cycad'], len: 10,
  low: ['lilygold', 'lily', 'goldgrass', 'lily'], mid: ['crinum', 'burgundy', 'shrubgold', 'crinumg', 'mound', 'cordyline'], back: ['crinum', 'burgundy', 'shrub', 'crinumg', 'shrubgold'], tall: ['cycad', 'cycad2'],
  roof: 2.1,
};
// Dome side: low planting at the foot of the ribs, rolled timber benches and signs in the gaps.
const dome: Scheme = {
  rim: 'sea', strip: 0.4, depth: 5, crown: 0.55, groups: ['clumps', 'roll', 'cycad', 'flowers'], len: 20,
  low: ['lily', 'grass', 'lilygold', 'fern'], mid: ['crinum', 'shrubred', 'shrubgold', 'fern', 'cordyline', 'mound'], back: ['bush', 'mound', 'bushg', 'bush'], tall: ['cycad2', 'cycad'],
  roof: 2.5,
};
/** The seaward and the dome side. */
export const SCHEMES: [Scheme, Scheme] = [sea, dome];

/** Groups chosen for particular gaps: [side, a metre inside the gap, group]. Past 1655 runs on beyond the start line. */
export const PLACED: [1 | -1, number, Group][] = [
  [-1, 1612, 'roll'], [-1, 1632, 'sign'], [-1, 1650, 'cycad'], [-1, 1662, 'roll'], [-1, 1679, 'clumps'],
  [-1, 41, 'clumps'], [-1, 67, 'sign'], [-1, 92, 'roll'], [-1, 118, 'board'], [-1, 148, 'roll'],
  [-1, 172, 'sign'], [-1, 195, 'clumps'], [-1, 217, 'flowers'], [-1, 239, 'roll'],
  [1, 1616, 'sign'], [1, 1646, 'cycad'], [1, 14, 'flowers'],
  [1, 75, 'cycad'], [1, 110, 'clumps'], [1, 146, 'sign'], [1, 196, 'cycad'], [1, 228, 'sign'],
];

/** Height of the bed behind each rim, where the soil starts, the module length and its distant stand-in. */
export const RIMS: Record<Rim, { h: number; o: number; len: number; far?: [string, number] }> = {
  paving: { h: 0.08, o: 1.0, len: 2, far: ['f_pave', 1] },
  sealo: { h: 0.31, o: 0.4, len: 2.4, far: ['f_wall', 0.74] }, sea: { h: 0.44, o: 0.5, len: 2.4, far: ['f_wall', 1.04] },
};

export const FAR2: Record<string, [string, number]> = {
  burgundy: ['f_burg', 1], drift: ['f_grass', 1.1],
  bush: ['f_bush', 1], bushg: ['f_bushg', 1],
  crinum: ['f_crinum', 1], crinumg: ['f_crinumg', 1], cycad2: ['f_cycad2', 1.1],
};

/** Spectator bays on the start straight, where the scattered onlookers stood: [from, to, people]. */
export const GRID_BAYS: Record<1 | -1, [number, number, number][]> = {
  1: [[1598, 1610, 18], [1622, 1640, 30], [1652, 1662, 18]],
  [-1]: [[1598, 1606, 14], [1618, 1627, 18], [1638, 1645, 14], [1668, 1674, 12]],
};

/** Small groups watching from paved openings in the seaward bed. */
export const SEA_BAYS: [number, number, number][] = [[28, 37, 16], [56, 65, 16], [94, 103, 16], [129, 136, 12], [160, 169, 16], [208, 217, 16], [240, 249, 16]];
