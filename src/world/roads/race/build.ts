import type { City } from '../kit/city';
import { clamp, hash, inRect, lerp } from '../kit/geom';
import type { Lod } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { Rect } from '../kit/types';
import { surfaceYNear } from '../surface/footway';
import type { Band, Cell, RaceField } from './field';
import { R_HALF, R_LEFT, R_LX, R_LZ, R_RIGHT, R_S, R_SLOPE, R_X, R_Y, R_Z, ROW } from './spec';

/** City paint is hidden over this range around the race surface. */
export const PAINT_BAND: Band = { below: 4, above: 2.5 };
/** City ground and carriageway removed under the race surface. */
export const groundBand = (lod: Lod): Band => ({ below: [0.5, 0.8, 1.5][lod], above: 1.5 });

const OVERLAP = 0.06;
/**
 * Tint that makes plain city asphalt read like trackside tarmac of a given linear colour.
 * Trackside's lighting and street shading even out differences between themes, so follow them halfway.
 */
function joinTint(c: number[]) {
  const lum = (c[0] + c[1] + c[2]) / 3 || 0.1, t = 1.3 * Math.sqrt(clamp(lum, 0.05, 0.2) / 0.095);
  return c.map((v) => t * lerp(1, v / lum, 0.4));
}

function noise(x: number, z: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const h = (a: number, b: number) => hash(Math.imul(a, 73856093) ^ Math.imul(b, 19349663), seed);
  return lerp(lerp(h(i, j), h(i + 1, j), su), lerp(h(i, j + 1), h(i + 1, j + 1), su), sv);
}

/** Visible city level beside the race surface. */
function levelAt(city: City, x: number, z: number, y: number, lod: Lod): number | null {
  const s = lod < 2 ? surfaceYNear(city, x, z, y) : null;
  if (s !== null) return s;
  if (city.data.land.length && !city.isLandFast(x, z)) return null;
  return city.ground(x, z);
}

export function buildRace(field: RaceField, city: City, rect: Rect, lod: Lod): MeshData | null {
  const m = new MeshBuilder();
  const cols = lod === 0 ? [-1, -0.97, -0.7, -0.35, 0, 0.35, 0.7, 0.97, 1] : lod === 1 ? [-1, -0.97, 0, 0.97, 1] : [-1, 1];
  const step = [1, 2, 6][lod], sink = groundBand(lod).below + 0.2;

  field.ribbons.forEach(({ rows, closed, join }, ri) => {
    const n = rows.length / ROW, s0 = rows[R_S], span = rows[(n - 1) * ROW + R_S] - s0 || 1;
    const tint = join && [...joinTint(join.slice(0, 3)), ...joinTint(join.slice(3, 6))];
    const at = (i: number, d: number, dy = 0): [number, number, number] => {
      const o = i * ROW;
      return [rows[o + R_X] + rows[o + R_LX] * d, rows[o + R_Y] + rows[o + R_SLOPE] * d + dy, rows[o + R_Z] + rows[o + R_LZ] * d];
    };
    const lat = (i: number, f: number) => {
      const o = i * ROW, hw = rows[o + R_HALF];
      if (f === 1) return rows[o + R_LEFT] + OVERLAP;
      if (f === -1) return -rows[o + R_RIGHT] - OVERLAP;
      return f * hw;
    };
    const own = (i: number, j: number) => inRect(rect, (rows[i * ROW + R_X] + rows[j * ROW + R_X]) / 2, (rows[i * ROW + R_Z] + rows[j * ROW + R_Z]) / 2);
    const other = (i: number) => (q: Cell) => q.ribbon === ri && (Math.abs(q.i - i) < 12 || (!!closed && Math.abs(q.i - i) > n - 12));

    const emitRow = (i: number) => {
      const o = i * ROW, a = Math.max(0, i - 1) * ROW, b = Math.min(n - 1, i + 1) * ROW;
      const run = Math.hypot(rows[b + R_X] - rows[a + R_X], rows[b + R_Z] - rows[a + R_Z]) || 1, g = (rows[b + R_Y] - rows[a + R_Y]) / run;
      const lx = rows[o + R_LX], lz = rows[o + R_LZ], sl = rows[o + R_SLOPE];
      let nx = -lx * sl + lz * g, nz = -lz * sl - lx * g;
      const l = Math.hypot(nx, 1, nz); nx /= l; nz /= l;
      const base = m.vertexCount;
      for (const f of cols) {
        const [x, y, z] = at(i, lat(i, f));
        const edge = Math.abs(f);
        if (tint) {
          // A short link between stretches of trackside tarmac carries their tone across.
          const k = (rows[o + R_S] - s0) / span, t = (0.97 + 0.06 * noise(x / 12, z / 12, 7)) * (edge === 1 ? 0.9 : 1);
          m.r = lerp(tint[0], tint[3], k) * t; m.g = lerp(tint[1], tint[4], k) * t; m.b = lerp(tint[2], tint[5], k) * t; m.ao = 1;
          m.v(x, y, z, nx, 1 / l, nz, lat(i, f), rows[o + R_S]);
          continue;
        }
        // Wear: broad tonal drift, a rubbered middle and grime toward the barriers.
        const t = 1.0 + 0.2 * noise(x / 27, z / 27, 7) + 0.1 * (noise(x / 8, z / 8, 8) - 0.5) - (edge > 0.9 ? 0.12 : edge < 0.2 ? 0.08 : edge < 0.5 ? 0.04 : 0);
        const warm = (noise(x / 55, z / 55, 9) - 0.5) * 0.06;
        m.r = t * (1 + warm); m.g = t; m.b = t * (1 - warm); m.ao = edge === 1 ? 0.8 : 1;
        m.v(x, y, z, nx, 1 / l, nz, lat(i, f), rows[o + R_S]);
      }
      return base;
    };

    /** Skirt foot and optional upstand for one edge point. */
    const foot = (i: number, d: number, out: number) => {
      const [x, y, z] = at(i, d), [ox, , oz] = at(i, d + out * 0.3);
      const g = levelAt(city, ox, oz, y, lod) ?? levelAt(city, x, z, y, lod);
      if (g === null) return { lo: y - 0.8, hi: y };
      return { lo: Math.min(y - sink, Math.max(y - 6, g - 0.4)), hi: g > y + 0.03 && g < y + 1.5 ? g + 0.02 : y };
    };

    const wall = (A: number[], B: number[], loA: number, loB: number, s0: number, s1: number, flip: boolean) => {
      const a0 = [A[0], loA, A[2]], b0 = [B[0], loB, B[2]];
      const uv = [s0, loA, s1, loB, s1, B[1], s0, A[1]];
      if (flip) m.quad(b0, a0, A, B, [s1, loB, s0, loA, s0, A[1], s1, B[1]]); else m.quad(a0, b0, B, A, uv);
    };

    let prev = -1;
    const feet = new Map<number, { lo: number; hi: number }>();
    const footOf = (i: number, side: number) => {
      const k = i * 2 + (side > 0 ? 1 : 0);
      let f = feet.get(k);
      if (!f) feet.set(k, (f = foot(i, lat(i, side), side)));
      return f;
    };
    for (let i = 0; i < n - 1; i += step) {
      const j = Math.min(n - 1, i + step);
      if (!own(i, j)) { prev = -1; continue; }
      m.use(tint ? 'asphalt' : 'asphaltRace');
      const p = prev < 0 ? emitRow(i) : prev, q = emitRow(j);
      for (let c = 0; c < cols.length - 1; c++) { m.tri(p + c, q + c, q + c + 1); m.tri(p + c, q + c + 1, p + c + 1); }
      prev = q;
      const s0 = rows[i * ROW + R_S], s1 = rows[j * ROW + R_S];
      for (const side of [1, -1]) {
        const A = at(i, lat(i, side)), B = at(j, lat(j, side));
        const [mx, my, mz] = at(i, lat(i, side) + side * 0.2);
        if (field.heightAt(mx, mz, my, 1.5, other(i)) !== null) continue;
        const fa = footOf(i, side), fb = footOf(j, side);
        const deep = Math.max(A[1] - fa.lo, B[1] - fb.lo) > sink + 0.5;
        m.use(deep ? 'concreteWeathered' : 'asphalt', deep ? 0xb4b0a8 : 0x9a9a9a, 0.75);
        // Seen from the left, travel runs right to left.
        wall(A, B, fa.lo, fb.lo, s0, s1, side > 0);
        if (fa.hi > A[1] || fb.hi > B[1]) {
          m.use('concreteWeathered', 0xb4b0a8, 0.85);
          wall([A[0], fa.hi, A[2]], [B[0], fb.hi, B[2]], A[1], B[1], s0, s1, side < 0);
        }
      }
    }
    if (!closed) for (const [i, j] of [[0, Math.min(n - 1, step)], [n - 1, Math.max(0, n - 1 - ((n - 2) % step) - 1)]]) {
      if (n < 2 || !own(Math.min(i, j), Math.max(i, j))) continue;
      const [cx, cy, cz] = at(i, 0);
      if (field.heightAt(cx, cz, cy, 1.5, other(i)) !== null) continue;
      m.use('concreteWeathered', 0xb4b0a8, 0.75);
      const L = at(i, lat(i, 1)), R = at(i, lat(i, -1)), fl = footOf(i, 1), fr = footOf(i, -1);
      const lo = Math.max(cy - 6, Math.min(fl.lo, fr.lo, clamp(levelAt(city, cx, cz, cy, lod) ?? cy, cy - 6, cy) - 0.4));
      wall(L, R, lo, lo, 0, 20, i !== 0);
    }
  });
  return m.triCount ? m.build() : null;
}
