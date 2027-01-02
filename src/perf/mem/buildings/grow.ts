// Tables and atlases that take memory only for the rows in use. Layout and contents stay as they were.
import type * as THREE from 'three';
import { leanBuildings } from './shed';

/** Rows a growable store starts with, or `full` when savings are off. */
export const startRows = (full: number, first: number) => (leanBuildings() && full > first ? first : full);

/** Next capacity holding `need` rows. */
export function nextRows(have: number, need: number, full: number, step: number) {
  let r = have;
  while (r < need && r < full) r += step;
  return Math.min(full, r);
}

/** Next power-of-two capacity holding `need` rows. */
export function nextPow2(have: number, need: number, full: number) {
  let r = have;
  while (r < need && r < full) r *= 2;
  return Math.min(full, r);
}

type Arr = Float32Array | Uint8Array;
export function grown<T extends Arr>(a: T, length: number): T {
  const b = new (a.constructor as Float32ArrayConstructor)(length) as T;
  (b as Float32Array).set(a);
  return b;
}

/** Give a data texture new storage. three fixes a texture's size at first upload, so the old copy goes. */
export function resizeTexture(t: THREE.Texture, data: Arr, width: number, height: number) {
  t.dispose();
  t.clearUpdateRanges();
  t.image = { data, width, height };
  t.needsUpdate = true;
}

export interface Level { data: Uint8Array; width: number; height: number }

/** Mip chain of the first `rows` rows of a square atlas, down to one row. */
export function rowLevels(base: Uint8Array, size: number, rows: number): Level[] {
  const out: Level[] = [{ data: base, width: size, height: rows }];
  for (let w = size >> 1, h = rows >> 1; w >= 1 && h >= 1; w >>= 1, h >>= 1) out.push({ data: new Uint8Array(w * h), width: w, height: h });
  return out;
}

/** The same chain for more rows. */
export function growLevels(levels: Level[], base: Uint8Array, size: number, rows: number): Level[] {
  const out = rowLevels(base, size, rows);
  for (let i = 1; i < levels.length; i++) out[i].data.set(levels[i].data);
  return out;
}

/** Shader lookup into an atlas that holds only its first rows. */
export const atlasLookup = (full: string) => (leanBuildings() ? 'texture2D(bAtlas, vTUv * vec2(1.0, float(textureSize(bAtlas, 0).x) / float(textureSize(bAtlas, 0).y))).r' : full);
