// Street furniture fitted to the photos of Cecil Street. Model space as in cecil-bake: x along the
// street, y up, -x toward approaching drivers.
import { clamp, type Mesh, type UV, type V } from './mesh';
import { cell } from './signs';

const TAU = Math.PI * 2;
const ground = (m: Mesh, light = 0) => { const y0 = m.origin; m.occ((p) => 0.5 + 0.5 * clamp((p[1] - y0) / 0.45)).lit(light); };

/** Wraps a picture around part of a cylinder. */
function wrap(m: Mesh, rect: readonly number[], r: number, y0: number, y1: number, a0: number, a1: number, n: number, mat = 'sign') {
  m.use(mat);
  for (let i = 0; i < n; i++) {
    const A = a0 + ((a1 - a0) * i) / n, B = a0 + ((a1 - a0) * (i + 1)) / n, M = (A + B) / 2;
    // Seen from outside, the reader's right runs toward falling angles.
    const ua = rect[2]! + ((rect[0]! - rect[2]!) * i) / n, ub = rect[2]! + ((rect[0]! - rect[2]!) * (i + 1)) / n;
    const P = (a: number, y: number): V => [Math.cos(a) * r, y, Math.sin(a) * r];
    const uv: UV[] = [[ua, rect[1]!], [ub, rect[1]!], [ub, rect[3]!], [ua, rect[3]!]];
    m.poly([P(A, y0), P(B, y0), P(B, y1), P(A, y1)], [Math.cos(M), 0, Math.sin(M)], uv);
  }
}

/**
 * Public litter bin: fluted body on a dark foot, steel bands, a hood open on two sides over a dark
 * liner, domed lid and an ashtray. Mouths face along z. `cased` widens the hood to cover the plain bin
 * of the Frasers Tower model; `k` scales the whole bin across.
 */
export function bin(m: Mesh, k = 1, cased = false) {
  const body = 'cfbin', i0 = m.mat.length, n = 16;
  ground(m);
  m.use('dark').lathe(0, 0, 0, [[0.282, -0.1], [0.29, 0.07], [0.3, 0.08]], n);
  m.use(body).lathe(0, 0, 0, [[0.295, 0.07], [0.31, 0.6]], n);
  if (!m.far) {
    // Raised flutes around the body.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, c = Math.cos(a), s = Math.sin(a);
      m.use(body, i % 2 ? 1.1 : 1.18).beam([c * 0.297, 0.14, s * 0.297], [c * 0.309, 0.54, s * 0.309], 0.045, 0.02, [-s, 0, c]);
    }
    m.use('cfpost2');
    m.lathe(0, 0, 0, [[0.312, 0.1], [0.314, 0.14]], n);
    m.lathe(0, 0, 0, [[0.322, 0.54], [0.323, 0.58]], n);
  }
  // Rim under the mouth.
  m.use(body, 0.85).lathe(0, 0, 0, [[0.31, 0.58], [0.33, 0.6], [0.33, 0.65], [0.26, 0.66]], n);
  // Liner in shadow.
  m.occ(0).use('black', 0.6).lathe(0, 0, 0, [[0.255, 0.64], [0.255, 0.88]], 12);
  m.occ(0.9);
  const lid = cased ? 0.375 : 0.335, hood = cased ? 0.365 : 0.325;
  for (const a of [0, Math.PI]) {
    const w = cased ? 0.95 : 0.8;
    m.use(body).lathe(0, 0, 0, cased ? [[0.33, 0.6], [hood, 0.64], [hood, 0.88]] : [[hood, 0.64], [hood, 0.88]], 5, [a - w, a + w]);
    if (!m.far) for (const e of [-1, 1]) {
      const b = a + e * w, c = Math.cos(b), s = Math.sin(b);
      m.use('cfpost2').poly([[c * 0.25, 0.65, s * 0.25], [c * hood, 0.65, s * hood], [c * hood, 0.88, s * hood], [c * 0.25, 0.88, s * 0.25]], [-s * e, 0, c * e]);
    }
  }
  // Lid.
  m.use(body, 0.8).lathe(0, 0, 0, [[0.25, 0.86], [lid, 0.86]], n);
  m.use(body, 1.08).lathe(0, 0, 0, m.far ? [[lid, 0.86], [lid - 0.02, 0.96], [0.2, 1.06], [0, 1.08]] : [[lid, 0.86], [lid + 0.005, 0.9], [lid - 0.02, 0.95], [lid - 0.06, 1.0], [0.23, 1.045], [0.15, 1.07]], n);
  if (!m.far) {
    m.use('steel').lathe(0, 0, 0, [[0.15, 1.07], [0.14, 1.085], [0.12, 1.085]], 12);
    m.use('black').lathe(0, 0, 0, [[0.12, 1.08], [0, 1.075]], 12);
    for (const a of [Math.PI / 2, -Math.PI / 2]) wrap(m, cell('label'), 0.327, 0.32, 0.49, a - 0.28, a + 0.28, 3);
  }
  if (k !== 1) for (let i = i0; i < m.mat.length; i++) { m.pos[i * 3] *= k; m.pos[i * 3 + 2] *= k; m.pos[i * 3 + 1] *= 0.95; }
}

/** Round grey bollard with a wrapped chevron band. */
export function bollard(m: Mesh, r = 0.095, light = 0) {
  ground(m, light);
  m.use('dark').lathe(0, 0, 0, [[r + 0.045, -0.15], [r + 0.045, 0.04], [r, 0.05]], 10);
  m.use('cfpost2').lathe(0, 0, 0, [[r, 0.04], [r, 1.01], [r * 0.85, 1.05], [r * 0.4, 1.07], [0, 1.075]], 12);
  wrap(m, cell('band'), r + 0.006, 0.6, 0.92, 0, TAU, m.far ? 6 : 12);
}

/** Sign on a pole facing drivers (-x). */
function pole(m: Mesh, h: number, z = 0, r = 0.04) {
  m.use('steel').tube([0.05, -0.2, z], [0.05, h, z], r, r, 8, true);
  if (!m.far) m.use('concrete').lathe(0.05, 0, z, [[0.12, -0.1], [0.1, 0.05], [r, 0.07]], 8);
}
function board(m: Mesh, name: string, y: number, w: number, h: number, mat = 'sign') {
  m.use('grey').box(-0.01, y - h / 2, -w / 2, 0.015, y + h / 2, w / 2, '');
  m.sign(cell(name), [-0.016, y, 0], [0, 0, 1], w, h, mat);
}

/** No-crossing sign with its arrow plate (LTA 1014 and 4006). */
export function noCrossing(m: Mesh) {
  ground(m); pole(m, 2.75);
  m.use('grey').tube([0.01, 2.45, 0], [-0.01, 2.45, 0], 0.33, 0.33, 18, true);
  m.disc(cell('noped'), [-0.016, 2.45, 0], [0, 0, 1], 0.33);
  board(m, 'arrow', 1.95, 0.66, 0.22);
}

/** Blue bus lane board on two poles (LTA 3001). */
export function busLane(m: Mesh) {
  ground(m);
  for (const z of [-0.4, 0.4]) pole(m, 3.5, z, 0.05);
  board(m, 'lane', 2.9, 1.2, 1.44);
  if (!m.far) { m.use('steel'); for (const y of [2.5, 3.3]) m.box(0.015, y - 0.03, -0.55, 0.05, y + 0.03, 0.55, ''); }
}

/** Control cabinet on a plinth, doors toward -z. */
export function cabinet(m: Mesh, w = 1.0, h = 1.3, d = 0.5) {
  ground(m);
  m.use('concrete').box(-w / 2 - 0.08, -0.3, -d / 2 - 0.08, w / 2 + 0.08, 0.15, d / 2 + 0.08);
  m.use('cab').box(-w / 2, 0.15, -d / 2, w / 2, 0.15 + h, d / 2);
  m.use('grey').box(-w / 2 - 0.04, 0.15 + h, -d / 2 - 0.04, w / 2 + 0.04, 0.21 + h, d / 2 + 0.04, '');
  m.sign(cell('cab'), [0, 0.15 + h / 2, -d / 2 - 0.006], [1, 0, 0], w - 0.04, h - 0.04);
  if (!m.far) { m.use('cflouvre'); for (const s of [-1, 1]) m.poly([[s * (w / 2 + 0.005), 0.4, -0.15], [s * (w / 2 + 0.005), 0.4, 0.15], [s * (w / 2 + 0.005), 0.75, 0.15], [s * (w / 2 + 0.005), 0.75, -0.15]], [s, 0, 0]); }
}
