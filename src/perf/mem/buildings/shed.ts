// Lets go of building data the CPU no longer needs once the GPU holds it.
import type * as THREE from 'three';
import { canRelease, releaseCopy } from '../../../core/releaseCopy';
import { memSave } from '../flags';

/** Whether the building memory savings are on. */
export const leanBuildings = () => memSave('buildings');
/** Whether CPU copies of building data may be dropped. */
export const shedBuildings = () => leanBuildings() && canRelease();

/** Bytes let go so far, by kind. */
export const shedStats: Record<string, number> = {};
export const countShed = (kind: string, n: number) => { if (n > 0) shedStats[kind] = (shedStats[kind] ?? 0) + n; };
if (typeof window !== 'undefined' && leanBuildings()) (window as unknown as { __buildingShed?: unknown }).__buildingShed = shedStats;

const empties = new Map<unknown, THREE.TypedArray>();
/** An empty array of the same type, so `count` and the element type stay readable. */
export function emptyLike<T extends THREE.TypedArray>(a: T): T {
  let e = empties.get(a.constructor);
  if (!e) empties.set(a.constructor, (e = new (a.constructor as Float32ArrayConstructor)(0)));
  return e as T;
}

const noop = () => {};

/** Drop the CPU copy of a static attribute once uploaded. Only for attributes nothing reads or uploads again. */
export function shedAttribute(a: THREE.BufferAttribute | undefined, kind: string, also?: () => void) {
  if (!a || !a.array?.byteLength || !shedBuildings()) return;
  a.onUploadCallback = () => {
    a.onUploadCallback = noop;
    countShed(kind, a.array.byteLength);
    a.array = emptyLike(a.array);
    also?.();
  };
}

/** `shedAttribute` for the named attributes of a geometry. */
export function shedAttributes(g: THREE.BufferGeometry | undefined, names: readonly string[], kind: string) {
  if (!g || !shedBuildings()) return;
  for (const n of names) shedAttribute(g.attributes[n] as THREE.BufferAttribute | undefined, kind);
}

/** Drop the CPU pixels of a fixed texture once uploaded. */
export function shedTexture<T extends THREE.Texture>(t: T, kind: string): T {
  if (!shedBuildings() || t.onUpdate) return t;
  t.onUpdate = () => {
    if (!t.source.dataReady) return;
    t.onUpdate = null;
    countShed(kind, releaseCopy(t, kind));
  };
  return t;
}

const shared = new Map<string, THREE.Texture>();
/** One GPU copy of a generated texture for every caller. Each gets a handle of its own to dispose. */
export function sharedTexture<T extends THREE.Texture>(key: string, make: () => T): T {
  if (!leanBuildings()) return make();
  let t = shared.get(key);
  if (!t) shared.set(key, (t = make()));
  else {
    const im = t.image as { width: number; height: number };
    countShed('shared noise (cpu+gpu)', im.width * im.height * 4 * 2.33);
  }
  return t.clone() as T;
}

/** Free the backing store of a scratch canvas. */
export function freeCanvas(c: { width: number; height: number }) {
  if (leanBuildings()) { c.width = 0; c.height = 0; }
}
