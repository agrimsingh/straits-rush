// World-anchored scattering of grass clumps over a GroundSource. Pure and deterministic.
import type { GroundSource } from '../core/grass';
import { COVER } from '../core/placement';
import { nearLine, onPadang, padangTurf, worn } from './padang';

/** Mean linear albedo of the lawn painted by the roads ground material. */
export const GROUND: [number, number, number] = [0.074, 0.111, 0.046];

/** GroundSource with an optional live surface lookup (roads `surfaceKind`, 'cleared' or 'lawn'). */
export interface SurfaceSource extends GroundSource { surface?(x: number, z: number, y: number): string | null }

export interface CoverStyle {
  share: number; // fraction of candidates kept at full density
  w: number; h: number; // clump size in metres
  col: [number, number, number]; alt: [number, number, number]; // second colour for drier patches
  tiles: number[]; patchy: number; vary: number;
  /** Share of kept clumps that form a low underlayer. */
  under?: number;
  /** Mown turf: fine blades with mottling at tuft and patch scale. */
  mown?: boolean;
}
const LOW = { w: 0.4, h: 0.065 };
export const STYLES: Record<number, CoverStyle> = {
  [COVER.lawn]: { share: 1, ...LOW, col: [0.077, 0.127, 0.044], alt: [0.092, 0.133, 0.046], tiles: [0, 1], patchy: 0.1, vary: 0.2, mown: true },
  [COVER.rough]: { share: 0.44, w: 0.54, h: 0.28, col: [0.09, 0.142, 0.058], alt: [0.116, 0.146, 0.062], tiles: [2, 3, 2, 3, 2, 6, 3, 2, 3, 2, 3, 7], patchy: 0.3, vary: 0.5, under: 0.5 },
  [COVER.soil]: { share: 0.08, w: 0.26, h: 0.1, col: [0.07, 0.1, 0.032], alt: [0.11, 0.11, 0.042], tiles: [4, 4, 7], patchy: 1, vary: 0.4 },
  [COVER.litter]: { share: 0.12, w: 0.28, h: 0.1, col: [0.058, 0.092, 0.03], alt: [0.08, 0.098, 0.035], tiles: [4, 4, 7], patchy: 1, vary: 0.4 },
  // The cover raster marks mulch around shrubs. Where the ground is still painted as lawn, turf runs on beneath them.
  [COVER.mulch]: { share: 0.9, ...LOW, col: [0.075, 0.124, 0.043], alt: [0.09, 0.13, 0.045], tiles: [0, 1], patchy: 0.15, vary: 0.2, mown: true },
  [COVER.shade]: { share: 0.6, w: 0.36, h: 0.07, col: [0.07, 0.114, 0.041], alt: [0.082, 0.118, 0.043], tiles: [4, 4, 0, 1], patchy: 0.8, vary: 0.3, mown: true },
  [COVER.wet]: { share: 0.6, w: 0.7, h: 0.6, col: [0.058, 0.104, 0.04], alt: [0.095, 0.115, 0.048], tiles: [5, 5, 5, 3], patchy: 0.5, vary: 0.5, under: 0.4 },
};
const STYLE: (CoverStyle | undefined)[] = Array.from({ length: 16 }, (_, i) => STYLES[i]);

export const CELL = 3;
/** Floats per clump: x y z rank, width jitter height tile (+8 beside an edge, +16 within 1.5 m of one), r g b packed slope. */
export const STRIDE = 12;

export function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function bits(x: number, y: number, s: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}
function vnoise(x: number, z: number, s: number) {
  const i = Math.floor(x), j = Math.floor(z); let u = x - i, v = z - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}
/** Large-scale field 0..1, contrasted. */
export function macro(x: number, z: number, s: number, f = 1) {
  const n = vnoise(x * 0.07 * f + 3.1, z * 0.07 * f, s) * 0.6 + vnoise(x * 0.23 * f, z * 0.23 * f + 7.7, s + 1) * 0.4;
  return Math.max(0, Math.min(1, (n - 0.5) * 2.4 + 0.5));
}

/** `data` holds three planes of n vec4s: [0, 4n) x y z rank, then width jitter height tile, then r g b slope. */
export interface Cell { n: number; data: Float32Array; minY: number; maxY: number; /** Only clumps ranked below this were built. */ limit: number }
const EMPTY: Cell = { n: 0, data: new Float32Array(0), minY: 0, maxY: 0, limit: 1 };

const HARD = new Set(['road', 'junction', 'sidewalk', 'walk', 'footbridge', 'plaza', 'parking', 'paved', 'sand', 'water', 'cleared']);
const K_HARD = 1, K_SOFT = 2, K_LAWN = 3, K_GRASS = 4;
/** Inside this box the roads ground paints gardens as dark beds (see roads/ground/precincts.ts). */
const paintedBeds = (x: number, z: number) => x > -150 && x < 1060 && z > -1200 && z < 600;

// Lattice: G squares of 0.5 m per cell side, with an apron of P squares.
const G = 6, ST = CELL / G, P = 4, E = G + 2 * P, N = G + 1;
/** Coarse surface nodes every metre, from -2 to 5 m. */
const C0 = -2, CN = 8;
/** Fine surface nodes every 0.25 m, from -0.5 to 3.5 m. */
const F0 = -2, FN = 17;

const NONE = 0x7fffffff;
/** Direct-mapped cache over a world lattice. Values depend only on their own coordinates, so order never matters. */
class Lattice<T extends Uint8Array | Float32Array | Float64Array> {
  private ti: Int32Array; private tj: Int32Array;
  constructor(readonly v: T, private bits: number) {
    this.ti = new Int32Array(v.length).fill(NONE); this.tj = new Int32Array(v.length);
  }
  slot(i: number, j: number) { const m = (1 << this.bits) - 1; return ((j & m) << this.bits) | (i & m); }
  has(s: number, i: number, j: number) { return this.ti[s] === i && this.tj[s] === j; }
  put(s: number, i: number, j: number, val: number) { this.ti[s] = i; this.tj[s] = j; this.v[s] = val; return val; }
  clear() { this.ti.fill(NONE); }
}

/** Memoises ground lookups so that neighbouring cells share them. Clear it when the source changes. */
export class Sampler {
  private cov = new Lattice(new Uint8Array(1 << 16), 8);
  private hgt = new Lattice(new Float32Array(1 << 16), 8);
  private srf = new Lattice(new Uint8Array(1 << 18), 9);
  private hint = new Lattice(new Float64Array(1 << 12), 6);
  readonly live: boolean;
  constructor(readonly src: SurfaceSource) { this.live = !!src.surface; }
  clear() { this.cov.clear(); this.hgt.clear(); this.srf.clear(); this.hint.clear(); }

  /** Cover at the centre of half-metre square (i, j). */
  cover(i: number, j: number) {
    const L = this.cov, s = L.slot(i, j);
    if (L.has(s, i, j)) return L.v[s];
    const c = this.src.cover((i + 0.5) * ST, (j + 0.5) * ST);
    return L.put(s, i, j, c >= 16 ? c : 0);
  }
  /** Height at half-metre corner (i, j). */
  height(i: number, j: number) {
    const L = this.hgt, s = L.slot(i, j);
    return L.has(s, i, j) ? L.v[s] : Math.fround(L.put(s, i, j, this.src.height(i * ST, j * ST)));
  }
  /** Height used to pick a surface level inside cell (cx, cz). */
  level(cx: number, cz: number) {
    const L = this.hint, s = L.slot(cx, cz);
    return L.has(s, cx, cz) ? L.v[s] : L.put(s, cx, cz, this.src.height((cx + 0.5) * CELL, (cz + 0.5) * CELL));
  }
  /** Surface class at quarter-metre node (i, j). */
  kind(i: number, j: number) {
    const L = this.srf, s = L.slot(i, j);
    if (L.has(s, i, j)) return L.v[s];
    const y = this.level(Math.floor(i / 12), Math.floor(j / 12));
    if (y !== y) return L.put(s, i, j, K_SOFT);
    const k = this.src.surface!(i * 0.25, j * 0.25, y);
    return L.put(s, i, j, k === 'grass' ? K_GRASS : k === 'lawn' ? K_LAWN : k !== null && HARD.has(k) ? K_HARD : K_SOFT);
  }
}

// Scratch buffers reused by every call.
const raw = new Uint8Array(E * E);
const coarse = new Uint8Array(CN * CN), mid = new Uint8Array(CN * CN), fine = new Uint8Array(FN * FN), clear = new Uint8Array(FN * FN);
const H = new Float32Array(N * N), NZ = new Float32Array(N * N * 3);
const cov = new Uint8Array(G * G), occ = new Float32Array(G * G), border = new Uint8Array(G * G), room = new Uint8Array(G * G), slope = new Float32Array(G * G);
const sum = new Int32Array((E + 1) * (E + 1));
let tmp = new Float32Array(1024 * STRIDE);
const BUCKETS = 128, bucket = new Int32Array(BUCKETS + 1);

// Neighbour offsets sorted by distance.
const NEAR_OFF: number[] = [], NEAR_D: number[] = [];
{
  const o: [number, number][] = [];
  for (let b = -P; b <= P; b++) for (let a = -P; a <= P; a++) if (a * a + b * b <= 18) o.push([a * a + b * b, b * E + a]);
  o.sort((p, q) => p[0] - q[0]);
  for (const [d, k] of o) { NEAR_D.push(d); NEAR_OFF.push(k); }
}
// Rows of the disc d <= 18: half width per row offset.
const DISC = [4, 4, 3, 3, 1];

/** `per` candidates per cell side. Output is sorted by increasing rank (rank 0 survives furthest). */
export function scatterCell(src: SurfaceSource, cx: number, cz: number, per: number, scale = 1): Cell {
  return scatterWith(new Sampler(src), cx, cz, per, scale);
}

function fineAt(S: Sampler, bi: number, bj: number, a: number, b: number) {
  const k = b * FN + a;
  return fine[k] || (fine[k] = S.kind(bi + a + F0, bj + b + F0));
}
/** Whether a clump may stand near fine node (a, b): no paving in the 0.5 m square around it. */
function clearAt(S: Sampler, bi: number, bj: number, a: number, b: number) {
  const k = b * FN + a;
  if (clear[k]) return clear[k] === 2;
  let ok = true;
  for (let v = -1; v <= 1 && ok; v++) for (let u = -1; u <= 1; u++) if (fineAt(S, bi, bj, a + u, b + v) === K_HARD) { ok = false; break; }
  clear[k] = ok ? 2 : 1;
  return ok;
}
/** Whether the metre square at coarse node (a, b) holds both paving and open ground. */
function mixed(a: number, b: number) {
  const n = b * CN + a, h = coarse[n] === K_HARD;
  return (coarse[n + 1] === K_HARD) !== h || (coarse[n + CN] === K_HARD) !== h || (coarse[n + CN + 1] === K_HARD) !== h || (mid[n] === K_HARD) !== h;
}

export function scatterWith(S: Sampler, cx: number, cz: number, per: number, scale = 1, limit = 1): Cell {
  const x0 = cx * CELL, z0 = cz * CELL, i0 = cx * G, j0 = cz * G;
  let any = false, gaps = false;
  for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) {
    const c = S.cover(i0 + i - P, j0 + j - P);
    raw[j * E + i] = c;
    if (c) { if (STYLE[c >> 4]) any = true; } else gaps = true;
  }
  if (!any) return EMPTY;

  // Live surfaces on a one-metre grid with a 2 m apron.
  const hasLive = S.live, mi = cx * CELL, mj = cz * CELL, bi = mi * 4, bj = mj * 4;
  let hardNear = false, softIn = !hasLive;
  if (hasLive) {
    for (let b = 0; b < CN; b++) for (let a = 0; a < CN; a++) {
      const k = S.kind((mi + a + C0) * 4, (mj + b + C0) * 4);
      coarse[b * CN + a] = k;
      if (k === K_HARD) hardNear = true;
      else if (a >= -C0 && b >= -C0 && a <= CELL - C0 && b <= CELL - C0) softIn = true;
    }
    // The live raster is 0.8 m, so also probe the middle of each metre square in and around the cell.
    mid.fill(0);
    for (let b = -C0 - 1; b <= CELL - C0; b++) for (let a = -C0 - 1; a <= CELL - C0; a++) {
      const k = S.kind((mi + a + C0) * 4 + 2, (mj + b + C0) * 4 + 2);
      mid[b * CN + a] = k;
      if (k === K_HARD) hardNear = true;
      else if (a >= -C0 && b >= -C0 && a < CELL - C0 && b < CELL - C0) softIn = true;
    }
    if (!softIn) return EMPTY;
    if (hardNear) { fine.fill(0); clear.fill(0); }
  }

  // Cover and border flags per half-metre square.
  if (gaps) {
    const W = E + 1;
    for (let j = 0; j < E; j++) { let r = 0; for (let i = 0; i < E; i++) { r += raw[j * E + i] ? 1 : 0; sum[(j + 1) * W + i + 1] = sum[j * W + i + 1] + r; } }
  }
  let filled = false;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const q = j * G + i, e = (j + P) * E + i + P;
    let c = raw[e], o = 1, bd = 0, here = K_SOFT;
    if (hardNear) {
      const a = (i >> 1) - C0, b = (j >> 1) - C0;
      here = coarse[b * CN + a];
      if (mixed(a, b)) {
        here = fineAt(S, bi, bj, i * 2 + 1 - F0, j * 2 + 1 - F0);
        bd = 1;
      } else if (here === K_HARD) { cov[q] = 0; continue; } else {
        // Paving just across the edge of this metre square still needs its margin.
        const da = i & 1 ? 1 : -1, db = j & 1 ? 1 : -1;
        if (beside(a + da, b) || beside(a, b + db) || beside(a + da, b + db)) bd = 1;
      }
    } else if (hasLive) here = coarse[((j >> 1) - C0) * CN + (i >> 1) - C0];
    if (gaps) {
      let nearHard = false;
      if (hardNear && here !== K_LAWN) {
        const px = (i + 0.5) * ST, pz = (j + 0.5) * ST;
        for (let b = 0; b < CN && !nearHard; b++) for (let a = 0; a < CN; a++) {
          if (coarse[b * CN + a] !== K_HARD) continue;
          const dx = a + C0 - px, dz = b + C0 - pz;
          if (dx * dx + dz * dz <= 5.5) { nearHard = true; break; }
        }
      }
      if (nearHard) {
        // Beside paving the live edge decides, so fill the coarse raster's gaps up to it.
        if (!c) for (let k = 1; k < NEAR_OFF.length; k++) { const v = raw[e + NEAR_OFF[k]]; if (v) { c = v; break; } }
      } else {
        const W = E + 1, ci = i + P, cj = j + P;
        let cnt = 0;
        for (let r = -4; r <= 4; r++) { const w = DISC[r < 0 ? -r : r], row = (cj + r) * W; cnt += sum[row + W + ci + w + 1] - sum[row + W + ci - w] - sum[row + ci + w + 1] + sum[row + ci - w]; }
        o = cnt / 57;
        if (!c && here !== K_HARD) for (let k = 1; NEAR_D[k] <= 5; k++) { const v = raw[e + NEAR_OFF[k]]; if (v) { c = v; break; } }
        if (o <= 0.2) c = 0;
      }
    }
    if (c >> 4 === COVER.mulch && (here !== K_GRASS || paintedBeds(x0, z0))) c = 0;
    c = STYLE[c >> 4] && c & 15 ? c : 0;
    cov[q] = c; occ[q] = o; border[q] = bd;
    if (c) filled = true;
  }
  if (!filled) return EMPTY;
  // Room to widen with distance: squares within 1.5 m of paving or of a gap grow less.
  room.fill(0);
  if (hardNear || gaps) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const q = j * G + i;
    if (!cov[q] || border[q]) continue;
    let close = false;
    if (hardNear) {
      const a0 = (i >> 1) - C0 - 1, b0 = (j >> 1) - C0 - 1;
      for (let b = b0; b < b0 + 4 && !close; b++) for (let a = a0; a < a0 + 4; a++) if (coarse[b * CN + a] === K_HARD || mid[b * CN + a] === K_HARD) { close = true; break; }
    }
    if (!close && gaps) {
      const W = E + 1, ci = i + P, cj = j + P, r0 = (cj - 3) * W, r1 = (cj + 4) * W;
      close = sum[r1 + ci + 4] - sum[r1 + ci - 3] - sum[r0 + ci + 4] + sum[r0 + ci - 3] < 49;
    }
    if (close) room[q] = 16;
  }

  // Heights: 1.5 m quads, refined to 0.5 m only where the ground bends or steps.
  for (let qj = 0; qj < 2; qj++) for (let qi = 0; qi < 2; qi++) {
    const a = qi * 3, b = qj * 3;
    const h00 = S.height(i0 + a, j0 + b), h10 = S.height(i0 + a + 3, j0 + b), h01 = S.height(i0 + a, j0 + b + 3), h11 = S.height(i0 + a + 3, j0 + b + 3);
    const hm = S.height(i0 + a + 1, j0 + b + 1);
    const guess = (h00 * 4 + h10 * 2 + h01 * 2 + h11) / 9;
    const range = Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11);
    const smooth = Math.abs(hm - guess) < 0.008 && range < (hardNear ? 0.2 : 0.6);
    for (let v = 0; v <= 3; v++) for (let u = 0; u <= 3; u++) {
      const s = u / 3, t = v / 3;
      H[(b + v) * N + a + u] = smooth ? (h00 * (1 - s) + h10 * s) * (1 - t) + (h01 * (1 - s) + h11 * s) * t : S.height(i0 + a + u, j0 + b + v);
    }
  }
  // Broad fields are evaluated every metre and interpolated between.
  for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
    const x = x0 + i * ST, z = z0 + j * ST, k = (j * N + i) * 3;
    NZ[k] = vnoise(x * 0.8, z * 0.8, 21); NZ[k + 1] = macro(x, z, 31); NZ[k + 2] = macro(x, z, 41, 1.7);
  }
  for (let j = 0; j < N; j += 2) for (let i = 1; i < N; i += 2) for (let c = 0; c < 3; c++) { const k = (j * N + i) * 3 + c; NZ[k] = (NZ[k - 3] + NZ[k + 3]) / 2; }
  for (let j = 1; j < N; j += 2) for (let k = j * N * 3; k < (j + 1) * N * 3; k++) NZ[k] = (NZ[k - N * 3] + NZ[k + N * 3]) / 2;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const q = j * N + i, h00 = H[q], h10 = H[q + 1], h01 = H[q + N], h11 = H[q + N + 1];
    const sx = (h10 + h11 - h00 - h01) / (2 * ST), sz = (h01 + h11 - h00 - h10) / (2 * ST);
    slope[j * G + i] = Math.round((Math.max(-1, Math.min(1, sx)) + 1) * 500) * 1024 + Math.round((Math.max(-1, Math.min(1, sz)) + 1) * 500);
  }

  const total = per * per;
  if (tmp.length < total * STRIDE) tmp = new Float32Array(total * STRIDE);
  bucket.fill(0);
  let n = 0, minY = Infinity, maxY = -Infinity;
  const mA = macro(x0 + 1.5, z0 + 1.5, 11), pitch = onPadang(x0 + 1.5, z0 + 1.5), inv = CELL / per;
  for (let kj = 0; kj < per; kj++) for (let ki = 0; ki < per; ki++) {
    const gi = cx * per + ki, gj = cz * per + kj;
    // Two hashes per candidate supply all of its random numbers.
    const h1 = bits(gi, gj, 8), rank = (h1 >>> 16) / 65536;
    if (rank >= limit) continue;
    const h2 = bits(gj, gi, 77);
    const lx = (ki + ((h1 & 255) / 256)) * inv, lz = (kj + (((h1 >>> 8) & 255) / 256)) * inv;
    const fi = Math.min(G - 1, (lx / ST) | 0), fj = Math.min(G - 1, (lz / ST) | 0), lq = fj * G + fi, c = cov[lq];
    if (!c) continue;
    const T = STYLE[c >> 4]!;
    const u = lx / ST - fi, v = lz / ST - fj, q = fj * N + fi, m = q * 3, m2 = m + N * 3;
    const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
    const patch = NZ[m] * w00 + NZ[m + 3] * w10 + NZ[m2] * w01 + NZ[m2 + 3] * w11;
    const keep = T.share * (0.6 + 0.45 * ((c & 15) / 15)) * (1 + (patch - 0.5) * 2 * T.patchy);
    if (keep < 1 && ((h2 & 255) / 256) > keep) continue;
    let edge = 1;
    if (occ[lq] < 1) {
      // Soft, noisy boundary where no paving defines the edge.
      edge = Math.max(0, Math.min(1, (occ[lq] - 0.38 + (patch - 0.5) * 0.35) / 0.3));
      if ((((h2 >>> 12) & 255) / 256) > edge * 1.2) continue;
    }
    const bd = border[lq];
    if (bd && !clearAt(S, bi, bj, Math.round(lx * 4) - F0, Math.round(lz * 4) - F0)) continue;
    const x = x0 + lx, z = z0 + lz;
    let gain = 1, wear = 0;
    if (pitch && T.mown) {
      gain = padangTurf(x, z);
      if (gain === 0) continue;
      wear = worn;
    }
    const h00 = H[q], h10 = H[q + 1], h01 = H[q + N], h11 = H[q + N + 1];
    let y = h00 * w00 + h10 * w10 + h01 * w01 + h11 * w11;
    const lo = Math.min(h00, h10, h01, h11), hi = Math.max(h00, h10, h01, h11);
    const flat = hi - lo < (bd ? 0.08 : 0.45);
    if (!flat) { y = S.src.height(x, z); if (!(y === y)) continue; }
    const low = !!T.under && (((h2 >>> 20) & 255) / 256) < T.under;
    const vary = low ? 0.3 : T.vary;
    const size = (1 + ((((h2 >>> 8) & 255) / 256) - 0.5) * vary + (patch - 0.5) * vary + (vary > 0.4 ? (mA - 0.5) * 0.6 : 0)) * (0.6 + 0.4 * edge);
    const tile = low ? 2 + ((ki + kj) & 1) : T.tiles[Math.floor((((h2 >>> 16) & 255) / 256) * T.tiles.length)];
    const weed = tile === 7 && T.h > 0.2 ? 0.6 : 1;
    const w = (low ? 0.46 : T.w) * scale * (0.85 + 0.15 * size) * weed * (bd ? 0.8 : 1);
    const h = (low ? 0.16 : T.h) * size * weed;
    const dry = NZ[m + 1] * w00 + NZ[m + 4] * w10 + NZ[m2 + 1] * w01 + NZ[m2 + 4] * w11;
    const lush = NZ[m + 2] * w00 + NZ[m + 5] * w10 + NZ[m2 + 2] * w01 + NZ[m2 + 5] * w11;
    let mixK = T.vary < 0.4 ? Math.max(0, dry - 0.4) : dry * 0.7;
    let val = (0.93 + 0.14 * lush) * (0.97 + 0.06 * (((h2 >>> 4) & 255) / 256));
    if (T.mown) {
      // Only broad drifts live per clump; finer mottling is applied per pixel so card edges stay hidden.
      val = (0.9 + 0.2 * lush) * gain;
      mixK = Math.min(1, Math.max(0, (dry - 0.35) * 1.1) + wear);
    }
    const o = n * STRIDE;
    tmp[o] = x; tmp[o + 1] = y; tmp[o + 2] = z; tmp[o + 3] = rank;
    tmp[o + 4] = w; tmp[o + 5] = ((h2 >>> 24) / 256) * 2 - 1; tmp[o + 6] = h; tmp[o + 7] = tile + (bd || edge < 1 || (pitch && T.mown && nearLine) ? 8 : room[lq]);
    tmp[o + 8] = (T.col[0] + (T.alt[0] - T.col[0]) * mixK) * val;
    tmp[o + 9] = (T.col[1] + (T.alt[1] - T.col[1]) * mixK) * val;
    tmp[o + 10] = (T.col[2] + (T.alt[2] - T.col[2]) * mixK) * val;
    if (wear > 0) { tmp[o + 8] += (0.13 - tmp[o + 8]) * wear; tmp[o + 9] += (0.11 - tmp[o + 9]) * wear; tmp[o + 10] += (0.065 - tmp[o + 10]) * wear; }
    tmp[o + 11] = flat ? slope[lq] : 500 * 1024 + 500;
    bucket[((rank * BUCKETS) | 0) + 1]++;
    if (y < minY) minY = y;
    if (y + 1 > maxY) maxY = y + 1;
    n++;
  }
  if (!n) return limit < 1 ? { ...EMPTY, limit } : EMPTY;
  // Counting sort by rank; order inside a bucket does not matter to the renderer.
  for (let b = 0; b < BUCKETS; b++) bucket[b + 1] += bucket[b];
  const data = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, d = bucket[(tmp[o + 3] * BUCKETS) | 0]++ * 4, pl = n * 4;
    for (let k = 0; k < 4; k++) { data[d + k] = tmp[o + k]; data[pl + d + k] = tmp[o + 4 + k]; data[2 * pl + d + k] = tmp[o + 8 + k]; }
  }
  return { n, data, minY, maxY, limit };
}

/** Whether the metre square at coarse node (a, b) touches paving. */
const beside = (a: number, b: number) => coarse[b * CN + a] === K_HARD || mixed(a, b);
