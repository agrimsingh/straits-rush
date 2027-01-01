/** The strongest city lights reaching one point, read on the CPU from the grid the shaders read. Mirrors the light loop of CITY_DIRECT. */
import { CELL_CAP, CUTOFF, DATA_W, GRID_N, GRID_ROW, sstep, STRIDE } from '../../../render/lighting/city/layout';
import { throwBeam, type RoadThrow } from '../../../render/lighting/city/throw';
import { headBeam } from '../../trial/night/gather';

/** Lights kept per point; weaker ones join the weakest kept. */
export const KEPT = 4;
/** Per light: position and wrap kind (0 plain, 1 broad, 2 headlight, -1 none), then radiance and spread. A negative spread is the share that feeds bounce and specular. */
export const FLOATS = KEPT * 8;

function beam(D: Float32Array, o: number, lx: number, ly: number, lz: number) {
  const w = -(lx * D[o + 8]! + ly * D[o + 9]! + lz * D[o + 10]!);
  if (D[o + 13]! < 0) return 0.03 + sstep(0.12, 0.5, w) * (0.97 + 0.5 * (1 - ly));
  const t = Math.min(1, Math.max(0, (w - D[o + 11]!) * D[o + 12]!));
  return D[o + 13]! + t * t * (3 - 2 * t) * (D[o + 14]! + (D[o + 15] === 2 ? 0.5 * (1 - ly) : 0));
}

const shape: RoadThrow = { fx: 0, fz: 0, height: 0, shift: 0, front: 0, back: 0, along: 0 };
function throwGain(D: Float32Array, o: number, stock: number, dx: number, dy: number, dz: number, win: number) {
  const a = D[o + 11]!, pb = -D[o + 13]!, ps = D[o + 14]!;
  shape.fx = Math.cos(a); shape.fz = Math.sin(a); shape.height = D[o + 12]!;
  shape.back = Math.floor(pb / 128) / 16; shape.front = Math.max(1, pb % 128);
  shape.shift = Math.floor(ps / 128) / 16; shape.along = Math.max(1, ps % 128);
  return throwBeam(shape, stock, dx, dy, dz, 0, win) / Math.max(stock, 0.03);
}

const found = new Float32Array(CELL_CAP * 8), weight = new Float32Array(CELL_CAP), order = new Int32Array(CELL_CAP);

/** Writes the lights reaching (x, y, z) to `out` at `at` and returns how many. `g` is where the city slots start in `env`. */
export function gather(D: Float32Array, env: Float32Array, g: number, x: number, y: number, z: number, indoor: number, out: Float32Array, at: number): number {
  let n = 0;
  if (env[g + 3]! >= 0.5) {
    const cx = Math.min(GRID_N - 1, Math.max(0, Math.floor((x - env[g]!) * env[g + 2]!))), cz = Math.min(GRID_N - 1, Math.max(0, Math.floor((z - env[g + 1]!) * env[g + 2]!)));
    const base = (GRID_ROW * DATA_W + (cz * GRID_N + cx) * 2) * 4;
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
      const k = Math.min(fade, 1), f = n * 8;
      r *= k; gg *= k; b *= k;
      found[f] = D[o]!; found[f + 1] = D[o + 1]!; found[f + 2] = D[o + 2]!;
      found[f + 3] = profile === 5 ? 2 : profile === 1 ? 1 : 0;
      found[f + 4] = r; found[f + 5] = gg; found[f + 6] = b;
      found[f + 7] = lift > 1 ? -1 / lift : profile === 1 ? 0.35 * Math.sqrt(soft / (d2 + soft)) : 0;
      weight[n] = r * 0.2126 + gg * 0.7152 + b * 0.0722;
      let j = n++;
      for (; j > 0 && weight[order[j - 1]!]! < weight[n - 1]!; j--) order[j] = order[j - 1]!;
      order[j] = n - 1;
    }
  }
  const kept = Math.min(n, KEPT);
  for (let i = 0; i < kept; i++) for (let c = 0; c < 8; c++) out[at + i * 8 + c] = found[order[i]! * 8 + c]!;
  if (n > KEPT) {
    const t = at + (KEPT - 1) * 8, w0 = weight[order[KEPT - 1]!]!, far = Math.hypot(out[t]! - x, out[t + 1]! - y, out[t + 2]! - z) || 1;
    let lx = ((out[t]! - x) / far) * w0, ly = ((out[t + 1]! - y) / far) * w0, lz = ((out[t + 2]! - z) / far) * w0;
    for (let i = KEPT; i < n; i++) {
      const f = order[i]! * 8, w = weight[order[i]!]!, l = Math.hypot(found[f]! - x, found[f + 1]! - y, found[f + 2]! - z) || 1;
      lx += ((found[f]! - x) / l) * w; ly += ((found[f + 1]! - y) / l) * w; lz += ((found[f + 2]! - z) / l) * w;
      out[t + 4]! += found[f + 4]!; out[t + 5]! += found[f + 5]!; out[t + 6]! += found[f + 6]!;
    }
    const l = Math.hypot(lx, ly, lz);
    if (l > 1e-9) { out[t] = x + (lx / l) * far; out[t + 1] = y + (ly / l) * far; out[t + 2] = z + (lz / l) * far; }
  }
  if (kept < KEPT) out[at + kept * 8 + 3] = -1;
  return kept;
}
