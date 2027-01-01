// Ground plan of the Heritage Gardens stretch: the mapped main path and the outlines of the themed gardens.
import * as THREE from 'three';

export type XZ = [number, number];
export interface Frame { x: number; z: number; b: number }

/** Anchors of the four photographed compositions. */
export const FRAMES = {
  malay: { x: 1121, z: 46, b: 50 },
  path: { x: 1150, z: 44, b: 22 },
  chinese: { x: 1181, z: -1, b: 32 },
  indian: { x: 1211, z: -11.5, b: 80 },
} satisfies Record<string, Frame>;

/** World point `f` metres ahead and `r` metres right of a frame. */
export function rel(F: Frame, f: number, r: number): XZ {
  const a = (F.b * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  return [F.x + f * s + r * c, F.z - f * c + r * s];
}
/** Rotation about Y that faces back toward the frame's origin. */
export const back = (F: Frame) => (-F.b * Math.PI) / 180;

/** Further Chinese Garden courts beside the track, which covers most of the real garden. */
export const COURTS = {
  gate: { x: 1198, z: 12, b: 110 },
  north: { x: 1169, z: -34, b: 62 },
  west: { x: 1153, z: -1, b: 180 },
} satisfies Record<string, Frame>;

const { malay: M, path: P, chinese: C, indian: I } = FRAMES;
/** Paved strips: centre line and half width. The main walk follows the mapped 6 m path where the track leaves it free. */
export const STRIPS: { pts: XZ[]; hw: number }[] = [
  { pts: [[1116, 60], rel(M, -4, -0.5), rel(M, 8, -0.5), rel(M, 16, -1.5), rel(M, 24, -5), rel(M, 34, -9)], hw: 3.3 },
  { pts: [rel(M, 14, -2), rel(M, 16, -14)], hw: 1.8 },
  { pts: [rel(COURTS.gate, -12, 0), rel(COURTS.gate, 6, 0)], hw: 2.6 },
  { pts: [rel(COURTS.north, -10, 0), rel(COURTS.north, -3, 0)], hw: 4 },
  { pts: [rel(COURTS.west, -10, 0), rel(COURTS.west, -3, 0)], hw: 4 },
  { pts: [[1138, 56], rel(P, -4, 0), rel(P, 8, 0), rel(P, 17, -1), rel(P, 23, -7), rel(P, 32, -8), rel(P, 40, -2), [1174, 8]], hw: 3.2 },
  { pts: [rel(P, 12, 0), rel(P, 15, 12)], hw: 1.6 },
  { pts: [rel(C, 0, 0), rel(C, 8, 1), rel(C, 10, 4)], hw: 6.5 },
  { pts: [rel(C, 6, -3), rel(C, 11, -1)], hw: 4 },
  { pts: [rel(C, 9, 4), rel(C, 12.5, 9.5), rel(C, 14, 14), rel(I, -6, 0.8), rel(I, 10, 1.2), rel(I, 22, 0.5), rel(I, 30, -1.5), [1262, -32]], hw: 3.4 },
  // Side walks from the map.
  { pts: [[1134, 7], [1141, 2], [1150, 0]], hw: 1.2 },
  { pts: [[1116, -18], [1142, -18]], hw: 1.4 },
  { pts: [[1206, 23], [1224, 25], [1250, 24]], hw: 1.3 },
  { pts: [[1200, 44], [1185, 52]], hw: 1.3 },
  { pts: [[1160, -51], [1177, -55], [1190, -59], [1214, -58], [1232, -51], [1250, -40]], hw: 1.4 },
  { pts: [[1146, 77], [1127, 101]], hw: 1.1 },
];

function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** Metres outside the nearest paved strip. */
export function paved(x: number, z: number) {
  let d = 1e3;
  for (const s of STRIPS) {
    let e = 1e3;
    for (let i = 0; i + 1 < s.pts.length; i++) e = Math.min(e, segDist(x, z, s.pts[i], s.pts[i + 1]));
    d = smin(d, e - s.hw, 2);
  }
  return d;
}

export type Zone = 'malay' | 'chinese' | 'indian' | 'grove' | 'park';
/** Themed areas, widened a little so each reaches the track that crosses it. */
export const CHINESE = { x: 1176, z: -14, z1: 8, r: 25 };
export const MALAY = { x: 1124, z: 44, z1: 76, r: 26 };
const fromZone = (o: typeof CHINESE, x: number, z: number) => Math.hypot(x - o.x, z - Math.max(o.z, Math.min(o.z1, z))) - o.r;
export function zoneAt(x: number, z: number): Zone {
  if (fromZone(CHINESE, x, z) < 6) return 'chinese';
  if (fromZone(MALAY, x, z) < 8) return 'malay';
  if (x > 1204 && z < 8) return 'indian';
  if (x > 1160 && z > 48) return 'grove';
  return 'park';
}

/** Canopy height in metres on an 8 m grid from (1040, -80), from the processed canopy survey. */
const CANOPY = [
  '061001ac600000000000000000000000',
  '061006dc810000000000112100111112',
  '050018c8720000000000497a83886477',
  '150007873000000230000569c9776467',
  '23000131000036655214256693226574',
  '53000000000462a7ab48316692111556',
  '95000000374457a68a67446772275757',
  '940000016533169ab961015767335407',
  '6000003378875521375238979b544613',
  '400004562121150002478ceeb9522214',
  '20001563000104502133aaeffa762221',
  '000014621019545045104a9583256940',
  '0000148410178a74330329b4446ab861',
  '00005774032558685026568878b88364',
  '0001686202474000106aba89a8655473',
  '0003558327651000568ba85793121254',
  '3004b7730883563158a7762761000233',
  '10025389148768835987300200000326',
  '00019b98578869b51353000000001941',
  '00044c85685217a20000011000000231',
  '00067875261269600002152000000000',
  '0006832101499a900000000000000073',
  '000541000029b87003100000000016a4',
  '000000010248ba611a20000000005971',
  '000001562687ba100820000000017b61',
  '0000167816d899201930000000027aa7',
  '0000279b27b667811851000000002487',
  '014138a8453949e40661000014000131',
];
export function canopy(x: number, z: number) {
  const i = Math.floor((x - 1040) / 8), j = Math.floor((z + 80) / 8);
  return i < 0 || j < 0 || i >= 32 || j >= CANOPY.length ? 5 : parseInt(CANOPY[j][i], 16);
}

/** Distance to paving as a texture over the same square as the light field. */
export function planTexture(x0: number, z0: number, size: number, n: number, on: boolean) {
  const data = new Uint16Array(n * n), h = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = h(on ? Math.max(-8, Math.min(40, paved(x0 + ((i + 0.5) / n) * size, z0 + ((j + 0.5) / n) * size))) : 40);
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
