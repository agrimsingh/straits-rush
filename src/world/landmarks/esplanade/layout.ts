/**
 * Site layout for the Esplanade, authored in world X/Z with Y measured above local ground.
 * Pure data and maths: safe for meta.ts and the sim.
 */
export type V3 = [number, number, number];
export type P2 = [number, number];
export const OX = 300, OY = 4, OZ = -740;

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mix2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const at = (p: P2, y: number): V3 => [p[0], y, p[1]];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hash = (a: number, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const rad = (d: number) => (d * Math.PI) / 180;

/** Arc in the x/z plane; angle 0 = east, 90° = south. */
export function arc(cx: number, cz: number, r: number, a0: number, a1: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = rad(a0 + ((a1 - a0) * i) / n); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as P2; });
}
export const disc = (cx: number, cz: number, r: number, n = 32): P2[] => arc(cx, cz, r, 0, 360, n).slice(0, n);
export const ring2 = (cx: number, cz: number, r0: number, r1: number, a0: number, a1: number, n: number): P2[] => [...arc(cx, cz, r1, a0, a1, n), ...arc(cx, cz, r0, a1, a0, n)];

/** Rotated rectangular frame: o = origin, (a, c) in metres along and across. */
export function frame(o: P2, along: P2) {
  const l = Math.hypot(along[0], along[1]), ax = along[0] / l, az = along[1] / l;
  const P = (a: number, c: number): P2 => [o[0] + ax * a - az * c, o[1] + az * a + ax * c];
  const R = (a0: number, a1: number, c0: number, c1: number): P2[] => [P(a0, c0), P(a1, c0), P(a1, c1), P(a0, c1)];
  return { P, R, rotY: -Math.atan2(az, ax), len: l };
}

// ---- podium ----
export const TERRACE = 13;
export const HALL = { x: 282, z: -694.4, r: 29 };          // round recital hall south of the Concert Hall
export const COURT = { x: 336.6, z: -712.3, r: 11.8 };     // open courtyard
export const DRUM = { x: 337, z: -753, r: 16.3 };          // rooftop drum

/** Forecourt canopy outline. Apex between the domes. */
export const CANOPY_APEX: P2 = [274, -743.5];
export const CANOPY_EDGE: P2[] = [[216.2, -729.6], [217.1, -745.7], [222.5, -762.3], [227, -771], [234.4, -782.5], [242.2, -790.8], [250, -797.9]];

/** Solid brick podium carrying the roof terrace. The edges facing the domes tuck inside them. */
export function podiumRing(n = 1): P2[] {
  return [
    [279, -698],
    ...arc(HALL.x, HALL.z, HALL.r, 137, 1, Math.round(20 * n)).slice(0, -1),
    [311.1, -693.9], [322.2, -693.2],
    ...arc(COURT.x, COURT.z, COURT.r, 122.5, 425, Math.round(28 * n)),
    [349.1, -690.3], [375.2, -688.2],
    [378, -742],
    // inner wall of the covered service lane
    [373.5, -742.5], [365, -756], [358.5, -766.5], [350, -776], [340.5, -783], [330.5, -788],
    [322, -786], [312, -775], [295, -756], [278, -750], [272, -736], [276, -712],
  ];
}
/** Service wing north-east of the Theatre: a runs north along the road face, c runs east. */
export const WING = frame([332.5, -791], [-5.6, -17.1]);
export const SERVICE: P2[] = WING.R(0, 18, -15, 0);
export const SERVICE_H = 15.5;
/** Low link closing the gap between the wing and the mall frontage. */
export const LINK: P2[] = [[317, -792], [332.2, -792], [336.5, -786.5], [332.5, -780], [320, -778]];
export const LINK_H = TERRACE;
/** Tall wedge-shaped fin at the head of the service lane: tip toward the road, then the mall and wing corners. */
export const FIN: P2[] = [[338.2, -796.2], [336.6, -786.8], [331.6, -792.4]];
export const FIN_H = 18.5;
/** Raised block along the east and south-east edges of the podium, carrying a roof pergola. */
export const EAST_H = 16;
export const EAST: P2[] = [[353, -690], [375.2, -688.2], [378, -742], [373.5, -742.5], [370.5, -740.5], [369.6, -694.6], [353.4, -695.8]];
/** Raised upper storey of the mall behind the lane canopy. */
export const MALL_H = 17;
/** Arc canopy over the north-east service lane. */
export const NE_LANE: P2[] = [[373.5, -742.5], [366.5, -757], [360, -767.5], [351, -777.5], [341, -784.5], [336.8, -786.8]];
export const MALL: P2[] = [...NE_LANE, [333, -780], [345, -772], [353.5, -762.5], [359.5, -753], [366.5, -740.5]];
/** Outer edge of the lane canopy, running up to the fin. */
export const LANE_EDGE: P2[] = [[380, -742], [381, -752], [380.5, -759.5], [377.3, -770], [373, -776.7], [366, -783.5], [358, -789], [348, -792.5], [337.6, -791.5]];
export const LANE_C: P2 = [337, -750];

/** Planter boxes on the walkway under the lane canopy, as fractions along the wall. */
export const LANE_PLANTERS = [0.12, 0.4, 0.68];
export const LANE_DOORS = [3, 6];
/** Point `d` metres out from the mall wall at fraction t along it, with the direction of travel. */
export function laneAt(t: number, d: number): { p: P2; dir: P2 } {
  const S = resample(smoothLine(NE_LANE, 3), 96), x = clamp(t) * 96, i = Math.min(95, Math.floor(x));
  const a = S[i], b = S[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dir: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const q = mix2(a, b, x - i);
  // outward is to the right of travel
  return { p: [q[0] - dir[1] * (d + 0.35), q[1] + dir[0] * (d + 0.35)], dir };
}
export function lanePlanter(t: number, grow = 0): P2[] {
  const { p, dir } = laneAt(t, 1.3);
  return frame(p, dir).R(-4.5 - grow, 4.5 + grow, -0.6 - grow, 0.6 + grow);
}

// ---- roof garden ----
/** Broad curved lawn: a tapered band along a smoothed spine. */
export function bed(spine: P2[], w: number, n = 16): P2[] {
  const S = resample(smoothLine(spine, 3), n), A: P2[] = [], B: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = i / n, r = w * (0.12 + 0.88 * Math.pow(Math.sin(Math.PI * t), 0.55));
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    A.push([S[i][0] + nx * r, S[i][1] + nz * r]); B.push([S[i][0] - nx * r, S[i][1] - nz * r]);
  }
  return [...A, ...B.reverse()];
}
export const BEDS: { spine: P2[]; w: number }[] = [
  { spine: [[297, -716], [302, -726], [310, -734], [322, -737]], w: 4.6 },
  { spine: [[304, -714], [311, -719], [312, -727]], w: 2.6 },
  { spine: [[352, -716], [354.5, -708], [357, -700], [358, -694]], w: 2.4 },
  { spine: [[326, -734.5], [336, -733.5], [346, -736]], w: 1.4 },
  { spine: [[292, -736], [300, -741], [310, -744]], w: 2.2 },
];
export const BED_H = 0.4;

// ---- Annexe ----
export const ANNEXE = frame([393.6, -686], [3.2, -48.6]); // along = north
export const ANNEXE_LEN = 48.7, ANNEXE_W = 24.4;
export const ANNEXE_U = { x: 387.2, z: -686, r0: 4.6, r1: 13.6 };
export const ANNEXE_ARM: P2[] = [[375.2, -688.2], [382.8, -687], [385.8, -740.2], [378, -740.9]];
/** Roof of the plain two-storey Annexe core; a single-storey covered walkway rings it. */
export const ANNEXE_H = 8.6, ANNEXE_WALK = 4.6, PAVILION_H = 5.8;
/** Core footprint in Annexe frame coordinates [a0, a1, c0, c1]. */
export const ANNEXE_CORE: [number, number, number, number] = [5, 43.5, 2.5, 21];

// ---- outdoor theatre ----
export const STAGE = { x: 335, z: -643, rx: 16, rz: 10.5 };
/** Masts of the outdoor theatre: foot [dx, dz] from the stage centre, height, lean [dx, dz]. The first is the lettered blade. */
export const MASTS: { at: P2; h: number; lean: P2 }[] = [
  { at: [2, 11.5], h: 24, lean: [0.6, 1.2] },
  { at: [-6, -22], h: 22.5, lean: [-0.8, -1.2] },
  { at: [9, -21.5], h: 21, lean: [1, -1.2] },
];

// ---- Singtel Waterfront Theatre: a runs east along the south face, c runs north ----
const SWT = frame([430.4, -664.9], [69.2, 4.9]);
// c is to the right of travel (south); mirror it so that c grows northward.
export const swt = (a: number, c: number): P2 => SWT.P(a, -c);
export const swtR = (a0: number, a1: number, c0: number, c1: number): P2[] => [swt(a0, c0), swt(a1, c0), swt(a1, c1), swt(a0, c1)];
export const SWT_L = 69.4, SWT_D = 29.5;

export function resample(pts: P2[], n: number): P2[] {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1], out: P2[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = (tot * i) / n;
    while (k < L.length - 2 && L[k + 1] < t) k++;
    out.push(mix2(pts[k], pts[k + 1], (t - L[k]) / (L[k + 1] - L[k] || 1)));
  }
  out.push(pts[pts.length - 1]);
  return out;
}
export const ellipse = (cx: number, cz: number, rx: number, rz: number, n: number, a = 0): P2[] =>
  Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2, x = Math.cos(t) * rx, z = Math.sin(t) * rz; return [cx + x * Math.cos(a) - z * Math.sin(a), cz + x * Math.sin(a) + z * Math.cos(a)] as P2; });
/** Chaikin smoothing of an open polyline. */
export function smoothLine(p: P2[], it = 2): P2[] {
  for (let k = 0; k < it; k++) {
    const o: P2[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) o.push(mix2(p[i], p[i + 1], 0.25), mix2(p[i], p[i + 1], 0.75));
    o.push(p[p.length - 1]); p = o;
  }
  return p;
}

/** Waterfront drive: from the Jubilee Bridge landing east past the domes, around the outdoor theatre to the Waterfront Theatre. */
export const PROMENADE: P2[] = [[180, -660], [215, -660], [255, -659], [285, -659], [300, -663], [318, -678], [335, -681], [355, -679], [372, -664], [392, -654], [420, -653], [470, -650], [495, -648]];
