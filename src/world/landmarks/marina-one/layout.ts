/**
 * Plan and heights of Marina One in the local frame: +X toward Marina Way, -Z toward Commerce Street.
 * Both halves are authored on the +Z side (West Tower and Park Tower) and mirrored for the -Z side.
 */
import type { Vec2, Vec3 } from '../_kit/meta';

export type P2 = [number, number];
export const FRAME = { origin: [-2.71, 4, 632.38] as Vec3, rotationY: -0.5538 };
/** The real plan sits slightly toward -Z of the site anchor. */
export const MID = -0.5;

export const rect = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const place = (p: readonly Vec2[], side: number): P2[] => p.map(([x, z]) => [x, MID + z * side]);

// ---- offices
export const OF = 4.8;
export const O = {
  x0: -82.4, x1: -1.8, z0: 17.8, z1: 86,
  /** Notch at the outer corner holding the glass core and the mast. */
  nx: -58.8, nz: 64.5,
  core: [-78.4, 65.5, -66, 82] as const,
  mast: [-62.2, 79] as P2,
  stair: [2.4, 75] as P2,
  lobby: 9 * OF, garden0: 21 * OF, garden1: 23 * OF, bridge0: 35 * OF, bridge1: 38 * OF,
  roof: 42 * OF, coreTop: 207, crown: 216, tip: 225.5, stairTop: 209,
};
/** Sky bridge and low link between the office towers, in half-plan x. */
export const BRIDGE = { x0: -76, x1: -50 };
export const LINK = { x0: -78, x1: -33, top: 2 * OF };

// ---- residences
export const RF = 3.6;
export const R = {
  x0: 29, xm: 55, x1: 81, z0: 11, zm: 60, z1: 86.5,
  base: 5 * RF, roof: 35 * RF, top: 140.7,
};
/** Low bridge carrying the pool between the residential towers. */
export const DECK = { x0: 60, x1: 78, y0: 9, top: 14.4 };

/** Drive path through the courtyard, Commerce Street to Park Street. */
export const PATH: P2[] = [[19.8, -92], [19.5, -80], [18, -45], [17, 0], [16.8, 50], [17.5, 93]];
export const PATH_W = 12;
export const GROUND = 0.08;
export const PLAZA = rect(-85, -90, 84, 90);
/** Lowest of the free louvre ribbons spanning the gaps above the path. */
export const RIBBON0 = 5 * OF;

type Curve = (t: number, off: number) => P2;
function bezier(a: Vec2, c: Vec2, d: Vec2, e: Vec2, sign: number): Curve {
  return (t, off) => {
    const u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const P = [a, c, d, e];
    let x = 0, z = 0;
    for (let i = 0; i < 4; i++) { x += w[i] * P[i][0]; z += w[i] * P[i][1]; }
    const k = [u * u, 2 * u * t, t * t];
    let dx = 0, dz = 0;
    for (let i = 0; i < 3; i++) { dx += k[i] * (P[i + 1][0] - P[i][0]); dz += k[i] * (P[i + 1][1] - P[i][1]); }
    const l = Math.hypot(dx, dz);
    return [x + (sign * dz / l) * off, z - (sign * dx / l) * off];
  };
}
const sample = (f: Curve, n: number, off: (t: number) => number): P2[] => Array.from({ length: n + 1 }, (_, i) => f(i / n, off(i / n)));

const oc = bezier([-33.4, O.z0], [-32, 34], [-14, 40], [O.x1, 54], 1);
const hc = bezier([R.xm + 3, R.z0], [R.xm - 6, 40], [R.xm + 4, R.zm + 2], [R.x0, R.zm + 1], -1);
const taper = (t: number) => Math.sqrt(Math.sin(Math.PI * t));

/** Inner edge of an office tower, from the gap side to the courtyard side. `off` pushes it into the courtyard. */
export const officeCurve = (n: number, off = 0, wave = 0, phase = 0) => sample(oc, n, (t) => taper(t) * (off + wave * Math.sin(t * 7 + phase)));
export const officeOuter: P2[] = [[O.x1, 54], [O.x1, O.z1], [O.nx, O.z1], [O.nx, O.nz], [O.x0, O.nz], [O.x0, O.z0], [-33.4, O.z0]];
export const officeRing = (n: number, off = 0): P2[] => [...officeCurve(n, off), ...officeOuter.slice(1, -1)];

/** Inner edge of a residential tower, from the gap side to the courtyard side. */
export const homeCurve = (n: number, off = 0, wave = 0, phase = 0) => sample(hc, n, (t) => taper(t) * (off + wave * Math.sin(t * 8 + phase)));
export const homeOuter: P2[] = [[R.x0, R.zm + 1], [R.x0, R.z1], [R.x1, R.z1], [R.x1, R.z0], [R.xm + 3, R.z0]];
export const homeRing = (n: number, off = 0): P2[] => [...homeCurve(n, off), ...homeOuter.slice(1, -1)];

/** The inner facades lean into the courtyard near the top. */
export const officeBulge = (y: number) => -3 + 7 * Math.min(1, Math.max(0, (y - 100) / 90)) ** 1.5;
export const homeBulge = (y: number) => -1 + 6 * Math.min(1, Math.max(0, (y - 60) / 60)) ** 1.5;

/** Free ribbon across the gap between an office and a residential tower. `k` in -1..1 swings its sweep. */
export const ribbonCurve = (n: number, off = 0, k = 0, s = 0) =>
  sample(bezier([O.x1, 54], [6, 60 + 6 * k + 3 * s], [20, 68 + 6 * k - 3 * s], [R.x0, R.zm + 1], 1), n, (t) => (0.5 + 0.5 * taper(t)) * off);
/** Like officeCurve and homeCurve, but holding some depth at the ends so louvres do not pinch to a point. */
const hold = (t: number) => 0.4 + 0.6 * taper(t);
export const officeLedge = (n: number, base: number, off: number, wave = 0, phase = 0) => sample(oc, n, (t) => taper(t) * base + hold(t) * (off + wave * Math.sin(t * 7 + phase)));
export const homeLedge = (n: number, base: number, off: number, wave = 0, phase = 0) => sample(hc, n, (t) => taper(t) * base + hold(t) * (off + wave * Math.sin(t * 8 + phase)));

/** Centre of the drive path at z. */
export function pathX(z: number) {
  for (let i = 1; i < PATH.length; i++) if (z <= PATH[i][1]) {
    const [x0, z0] = PATH[i - 1], [x1, z1] = PATH[i];
    return x0 + ((x1 - x0) * Math.max(0, z - z0)) / (z1 - z0);
  }
  return PATH[PATH.length - 1][0];
}
/** Keep hard landscape this far from the path centre. */
export const CLEAR = PATH_W / 2 + 1.6;

// ---- Green Heart terraces, in the landmark frame

/** Smooth closed outline through control points. */
function loop(c: readonly Vec2[], n: number): P2[] {
  const m = c.length, out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const f = (i / n) * m, k = Math.floor(f), t = f - k;
    const [a, b, d, e] = [-1, 0, 1, 2].map((j) => c[(k + j + m) % m]);
    const q = (j: 0 | 1) => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t * t * t);
    out.push([q(0), q(1)]);
  }
  return out;
}
/** Shrink an outline toward its centre by roughly `d` metres, more on one flank so the steps wander. */
function inset(r: readonly P2[], c: P2, d: number, lean: number, ph: number): P2[] {
  return r.map(([x, z]) => {
    const dx = x - c[0], dz = z - c[1], l = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    const k = Math.max(0.15, 1 - (d * (1 + lean * Math.sin(a + ph))) / l);
    return [c[0] + dx * k, c[1] + dz * k];
  });
}

export interface Bed { ring: P2[]; y: number; c: P2; group: number; step: number; top: boolean }
type BedSpec = { c: P2; pts: P2[]; steps: number[]; gap: number; ph: number };
/** Single-step bed with rounded corners. */
function oblong(x0: number, za: number, x1: number, zb: number, y: number): BedSpec {
  const z0 = Math.min(za, zb), z1 = Math.max(za, zb), k = 0.7, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  return { c: [cx, cz], pts: [[x0 + k, z0], [cx, z0], [x1 - k, z0], [x1, z0 + k], [x1, cz], [x1, z1 - k], [x1 - k, z1], [cx, z1], [x0 + k, z1], [x0, z1 - k], [x0, cz], [x0, z0 + k]], steps: [y], gap: 0, ph: 0 };
}
const BEDS: BedSpec[] = [
  // West garden in front of the link.
  { c: [-17, 0], pts: [[-28, -14], [-20, -22], [-9, -19], [-5, -8], [-8, 2], [-5, 13], [-12, 22], [-24, 20], [-29, 6]], steps: [0.5, 1.3, 2.2, 3.1], gap: 2.6, ph: 2.6 },
  // Flanking beds west of the path.
  { c: [0, -30], pts: [[-6, -40], [2, -45], [8, -38], [8.5, -26], [6, -15], [0, -13], [-5, -20], [-9, -30]], steps: [0.5, 1.15], gap: 2.2, ph: 0.4 },
  { c: [-1, 30], pts: [[-7, 30], [-4, 19], [1, 13], [6.5, 16], [8, 28], [7.5, 39], [1, 45], [-6, 40]], steps: [0.5, 1.15], gap: 2.2, ph: -0.3 },
  // East gardens in the hollows of the residential towers.
  { c: [40, -24], pts: [[28, -38], [36, -45], [46, -40], [52, -28], [53, -14], [47, -6], [37, -7], [29, -14], [27.5, -26]], steps: [0.5, 1.25, 2.0, 2.8], gap: 2.5, ph: 3.3 },
  { c: [40, 23], pts: [[29, 13], [37, 6], [47, 5], [53, 13], [52, 27], [46, 39], [36, 44], [28, 37], [27.5, 25]], steps: [0.5, 1.25, 2.0, 2.8], gap: 2.5, ph: 3.0 },
  // Entrance beds along the approaches, and raised beds in the notches at the outer office corners.
  ...[-1, 1].flatMap((s) => {
    const e = s < 0 ? 1.6 : 0, z = (v: number) => MID + v * s;
    return [
      oblong(6.0, z(48), 9.0 + e, z(69), 0.5),
      oblong(6.0, z(71.5), 9.4 + e, z(88.6), 0.55),
      oblong(0.4, z(82.2), 5.6, z(88.6), 0.55),
      oblong(25.2 + e, z(51), 27.4 + e, z(60), 0.45),
      oblong(-68, z(84.6), -56.5, z(88.8), 0.55),
    ];
  }),
];
export const TERRACES: Bed[] = BEDS.flatMap((b, group) => {
  const base = loop(b.pts, b.steps.length > 1 ? 36 : 16);
  return b.steps.map((y, step) => {
    const ring = step ? inset(base, b.c, b.gap * step, 0.45, b.ph) : base;
    const c: P2 = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
    return { ring, y, c, group, step, top: step === b.steps.length - 1 };
  });
});
export const inRing = (x: number, z: number, r: readonly Vec2[]) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
/** Height of the planted ground at a point, or 0 on paving. */
export const bedAt = (x: number, z: number) => TERRACES.reduce((y, t) => (t.y > y && inRing(x, z, t.ring) ? t.y : y), 0);

/** Timber benches set against the lowest terrace walls: centre and outward direction. */
export const BENCHES: { p: P2; n: P2 }[] = [];
for (const t of TERRACES) if (t.step === 0 && t.ring.length > 20) for (let i = 3; i < t.ring.length; i += 9) {
  const a = t.ring[i - 1], c = t.ring[(i + 1) % t.ring.length], q = t.ring[i];
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
  let n: P2 = [(c[1] - a[1]) / l, -(c[0] - a[0]) / l];
  if (n[0] * (q[0] - t.c[0]) + n[1] * (q[1] - t.c[1]) < 0) n = [-n[0], -n[1]];
  const p: P2 = [q[0] + n[0] * 0.45, q[1] + n[1] * 0.45];
  if (Math.abs(p[0] - pathX(p[1])) > CLEAR + 0.6) BENCHES.push({ p, n });
}

/** Bollard lights along both kerbs of the path. */
export const BOLLARDS: P2[] = [];
for (let z = -86, i = 0; z <= 86; z += 9, i++) for (const s of [-1, 1]) {
  const zz = z + (s > 0 ? 4.5 : 0), x = pathX(zz) + s * (PATH_W / 2 + 1.0);
  if (Math.abs(zz) < 89 && !bedAt(x, zz)) BOLLARDS.push([x, zz]);
}
/** Garden lamp posts on the walks between the beds. */
export const POSTS: P2[] = [[-2, -6], [-2, 7], [-30.5, -16], [-30.5, 16], [-14, -27], [-14, 27], [30, -1], [44, 0], [55, -1], [31, -52], [30, 50], [27.3, -78], [26.2, 78]];
/** Uplights in the beds, aimed into the trees. */
export const UPLIGHTS: Vec3[] = TERRACES.filter((t) => t.ring.length > 20 && (t.top || t.step === 1)).flatMap((t) =>
  [0, 1, 2, 3].map((i): Vec3 => { const q = t.ring[(i * 9 + t.step * 4) % t.ring.length]; return [t.c[0] + (q[0] - t.c[0]) * 0.86, t.y, t.c[1] + (q[1] - t.c[1]) * 0.86]; }));
