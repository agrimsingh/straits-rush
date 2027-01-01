import type { G } from './geo';
import { crown, face, hair } from './head';
import { band, collar, flask, frontZ, pendant, strand } from './jewels';
import { bound, cone, ell, fold, len, rbox, smax, smin, ss, stackF, tube, type F, type P3 } from './sdf';

export type Mat = 'skin' | 'face' | 'hair' | 'gold' | 'robe' | 'robe2' | 'trim';
/** One sculpted part. `h` is the full-quality cell size. */
export interface Part { f: F; lo: P3; hi: P3; h: number; mat: Mat; keep?: number; /** Gilded border mask, 1 inside the border. */ trim?: F }
export interface Figure { parts: Part[]; head: { c: P3; s: number; tilt: number }; occ: F; adorn?: (g: G) => void }

const g2 = (v: number, w: number) => Math.exp(-(v / w) * (v / w));

function headParts(c: P3, s: number, tilt: number, tall: number, q: number): { parts: Part[]; all: F } {
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const w = (f: F): F => (x, y, z) => { const Y = (y - c[1]) / s, Z = (z - c[2]) / s; return f((x - c[0]) / s, Y * ct - Z * st, Y * st + Z * ct) * s; };
  const box = (a: P3, b: P3) => ({ lo: [c[0] + a[0] * s, c[1] + a[1] * s, c[2] + a[2] * s] as P3, hi: [c[0] + b[0] * s, c[1] + b[1] * s, c[2] + b[2] * s] as P3 });
  const cr: F = (x, y, z) => crown(x, y, z, tall);
  return {
    parts: [
      { f: w(face), ...box([-0.42, -0.92, -0.5], [0.42, 0.4, 0.56]), h: 0.011 * s * q, mat: 'face', keep: 0.5 },
      { f: w(hair), ...box([-0.4, -0.4, -0.56], [0.4, 0.4, 0.46]), h: 0.02 * s * q, mat: 'hair' },
      { f: w(cr), ...box([-0.5, 0.05, -0.66], [0.5, 0.6 + 0.75 * tall, 0.56]), h: 0.011 * s * q, mat: 'gold', keep: 0.5 },
    ],
    all: bound([c[0], c[1] + 0.1 * s, c[2]], 1.3 * s, w((x, y, z) => Math.min(face(x, y, z), cr(x, y, z)))),
  };
}

/** Hand in a local frame: wrist at origin, fingers toward +y, palm facing +z, thumb toward +x. Length about 1. */
function hand(x: number, y: number, z: number, curl: number, thumb: number): number {
  let d = rbox(x, y - 0.3, z, 0.2, 0.24, 0.065, 0.06);
  d = smin(d, cone(x, y, z, 0, -0.25, 0, 0, 0.15, 0, 0.12, 0.13), 0.08);
  d = smin(d, ell(x - 0.1, y - 0.2, z - 0.04, 0.11, 0.15, 0.07), 0.06);
  const L = [0.3, 0.4, 0.43, 0.39];
  for (let i = 0; i < 4; i++) {
    const fx = -0.155 + i * 0.103, l = L[i], r = i === 0 ? 0.04 : 0.046;
    const c = curl * (1 + (3 - i) * 0.15);
    const mx = fx * 1.04, my = 0.5 + l * 0.55, mz = c * l * 0.4;
    const ex = fx * 1.06, ey = my + l * 0.45 * (1 - c * 0.8), ez = mz + c * l * 0.7;
    d = smin(d, Math.min(cone(x, y, z, fx, 0.48, 0, mx, my, mz, r, r * 0.92), cone(x, y, z, mx, my, mz, ex, ey, ez, r * 0.92, r * 0.75)), 0.025);
  }
  const tx = 0.3 - 0.08 * thumb, tz = 0.08 + 0.14 * thumb;
  d = smin(d, Math.min(cone(x, y, z, 0.14, 0.15, 0.02, 0.27, 0.33, 0.07, 0.065, 0.055), cone(x, y, z, 0.27, 0.33, 0.07, tx, 0.52, tz, 0.055, 0.042)), 0.04);
  return d;
}

/** Place a local function: origin o, local +y along `up`, local +z toward `fwd`. */
function place(f: F, o: P3, up: P3, fwd: P3, s: number, mirror = 1): F {
  const n = (v: P3): P3 => { const l = len(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  const cr = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const Y = n(up), X = n(cr(Y, fwd)), Z = cr(X, Y);
  return (x, y, z) => {
    const a = x - o[0], b = y - o[1], c = z - o[2];
    return f((mirror * (a * X[0] + b * X[1] + c * X[2])) / s, (a * Y[0] + b * Y[1] + c * Y[2]) / s, (a * Z[0] + b * Z[1] + c * Z[2]) / s) * s;
  };
}
const around = (o: P3, r: number) => ({ lo: [o[0] - r, o[1] - r, o[2] - r] as P3, hi: [o[0] + r, o[1] + r, o[2] + r] as P3 });

function foot(x: number, y: number, z: number): number {
  // ankle above origin, toes toward +z, big toe toward -x
  let d = cone(x, y, z, 0, 0.12, 0.02, 0, 0.45, 0, 0.1, 0.11);
  d = smin(d, ell(x, y - 0.1, z + 0.06, 0.1, 0.1, 0.12), 0.06);
  d = smin(d, cone(x, y, z, 0, 0.13, 0.05, 0, 0.07, 0.3, 0.1, 0.08), 0.06);
  d = smin(d, ell(x, y - 0.06, z - 0.3, 0.135, 0.065, 0.12), 0.06);
  for (let i = 0; i < 5; i++) {
    const tx = -0.1 + i * 0.052, r = i === 0 ? 0.036 : 0.026 - i * 0.001;
    d = smin(d, cone(x, y, z, tx, 0.045, 0.36, tx * 1.05, 0.035, 0.47 - i * 0.022, r, r * 0.9), 0.015);
  }
  return Math.max(d, -y);
}

/** Carved cloth ridge: a crisp crest trailing into a long slope. */
const ridge = (t: number) => { const f = t - Math.floor(t); return f < 0.25 ? Math.sin((f / 0.25) * Math.PI * 0.5) : Math.pow(1 - (f - 0.25) / 0.75, 1.6); };

/** Maitreya seated in bhadrasana. Origin under the throne front; soles at y = 0. */
export function maitreya(q = 1): Figure {
  const head = { c: [0, 3.36, 0.03] as P3, s: 0.8, tilt: 0.1 };
  const H = headParts(head.c, head.s, head.tilt, 1.25, q);

  const torso0 = stackF([[1.35, 0.46, 0.34, -0.08], [1.6, 0.47, 0.35, -0.06], [1.95, 0.44, 0.33, -0.05], [2.25, 0.47, 0.33, -0.06], [2.52, 0.53, 0.33, -0.08], [2.7, 0.52, 0.28, -0.1], [2.82, 0.4, 0.23, -0.09], [2.92, 0.24, 0.19, -0.07], [3.02, 0.16, 0.15, -0.05]]);
  const torso: F = (x, y, z) => {
    const ax = Math.abs(x);
    let d = torso0(x, y, z);
    d = smin(d, ell(ax - 0.2, y - 2.5, z - 0.1, 0.25, 0.18, 0.18), 0.15);
    d = smin(d, ell(x, y - 1.98, z - 0.1, 0.32, 0.3, 0.22), 0.15);
    d = smin(d, ell(ax - 0.53, y - 2.64, z + 0.1, 0.18, 0.18, 0.19), 0.16);
    return d;
  };
  // right arm raised in abhaya, left resting forward in varada
  const rArm = tube([[-0.56, 2.66, -0.1, 0.165], [-0.65, 2.35, -0.06, 0.15], [-0.69, 2.06, 0.04, 0.135], [-0.69, 2.1, 0.28, 0.12], [-0.67, 2.2, 0.48, 0.085]], 14);
  const lArm = tube([[0.56, 2.66, -0.1, 0.165], [0.64, 2.35, -0.06, 0.15], [0.67, 2.04, 0.05, 0.135], [0.58, 1.93, 0.35, 0.12], [0.46, 1.88, 0.6, 0.085]], 14);
  const skin: F = (x, y, z) => smin(smin(Math.max(torso(x, y, z), 1.6 - y), rArm(x, y, z), 0.1), lArm(x, y, z), 0.1);

  const rHand = place((x, y, z) => hand(x, y, z, 0.1, 0.25), [-0.67, 2.22, 0.54], [-0.04, 1, 0.1], [0.12, 0, 1], 0.52);
  const lHand = place((x, y, z) => hand(x, y, z, 0.35, 0.6), [0.45, 1.88, 0.66], [-0.3, -0.05, 1], [-0.1, 1, 0.1], 0.52, -1);
  const feet: F = (x, y, z) => foot((Math.abs(x) - 0.34) / 0.85, y / 0.85, (z - 0.74) / 0.85) * 0.85;

  // lower robe over both legs
  const hemAt = (x: number) => 0.22 + 0.03 * Math.sin(x * 14 + 1) + 0.25 * ss(0.58, 0.85, Math.abs(x));
  const legs: F = (x, y, z) => {
    const ax = Math.abs(x);
    let d = cone(ax, y, z, 0.25, 1.52, -0.1, 0.35, 1.53, 0.74, 0.25, 0.2);
    d = smin(d, cone(ax, y, z, 0.35, 1.48, 0.78, 0.35, 0.3, 0.8, 0.195, 0.21), 0.08);
    d = smin(d, ell(x, y - 1.56, z + 0.08, 0.5, 0.3, 0.38), 0.12);
    // cloth stretched between the legs, sagging a little
    d = smin(d, rbox(x, y - 0.88, z - 0.5 - 0.08 * ss(1.5, 0.3, y), 0.36, 0.62, 0.3, 0.08), 0.1);
    // cloth falling beside the legs
    d = smin(d, cone(ax, y, z, 0.42, 1.5, 0.1, 0.62, 0.55, 0.66, 0.17, 0.17), 0.12);
    d = smin(d, rbox(ax - 0.56, y - 1.0, z - 0.55, 0.1 + 0.12 * ss(1.5, 0.5, y), 0.45, 0.18, 0.08), 0.12);
    const ky = 1.56 - y, fr = ss(0.6, 0.85, z);
    // U-shaped folds hanging between the knees
    const sw = ky - 1.6 * x * x + 0.03 * Math.sin(ky * 6 + x * 5);
    let disp = (0.022 + 0.01 * Math.sin(ky * 5 + 1)) * ridge(sw * 4.2 + 0.25 * Math.sin(ky * 4)) * fr * ss(0.36, 0.18, ax) * ss(0.1, 0.3, ky);
    // folds over each shin
    const an = Math.atan2(ax - 0.35, z - 0.76);
    disp += (0.024 + 0.01 * Math.sin(ky * 7 + x)) * ridge((ky - 0.2 * an * an + 0.03 * Math.sin(an * 2 + ky * 5)) * 4 + (x > 0 ? 0.5 : 0.1)) * ss(1.8, 1.0, Math.abs(an)) * ss(0.12, 0.28, ax) * ss(0.15, 0.3, ky);
    disp += 0.04 * fold((ax + z * 0.6) * 8 + 0.4 * Math.sin(y * 2.2)) * ss(0.48, 0.62, ax) * ss(1.6, 1.3, y);
    disp += 0.014 * ridge((z - 0.8 * ax) * 4.5) * ss(1.6, 1.72, y) * ss(0.15, 0.4, z);
    const hem = hemAt(x);
    disp += 0.016 * ss(0.1, 0.08, y - hem);
    return smax(d - disp, hem - y, 0.025);
  };
  const legTrim: F = (x, y) => ss(0.12, 0.06, y - hemAt(x));
  // upper robe over the left shoulder and arm
  const edgeAt = (y: number) => 0.22 + 0.1 * ss(2.85, 2.2, y) - 0.85 * ss(2.2, 1.8, y);
  const robe: F = (x, y, z) => {
    let d = torso(x, y, z) - 0.03;
    d = smin(d, lArm(x, y, z) - 0.04, 0.1);
    d = smin(d, cone(x, y, z, 0.66, 1.98, 0.1, 0.74, 1.5, 0.12, 0.15, 0.2), 0.12);
    d = smin(d, cone(x, y, z, 0.58, 1.9, 0.36, 0.7, 1.55, 0.42, 0.1, 0.13), 0.12);
    const e = edgeAt(y);
    const arm = ss(0.45, 0.6, x);
    d -= 0.02 * ridge((y * 0.8 + 0.9 * x + 0.5 * z) * 4.5) * ss(0.05, 0.2, x - e) * ss(1.9, 2.1, y);
    const sa = Math.atan2(x - 0.7, z - 0.2);
    d -= 0.025 * fold(sa * 3 + 0.5 * Math.sin(y * 3)) * arm * ss(2.05, 1.8, y);
    const cut = z > -0.12 ? e - x : -0.3 - x;
    d -= 0.014 * ss(0.09, 0.07, -cut);
    d = smax(d, cut, 0.015);
    d = smax(d, y - 2.9, 0.03);
    d = smax(d, z - 0.52 - 0.04 * Math.sin(y * 12), 0.02);
    return Math.max(d, 1.45 - y);
  };
  const robeTrim: F = (x, y, z) => Math.max(z > -0.12 ? ss(0.13, 0.06, x - edgeAt(y)) : 0, ss(0.4, 0.47, z - 0.04 * Math.sin(y * 12)));
  const stole: F = (x, y, z) => {
    const c = -0.37 - 0.03 * (2.8 - y) + 0.015 * Math.sin(y * 4);
    let d = torso(x, y, z) - 0.03 - 0.01 * fold((x - c) * 16);
    d = smax(d, Math.abs(x - c) - 0.08, 0.015);
    return Math.max(d, 1.7 - y);
  };
  const body: F = (x, y, z) => torso(x, y, z) - 0.04 * ss(-0.05, 0.15, x - edgeAt(y));
  const adorn = (g: G) => {
    collar(g, torso, 0, 2.98, 0.26, 0.34);
    strand(g, torso, (t) => { const a = (t * 2 - 1) * 1.2; return [Math.sin(a) * 0.4, 2.98 - Math.cos(a) * 0.56]; }, 36, 0.016, 0.04);
    strand(g, body, (t) => { const a = (t * 2 - 1) * 1.25; return [Math.sin(a) * 0.3, 2.9 - Math.cos(a) * 0.92]; }, 56, 0.017);
    pendant(g, 0, 2.56, frontZ(torso, 0, 2.56) + 0.04, 0.07);
    pendant(g, 0, 2.0, frontZ(body, 0, 2.0) + 0.04, 0.075);
    for (const o of [0, 0.04]) band(g, [-0.63, 2.44 + o, -0.07], [0.25, 1, -0.1], 0.158, 0.02);
    for (const o of [0, 0.035]) band(g, [-0.672, 2.18 + o * 0.4, 0.44 + o], [0.1, 0.5, 1], 0.1, 0.016);
    flask(g, 0.37, 1.93, 0.9, 0.95);
  };

  const parts: Part[] = [
    ...H.parts,
    { f: skin, lo: [-0.95, 1.55, -0.55], hi: [0.95, 3.1, 0.8], h: 0.022 * q, mat: 'skin' },
    { f: rHand, ...around([-0.67, 2.44, 0.58], 0.34), h: 0.008 * q, mat: 'skin', keep: 0.4 },
    { f: lHand, ...around([0.39, 1.89, 0.87], 0.34), h: 0.008 * q, mat: 'skin', keep: 0.4 },
    { f: feet, lo: [-0.55, -0.02, 0.55], hi: [0.55, 0.4, 1.2], h: 0.011 * q, mat: 'skin' },
    { f: legs, lo: [-1.05, 0.15, -0.55], hi: [1.05, 1.95, 1.15], h: 0.018 * q, mat: 'robe', trim: legTrim },
    { f: robe, lo: [-0.7, 1.4, -0.6], hi: [1.05, 2.95, 0.75], h: 0.018 * q, mat: 'robe', trim: robeTrim },
    { f: stole, lo: [-0.6, 1.65, -0.55], hi: [-0.2, 3.0, 0.45], h: 0.014 * q, mat: 'trim' },
  ];
  const occ: F = (x, y, z) => Math.min(skin(x, y, z), legs(x, y, z), robe(x, y, z), H.all(x, y, z), rbox(x, y - 0.65, z + 0.1, 0.85, 0.65, 0.6, 0.05));
  return { parts, head, occ, adorn };
}

/** Standing attendant bodhisattva, palms joined. Soles at y = 0. */
export function attendant(q = 1): Figure {
  const head = { c: [0, 3.05, 0.04] as P3, s: 0.56, tilt: 0.1 };
  const H = headParts(head.c, head.s, head.tilt, 1.15, q * 1.2);
  const t0 = stackF([[1.7, 0.3, 0.2, 0], [2.05, 0.26, 0.18, 0.01], [2.3, 0.3, 0.2, 0.01], [2.48, 0.33, 0.19, -0.01], [2.6, 0.28, 0.15, -0.02], [2.7, 0.15, 0.12, -0.01], [2.8, 0.11, 0.11, 0]]);
  const arm = tube([[0.34, 2.48, -0.02, 0.105], [0.4, 2.25, 0.0, 0.095], [0.41, 2.04, 0.06, 0.088], [0.27, 2.08, 0.27, 0.078], [0.08, 2.2, 0.4, 0.056]], 12);
  const torso: F = (x, y, z) => {
    const ax = Math.abs(x);
    let d = t0(x, y, z);
    d = smin(d, ell(ax - 0.12, y - 2.36, z - 0.1, 0.14, 0.11, 0.12), 0.1);
    d = smin(d, ell(ax - 0.33, y - 2.49, z + 0.02, 0.12, 0.12, 0.12), 0.1);
    return d;
  };
  const skin: F = (x, y, z) => {
    const ax = Math.abs(x);
    const d = smin(torso(x, y, z), arm(ax, y, z), 0.06);
    return Math.min(d, foot(ax * 1.5 - 0.2, y * 1.5, z * 1.5 + 0.02) / 1.5);
  };
  const hands = place((x, y, z) => hand(x, y, z, 0.05, 0.5), [0.03, 2.21, 0.42], [0, 1, 0.35], [-1, 0, 0], 0.36, -1);
  const palms: F = (x, y, z) => hands(Math.abs(x), y, z);

  const s0 = stackF([[0.1, 0.4, 0.28, 0], [0.45, 0.32, 0.23, 0], [1.1, 0.31, 0.22, 0.01], [1.6, 0.35, 0.24, 0], [1.95, 0.31, 0.22, 0.01], [2.06, 0.28, 0.2, 0.01]]);
  const skirt: F = (x, y, z) => {
    const ax = Math.abs(x), a = Math.atan2(x, z);
    let d = s0(x, y, z);
    d = smin(d, cone(ax, y, z, 0.15, 1.6, 0.05, 0.14, 0.9, 0.1, 0.17, 0.13), 0.1);
    const fr = ss(0.05, 0.18, z);
    const u = 1.8 - y - 4 * (ax - 0.17) ** 2 + 0.03 * Math.sin(y * 4);
    d -= (0.015 + 0.006 * Math.sin(y * 6 + x * 3)) * ridge(u * 4.5 + 0.2 * Math.sin(y * 5 + x * 4)) * fr * ss(1.75, 1.5, y) * ss(0.06, 0.12, ax);
    d -= 0.022 * fold(a * 4 + 0.4 * Math.sin(y * 2)) * (1 - fr * 0.8) * ss(1.7, 0.5, y);
    // layered overskirt and central sash
    d -= 0.025 * ss(1.15 + 0.5 * ax, 1.2 + 0.5 * ax, y);
    d -= 0.03 * ss(0.09, 0.07, ax) * fr * ss(0.4, 0.45, y);
    d -= 0.02 * g2(y - 2.0, 0.04);
    return smax(d, 0.12 + 0.03 * Math.sin(a * 6) - y, 0.02);
  };
  const scarf = tube([[0.28, 2.6, 0.0, 0.07], [0.45, 2.35, -0.02, 0.09], [0.5, 2.0, 0.08, 0.1], [0.44, 1.5, 0.1, 0.1], [0.42, 0.9, 0.08, 0.1], [0.5, 0.4, 0.1, 0.11], [0.62, 0.14, 0.14, 0.08]], 18);
  const shawl: F = (x, y, z) => {
    const ax = Math.abs(x);
    let d = torso(x, y, z) - 0.025;
    d = smin(d, arm(ax, y, z) - 0.03, 0.06);
    d = smin(d, cone(ax, y, z, 0.4, 2.02, 0.1, 0.42, 1.55, 0.12, 0.1, 0.12), 0.08);
    d -= 0.01 * ridge((y + ax * 0.7) * 7);
    d = smax(d, (z > 0 ? 0.12 + 0.08 * ss(2.65, 2.2, y) : -1) - ax, 0.02);
    d = smax(d, 1.5 - y, 0.02);
    d = smax(d, Math.min(z - 0.27, 0.3 - ax), 0.02);
    d = smax(d, y - 2.7, 0.03);
    let r = scarf(ax, y, 0.08 + (z - 0.08) * 1.8) / 1.4;
    r -= 0.014 * fold(ax * 16 + y * 1.5 + z * 6);
    return smin(d, r, 0.06);
  };
  const adorn = (g: G) => {
    collar(g, torso, 0, 2.74, 0.16, 0.24, 1.2, 9);
    strand(g, s0, (t) => { const x = (t * 2 - 1) * 0.26; return [x, 1.62 + 3.5 * x * x]; }, 28, 0.014, 0.035, 0.05);
    strand(g, s0, (t) => [((t * 2 - 1) * 0.27), 1.98], 24, 0.016, 0, 0.02);
    pendant(g, 0, 1.95, frontZ(s0, 0, 1.95) + 0.05, 0.055);
  };
  const parts: Part[] = [
    ...H.parts,
    { f: skin, lo: [-0.6, -0.02, -0.3], hi: [0.6, 2.9, 0.55], h: 0.02 * q, mat: 'skin' },
    { f: palms, ...around([0, 2.35, 0.48], 0.25), h: 0.008 * q, mat: 'skin', keep: 0.4 },
    { f: skirt, lo: [-0.55, 0.05, -0.42], hi: [0.55, 2.15, 0.42], h: 0.018 * q, mat: 'robe2' },
    { f: shawl, lo: [-0.85, 0.0, -0.35], hi: [0.85, 2.8, 0.45], h: 0.016 * q, mat: 'robe2' },
  ];
  return { parts, head, adorn, occ: (x, y, z) => Math.min(skin(x, y, z), skirt(x, y, z), shawl(x, y, z), H.all(x, y, z)) };
}
