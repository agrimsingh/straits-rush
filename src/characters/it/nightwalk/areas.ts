/** The busy night areas outside Marina Bay and what each is like. Node-safe. */

export type Dress = 'office' | 'night' | 'market' | 'garden';
export type Kind = 'drinks' | 'nightlife' | 'market' | 'grove';
type V3 = [number, number, number];

export interface Area {
  id: string; kind: Kind;
  /** World box [minX, minZ, maxX, maxZ]. */
  box: [number, number, number, number];
  /** Share of each kind of dress. */
  dress: [Dress, number][];
  /** Parties added per 100 m of walkway, and how far from the middle of the area they reach. */
  gather: number; hub: [number, number]; reach: number;
  /** What people look at, when the place has one sight. */
  sight?: [number, number];
  /** Colour of the local lamps, of the fill, and of the glow from `from`. */
  lamp: V3; fill: V3; glow: V3; from: [number, number]; glowK: number; gain: number;
}

export const AREAS: Area[] = [
  { id: 'boat-quay', kind: 'drinks', box: [-470, -680, -200, -290], dress: [['office', 0.7], ['night', 0.3]], gather: 9, hub: [-400, -500], reach: 190,
    lamp: [1.24, 0.97, 0.72], fill: [1.02, 0.95, 0.92], glow: [1.1, 0.95, 0.85], from: [-300, -480], glowK: 0.05, gain: 0.88 },
  { id: 'clarke-quay', kind: 'nightlife', box: [-940, -900, -560, -700], dress: [['night', 0.8], ['office', 0.2]], gather: 16, hub: [-775, -770], reach: 170,
    lamp: [1.16, 0.96, 0.82], fill: [1.02, 0.92, 1.06], glow: [1.1, 0.85, 1.0], from: [-800, -830], glowK: 0.1, gain: 1 },
  { id: 'chinatown', kind: 'market', box: [-1160, -230, -800, 230], dress: [['market', 0.75], ['garden', 0.25]], gather: 14, hub: [-975, -45], reach: 150,
    lamp: [1.14, 0.98, 0.84], fill: [0.95, 0.97, 1.1], glow: [1.15, 0.85, 0.75], from: [-960, -50], glowK: 0.06, gain: 1.25 },
  { id: 'gardens', kind: 'grove', box: [1000, -300, 1650, 650], dress: [['garden', 1]], gather: 8, hub: [1222, 135], reach: 110, sight: [1216, 117],
    lamp: [1.06, 0.98, 0.96], fill: [0.92, 0.94, 1.15], glow: [1.0, 0.88, 1.15], from: [1216, 117], glowK: 0.07, gain: 0.72 },
  { id: 'lau-pa-sat', kind: 'market', box: [-400, 170, -170, 370], dress: [['market', 0.5], ['office', 0.5]], gather: 0, hub: [-280, 263], reach: 0,
    lamp: [1.18, 0.97, 0.78], fill: [0.92, 0.97, 1.12], glow: [1.1, 0.95, 0.8], from: [-280, 263], glowK: 0.08, gain: 1 },
];

export function areaAt(x: number, z: number): Area | null {
  for (let i = 0; i < AREAS.length; i++) {
    const b = AREAS[i]!.box;
    if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) return AREAS[i]!;
  }
  return null;
}

/** The area nearest (x, z) within `margin` metres of its box. */
export function areaNear(x: number, z: number, margin: number): Area | null {
  let best: Area | null = null, d0 = margin;
  for (const a of AREAS) {
    const b = a.box, d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
    if (d <= d0) { d0 = d; best = a; }
  }
  return best;
}

export function dressFor(a: Area, u: number): Dress {
  for (const [d, w] of a.dress) if ((u -= w) < 0) return d;
  return a.dress[0]![0];
}

/**
 * The clear way along Boat Quay between the shopfronts and the terraces, which the walk network leaves out.
 * Per station: x, z, and the room to the left and right of travel from north to south.
 */
export const QUAY_LANE = [
  -409.7, -597.9, 2.2, 1.8, -407.7, -592.3, 1.8, 1.8, -406.6, -586.4, 1.8, 0.5, -406, -580.4, 2.8, 0.5,
  -405.6, -574.8, 3, 2.8, -403.9, -569.1, 1.8, 2.8, -402.4, -563.2, 3.2, 3, -402.2, -557.6, 3.5, 2.8,
  -402.8, -551.6, 3.2, 2.8, -403.9, -545.7, 3.2, 3.2, -405.3, -539.8, 3.2, 3.5, -405.9, -533.8, 2.8, 1.2,
  -406.5, -527.8, 2.5, 1.2, -407.4, -521.9, 1.2, 1.5, -408.1, -515.8, 1, 1.2, -407.4, -509.6, 1, 2.2,
  -407.4, -503.6, 0.5, 1, -407.3, -497.6, 0.5, 1.8, -406.4, -491.4, 1.8, 1.2, -406, -485.3, 1.5, 1.2,
  -405.1, -479.3, 1.5, 1.2, -404.6, -473.2, 1.5, 1.2, -404.2, -467.2, 2, 1.2, -403.1, -461.3, 2, 1.2,
  -402, -455.4, 2, 0.5, -400.1, -448.7, 2, 0.5, -397.4, -443.4, 2, 2.2, -395.5, -437.7, 0.8, 1.8,
  -394, -431.8, 0.8, 1.5, -392.1, -426, 2, 2, -389.7, -420.5, 2.5, 0.8, -386.8, -414.5, 1.8, 0.8,
  -384.2, -409.1, 1.8, 1.2, -381.6, -403.6, 1.5, 1.5, -379.2, -398.1, 1.5, 1.2, -376.6, -392.6, 1.8, 1.2,
  -373.5, -387.5, 1, 1.2, -369.7, -382.5, 2.2, 1.8, -365.4, -377.5, 1.2, 1.8, -361.5, -372.9, 1, 1.5,
  -358.1, -368, 1.5, 1.5, -354.7, -363.1, 1.2, 1.5, -351.5, -358, 3, 0.8,
];
