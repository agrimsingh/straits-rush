/**
 * City light reaching one body, gathered once a frame on the CPU from the grid the shaders read.
 * Mirrors the light loop of CITY_DIRECT in render/lighting/city/glsl.ts.
 */
import { CELL_CAP, CUTOFF, DATA_W, GRID_N, GRID_ROW, sstep, STRIDE } from '../../../render/lighting/city/layout';
import { throwBeam, type RoadThrow } from '../../../render/lighting/city/throw';

/** Lights kept apart per body; weaker ones are folded into the last. */
export const KEPT = 4;
/** Floats per kept light: direction to the light, wrap kind, radiance, spread of the source.
 * A negative spread is the share of the radiance that also feeds bounce and specular (shaped road lamps). */
export const LIGHT_FLOATS = 8;
/** Wrap kinds: plain, broad source, kart headlight. */
export const WRAP = { plain: 0, broad: 1, beam: 2 } as const;

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Mirrors fxBeam. */
export function headBeam(rx: number, ry: number, rz: number, dx: number, dy: number, dz: number) {
  const f = rx * dx + ry * dy + rz * dz;
  if (f <= 0) return 0;
  let sx = -dz + 1e-5, sz = dx;
  const sl = Math.hypot(sx, sz); sx /= sl; sz /= sl;
  const x = rx * sx + rz * sz;
  const y = rx * -sz * dy + ry * (sz * dx - sx * dz) + rz * sx * dy;
  const u = x / (1.3 + f * 0.42), g = f / 10;
  return Math.exp(-u * u * 1.5) * (sstep(0, 3.5, f) / (1 + g * g)) * (1 - sstep(0, 1.6 + f * 0.12, y)) * (1 - sstep(3, 8, -y));
}

/** Mirrors srCityBeam for the light at float offset `o`. */
function beam(D: Float32Array, o: number, lx: number, ly: number, lz: number) {
  const w = -(lx * D[o + 8]! + ly * D[o + 9]! + lz * D[o + 10]!);
  if (D[o + 13]! < 0) return 0.03 + sstep(0.12, 0.5, w) * (0.97 + 0.5 * (1 - ly));
  const t = sat((w - D[o + 11]!) * D[o + 12]!);
  return D[o + 13]! + t * t * (3 - 2 * t) * (D[o + 14]! + (D[o + 15] === 2 ? 0.5 * (1 - ly) : 0));
}

const shape: RoadThrow = { fx: 0, fz: 0, height: 0, shift: 0, front: 0, back: 0, along: 0 };
/** Gain of a shaped road lamp over its stock curve, for an upright surface. */
function throwGain(D: Float32Array, o: number, stock: number, dx: number, dy: number, dz: number, win: number) {
  const a = D[o + 11]!, pb = -D[o + 13]!, ps = D[o + 14]!;
  shape.fx = Math.cos(a); shape.fz = Math.sin(a); shape.height = D[o + 12]!;
  shape.back = Math.floor(pb / 128) / 16; shape.front = Math.max(1, pb % 128);
  shape.shift = Math.floor(ps / 128) / 16; shape.along = Math.max(1, ps % 128);
  return throwBeam(shape, stock, dx, dy, dz, 0, win) / Math.max(stock, 0.03);
}

const found = new Float32Array(CELL_CAP * LIGHT_FLOATS), weight = new Float32Array(CELL_CAP), order = new Int32Array(CELL_CAP);

/**
 * Writes up to KEPT lights reaching (x, y, z) into `out` at `at`, strongest first, and returns how many.
 * Radiance excludes the distance fade, which the shader applies.
 * `grid` holds the four city slots of the shared environment from float offset `g`.
 */
export function gatherLights(D: Float32Array, grid: Float32Array, g: number, x: number, y: number, z: number, indoor: number, out: Float32Array, at: number): number {
  if (grid[g + 3]! < 0.5) return 0;
  const nearW = 1 - sstep(grid[g + 6]!, grid[g + 7]!, Math.hypot(x - grid[g + 4]!, z - grid[g + 5]!));
  if (nearW <= 0) return 0;
  const cell = (v: number, o: number) => Math.min(GRID_N - 1, Math.max(0, Math.floor((v - o) * grid[g + 2]!)));
  const base = (GRID_ROW * DATA_W + (cell(z, grid[g + 1]!) * GRID_N + cell(x, grid[g]!)) * 2) * 4;
  let n = 0;
  for (let i = 0; i < CELL_CAP; i++) {
    const word = D[base + (i >> 1)]!, hi = Math.floor(word / 4096), id = i & 1 ? hi : word - hi * 4096;
    if (id < 0.5) break;
    const o = id * STRIDE * 4;
    const dx = D[o]! - x, dy = D[o + 1]! - y, dz = D[o + 2]! - z;
    const d2 = Math.max(dx * dx + dy * dy + dz * dz, 1e-4), inv = D[o + 3]!, q = d2 * Math.abs(inv);
    if (q >= 1) continue;
    const il = 1 / Math.sqrt(d2), lx = dx * il, ly = dy * il, lz = dz * il;
    const win = 1 - q * q, soft = D[o + 7]!, profile = D[o + 15];
    let att: number, lift = 1;
    if (profile === 5) att = win * win * headBeam(-dx, -dy, -dz, D[o + 8]!, D[o + 9]!, D[o + 10]!) / 60;
    else {
      const st = beam(D, o, lx, ly, lz);
      att = (win * win * st) / (d2 + soft);
      if (D[o + 13]! < 0) { const sh = throwGain(D, o, st, dx, dy, dz, win); att *= sh; lift = Math.max(sh, 1); }
    }
    if (inv < 0) att *= 1 - indoor;
    let r = D[o + 4]! * att, gg = D[o + 5]! * att, b = D[o + 6]! * att;
    const fade = Math.max(r, gg, b) / CUTOFF - 1;
    if (fade <= 0) continue;
    const k = Math.min(fade, 1);
    r *= k; gg *= k; b *= k;
    const f = n * LIGHT_FLOATS;
    found[f] = lx; found[f + 1] = ly; found[f + 2] = lz;
    found[f + 3] = profile === 5 ? WRAP.beam : profile === 1 ? WRAP.broad : WRAP.plain;
    found[f + 4] = r; found[f + 5] = gg; found[f + 6] = b;
    found[f + 7] = lift > 1 ? -1 / lift : profile === 1 ? 0.35 * Math.sqrt(soft / (d2 + soft)) : 0;
    weight[n] = r * 0.2126 + gg * 0.7152 + b * 0.0722;
    let j = n++;
    for (; j > 0 && weight[order[j - 1]!]! < weight[n - 1]!; j--) order[j] = order[j - 1]!;
    order[j] = n - 1;
  }
  const kept = Math.min(n, KEPT);
  for (let i = 0; i < kept; i++) out.set(found.subarray(order[i]! * LIGHT_FLOATS, (order[i]! + 1) * LIGHT_FLOATS), at + i * LIGHT_FLOATS);
  if (n > KEPT) {
    // The rest join the weakest kept light, which leans toward them.
    const t = at + (KEPT - 1) * LIGHT_FLOATS, w0 = weight[order[KEPT - 1]!]!;
    let lx = out[t]! * w0, ly = out[t + 1]! * w0, lz = out[t + 2]! * w0;
    for (let i = KEPT; i < n; i++) {
      const f = order[i]! * LIGHT_FLOATS, w = weight[order[i]!]!;
      lx += found[f]! * w; ly += found[f + 1]! * w; lz += found[f + 2]! * w;
      out[t + 4]! += found[f + 4]!; out[t + 5]! += found[f + 5]!; out[t + 6]! += found[f + 6]!;
    }
    const l = Math.hypot(lx, ly, lz);
    if (l > 1e-9) { out[t] = lx / l; out[t + 1] = ly / l; out[t + 2] = lz / l; }
  }
  return kept;
}
