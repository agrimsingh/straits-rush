// What stands along each stretch, read from the photographs of the place.

export type Kind =
  | 'wall' // precast units with spaced sponsor boards
  | 'bare' // precast units only
  | 'boards' // precast units faced with boards throughout
  | 'blocks' // red and pale energy-absorbing blocks in front of the wall
  | 'grey' // pale blocks carrying boards
  | 'front' // blocks alone, where planting stands right behind the edge
  | 'para'; // bridge parapet

export interface Zone {
  s0: number; s1: number; side: number; kind: Kind;
  /** Sponsor cells used in turn. */
  b?: number[];
  /** Banners on the fence. */
  hang?: number[];
  /** No fence here. */
  open?: boolean;
  /** Offset of the wall line, outward. */
  e?: number;
}

// Cells: 0 blue, 1 green, 2 red, 3 yellow, 4 navy, 5 white/blue, 6 white/red, 7 green, 8 white/teal, 9 teal, 10 burgundy, 11 charcoal.
const z = (s0: number, s1: number, side: number, kind: Kind, b?: number[], o: Partial<Zone> = {}): Zone => ({ s0, s1, side, kind, b, ...o });

export const ZONES: Zone[] = [
  // Raffles Avenue start straight.
  z(0, 100, 1, 'wall', [0, 5]), z(100, 176, 1, 'wall', [4, 8]), z(176, 226, 1, 'wall', [9, 3]), z(226, 300, 1, 'blocks'),
  z(0, 84, -1, 'wall', [10, 6]), z(84, 150, -1, 'wall', [2, 5]), z(150, 230, -1, 'wall', [1, 8]), z(230, 300, -1, 'wall', [0, 11]),
  // Toward the theatre turn.
  z(300, 400, 1, 'wall', [9, 5]), z(400, 480, 1, 'wall', [4, 3]),
  z(300, 380, -1, 'wall', [7, 8]), z(380, 420, -1, 'wall', [11, 6]), z(420, 480, -1, 'blocks'),
  // Theatre esses and Esplanade Drive.
  z(480, 507, 1, 'wall', [4, 8]), z(507, 529, 1, 'front'), z(529, 580, 1, 'blocks'), z(580, 606, 1, 'front'),
  z(606, 668, 1, 'wall', [0, 5]), z(668, 742, 1, 'wall', [9, 11]), z(742, 781, 1, 'para', [0], { open: true }),
  z(480, 525, -1, 'blocks'), z(525, 583, -1, 'front'), z(583, 606, -1, 'wall', [10, 6]), z(606, 664, -1, 'blocks'),
  z(664, 742, -1, 'front'), z(742, 781, -1, 'para', [9], { open: true }),
];

export const zoneAt = (s: number, side: number) => ZONES.find((q) => s >= q.s0 && s < q.s1 && (!q.side || q.side === side));

/** Spectators of the authored stretches: [from, to, side]. */
export const CROWDS: [number, number, number][] = [[0, 246, 1], [0, 300, -1], [482, 524, -1], [530, 574, 1], [584, 668, -1], [662, 738, 1], [746, 780, -1]];

/** Light on each stretch in exposed units, and the side its truss stands on. */
export function lightAt(s: number, side: number): number {
  const face = side === 0 ? 1 : side > 0 ? 0.85 : 1.08;
  const swell = 0.92 + 0.1 * Math.sin(s / 3.6) + 0.06 * Math.sin(s / 13 + side);
  return face * swell;
}
/** Gain that offsets the fixed exposure of the start straight. */
export const zoneGain = (s: number, g: { raffles: number; esplanade: number; rest: number }) => (s < 300 ? g.raffles : s >= 480 && s < 781 ? g.esplanade : g.rest);
