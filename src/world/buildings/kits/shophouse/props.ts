// Everyday things left in the five-foot way, and the dining shelters on the Boat Quay promenade.
import { shadeHex } from '../../core/geom';
import { at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material, Vec3 } from '../../core/types';
import { face, flip, fv, hash, lathe, slope } from './draw';
import type { Job } from './draw';
import { isEatery } from './fitout';
import type { Fit } from './fitout';
import { liveOn, printQuad, sow } from './interiors';
import type { Species } from './interiors';
import type { Unit } from './styles';
import { SHELTER } from './survey';
import type { Prop } from './survey';

/** Surface inside a covered walkway, lifted by light bounced in from the street. */
export function fill(g: Sink, mat: Material, color: Hex, k = 0.5, ao = 1) { g.surf({ mat, color, glow: k, ao, indoor: true }); }

/** Frame turned by `a` radians about the point (s, d) of f. */
function turned(f: Frame, s: number, d: number, a: number): Frame {
  const o = at(f, s, 0, d), c = Math.cos(a), n = Math.sin(a);
  const tx = f.tx * c + f.nx * n, tz = f.tz * c + f.nz * n;
  return { x: o[0], y: f.y, z: o[2], tx, tz, nx: -tz, nz: tx, len: 1 };
}

/** Soft dark patch on the floor under an object. */
function contact(g: Sink, f: Frame, s: number, h: number, d: number, rx: number, rz: number, col: Hex, k: number) {
  fill(g, 'paving', shadeHex(col, 0.55), k * 0.6, 0.6);
  const y = h + 0.012, c = fv(g, f, s, y, d, 0, 1, 0);
  g.color(col);
  const n = 8, v = g.vertexCount;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; fv(g, f, s + Math.cos(a) * rx, y, d - Math.sin(a) * rz, 0, 1, 0); }
  for (let i = 0; i < n; i++) g.tri(c, v + i, v + ((i + 1) % n));
}

/** [species, height, crown] of plants kept in pots. */
const POTTED: [Species, number, number][] = [['ti-plant', 1.1, 0.7], ['ixora', 0.6, 0.65], ['heliconia', 1.0, 0.75], ['broadleaf-cluster', 0.7, 0.85], ['golden-cane-palm', 1.6, 1.0], ['bougainvillea', 0.8, 0.8]];
const GLAZES: [Material, Hex][] = [['tile', '#a8623f'], ['tile', '#3f5f8e'], ['concrete', '#8c8a84'], ['paint', '#3a3a3c'], ['tile', '#d8d4c8'], ['timber', '#7a5a40']];

/** A planter holding one vegetation plant. `kind` picks the plant and `glaze` the container. */
function potted(g: Sink, f: Frame, s: number, h: number, z: number, kind: number, glaze: number, k: number, lit: number) {
  const p = at(f, s, h, z), [sp, H, C] = POTTED[kind % POTTED.length], [mat, col] = GLAZES[glaze % GLAZES.length];
  const ink = (m: Material, c: Hex, ao: number) => (lit ? fill(g, m, c, lit, ao) : g.surf({ mat: m, color: c, ao }));
  const r = 0.16 + C * 0.1 * k, tall = (glaze % 3 === 0 ? 0.55 : 0.38) * Math.min(1.2, 0.8 + k * 0.2);
  ink(mat, col, 0.85);
  if (mat === 'timber' || mat === 'paint') g.box(f, s - r, h, z - r, s + r, h + tall, z + r, 15, 0.8);
  else if (glaze % 2) lathe(g, p[0], p[1], p[2], [[r * 0.7, 0], [r * 1.05, tall * 0.55], [r * 0.85, tall]], 7);
  else lathe(g, p[0], p[1], p[2], [[r * 0.7, 0], [r, tall * 0.9], [r * 1.08, tall]], 7);
  ink('gravel', '#3e3028', 0.7);
  g.box(f, s - r * 0.75, h + tall - 0.04, z - r * 0.75, s + r * 0.75, h + tall - 0.03, z + r * 0.75, 16);
  sow(g, [p[0], p[1] + tall - 0.06, p[2]], sp, H * k, C * Math.min(k, 1.15));
}

export function plant(d: Sink, f: Frame, s: number, h: number, z: number, seed: number, k = 1, lit = 0) {
  if (liveOn(d)) { potted(d, f, s, h, z, Math.floor(hash(seed, 501) * 6), Math.floor(hash(seed >> 1, 502) * 6), 0.75 + 0.35 * Math.min(1.5, k - 0.6), lit); return; }
  const p = at(f, s, h, z);
  const ink = (mat: Material, c: Hex, ao: number) => (lit ? fill(d, mat, c, lit, ao) : d.surf({ mat, color: c, ao, glow: mat === 'tile' ? 0.05 : 0 }));
  ink('tile', !lit && seed % 2 ? '#3f5f8e' : seed % 3 === 2 ? '#b06a48' : '#9a5a40', 0.85);
  const q = Math.min(k, 1.3);
  lathe(d, p[0], p[1], p[2], [[0.13 * q, 0], [0.2 * q, 0.15 * q], [0.22 * q, 0.37 * q]], 6);
  for (let i = 0; i < (k > 1.5 ? 16 : 10); i++) {
    ink('foliage', i % 3 ? '#44622e' : '#5a7a3a', 0.9);
    const t = i * 2.4 + seed, c = Math.cos(t), sn = Math.sin(t), L = (0.18 + hash(seed, i) * 0.18) * Math.min(k, 1.6), up = (0.25 + hash(seed, i, 3) * 0.45) * k, w = 0.07 * Math.min(k, 1.5);
    const y = p[1] + 0.35 * q, P = (r: number, hh: number, o: number): Vec3 => [p[0] + c * r - sn * o, y + hh, p[2] + sn * r + c * o];
    const A = P(0, 0, 0), B = P(L * 0.5, up * 0.85, -w), C = P(L, up * 0.75 + (i % 2) * 0.2 * k, 0), D = P(L * 0.5, up * 0.85, w);
    d.quad(A, B, C, D); d.quad(A, D, C, B);
  }
}

function bin(g: Sink, f: Frame, h: number, k: number) {
  fill(g, 'rubber', '#34503a', k * 1.2);
  // tapered body
  const q = (y: number, w: number, e: number) => [at(f, -w, y, e), at(f, w, y, e), at(f, w, y, -e), at(f, -w, y, -e)];
  const A = q(h + 0.06, 0.23, 0.27), B = q(h + 0.98, 0.28, 0.33), c = at(f, 0, h, 0);
  for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; face(g, A[i], A[n], B[n], B[i], (A[i][0] + A[n][0]) / 2 - c[0], 0, (A[i][2] + A[n][2]) / 2 - c[2], [0.7, 0.7, 1, 1]); }
  fill(g, 'rubber', '#3c5a42', k * 1.2); g.box(f, -0.31, h + 0.98, -0.37, 0.31, h + 1.05, 0.36, 63, 0.9);
  fill(g, 'paint', '#9aa494', k); g.rect(f, -0.1, h + 0.7, 0.1, h + 0.76, 0.325);
  fill(g, 'rubber', '#222222', k); for (const x of [-0.27, 0.21]) g.box(f, x, h, -0.3, x + 0.06, h + 0.18, -0.12, 13);
}

function chair(g: Sink, f: Frame, h: number, c: Hex, k: number) {
  fill(g, 'timber', '#5a3e2c', k * 1.2);
  for (const [x, z] of [[-0.2, 0.2], [0.2, 0.2], [-0.2, -0.2], [0.2, -0.2]]) g.box(f, x - 0.015, h, z - 0.015, x + 0.015, h + 0.45, z + 0.015, 5);
  fill(g, 'fabric', c, k); g.box(f, -0.22, h + 0.43, -0.22, 0.22, h + 0.48, 0.22, 29);
  g.box(f, -0.22, h + 0.55, -0.25, 0.22, h + 0.9, -0.21, 31);
}

function table(g: Sink, f: Frame, h: number, top: Hex, k: number, H = 0.75, r = 0.34) {
  fill(g, 'timber', top, k); g.box(f, -r, h + H - 0.04, -r, r, h + H, r, 31);
  fill(g, 'metal', '#2c2c2c', k); g.box(f, -0.03, h, -0.03, 0.03, h + H - 0.04, 0.03, 15);
}

function cover(g: Sink, f: Frame, h: number, c: Hex, k: number) {
  fill(g, 'fabric', c, k);
  const ring = (y: number, r: number) => [[-r, r], [r, r], [r, -r], [-r, -r]].map(([x, z]) => at(f, x, y, z));
  const A = ring(h + 0.05, 0.6), B = ring(h + 0.85, 0.46), o = at(f, 0, h, 0);
  for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; face(g, A[i], A[n], B[n], B[i], (A[i][0] + A[n][0]) / 2 - o[0], 0, (A[i][2] + A[n][2]) / 2 - o[2], [0.75, 0.75, 1, 1]); }
  face(g, B[0], B[1], B[2], B[3], 0, 1, 0);
}

function menu(g: Sink, f: Frame, h: number, k: number, tall = false, seed = 0) {
  const H = tall ? 1.6 : 1.0, w = tall ? 0.3 : 0.26, e = 0.18;
  for (const sg of [1, -1]) {
    const A = at(f, -w, h, sg * e), B = at(f, w, h, sg * e), C = at(f, w, h + H, sg * 0.02), D = at(f, -w, h + H, sg * 0.02);
    fill(g, 'paint', '#26282a', k); face(g, A, B, C, D, f.nx * sg, 0.1, f.nz * sg);
    if (liveOn(g)) {
      const P = (x: number, t: number) => at(f, x * sg * (w - 0.03), h + H * t, sg * (e + (0.02 - e) * t + 0.006)), t0 = tall ? 0.2 : 0.08;
      printQuad(g, [P(-1, t0), P(1, t0), P(1, 0.96), P(-1, 0.96)], 'menus', seed, 0.5);
      continue;
    }
    fill(g, 'paint', '#d8d4c8', k);
    for (let i = 0; i < 4; i++) {
      const t = 0.35 + i * 0.14, z = sg * (e + (0.02 - e) * t + 0.008), z2 = sg * (e + (0.02 - e) * (t + 0.04) + 0.008), x1 = w * (0.2 + 0.5 * ((i * 7) % 3) / 2);
      face(g, at(f, -w * 0.7, h + H * t, z), at(f, x1, h + H * t, z), at(f, x1, h + H * (t + 0.04), z2), at(f, -w * 0.7, h + H * (t + 0.04), z2), f.nx * sg, 0.1, f.nz * sg);
    }
  }
}

const STOCK: Hex[] = ['#b04a38', '#d8a848', '#4a7a58', '#d8d4c8', '#3a5a8a', '#c87a50'];
function rack(g: Sink, f: Frame, h: number, k: number, seed: number) {
  fill(g, 'metal', '#8a8a88', k);
  if (liveOn(g)) {
    // a stocked unit: the goods are a printed face on a shallow carcass
    fill(g, 'paint', '#3a3430', k); g.box(f, -0.6, h + 0.1, -0.2, 0.6, h + 1.55, 0.18, 63, 0.8);
    printQuad(g, [at(f, -0.58, h + 0.12, 0.185), at(f, 0.58, h + 0.12, 0.185), at(f, 0.58, h + 1.53, 0.185), at(f, -0.58, h + 1.53, 0.185)], 'stock', 0, 0.6);
    fill(g, 'metal', '#8a8a88', k);
    for (let r = 0; r < 4; r++) { const y = h + 0.12 + r * 0.3525; g.box(f, -0.6, y, 0.18, 0.6, y + 0.03, 0.24, 17); }
    for (const x of [-0.62, 0.6]) g.box(f, x, h, -0.2, x + 0.02, h + 1.55, 0.24, 13);
    return;
  }
  for (const x of [-0.6, 0.58]) g.box(f, x, h, -0.2, x + 0.03, h + 1.5, 0.2, 13);
  for (let r = 0; r < 4; r++) {
    const y = h + 0.15 + r * 0.36;
    fill(g, 'metal', '#8a8a88', k); g.box(f, -0.6, y, -0.2, 0.6, y + 0.03, 0.2, 17);
    for (let i = 0; i < 5; i++) {
      fill(g, 'paint', STOCK[Math.floor(hash(seed, r, i) * STOCK.length)], k);
      const x = -0.56 + i * 0.225; g.box(f, x, y + 0.03, -0.15, x + 0.2, y + 0.2 + hash(seed, i, r + 9) * 0.1, 0.17, 29);
    }
  }
}

/** What a house leaves outside. */
export function propsOf(u: Unit, seed: number, fit: Fit | null, home: boolean): Prop[] {
  if (u.house) return u.house.props ?? [];
  const x = hash(seed, 301), y = hash(seed, 302), out: Prop[] = [];
  if (u.style === 'godown') return out;
  const busy = u.row ? 1 : u.zone === 'blair' ? 0.3 : 0.45;
  if (x < 0.4 * busy) out.push(x < 0.1 * busy ? 'bins' : 'bin');
  if (home) { if (y < 0.5) out.push('pots'); return out; }
  if (!fit) return out;
  const eat = isEatery(fit);
  if (u.row === 'circular') { if (y < 0.4) out.push('cover'); else if (y < 0.65) out.push('cafe'); else if (y < 0.8) out.push('menu'); }
  else if (u.row === 'quay') { if (y < 0.5) out.push('menu'); }
  else if (y < 0.32 * busy) out.push(y < 0.08 * busy ? 'grove' : 'pots');
  else if (y < 0.55 * busy) out.push(eat ? (fit === 'cafe' ? 'cafe' : 'menu') : fit === 'provisions' || fit === 'textile' ? 'rack' : 'menu');
  return out;
}

/** Lay props inside one bay of the walkway, keeping the middle and the through route mostly clear. */
export function dress(j: Job, f: Frame, list: Prop[], a: number, b: number, h: number, R: number, seed: number, floor: Hex, k: number, coverC?: Hex) {
  const g = j.g, W = b - a, left = hash(seed, 303) < 0.5;
  const X = (o: number) => (left ? a + o : b - o), Y = (o: number) => (left ? b - o : a + o);
  const jit = (i: number, m = 0.25) => (hash(seed, 310 + i) - 0.5) * 2 * m;
  const spot = (s: number, d: number, i: number, r: number, turn = 0) => { contact(g, f, s, h, d, r, r, floor, k); return turned(f, s, d, turn + jit(i)); };
  const front = -0.85, back = -R + 0.4;
  for (const p of list) {
    if ((p === 'bin' || p === 'bins') && !list.includes('cafe')) {
      bin(g, spot(X(0.65), front, 0, 0.5), h, k);
      if (p === 'bins') bin(g, spot(X(1.32), front + 0.05, 1, 0.5), h, k);
    } else if ((p === 'pots' || p === 'grove') && liveOn(g)) {
      // one cluster of mixed plants in matching containers, gathered at one side of the bay
      const grove = p === 'grove', n = grove ? 3 + Math.floor(hash(seed, 503) * 3) : 2 + Math.floor(hash(seed, 503) * 2);
      const lead = Math.floor(hash(seed, 504) * 6), glaze = Math.floor(hash(seed, 505) * 6);
      for (let i = 0; i < n; i++) {
        const along = 0.55 + i * (grove ? 0.62 : 0.55) + jit(i, 0.08);
        if (along > W - 0.6) break;
        const s = grove ? a + along : Y(along), d = (i % 2 ? front - 0.4 : front) + jit(i + 9, 0.08);
        const kind = i % 2 ? lead + 1 + Math.floor(hash(seed, 506 + i) * 5) : lead;
        contact(g, f, s, h, d, 0.4, 0.4, floor, k);
        potted(g, f, s, h, d, kind, glaze + (i === 2 ? 1 : 0), (i === 0 ? 1.2 : 0.75) + hash(seed, 520 + i) * 0.35, k);
      }
    } else if (p === 'pots') {
      for (let i = 0; i < 2; i++) { const s = Y(0.5 + i * 0.55), d = i ? back : front; contact(g, f, s, h, d, 0.4, 0.4, floor, k); plant(g, f, s, h, d, seed + i, 1.3 + i * 0.3, k); }
    } else if (p === 'grove') {
      const n = Math.floor((W - 1) / 0.6);
      for (let i = 0; i < n; i++) { const s = a + 0.6 + i * 0.6 + jit(i, 0.1), d = front - (i % 2) * 0.35; contact(g, f, s, h, d, 0.4, 0.4, floor, k); plant(g, f, s, h, d, seed + i * 2 + 2, 1.4 + hash(seed, i, 7) * 1.3, k); }
    } else if (p === 'cafe') {
      const n = Math.max(1, Math.floor((W - 0.4) / 1.9));
      for (let i = 0; i < n; i++) {
        const s = a + (W * (i + 0.5)) / n, d = -R * 0.5 - 0.3;
        table(g, spot(s, d, i, 0.8), h, '#8a6444', k);
        chair(g, turned(f, s - 0.62, d, -Math.PI / 2 + jit(i + 4)), h, '#c8b088', k);
        chair(g, turned(f, s + 0.62, d, Math.PI / 2 + jit(i + 6)), h, '#c8b088', k);
      }
    } else if (p === 'cover') {
      const n = Math.max(1, Math.floor((W - 0.6) / 1.5));
      for (let i = 0; i < n; i++) cover(g, spot(a + (W * (i + 0.5)) / n, -1.15, i, 0.85), h, coverC ?? '#2c3a3a', k);
    } else if (p === 'menu') menu(g, spot(Y(0.75), front, 2, 0.45, jit(3, 0.6)), h, k, false, seed);
    else if (p === 'rack') rack(g, spot(Y(1.1), -1.1, 3, 0.8), h, k, seed);
  }
}

/** Freestanding steel dining shelter across the promenade. f runs along one unit at ground level. */
export function shelter(j: Job, f: Frame, seed: number, on: boolean, name: (g: Sink, fr: Frame, s0: number, h0: number, s1: number, h1: number, z?: number) => void) {
  const g = j.g, W = f.len, { from: z0, to: z1, eave: E, rise } = SHELTER, zm = (z0 + z1) / 2, steel = '#2a2a2c';
  const grp = Math.floor((f.x + f.z) / 14), v = hash(grp, 401);
  const roof: Hex = v < 0.7 ? '#2e3034' : '#44464a';
  const cloth: Hex = ['#6a2a34', '#d8d2c4', '#2e2e30', '#8a6a4a'][Math.floor(hash(grp, 402) * 4)];
  const A = (s: number, h: number, d: number) => at(f, s, h, d);
  g.surf({ mat: 'metal', color: roof });
  slope(g, A(0, E, z1 + 0.2), A(W, E, z1 + 0.2), A(W, E + rise, zm), A(0, E + rise, zm));
  slope(g, A(W, E, z0 - 0.2), A(0, E, z0 - 0.2), A(0, E + rise, zm), A(W, E + rise, zm));
  const k = on ? 0.45 : 0.15;
  fill(g, 'fabric', '#4a4640', k * 0.6, 0.8);
  for (const z of [z0 - 0.2, z1 + 0.2]) face(g, A(0, E - 0.02, z), A(W, E - 0.02, z), A(W, E + rise - 0.02, zm), A(0, E + rise - 0.02, zm), 0, -1, 0);
  // fascia on both sides
  const inner = flip({ ...f, x: f.x + f.nx * z0, z: f.z + f.nz * z0 });
  g.surf({ mat: 'paint', color: steel });
  g.box(f, 0, E - 0.5, z1 - 0.05, W, E + 0.1, z1 + 0.2, 1 | 2 | 32); g.box(f, 0, E - 0.5, z0 - 0.2, W, E + 0.1, z0 + 0.05, 1 | 2 | 32);
  for (const z of [z0, z1]) g.box(f, 0, -0.4, z - 0.07, 0.14, E, z + 0.07, j.q ? 15 : 3);
  // half-lowered blind toward the river
  const blind = hash(grp, 403);
  if (blind < 0.8) { g.surf({ mat: 'fabric', color: blind < 0.25 ? '#b8b0a0' : '#3a3c40', glow: on ? 0.08 : 0 }); g.box(f, 0.14, E - 1.5 - blind * 1.2, z1 - 0.02, W, E - 0.5, z1, 3); }
  // dark balustrade toward the river
  g.surf({ mat: 'paint', color: '#2e2c2a' }); g.box(f, 0, 0.15, z1 - 0.04, W, 1.0, z1, 3);
  g.surf({ mat: 'timber', color: '#5a4234', glow: on ? 0.08 : 0 });
  g.box(f, 0, -0.4, z0, W, 0.15, z1, 1 | 2 | 16);
  if (!j.q) { g.surf({ mat: 'fabric', color: cloth, glow: on ? 0.2 : 0 }); g.box(f, 0.5, 0.15, z0 + 0.8, W - 0.5, 0.9, z1 - 0.6, 19); return; }
  name(g, inner, 0.3, E - 0.44, W - 0.3, E + 0.04); name(g, f, 0.3, E - 0.44, W - 0.3, E + 0.04, z1);
  // planter along the walkway side, open at one end
  g.surf({ mat: 'concrete', color: '#8a847a' }); g.box(f, 1.4, 0, z0 - 0.55, W - 0.2, 0.3, z0 - 0.05, 31);
  if (liveOn(g)) {
    g.surf({ mat: 'gravel', color: '#3e3028' }); g.box(f, 1.46, 0.3, z0 - 0.5, W - 0.26, 0.31, z0 - 0.1, 16);
    const bed: Species[] = ['ixora', 'broadleaf-cluster', 'heliconia', 'ti-plant'], lead = Math.floor(v * 4);
    let i = 0;
    for (let x = 2.0; x < W - 0.5; x += 1.35, i++) {
      const r = hash(seed, 530 + i), sp = bed[(lead + (r < 0.6 ? 0 : 1 + Math.floor(r * 7) % 3)) % 4];
      sow(g, A(x + (r - 0.5) * 0.2, 0.28, z0 - 0.3), sp, 0.65 + r * 0.4, 1.1);
    }
    // a slender tree in the bed every few houses
    if (hash(seed, 408) < 0.22 && W > 3.5) sow(g, A(W * 0.6, 0.28, z0 - 0.3), 'young-street-tree', 7 + hash(seed, 409) * 1.5, 3);
  } else {
    g.surf({ mat: 'foliage', color: '#4a6a34' });
    for (let x = 1.8; x < W - 0.4; x += 0.7) { const p = A(x, 0.35, z0 - 0.3); g.blob(p[0], p[1], p[2], 0.42, 0.35, 0.3, 5, 0.3, (x * 10) | 0, true); }
  }
  g.surf({ mat: 'paint', color: steel });
  g.box(f, 0.03, E - 0.15, z0, 0.11, E, z1, 4 | 8 | 32); g.box(f, 0, 1.0, z1 - 0.05, W, 1.05, z1 + 0.02, 19);
  const n = Math.max(1, Math.round(W / 2.2));
  for (let i = 0; i < n; i++) for (const z of [z0 + 1.3, z1 - 1.2]) {
    const s = (W * (i + 0.5)) / n, t = turned(f, s, z, (hash(seed, i, 420 + (z | 0)) - 0.5) * 0.2);
    fill(g, 'fabric', cloth, k); g.box(t, -0.4, 0.55, -0.4, 0.4, 0.92, 0.4, 31, 0.8);
    fill(g, 'timber', '#3a2e28', k);
    for (const o of [-0.62, 0.62]) { g.box(t, o - 0.2, 0.58, -0.2, o + 0.2, 0.62, 0.2, 17); g.box(t, o + Math.sign(o) * 0.2 - 0.02, 0.15, -0.2, o + Math.sign(o) * 0.2 + 0.02, 1.05, 0.2, 12); }
    if (on) { g.light('#ffc890', 1.5); g.box(f, s - 0.07, E - 0.6, z - 0.07, s + 0.07, E - 0.5, z + 0.07, 47); }
  }
  if (hash(seed, 405) < 0.7) menu(g, turned(f, 0.7, z0 - 0.9, Math.PI / 2 + (hash(seed, 406) - 0.5)), 0, 0.3, true, seed);
  if (liveOn(g) && hash(seed, 411) < 0.3) banner(g, turned(f, W - 0.5, z0 - 0.8, Math.PI / 2 + (hash(seed, 412) - 0.5) * 0.6), seed + 1);
  if (on && hash(seed, 407) < 0.5) g.spill.push({ pos: A(W / 2, E - 0.6, zm), dir: [0, -1, 0], color: '#ffc890', intensity: 14, range: 9 });
}

/** Upright printed banner on a weighted foot. */
function banner(g: Sink, f: Frame, seed: number) {
  g.surf({ mat: 'metal', color: '#2c2c2c' }); g.box(f, -0.25, 0, -0.15, 0.25, 0.06, 0.15, 31); g.box(f, -0.02, 0.06, -0.02, 0.02, 0.4, 0.02, 15);
  g.surf({ mat: 'paint', color: '#2a2a2c' }); g.box(f, -0.3, 0.4, -0.015, 0.3, 1.7, 0.015, 63);
  for (const sg of [1, -1]) { const P = (x: number, y: number) => at(f, x * sg * 0.28, y, sg * 0.02); printQuad(g, [P(-1, 0.42), P(1, 0.42), P(1, 1.68), P(-1, 1.68)], 'menus', seed, 0.5); }
}

/** Red brick paving over the promenade between a quay front and its shelter. */
export function brickWalk(g: Sink, f: Frame) {
  const z1 = SHELTER.from, y = 0.04, q = [at(f, -0.3, y, z1), at(f, f.len + 0.3, y, z1), at(f, f.len + 0.3, y, 0), at(f, -0.3, y, 0)];
  g.surf({ mat: 'brick', color: '#6a3c2c', scan: 'brick', rough: 0.3 });
  g.quad(q[0], q[1], q[2], q[3], undefined, q.flatMap((p) => [p[0] * 1.1, p[2] * 1.1]));
}

/** High table and stools just outside a quay front. */
export function highTable(g: Sink, f: Frame, s: number, d: number, seed: number, on: boolean) {
  const t = turned(f, s, d, (hash(seed, 410) - 0.5) * 0.5), k = on ? 0.4 : 0.2;
  table(g, t, 0, '#a07a54', k, 1.05, 0.3);
  for (const o of [-0.6, 0.6]) { fill(g, 'timber', '#8a6444', k); g.box(t, o - 0.16, 0.72, -0.16, o + 0.16, 0.76, 0.16, 31); fill(g, 'metal', '#2c2c2c', k); g.box(t, o - 0.02, 0, -0.02, o + 0.02, 0.72, 0.02, 5); }
}
