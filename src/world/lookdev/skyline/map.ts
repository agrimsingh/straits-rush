// Decoded generalised map of the region around the covered city. Pure data, no three.js.
import { MAP, MAP_B64, ROUTES } from './mapData';

export type Rect = readonly [number, number, number, number];
export interface Cover { land: number; tree: number; built: number; road: number; relief: number }

export async function inflate(b64: string): Promise<Uint8Array> {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export class RegionMap {
  readonly land: Float32Array; readonly tree: Float32Array; readonly built: Float32Array; readonly road: Float32Array; readonly relief: Float32Array;
  constructor(raw: Uint8Array, readonly x0 = MAP.x0, readonly z0 = MAP.z0, readonly cell = MAP.cell, readonly w = MAP.w, readonly h = MAP.h) {
    const n = w * h, m = n / 4;
    if (raw.length !== n + 4 * m) throw new Error('skyline map has the wrong size');
    const plane = (o: number, len: number, k: number) => Float32Array.from(raw.subarray(o, o + len), (v) => v * k);
    this.land = plane(0, n, 1 / 3);
    this.tree = plane(n, m, 1 / 7); this.built = plane(n + m, m, 1 / 7);
    this.road = plane(n + 2 * m, m, 1 / 3); this.relief = plane(n + 3 * m, m, 3);
  }
  get x1() { return this.x0 + this.w * this.cell; }
  get z1() { return this.z0 + this.h * this.cell; }
  private at(a: Float32Array, w: number, h: number, x: number, z: number) {
    const s = (this.cell * this.w) / w;
    const fx = Math.min(w - 1.001, Math.max(0, (x - this.x0) / s - 0.5)), fz = Math.min(h - 1.001, Math.max(0, (z - this.z0) / s - 0.5));
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * w + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v;
  }
  landAt(x: number, z: number) { return this.at(this.land, this.w, this.h, x, z); }
  sample(x: number, z: number): Cover {
    const w = this.w / 2, h = this.h / 2;
    return { land: this.landAt(x, z), tree: this.at(this.tree, w, h, x, z), built: this.at(this.built, w, h, x, z), road: this.at(this.road, w, h, x, z), relief: this.at(this.relief, w, h, x, z) };
  }
  /** RGBA texels at full size: land, tree, built, road. */
  texels(): Uint8Array {
    const out = new Uint8Array(this.w * this.h * 4);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const c = this.sample(this.x0 + (i + 0.5) * this.cell, this.z0 + (j + 0.5) * this.cell), k = (j * this.w + i) * 4;
      out[k] = c.land * 255; out[k + 1] = c.tree * 255; out[k + 2] = c.built * 255; out[k + 3] = c.road * 255;
    }
    return out;
  }
}

export const loadMap = async () => new RegionMap(await inflate(MAP_B64));

export function routes(flat: readonly number[] = ROUTES): [number, number][][] {
  const out: [number, number][][] = [];
  for (let i = 0; i < flat.length;) {
    const n = flat[i++]; let x = flat[i], z = flat[i + 1]; const r: [number, number][] = [[x * 8, z * 8]]; i += 2;
    for (let k = 1; k < n; k++, i += 2) { x += flat[i]; z += flat[i + 1]; r.push([x * 8, z * 8]); }
    out.push(r);
  }
  return out;
}

export const inRect = (r: Rect, x: number, z: number, pad = 0) => x > r[0] - pad && x < r[2] + pad && z > r[1] - pad && z < r[3] + pad;
export const rectDist = (r: Rect, x: number, z: number) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
