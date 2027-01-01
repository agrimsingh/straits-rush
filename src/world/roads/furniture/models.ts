import type { Lod, PropDef } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { back, bar, bevel, front, lathe, over, panel, pipe, shrub, spike, turned, under, walls } from './shape';
import { SIZES, type SmallKind } from './specs';

// Small street objects, LOD0 unless noted.

export const TAXI_BOARD = { w: 0.9, h: 0.7, y: 2.05, t: 0.06 };

function taxi(m: MeshBuilder, lod: Lod) {
  const { w, h, y, t } = TAXI_BOARD;
  m.use('paint', 0x9ea3a6);
  if (lod) spike(m, 0, -0.2, 0, 0.06, y + 0.2);
  else for (const s of [-1, 1]) m.cyl(s * 0.3, -0.3, 0, 0.035, 0.035, y + 0.35, 6, false);
  m.use('paint', 0x2a2c2c); m.box(0, y, 0, w + 0.04, h + 0.04, t, true);
  if (lod) { m.use('paint', 0xd8b030); front(m, 0, y + 0.3, -0.04, 0.5, 0.14); back(m, 0, y + 0.3, 0.04, 0.5, 0.14); return; }
  m.groundAO(0, 0, 0.8, 0.6);
}

function bollard(m: MeshBuilder) {
  m.use('paint', 0x55595c);
  lathe(m, 0, 0, [[0.075, -0.2], [0.075, 0.82], [0.055, 0.88], [0, 0.9]], 8);
  m.use('steel', 0xffffff); m.cyl(0, 0.68, 0, 0.078, 0.078, 0.06, 8, false);
  m.groundAO(0, 0, 0.5, 0.6);
}
function chevron(m: MeshBuilder) {
  m.use('paint', 0x74787a);
  lathe(m, 0, 0, [[0.08, -0.2], [0.08, 0.82], [0.06, 0.88], [0, 0.9]], 8);
  m.use('rubber'); m.cyl(0, 0.48, 0, 0.083, 0.083, 0.3, 8, false);
  m.use('paint', 0xe8b020);
  // two downward chevrons on each face
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const y of [0.5, 0.64]) for (const s of [0.045, -0.045]) {
    const P = (u: number, v: number) => [ax * 0.086 - az * u, v, az * 0.086 + ax * u];
    face2(m, [P(0, y), P(s, y + 0.04), P(s, y + 0.09), P(0, y + 0.05)], ax, az);
  }
  m.groundAO(0, 0, 0.4, 0.65);
}
/** Quad wound to face (nx, nz). */
function face2(m: MeshBuilder, q: number[][], nx: number, nz: number) {
  const [a, b, , d] = q;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const k = (uy * vz - uz * vy) * nx + (ux * vy - uy * vx) * nz;
  if (k > 0) m.quad(q[0], q[1], q[2], q[3]); else m.quad(q[0], q[3], q[2], q[1]);
}
function bollardStone(m: MeshBuilder) {
  m.use('granite', 0xc8c4bc);
  lathe(m, 0, 0, [[0.2, -0.25], [0.18, 0.62], [0.14, 0.74], [0, 0.8]], 8);
  m.groundAO(0, 0, 0.5, 0.6);
}

function bin(m: MeshBuilder) {
  m.use('rubber'); m.cyl(0, -0.15, 0, 0.24, 0.25, 0.23, 10, false);
  m.use('paint', 0x3f7a52); m.cyl(0, 0.08, 0, 0.26, 0.26, 0.82, 10, false);
  m.use('aluminium'); lathe(m, 0, 0, [[0.27, 0.86], [0.27, 0.92], [0.22, 0.96], [0, 0.97]], 10);
  m.use('rubber'); front(m, 0, 0.68, -0.255, 0.22, 0.12);
  m.use('paint', 0xe8e8e0); front(m, 0, 0.42, -0.262, 0.14, 0.14);
  m.groundAO(0, 0, 0.5, 0.6);
}
function recycle(m: MeshBuilder) {
  m.use('concrete'); m.box(0, -0.2, 0, 1.4, 0.28, 0.7);
  for (const [x, c] of [[-0.35, 0x3c78c0], [0.35, 0xe0b030]]) {
    m.use('plastic', c); bevel(m, x, 0.08, 0, 0.62, 0.95, 0.62, 0.05);
    m.use('rubber'); front(m, x, 0.74, -0.315, 0.36, 0.1);
    m.use('paint', 0xf0f0f0); front(m, x, 0.38, -0.315, 0.3, 0.24);
  }
  m.groundAO(0, 0, 0.6, 0.6);
}

function bench(m: MeshBuilder) {
  m.use('paint', 0x3a3d3c);
  for (const x of [-0.75, 0.75]) {
    bar(m, [x, -0.1, -0.2], [x, 0.44, -0.18], 0.05, 0.05);
    bar(m, [x, -0.1, 0.25], [x, 0.85, 0.27], 0.05, 0.05);
    bar(m, [x, 0.4, -0.22], [x, 0.4, 0.25], 0.05, 0.05);
    bar(m, [x, 0.44, -0.18], [x, 0.62, -0.2], 0.04, 0.04);
    bar(m, [x, 0.62, -0.22], [x, 0.62, 0.26], 0.05, 0.03);
  }
  m.use('timber', 0xf0dcc8);
  for (let i = 0; i < 4; i++) m.box(0, 0.42, -0.18 + i * 0.115, 1.8, 0.035, 0.1, true);
  for (let i = 0; i < 3; i++) m.box(0, 0.55 + i * 0.11, 0.25 + i * 0.012, 1.8, 0.09, 0.03);
  m.groundAO(0, 0, 0.5, 0.6);
}
/** Waterfront bench: timber slats on a stainless frame. */
function benchBay(m: MeshBuilder) {
  m.use('stainless');
  for (const x of [-0.9, 0, 0.9]) {
    m.box(x, -0.15, -0.2, 0.05, 0.58, 0.05); bar(m, [x, -0.15, 0.22], [x, 0.82, 0.3], 0.05, 0.05); m.box(x, 0.38, 0.02, 0.05, 0.05, 0.45);
  }
  for (let i = 0; i < 5; i++) { m.use('timber', i % 2 ? 0xffe6cc : 0xe0c8b0); m.box(0, 0.43, -0.22 + i * 0.1, 2.3, 0.04, 0.085, true); }
  for (let i = 0; i < 3; i++) { m.use('timber', i % 2 ? 0xe0c8b0 : 0xffe6cc); m.box(0, 0.56 + i * 0.1, 0.27 + i * 0.012, 2.3, 0.08, 0.035); }
  m.groundAO(0, 0, 0.45, 0.7);
}
/** Low fixture at the foot of the waterfront railing, lighting the deck on its -Z side. */
function glowPost(m: MeshBuilder) {
  m.use('steelDark', 0xb0b0b0); m.box(0, -0.2, 0, 0.12, 0.8, 0.1);
  m.use('nightGlow', 0xffc080, 1, 3); front(m, 0, 0.12, -0.055, 0.06, 0.4);
  m.use('nightGlow', 0xffc080, 1, 1.5); m.box(0.06, 0.2, 0, 0.01, 0.3, 0.05); m.box(-0.06, 0.2, 0, 0.01, 0.3, 0.05);
}
function bollardSteel(m: MeshBuilder) {
  m.use('stainless', 0xd0d0d0);
  lathe(m, 0, 0, [[0.06, -0.2], [0.06, 0.86], [0.045, 0.9], [0, 0.9]], 8);
  m.use('steelDark'); m.cyl(0, 0.74, 0, 0.063, 0.063, 0.04, 8, false);
  m.groundAO(0, 0, 0.5, 0.6);
}
function totem(m: MeshBuilder) {
  m.use('paint', 0x3e4448); bevel(m, 0, -0.3, 0, 0.7, 2.9, 0.2, 0.03);
  m.use('concrete', 0xa8a8a4); m.box(0, -0.2, 0, 0.85, 0.3, 0.35);
  m.groundAO(0, 0, 0.8, 0.6);
}
/** Red and white water-filled site barrier. */
function roadwork(m: MeshBuilder) {
  for (const [x, c] of [[-0.6, 0xc8402e], [0.6, 0xe6e2da]]) {
    m.use('paintWorn', c);
    m.box(x, -0.1, 0, 1.18, 0.35, 0.5); bevel(m, x, 0.25, 0, 1.18, 0.65, 0.24, 0.04);
    m.use('nightGlow', 0xffa020, 1, 3); m.box(x, 0.92, 0, 0.16, 0.16, 0.08, true);
  }
  m.groundAO(0, 0, 0.6, 0.6);
}
function cones(m: MeshBuilder) {
  for (const x of [-1.1, 0, 1.1]) {
    m.use('rubber'); m.box(x, -0.05, 0, 0.36, 0.09, 0.36);
    m.use('plastic', 0xf26a1a); m.cyl(x, 0.04, 0, 0.14, 0.03, 0.7, 8);
    m.use('paint', 0xffffff); m.cyl(x, 0.36, 0, 0.093, 0.07, 0.15, 8, false);
  }
}

/** Local pillar hydrant: cast column, square head with a stencilled number, low cap and two capped outlets. */
function hydrant(m: MeshBuilder) {
  m.use('paintWorn', 0xd83a34);
  lathe(m, 0, 0, [[0.17, -0.15], [0.17, 0.05], [0.1, 0.07], [0.1, 0.6]], 8);
  bevel(m, 0, 0.58, 0, 0.24, 0.2, 0.24, 0.02);
  lathe(m, 0, 0, [[0.11, 0.78], [0.07, 0.83], [0.03, 0.84], [0, 0.87]], 8);
  for (const s of [-1, 1]) {
    m.tube([s * 0.1, 0.68, 0], [s * 0.3, 0.68, 0], 0.055, 0.055, 6, true);
    m.tube([s * 0.23, 0.68, 0], [s * 0.29, 0.68, 0], 0.075, 0.075, 6, true);
    pipe(m, [[s * 0.26, 0.62, 0], [s * 0.2, 0.5, 0], [s * 0.1, 0.52, 0]], 0.01, 0.01, 3);
  }
  m.use('paint', 0xf0f0f0);
  for (const [x, w] of [[-0.07, 0.015], [-0.03, 0.03], [0.015, 0.03], [0.06, 0.025]]) { front(m, x, 0.65, -0.124, w, 0.06); back(m, x, 0.65, 0.124, w, 0.06); }
  m.groundAO(0, 0, 0.4, 0.65);
}

function postBox(m: MeshBuilder) {
  m.use('paintWorn', 0xe8e8e4); m.box(0, -0.2, 0, 0.3, 0.75, 0.25);
  m.use('paint', 0xf4f4f0); bevel(m, 0, 0.55, 0, 0.62, 0.92, 0.45, 0.04); under(m, 0, 0.55, 0, 0.62, 0.45);
  m.use('paint', 0x2a4c9a); front(m, -0.04, 0.9, -0.23, 0.26, 0.14);
  m.use('rubber'); front(m, -0.12, 1.3, -0.23, 0.26, 0.04); front(m, 0.19, 1.3, -0.23, 0.14, 0.04);
  m.use('paint', 0x3a64b8); front(m, -0.12, 1.16, -0.23, 0.26, 0.09);
  m.use('paint', 0xc84040); for (let i = 0; i < 3; i++) front(m, -0.22 + i * 0.22, 0.58, -0.23, 0.1, 0.05);
  m.use('paint', 0x9a9a9a); front(m, 0.08, 0.68, -0.228, 0.01, 0.74);
  m.groundAO(0, 0, 0.7, 0.65);
}

function cabinet(m: MeshBuilder, w: number, h: number) {
  const d = 0.5;
  m.use('concreteWeathered'); m.box(0, -0.25, 0, w + 0.12, 0.4, d + 0.12);
  m.use('paintWorn', 0xc4c0ae); m.box(0, 0.15, 0, w, h - 0.2, d);
  m.use('paintWorn', 0x8a8474, 0.8); walls(m, 0, 0.15, 0, w + 0.004, 0.12, d + 0.004);
  m.use('paint', 0xbab8aa); m.box(0, h - 0.05, 0, w + 0.06, 0.05, d + 0.06, true);
  m.use('paint', 0x6a6a64);
  front(m, 0, 0.25, -d / 2 - 0.004, 0.012, h - 0.4);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { front(m, (s * w) / 4, 0.3 + i * 0.05, -d / 2 - 0.004, w * 0.28, 0.02); }
  m.use('paint', 0xc83a2a); front(m, -w / 4, h - 0.35, -d / 2 - 0.004, 0.16, 0.1);
  m.use('steelDark'); front(m, 0.05, h * 0.55, -d / 2 - 0.006, 0.03, 0.1);
  m.groundAO(0, 0, 0.7, 0.6);
}

function wheel(m: MeshBuilder, x: number, z: number) {
  m.use('rubber');
  const r = 0.3, n = 8, y = 0.31;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283;
    const P = (t: number, k: number) => [x, y + Math.sin(t) * k, z + Math.cos(t) * k];
    m.quad(P(a, r), P(a, r - 0.05), P(b, r - 0.05), P(b, r));
    m.quad(P(a, r), P(b, r), P(b, r - 0.05), P(a, r - 0.05));
  }
}
function bike(m: MeshBuilder, x: number, col: number) {
  wheel(m, x, -0.55); wheel(m, x, 0.55);
  m.use('paint', col);
   const T = (a: number[], b: number[]) => {
    const dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz), oy = (-dz / l) * 0.035, oz = (dy / l) * 0.035;
    const A = [x, a[0] - oy, a[1] - oz], B = [x, b[0] - oy, b[1] - oz], C = [x, b[0] + oy, b[1] + oz], D = [x, a[0] + oy, a[1] + oz];
    m.quad(A, B, C, D); m.quad(A, D, C, B); };
  T([0.3, 0.55], [0.32, 0.05]); T([0.32, 0.05], [0.55, -0.4]); T([0.32, 0.05], [0.85, 0.2]); T([0.3, -0.55], [0.98, -0.32]); T([0.3, 0.55], [0.75, 0.18]);
  m.use('rubber'); m.box(x, 0.85, 0.22, 0.16, 0.05, 0.24);
  panel(m, x, 0.97, -0.32, 0.56, 0.03);
  m.use('steelDark'); walls(m, x, 0.74, -0.53, 0.28, 0.18, 0.22);
}
const LIVERY = [0x3f7fd0, 0x3f7fd0, 0x8fd04a, 0x3f7fd0, 0xe8e8e8, 0x8fd04a];
function bikeRack(m: MeshBuilder) {
  for (let i = 0; i < 5; i++) {
    const x = -2 + i;
    m.use('stainless'); pipe(m, [[x, -0.1, -0.4], [x, 0.6, -0.4], [x, 0.8, -0.2], [x, 0.8, 0.2], [x, 0.6, 0.4], [x, -0.1, 0.4]], 0.025, 0.025, 4);
    if (i % 2 === 0 || i === 3) bike(m, x + 0.15, LIVERY[i]);
  }
}
function bikeBox(m: MeshBuilder) {
  m.use('paintWorn', 0xf2c020);
  over(m, 0, 0.028, 0.95, 5, 0.12); over(m, 0, 0.028, -0.95, 5, 0.12); over(m, 2.44, 0.028, 0, 0.12, 1.8); over(m, -2.44, 0.028, 0, 0.12, 1.8);
  for (let i = 0; i < 6; i++) if (i !== 4) bike(m, -2 + i * 0.75 + (i % 2) * 0.1, LIVERY[i]);
}

/** Sprigs breaking up the silhouette of clipped planting. */
function leaves(m: MeshBuilder, x: number, y: number, z: number, rx: number, rz: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, r = 0.5 + 0.5 * ((i * 0.37) % 1), px = x + Math.cos(a) * rx * r, pz = z + Math.sin(a) * rz * r, py = y + (1 - r) * 0.5;
    m.use('hedge', 0xe8ffd0);
    const A = [px, py - 0.1, pz], B = [px + 0.1, py + 0.08, pz + 0.05], C = [px + Math.cos(a) * 0.18, py + 0.28, pz + Math.sin(a) * 0.18], D = [px - 0.1, py + 0.08, pz - 0.05];
    m.quad(A, B, C, D); m.quad(A, D, C, B);
  }
}
function planter(m: MeshBuilder) {
  m.use('paintWorn', 0xd8d2c6); bevel(m, 0, -0.25, 0, 2.4, 0.75, 0.9, 0.03);
  m.use('soil'); over(m, 0, 0.505, 0, 2.2, 0.7);
  for (let i = 0; i < 7; i++) { m.use('hedge', [0xffffff, 0xd0e8a8, 0xb8c8a0][i % 3]); shrub(m, -0.95 + i * 0.32, 0.47, (i % 2 ? 0.1 : -0.1), 0.28, 0.4 + ((i * 7) % 5) * 0.07, 0.3, 6, i * 1.7); }
  leaves(m, 0, 0.6, 0, 1.1, 0.35, 18);
  m.groundAO(0, 0, 0.4, 0.7);
}
/** Loose leafy shrub: several uneven clumps. */
function bush(m: MeshBuilder, x: number, y: number, z: number, r: number, h: number, seed: number) {
  const tints = [0xe0ecc8, 0xb8d098, 0xf0f4d0, 0xa8c090];
  for (let j = 0; j < 4; j++) {
    const a = seed + j * 2.1, o = j ? r * 0.5 : 0, q = r * (j ? 0.55 + 0.1 * ((seed + j) % 2) : 0.75);
    m.use('hedge', tints[(j + seed) % 4]);
    shrub(m, x + Math.cos(a) * o, y + (j ? 0 : h * 0.15), z + Math.sin(a) * o, q, h * (j ? 0.55 + 0.12 * j : 0.85), q * 0.9, 6, seed * 3.1 + j);
  }
}

/** A row of weathered terracotta pots of mixed size with loose shrubs. */
function pots(m: MeshBuilder) {
  const clay = [0xb5714f, 0xc07c5a, 0xa0604a];
  for (let i = 0; i < 3; i++) {
    const x = -1.4 + i * 1.4 + [0.05, -0.08, 0.1][i], z = [0.05, -0.06, 0.03][i], k = [1, 1.1, 0.9][i], t = [0.62, 0.7, 0.56][i];
    m.use('paintWorn', clay[i]);
    turned(m, x, z, [[0.25, -0.15, 0.5], [0.28, 0.06, 0.62], [0.37 * k, t * 0.45, 0.9], [0.42 * k, t - 0.12], [0.43 * k, t - 0.02, 0.75]], 10);
    m.use('paintWorn', clay[i]);
    turned(m, x, z, [[0.43 * k, t - 0.03, 0.7], [0.48 * k, t], [0.47 * k, t + 0.09], [0.42 * k, t + 0.09, 0.85], [0.4 * k, t, 0.6]], 10);
    m.use('soil'); lathe(m, x, z, [[0.41 * k, t + 0.03], [0, t + 0.05]], 10);
    bush(m, x, t, z, 0.46, [0.6, 0.8, 0.5][i], i + 1);
  }
}
function planterRound(m: MeshBuilder) {
  m.use('paintWorn', 0x8e8478); lathe(m, 0, 0, [[0.62, -0.25], [0.75, 0.5], [0.72, 0.55], [0.62, 0.55]], 12);
  m.use('soil'); lathe(m, 0, 0, [[0.62, 0.52], [0, 0.52]], 12);
  m.use('hedge', 0xe0f0c0); shrub(m, 0, 0.7, 0, 0.32, 0.55, 0.32, 7, 1);
  for (let i = 0; i < 5; i++) { const a = i * 1.257; m.use('hedge', i % 2 ? 0xffffff : 0xc8d8b0); shrub(m, Math.cos(a) * 0.34, 0.5, Math.sin(a) * 0.34, 0.3, 0.4, 0.3, 6, i * 2.3); }
  leaves(m, 0, 0.7, 0, 0.55, 0.55, 16);
  m.groundAO(0, 0, 0.4, 0.7);
}

/** Disc facing -Z. */
function discZ(m: MeshBuilder, x: number, y: number, z: number, r: number, n = 12, s = -1) {
  const c = m.v(x, y, z, 0, 0, s);
  for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832 * s; m.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z, Math.cos(a) * 0.3, Math.sin(a) * 0.3, s * 0.95, Math.cos(a), Math.sin(a)); }
  for (let i = 0; i < n; i++) m.tri(c, c + 1 + i, c + 2 + i);
}
function mirror(m: MeshBuilder) {
  m.use('paint', 0x9ea3a6); m.cyl(0, -0.3, 0.06, 0.04, 0.04, 2.9, 6, false);
  m.use('plastic', 0xf07a20); m.tube([0, 2.45, 0.04], [0, 2.45, -0.06], 0.36, 0.36, 12); discZ(m, 0, 2.45, 0.04, 0.36, 12, 1); discZ(m, 0, 2.45, -0.06, 0.36);
  m.use('aluminium'); discZ(m, 0, 2.45, -0.07, 0.31);
}
function fountain(m: MeshBuilder) {
  m.use('steel'); m.cyl(0, -0.2, 0, 0.1, 0.1, 1.05, 8, false); m.cyl(0, 0.85, -0.05, 0.1, 0.24, 0.12, 10, false); lathe(m, 0, -0.05, [[0.24, 0.97], [0.15, 0.9], [0, 0.9]], 10);
}
function lifeRing(m: MeshBuilder) {
  m.use('paintWorn', 0x9a9c98); m.box(0, -0.3, 0.06, 0.1, 1.8, 0.1); m.box(0, 1.0, 0.02, 0.06, 0.4, 0.1);
  m.use('concreteWeathered'); m.box(0, -0.2, 0.06, 0.3, 0.26, 0.3);
  m.use('plastic', 0xf06a20);
  const pts: number[][] = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * 6.2832; pts.push([Math.cos(a) * 0.28, 1.1 + Math.sin(a) * 0.28, -0.06]); }
  for (let i = 0; i < 12; i++) { m.use('plastic', i % 3 ? 0xf06a20 : 0xffffff); m.tube(pts[i], pts[i + 1], 0.06, 0.06, 4); }
}

const BUILD: Record<Exclude<SmallKind, 'busPole'>, (m: MeshBuilder, lod: Lod) => void> = {
  taxi, bollard, bollardSteel, chevron, bollardStone, bin, recycle, bench, benchBay, pots, glowPost, totem, roadwork, cones, hydrant, postBox, bikeRack, bikeBox, planter, planterRound, mirror, fountain, lifeRing,
  cabinet: (m) => cabinet(m, 1.2, 1.5),
  cabinetSmall: (m) => cabinet(m, 0.6, 1.15),
};

export const MODELS: PropDef[] = Object.entries(BUILD).map(([k, f]) => {
  const [r, half, height] = SIZES[k as SmallKind];
  return { id: 'furn-' + k, radius: r + half, height, maxLod: k === 'taxi' ? 1 : 0, near: k !== 'taxi', build: f };
});
