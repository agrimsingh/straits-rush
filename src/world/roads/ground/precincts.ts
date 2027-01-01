import type { City } from '../kit/city';
import { bbox, inRing } from '../kit/geom';
import type { Flat2, Rect } from '../kit/types';

/**
 * Paving recipes drawn procedurally by the ground shader, so every slab varies on its own.
 * size: slab length along u and course depth along v; bond: offset per course (fraction of length).
 * band: every `every` metres along u (and along v when grid), `wide` metres of contrasting stone.
 * inlay: share of the field swapped, panel by panel, for small pavers of the band colour.
 */
export interface Paving {
  size: [number, number]; bond: number; col: [number, number, number]; vary: number; rough: number; gloss: number;
  band?: { every: number; wide: number; col: [number, number, number]; grid?: boolean };
  inlay?: number; warm?: number;
}
export const PAVINGS = {
  plain: { size: [1.2, 0.6], bond: 0.5, col: [0.25, 0.242, 0.228], vary: 0.16, rough: 0.6, gloss: 0.3 },
  // Olympic Walk: mixed pale granite courses cut by charcoal cross bands
  olympic: { size: [1.2, 0.6], bond: 0.37, col: [0.31, 0.308, 0.3], vary: 0.3, rough: 0.55, gloss: 0.55, band: { every: 14.4, wide: 1.2, col: [0.095, 0.094, 0.095] } },
  // Merlion Park: warm fawn granite in a near-square module with umber borders
  merlion: { size: [0.8, 0.8], bond: 0, col: [0.35, 0.305, 0.245], vary: 0.16, rough: 0.62, gloss: 0.3, warm: 1, band: { every: 8, wide: 0.8, col: [0.2, 0.165, 0.135], grid: true } },
  fullerton: { size: [1.2, 0.6], bond: 0.5, col: [0.3, 0.275, 0.235], vary: 0.18, rough: 0.55, gloss: 0.45, warm: 1, band: { every: 9.6, wide: 0.6, col: [0.14, 0.13, 0.12] } },
  // Clifford Square: cool pale slabs with a thin reddish stripe
  clifford: { size: [0.9, 0.6], bond: 0.5, col: [0.32, 0.318, 0.305], vary: 0.12, rough: 0.55, gloss: 0.45, band: { every: 10.8, wide: 0.45, col: [0.22, 0.14, 0.115] } },
  // Bayfront: honed stone that mirrors the shopfronts
  bayfront: { size: [1.2, 0.6], bond: 0.5, col: [0.235, 0.232, 0.228], vary: 0.14, rough: 0.4, gloss: 1, band: { every: 12, wide: 0.6, col: [0.12, 0.118, 0.118] } },
  // ArtScience: pale limestone
  limestone: { size: [1.2, 0.8], bond: 0.5, col: [0.38, 0.362, 0.33], vary: 0.1, rough: 0.5, gloss: 0.6, warm: 0.6, band: { every: 12, wide: 0.4, col: [0.24, 0.23, 0.215] } },
  // Esplanade: broad grey panels ruled by pale lines, with paver inlays
  esplanade: { size: [1.8, 1.2], bond: 0, col: [0.19, 0.186, 0.18], vary: 0.14, rough: 0.55, gloss: 0.5, band: { every: 7.2, wide: 0.3, col: [0.32, 0.312, 0.3], grid: true }, inlay: 0.15 },
  // Esplanade Park and the civic lawns: cream stone
  civic: { size: [1.0, 0.5], bond: 0.5, col: [0.25, 0.238, 0.215], vary: 0.16, rough: 0.7, gloss: 0.2, warm: 0.8, band: { every: 12, wide: 0.5, col: [0.19, 0.18, 0.168] } },
  // street-side aprons of the Marina Centre and Bayfront blocks
  city: { size: [0.9, 0.6], bond: 0.5, col: [0.225, 0.22, 0.212], vary: 0.18, rough: 0.65, gloss: 0.35, band: { every: 9, wide: 0.45, col: [0.13, 0.128, 0.126] } },
  setts: { size: [0.4, 0.2], bond: 0.5, col: [0.19, 0.185, 0.178], vary: 0.28, rough: 0.7, gloss: 0.25 },
  brickwork: { size: [0.24, 0.12], bond: 0.5, col: [0.2, 0.09, 0.062], vary: 0.35, rough: 0.8, gloss: 0.15, warm: 1 },
  concreteWalk: { size: [2.4, 3.0], bond: 0, col: [0.225, 0.218, 0.205], vary: 0.1, rough: 0.85, gloss: 0.1 },
  // CBD forecourts: mid grey granite with dark framing
  cbd: { size: [0.9, 0.6], bond: 0.5, col: [0.21, 0.207, 0.2], vary: 0.18, rough: 0.6, gloss: 0.35, band: { every: 7.2, wide: 0.3, col: [0.11, 0.11, 0.112], grid: true } },
  // Chinatown lanes: small grey granite setts crossed by paler bands
  chinatown: { size: [0.4, 0.2], bond: 0.5, col: [0.175, 0.168, 0.158], vary: 0.3, rough: 0.72, gloss: 0.25, band: { every: 6, wide: 0.4, col: [0.27, 0.26, 0.24] } },
  // Singapore River promenades: warm grey slabs with a darker cross course
  riverside: { size: [0.6, 0.6], bond: 0.5, col: [0.2, 0.185, 0.168], vary: 0.22, rough: 0.65, gloss: 0.35, warm: 0.6, band: { every: 7.2, wide: 0.6, col: [0.12, 0.115, 0.11] } },
  // Boat Quay: red clay pavers framed by grey granite
  boatquay: { size: [0.24, 0.12], bond: 0.5, col: [0.22, 0.1, 0.07], vary: 0.35, rough: 0.78, gloss: 0.2, warm: 1, band: { every: 9.6, wide: 0.4, col: [0.2, 0.195, 0.185] } },
  // Gardens by the Bay: pale exposed-aggregate bays
  gardens: { size: [3.0, 1.5], bond: 0.5, col: [0.24, 0.232, 0.215], vary: 0.1, rough: 0.8, gloss: 0.15 },
} satisfies Record<string, Paving>;
export type PavingName = keyof typeof PAVINGS;
export const PAVING_NAMES = Object.keys(PAVINGS) as PavingName[];
export const pavingId = (n: PavingName) => PAVING_NAMES.indexOf(n);

/**
 * A stretch of ground that shares one paving grid. Earlier entries win where outlines overlap.
 * u runs from o toward t; in this frame v is (-dz, dx).
 */
export interface Precinct {
  name: string; style: number;
  ox: number; oz: number; dx: number; dz: number;
  /** unmapped ground: all paved, or lawn beyond `apron` metres from buildings */
  ground: 'paved' | 'mixed' | 'green';
  apron: number;
  ring: Flat2; bb: Rect;
}

function area(name: string, style: PavingName, o: [number, number], t: [number, number], ring: Flat2, ground: Precinct['ground'] = 'paved', apron = 0): Precinct {
  const l = Math.hypot(t[0] - o[0], t[1] - o[1]);
  return { name, style: pavingId(style), ox: o[0], oz: o[1], dx: (t[0] - o[0]) / l, dz: (t[1] - o[1]) / l, ground, apron, ring, bb: bbox(ring) };
}
function box(name: string, style: PavingName, o: [number, number], t: [number, number], u: [number, number], v: [number, number], ground: Precinct['ground'] = 'paved', apron = 0): Precinct {
  const l = Math.hypot(t[0] - o[0], t[1] - o[1]), dx = (t[0] - o[0]) / l, dz = (t[1] - o[1]) / l, ring: number[] = [];
  for (const [a, b] of [[u[0], v[0]], [u[1], v[0]], [u[1], v[1]], [u[0], v[1]]]) ring.push(o[0] + dx * a - dz * b, o[1] + dz * a + dx * b);
  return area(name, style, o, t, ring, ground, apron);
}

export const CORRIDOR: Rect = { minX: -260, minZ: -1200, maxX: 1200, maxZ: 600 };

// Bisector of the two Olympic Walk legs at the southern tip of the bay.
const TIP: [number, number] = [309, 308];
const SW: [number, number] = [180, 226], SE: [number, number] = [439, 116];

export const PRECINCTS: Precinct[] = [
  area('olympic-sw', 'olympic', TIP, SW, [309, 308, 330, 400, 300, 400, -40, 182, -20, 150, -20, 60, 200, 60]),
  area('olympic-se', 'olympic', TIP, SE, [200, 60, 309, 308, 330, 400, 356, 372, 500, 152, 470, 128, 400, 80, 380, 60]),
  area('olympic-landing', 'olympic', [439, 116], [428, 101], [390, 130, 470, 128, 476, 100, 446, 64, 390, 70]),
  box('bayfront-s', 'bayfront', [449, 67], [563, -67], [-30, 200], [-30, 120]),
  box('bayfront-n', 'bayfront', [563, -67], [660, -264], [-12, 232], [-25, 110]),
  box('artscience', 'limestone', [660, -264], [694, -420], [-14, 190], [-40, 150]),
  area('clifford-deck', 'setts', [63, -179], [63, -195], [80, -196, 68, -196, 67.5, -178, 80, -178]),
  box('clifford', 'clifford', [56, -215], [56, -130], [-12, 95], [-70, 50]),
  area('merlion', 'merlion', [170, -440], [174, -400], [118, -440, 210, -470, 230, -390, 165, -375, 108, -395]),
  box('fullerton', 'fullerton', [105, -217], [161, -372], [-30, 210], [-80, 12]),
  box('bayhotel', 'clifford', [-6, -130], [-6, 100], [-10, 260], [-130, 40]),
  box('esplanade', 'esplanade', [204, -650], [404, -643.6], [-38, 300], [-72, 40]),
  area('esplanade-forecourt', 'esplanade', [204, -650], [404, -643.6], [160, -700, 215, -925, 300, -860, 420, -770, 500, -760, 500, -700], 'green', 7),
  area('civic', 'civic', [140, -690], [200, -880], [-130, -1200, 190, -1200, 230, -925, 170, -650, 120, -470, -130, -470], 'mixed', 6),
  area('fullerton-hotel', 'civic', [40, -300], [90, -430], [-130, -480, 125, -480, 60, -220, -30, -100, -130, -100], 'mixed', 7),
  area('centre', 'city', [440, -755], [880, -735], [180, -1200, 1060, -1200, 1060, -600, 150, -600], 'green', 6),
  area('avenue', 'bayfront', [720, 50], [860, -190], [640, 240, 760, -450, 990, -400, 1000, 200, 760, 300], 'mixed', 10),
  area('south', 'concreteWalk', [200, 280], [450, 440], [-150, -150, 1000, -150, 1000, 600, -150, 600], 'green', 5),
];

/** Index into PRECINCTS + 1, or 0 outside them. */
export function precinctAt(x: number, z: number): number {
  if (!inCorridor(x, z)) return 0;
  for (let i = 0; i < PRECINCTS.length; i++) {
    const p = PRECINCTS[i], b = p.bb;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inRing(p.ring, x, z)) return i + 1;
  }
  return 0;
}
export const precinct = (i: number) => PRECINCTS[i - 1];
export const inCorridor = (x: number, z: number) => x > CORRIDOR.minX && x < CORRIDOR.maxX && z > CORRIDOR.minZ && z < CORRIDOR.maxZ;
export const touchesCorridor = (r: Rect) => r.minX < CORRIDOR.maxX && r.maxX > CORRIDOR.minX && r.minZ < CORRIDOR.maxZ && r.maxZ > CORRIDOR.minZ;
export function precinctUV(p: Precinct, x: number, z: number, o: number[]) {
  const ex = x - p.ox, ez = z - p.oz; o[0] = ex * p.dx + ez * p.dz; o[1] = -ex * p.dz + ez * p.dx;
  return o;
}
export const named = (n: string) => PRECINCTS.find((p) => p.name === n)!;

/** Authored bayside dressing applies only to the real city around Marina Bay. */
export const hasBay = (city: City) => city.memo('ground.bay', () => {
  const c = city.data.coverage;
  return c.minX <= CORRIDOR.minX && c.maxX >= CORRIDOR.maxX && c.minZ <= CORRIDOR.minZ && c.maxZ >= CORRIDOR.maxZ && city.data.cover.length > 0;
});
