// Plan, storey heights and the colour of every bay. Pure data.
import type { Vec2, Vec3 } from '../_kit/meta';

/** +x runs along River Valley Road toward the junction, +z faces the river. */
export const FRAME = { origin: [-553, 4, -860] as Vec3, rotationY: -0.4871 };

/** Storey levels, measured from photographs against the mapped frontage. */
export const FL = [0, 4.2, 8.6, 12.3, 16.0, 19.7] as const;
export const STOREY = 3.7;
export const BASE = FL[2];
export const SOFFIT = 19.55;
export const BALC = 15.85;
export const EAVES = 24.1;
export const TOP = 25.0;
export const DECK = 24.2;
export const MAST = 31;
/** Depth of the recessed middle storeys behind the cantilevered top floor. */
export const REC = 1.5;
export const CANOPY = 3.75;

export type Hue = 'R' | 'O' | 'Y' | 'G' | 'S' | 'B' | 'N' | 'P';
/** Shutter paint, measured from six evenly lit photographs and normalised to the wall. */
export const PAINT: Record<Hue, number> = {
  R: 0x832a2f, O: 0xaa7046, Y: 0xb39f53, G: 0x307e59, S: 0x36557c, B: 0x1f4372, N: 0x233458, P: 0x544f7b,
};

export type Ground = 'shut' | 'glass' | 'door' | 'pass' | 'blind';
export interface Bay {
  x0: number; x1: number; hue: Hue;
  /** Windows across the bay in the base, the middle storeys and the top floor. */
  n: readonly [number, number, number];
  ground: Ground;
  /** Blind panels on the second storey. */
  blind?: boolean;
  /** Projecting balcony room on the fifth storey. */
  balc?: boolean;
}
export type FaceKind = 'wing' | 'chamfer' | 'centre' | 'return' | 'end' | 'rear' | 'modern' | 'court';
export interface Face {
  id: string; kind: FaceKind; a: Vec2; b: Vec2; len: number; dir: Vec2; nrm: Vec2; rot: number;
  bays: Bay[];
  /** Mitre factors at each end: extension per metre of projection. */
  e0: number; e1: number;
  /** 2 seen from the chase camera, 1 street front, 0 hidden. */
  rank: 0 | 1 | 2;
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const unit = (a: Vec2): Vec2 => { const l = Math.hypot(a[0], a[1]); return [a[0] / l, a[1] / l]; };
const add = (a: Vec2, d: Vec2, k: number): Vec2 => [a[0] + d[0] * k, a[1] + d[1] * k];

// Centre block, squared to its returns.
const D: Vec2 = [22.75, 44.1], E: Vec2 = [43.0, 25.25];
const cd = unit(sub(E, D)), cn: Vec2 = [-cd[1], cd[0]];
const C = add(D, cn, -1.3), F = add(E, cn, -1.3);
const A: Vec2 = [-50.1, 50.9], B: Vec2 = [14.75, 50.9], G: Vec2 = [49.9, 17.1], H: Vec2 = [49.9, -51.45];
const I: Vec2 = [41, -51.45], J: Vec2 = [-1.6, -51.45], K: Vec2 = [-1.6, 38.45], L: Vec2 = [-50.1, 38.45];

export const OUTLINE: Vec2[] = [A, B, C, D, E, F, G, H, I, J, K, L];
export const COURT: Vec2[] = [[12, 35.6], [24, 24], [36.8, 11.7], [12, 10.3]];
/** Rectangular atrium under the glass roof (1053 m² published). */
export const ATRIUM = { x0: 11.5, x1: 37.5, z0: -39.5, z1: 1 };
/** Covered drive on the rear. */
export const PORCH = { x0: -6.4, x1: -1.6, z0: -1.9, z1: 9.7 };

function face(id: string, kind: FaceKind, a: Vec2, b: Vec2, rank: 0 | 1 | 2): Face {
  const v = sub(b, a), len = Math.hypot(v[0], v[1]), dir = unit(v);
  return { id, kind, a, b, len, dir, nrm: [-dir[1], dir[0]], rot: -Math.atan2(dir[1], dir[0]), bays: [], e0: 0, e1: 0, rank };
}
function split(f: Face, widths: number[], hues: string, make: (i: number) => Partial<Bay>) {
  const k = f.len / widths.reduce((s, w) => s + w, 0);
  let x = 0;
  f.bays = widths.map((w, i) => {
    const bay: Bay = { x0: x, x1: x + w * k, hue: hues[i % hues.length] as Hue, n: [3, 2, 3], ground: 'shut', ...make(i) };
    x = bay.x1; return bay;
  });
  return f;
}

// From the outer end of a wing toward the junction.
const WING = 'GYOROYGGSSPNBG';
const river = split(face('river', 'wing', A, B, 2), Array(14).fill(1), WING, (i) => ({
  balc: i === 2 || i === 3 || i === 9 || i === 10,
  ground: i === 0 || i === 11 ? 'door' : i >= 12 ? 'blind' : i >= 5 ? 'glass' : 'shut',
  blind: i === 11,
}));
const hill = split(face('hill', 'wing', G, H, 1), Array(14).fill(1), [...WING].reverse().join(''), (i) => ({
  balc: i === 3 || i === 4 || i === 10 || i === 11,
  ground: i === 1 || i === 2 || i === 13 ? 'door' : i === 8 ? 'pass' : 'shut',
}));
const chamfer = (id: string, a: Vec2, b: Vec2, rank: 1 | 2) =>
  split(face(id, 'chamfer', a, b, rank), [2.6, 5.2, 2.6], 'G', (i) => ({ n: i === 1 ? [3, 2, 3] : [1, 1, 1] }));
const centre = split(face('centre', 'centre', D, E, 2), [2.3, 4.6, 4.6, 4.9, 4.6, 4.6, 2.3], 'YYOROYY', (i) => ({
  n: i === 0 || i === 6 ? [1, 1, 1] : i === 3 ? [3, 3, 3] : [2, 2, 3],
  ground: i === 3 ? 'pass' : 'glass',
}));
const plain = (id: string, kind: FaceKind, a: Vec2, b: Vec2, hues: string, rank: 0 | 1 | 2 = 0) => {
  const f = face(id, kind, a, b, rank);
  return split(f, Array(Math.max(1, Math.round(f.len / 4.6))).fill(1), hues, () => ({ n: [2, 2, 2] }));
};
const end = (id: string, a: Vec2, b: Vec2, rank: 1 | 2) => split(face(id, 'end', a, b, rank), [1], 'G', () => ({ n: [1, 1, 3], ground: 'door' }));

export const FACES: Face[] = [
  river, chamfer('chamfer-w', B, C, 2), face('return-w', 'return', C, D, 2), centre, face('return-e', 'return', E, F, 1),
  chamfer('chamfer-e', F, G, 1), hill, end('end-n', H, I, 1),
  plain('modern', 'modern', I, J, 'G'), plain('rear', 'rear', J, K, 'GGYOORGGSSB'), plain('rear-w', 'rear', K, L, 'GGYORGG'),
  end('end-w', L, A, 2),
];
export const COURTS: Face[] = COURT.map((p, i) => plain(`court-${i}`, 'court', COURT[(i + 1) % 4], p, 'GYSGBO'));

function mitre(fs: Face[]) {
  fs.forEach((f, i) => {
    const g = fs[(i + 1) % fs.length];
    // Positive for an outer corner.
    const turn = Math.atan2(-(f.dir[0] * g.dir[1] - f.dir[1] * g.dir[0]), f.dir[0] * g.dir[0] + f.dir[1] * g.dir[1]);
    f.e1 = g.e0 = Math.tan(turn / 2);
  });
}
mitre(FACES); mitre(COURTS);

export const RIVER = river, HILL = hill, CENTRE = centre;
/** Point in a facade frame (x along, z outward) to local coordinates. */
export const at = (f: Face, x: number, y: number, z: number): Vec3 => [f.a[0] + f.dir[0] * x + f.nrm[0] * z, y, f.a[1] + f.dir[1] * x + f.nrm[1] * z];
export const at2 = (f: Face, x: number, z: number): Vec2 => { const p = at(f, x, 0, z); return [p[0], p[2]]; };
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const street = (f: Face) => f.kind === 'wing' || f.kind === 'chamfer' || f.kind === 'centre';

/** Planted beds either side of the main entrance, in the centre block's frame [x0, x1, z0, z1]. */
export const BEDS: readonly (readonly [number, number, number, number])[] = [[0.5, CENTRE.len / 2 - 3, 2.2, 5.4], [CENTRE.len / 2 + 3, CENTRE.len - 0.5, 2.2, 5.4]];
export const BED_H = 0.75;
export const COURT_Y = 3.2;
