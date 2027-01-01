// Small modelling helpers for kerbside geometry.
import { hash } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import { SURFACE_ID } from '../kit/surfaces';

export type V = number[];
export const UP = [0, 1, 0], DOWN = [0, -1, 0];

export class Sculpt {
  constructor(readonly m: MeshBuilder) {}
  use(sid: number, r = 1, g = r, b = r) { const m = this.m; m.sid = sid; m.r = r; m.g = g; m.b = b; m.ao = 1; return this; }
  /** Flat quad facing roughly along `n`. */
  q(a: V, b: V, c: V, d: V, n: V, uv: V = [0, 0, 1, 0, 1, 1, 0, 1], ao: V | number = 1) {
    const m = this.m;
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-10) return;
    nx /= l; ny /= l; nz /= l;
    const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const A = typeof ao === 'number' ? null : ao, k = A ? 1 : (ao as number);
    m.ao = A ? A[0] : k; const i = m.v(a[0], a[1], a[2], nx, ny, nz, uv[0], uv[1]);
    m.ao = A ? A[1] : k; m.v(b[0], b[1], b[2], nx, ny, nz, uv[2], uv[3]);
    m.ao = A ? A[2] : k; m.v(c[0], c[1], c[2], nx, ny, nz, uv[4], uv[5]);
    m.ao = A ? A[3] : k; m.v(d[0], d[1], d[2], nx, ny, nz, uv[6], uv[7]);
    if (flip) { m.tri(i, i + 2, i + 1); m.tri(i, i + 3, i + 2); } else { m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3); }
  }
  /** Quad shaded smoothly from normal `n0` on edge a-b to `n1` on edge d-c. */
  smooth(a: V, b: V, c: V, d: V, n0: V, n1: V, uv: V, ao: V) {
    const m = this.m;
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-20) return;
    const flip = nx * (n0[0] + n1[0]) + ny * (n0[1] + n1[1]) + nz * (n0[2] + n1[2]) < 0;
    m.ao = ao[0]; const i = m.v(a[0], a[1], a[2], n0[0], n0[1], n0[2], uv[0], uv[1]);
    m.ao = ao[1]; m.v(b[0], b[1], b[2], n0[0], n0[1], n0[2], uv[2], uv[3]);
    m.ao = ao[2]; m.v(c[0], c[1], c[2], n1[0], n1[1], n1[2], uv[4], uv[5]);
    m.ao = ao[3]; m.v(d[0], d[1], d[2], n1[0], n1[1], n1[2], uv[6], uv[7]);
    if (flip) { m.tri(i, i + 2, i + 1); m.tri(i, i + 3, i + 2); } else { m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3); }
  }
}

/** Maps (u along, o outward, h up) to world. */
export type Map3 = (u: number, o: number, h: number) => V;
export const dirOf = (P: Map3, du: number, dO: number, dh = 0): V => { const a = P(0, 0, 0), b = P(du, dO, dh); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };

/** Block with chamfered top edges. `cell` is the uv origin and size of the top. */
export function block(S: Sculpt, P: Map3, u0: number, u1: number, o0: number, o1: number, top: number, bot: number, ch: number, cell: V, sides = true, turned = false) {
  const [cu, cv, cw, chh] = cell;
  // turned: texture v runs along the block, as kerb textures expect
  const T4 = (t: V) => (turned ? [t[1], t[0], t[3], t[2], t[5], t[4], t[7], t[6]] : t);
  const A = P(u0 + ch, o0 + ch, top), B = P(u1 - ch, o0 + ch, top), C = P(u1 - ch, o1 - ch, top), D = P(u0 + ch, o1 - ch, top);
  S.q(A, B, C, D, UP, T4([cu, cv, cu + cw, cv, cu + cw, cv + chh, cu, cv + chh]));
  const mid = P((u0 + u1) / 2, (o0 + o1) / 2, top), y = top - ch;
  const T = [A, B, C, D], E = [P(u0, o0, y), P(u1, o0, y), P(u1, o1, y), P(u0, o1, y)];
  const F = sides ? [P(u0, o0, bot), P(u1, o0, bot), P(u1, o1, bot), P(u0, o1, bot)] : E;
  const uv = T4([cu, cv, cu + cw, cv, cu + cw, cv + (turned ? 0.05 : 0.02), cu, cv + (turned ? 0.05 : 0.02)]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) & 3, n = [(E[i][0] + E[j][0]) / 2 - mid[0], 0, (E[i][2] + E[j][2]) / 2 - mid[2]];
    if (ch > 0) S.q(E[i], E[j], T[j], T[i], [n[0], 0.5, n[2]], uv, [0.8, 0.8, 1, 1]);
    if (sides) S.q(F[i], F[j], E[j], E[i], n, uv, [0.5, 0.5, 0.8, 0.8]);
  }
}

/** The same frame turned and shifted slightly about (cu, co), as hand-set units sit. */
export function askew(P: Map3, cu: number, co: number, k: number, turn = 0.012, shift = 0.006, tilt = 0.006): Map3 {
  const a = (hash(k, 71) - 0.5) * 2 * turn, c = Math.cos(a), s = Math.sin(a);
  const du = (hash(k, 72) - 0.5) * 2 * shift, dO = (hash(k, 73) - 0.5) * 2 * shift, tu = (hash(k, 74) - 0.5) * 2 * tilt, to = (hash(k, 75) - 0.5) * 2 * tilt;
  return (u, o, h) => { const x = u - cu, y = o - co; return P(cu + x * c - y * s + du, co + x * s + y * c + dO, h + x * tu + y * to); };
}

/** Cast iron in service: dusty, faintly rusted, each casting a little different. */
export function iron(S: Sculpt, t: number, k: number) {
  const v = t * (0.85 + 0.3 * hash(k, 81)), rust = hash(k, 82);
  return S.use(SURFACE_ID.castIron, v * (1.04 + 0.16 * rust), v, v * (0.95 - 0.1 * rust));
}

/** uv window inside one 0.6 x 0.3 m cell of the slab textures. */
export function cellUV(k: number): V {
  const row = Math.floor(hash(k, 3) * 8), col = Math.floor(hash(k, 4) * 4);
  return [col * 0.6 - (row % 2 ? 0 : 0.3) + 0.06, row * 0.3 + 0.04, 0.48, 0.22];
}

/** Square access cover with a raised frame and studs. */
export function cover(S: Sculpt, P0: Map3, h: number, half = 0.3, studs = 4) {
  const o = P0(0, 0, 0), k = Math.round(o[0] * 10) * 31 + Math.round(o[2] * 10), P = askew(P0, 0, 0, k, 0.015, 0.004, 0.004);
  // concrete haunching round the frame
  const t = 0.55 + 0.2 * hash(k, 3), H = half + 0.1;
  S.use(SURFACE_ID.concreteWeathered, t, t * 0.99, t * 0.97).q(P(-H, -H, h - 0.006), P(H, -H, h - 0.006), P(H, H, h - 0.006), P(-H, H, h - 0.006), UP, [0.2, 0.2, 1, 0.2, 1, 1, 0.2, 1], 0.85);
  block(iron(S, 1.1, k), P, -half - 0.04, half + 0.04, -half - 0.04, half + 0.04, h + 0.006, h - 0.03, 0.012, [0, 0, 0.7, 0.7]);
  block(iron(S, 1.6, k), P, -half, half, -half, half, h + 0.011, h, 0.01, [0, 0, 0.6, 0.6], false);
  // lifting slots
  S.use(SURFACE_ID.rubber, 0.5);
  for (const g of [-1, 1]) { const u = g * (half - 0.05); S.q(P(u - 0.012, -0.04, h + 0.013), P(u + 0.012, -0.04, h + 0.013), P(u + 0.012, 0.04, h + 0.013), P(u - 0.012, 0.04, h + 0.013), UP, undefined, 0.4); }
  if (!studs) return;
  iron(S, 2.1, k);
  const pitch = (half * 1.5) / studs;
  const c = P(0, 0, 0), A = P(0.02, 0, 0), B = P(0, 0.02, 0);
  for (let i = 0; i < studs; i++) for (let j = 0; j < studs; j++) {
    const q = P((i - (studs - 1) / 2) * pitch, (j - (studs - 1) / 2) * pitch, h + 0.011);
    stud(S.m, q[0], q[1], q[2], A[0] - c[0], A[2] - c[2], B[0] - c[0], B[2] - c[2], 0.007);
  }
}

/** Low stud standing on y, shaded as a dome. (ax, az) and (bx, bz) are its half extents. */
export function stud(m: MeshBuilder, x: number, y: number, z: number, ax: number, az: number, bx: number, bz: number, h: number) {
  const l = Math.hypot(ax, az) || 1, base = m.vertexCount;
  m.ao = 0.72;
  for (let i = 0; i < 4; i++) {
    const ox = ax * SX[i] + bx * SZ[i], oz = az * SX[i] + bz * SZ[i];
    m.v(x + ox, y - 0.002, z + oz, (ox / l) * 0.55, 0.62, (oz / l) * 0.55, 0.1, 0.1);
  }
  m.ao = 1;
  m.v(x, y + h, z, 0, 1, 0, 0.11, 0.11);
  const flip = ax * bz - az * bx > 0;
  for (let i = 0; i < 4; i++) { const j = (i + 1) & 3; if (flip) m.tri(base + j, base + i, base + 4); else m.tri(base + i, base + j, base + 4); }
}
const SX = [-1, 1, 1, -1], SZ = [-1, -1, 1, 1];
