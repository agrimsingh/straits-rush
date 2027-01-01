/**
 * The light that reaches one spectator, read from the lamps the renderer lights the ground with.
 * Nothing here changes the scene's own lighting.
 */
import { DataUtils } from 'three';
import { sharedSlotData, sharedUniforms } from '../../../../render/lighting/shared/state';
import { DUSK_SLOT, D_CELL, D_G0, D_N, D_PER } from '../../../../render/lighting/step/dusk-live/glsl';
import { FIELD_SLOT } from '../../../../render/lighting/step/night-field/glsl';
import { ORIGIN, SITES } from '../../../../world/landmarks/supertrees/sites';
import type { Place, RGB } from './plan';

/** Floats per sample: key rgb, key direction xyz, second rgb, second direction xyz. */
export const LS = 12;
const N = 512;
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Colour each Supertree cluster throws on the people below. */
const GLOW: Record<string, RGB> = { grove: [0.62, 0.3, 1.0], golden: [0.75, 0.4, 1.0], silver: [0.25, 0.6, 1.0] };

interface Tex { image?: { data?: ArrayLike<number> }; version?: number }
const dataOf = (k: string) => (sharedUniforms[k]?.value as Tex | undefined)?.image?.data;

/** Scales `c` in place so its luminance rolls off toward `knee`, and mutes its colour. */
export function shape(c: Float32Array | number[], o: number, gain: number, knee: number, chroma: number) {
  let r = c[o]! * gain, g = c[o + 1]! * gain, b = c[o + 2]! * gain;
  const l = lum(r, g, b);
  if (l <= 1e-6) { c[o] = c[o + 1] = c[o + 2] = 0; return; }
  const k = 1 / (1 + l / knee);
  r = l + (r - l) * chroma; g = l + (g - l) * chroma; b = l + (b - l) * chroma;
  c[o] = Math.max(0, r * k); c[o + 1] = Math.max(0, g * k); c[o + 2] = Math.max(0, b * k);
}

export class LocalLight {
  /** Changes when the lamps around the camera were rebuilt. */
  stamp = '';
  private E = sharedSlotData();
  private acc = new Float32Array(LS);

  constructor(private P: Place, private garden: boolean) {}

  /** Call once a frame. */
  sync() {
    const E = this.E, d = DUSK_SLOT * 4, f = FIELD_SLOT * 4;
    const v = (k: string) => (sharedUniforms[k]?.value as Tex | undefined)?.version ?? 0;
    this.stamp = E[d + 3]! > 0 ? `d${E[d]},${E[d + 1]},${v('srCityData')}` : E[f + 3]! > 0 ? `f${E[f]},${E[f + 1]},${v('srCityPools')}` : '';
  }

  private field(px: ArrayLike<number>, x: number, y: number, z: number, w: number) {
    const E = this.E, o = FIELD_SLOT * 4, u = (x - E[o]!) * E[o + 2]!, v = (z - E[o + 1]!) * E[o + 2]!;
    if (u <= 0 || v <= 0 || u >= 1 || v >= 1) return false;
    const k = ((N + Math.floor(v * N)) * N * 2 + Math.floor(u * N)) * 4, h = (i: number) => DataUtils.fromHalfFloat(px[k + i]!);
    if (h(3) <= 0.01) return false;
    const up = y - (h(N * 4 + 3) - 64), g = w * E[o + 3]! * (1 - ss(9, 16, up)) * (1 - ss(2.5, 5, -up));
    const r = h(0) * g, gg = h(1) * g, b = h(2) * g, l = lum(r, gg, b), A = this.acc;
    A[0]! += r; A[1]! += gg; A[2]! += b;
    A[3]! += h(N * 4) * l; A[4]! += h(N * 4 + 1) * l; A[5]! += h(N * 4 + 2) * l;
    return true;
  }

  private dusk(D: ArrayLike<number>, x: number, y: number, z: number) {
    const E = this.E, o = DUSK_SLOT * 4, cx = Math.floor((x - E[o]!) / D_CELL), cz = Math.floor((z - E[o + 1]!) / D_CELL);
    if (cx < 0 || cz < 0 || cx >= D_N || cz >= D_N) return false;
    const base = (D_G0 + (cz * D_N + cx) * (D_PER / 4)) * 4, A = this.acc;
    let tr = 0, tg = 0, tb = 0, sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < D_PER; i++) {
      const id = D[base + i]! | 0;
      if (!id) break;
      const a = id * 4, ox = x - D[a]!, oz = z - D[a + 2]!, q = (ox * ox + oz * oz) * D[a + 3]!;
      if (q >= 1) continue;
      const rx = x - D[a + 8]!, rz = z - D[a + 9]!, ax = D[a + 10]!, az = D[a + 11]!;
      // People stand at the edge of the pools drawn for the road, so they take a wider share.
      let la = ((rx * ax + rz * az) * D[a + 12]!) / 1.35;
      const lb = ((rz * ax - rx * az) * D[a + 13]!) / 1.35;
      if (D[a + 14]! > 0.5 && la < 0) la *= 2;
      const m = la * la + lb * lb, f = 1 / (1 + m * (1 + 0.6 * m)), hh = D[a + 15]!;
      const k = f * (1 - q) ** 2 * (1 - ss(hh * 0.8, hh * 1.8 + 2, y - D[a + 7]!));
      const r = D[a + 4]! * k, g = D[a + 5]! * k, b = D[a + 6]! * k, l = lum(r, g, b);
      sr += r; sg += g; sb += b; tr = Math.max(tr, r); tg = Math.max(tg, g); tb = Math.max(tb, b);
      const dx = -ox, dy = D[a + 1]! - y, dz = -oz, n = Math.hypot(dx, dy, dz) || 1;
      A[3]! += (dx / n) * l; A[4]! += (dy / n) * l; A[5]! += (dz / n) * l;
    }
    A[0] = tr + (sr - tr) * 0.3; A[1] = tg + (sg - tg) * 0.3; A[2] = tb + (sb - tb) * 0.3;
    return true;
  }

  /**
   * Fills `out` for someone standing at (x, y, z). (tx, tz) points toward the track.
   * Returns false while the lamps there are not known yet.
   */
  sample(x: number, y: number, z: number, tx: number, tz: number, out: Float32Array): boolean {
    const A = this.acc, E = this.E, P = this.P;
    A.fill(0);
    let known = false;
    const hy = y + 1.3;
    if (E[DUSK_SLOT * 4 + 3]! > 0) {
      const D = dataOf('srCityData');
      if (D) known = this.dusk(D, x, hy, z);
    } else if (E[FIELD_SLOT * 4 + 3]! > 0) {
      const px = dataOf('srCityPools');
      if (px && px.length >= N * N * 16) {
        known = this.field(px, x, y, z, 0.6);
        // Light on the track in front spills onto the people beside it.
        const before = lum(A[0]!, A[1]!, A[2]!);
        known = this.field(px, x + tx * 4, y, z + tz * 4, 0.4) || known;
        const more = lum(A[0]!, A[1]!, A[2]!) - before;
        A[3]! += tx * more * 0.8; A[5]! += tz * more * 0.8;
      }
    }
    // Lamps light people from the side more than the ground map says.
    let dx = A[3]!, dy = A[4]!, dz = A[5]!;
    const n = Math.hypot(dx, dy, dz);
    if (n > 1e-6) { dx /= n; dy /= n; dz /= n; } else { dx = tx * 0.7; dy = 0.7; dz = tz * 0.7; }
    let hz = Math.hypot(dx, dz);
    if (hz < 0.5) { const k = 0.5 - hz; dx += tx * k; dz += tz * k; hz = Math.hypot(dx, dz); }
    dy = Math.min(dy, 0.75);
    const m = Math.hypot(dx, dy, dz) || 1;
    A[3] = dx / m; A[4] = dy / m; A[5] = dz / m;
    shape(A, 0, P.lamp, P.knee, P.chroma);

    // Second light: the glow of landmarks, or spill off the track.
    let gr = 0, gg = 0, gb = 0, gx = 0, gy = 0, gz = 0;
    if (this.garden && P.glow > 0) for (const s of SITES) {
      const vx = ORIGIN[0] + s.x - x, vz = ORIGIN[2] + s.z - z, vy = ORIGIN[1] + s.h * 0.55 - hy, d2 = vx * vx + vz * vz;
      if (d2 > 90 * 90) continue;
      const c = GLOW[s.cluster]!, e = (P.glow * (s.h / 30) * 260) / (d2 + 300) * (1 - ss(50 * 50, 90 * 90, d2)), d = Math.hypot(vx, vy, vz);
      gr += c[0] * e; gg += c[1] * e; gb += c[2] * e; gx += (vx / d) * e; gy += (vy / d) * e; gz += (vz / d) * e;
    }
    const sl = lum(P.spill[0], P.spill[1], P.spill[2]);
    A[6] = gr + P.spill[0]; A[7] = gg + P.spill[1]; A[8] = gb + P.spill[2];
    gx += tx * sl * 0.9; gy += sl * 0.45; gz += tz * sl * 0.9;
    const q = Math.hypot(gx, gy, gz) || 1;
    A[9] = gx / q; A[10] = gy / q; A[11] = gz / q;
    shape(A, 6, 1, 1.2, 1);
    out.set(A);
    return known;
  }
}
