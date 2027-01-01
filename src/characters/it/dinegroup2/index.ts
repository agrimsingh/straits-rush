/**
 * Cheaper drawing of the diners and pedestrians around table groups. `?dinegroup2=0` draws them as before.
 * `__dinegroup2.set(on)` switches live.
 */
import type * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';

export interface Thrift {
  on: boolean;
  /** Which savings apply: lighter meshes, and light gathered per body. */
  mesh: boolean; lamps: boolean;
}

const all = new WeakMap<THREE.Object3D, Thrift>();

export function thrifty(ctx: WorldContext) {
  const q = ctx.params?.raw;
  return !!q && !ctx.params.sandbox && q.get('dinegroup2') !== '0' && q.get('dinegroup') !== '0' && q.get('dinefit') !== '0' && (ctx.quality?.level ?? 1) >= 1;
}

/** The switch shared by the layers of one crowd. */
export function thrift(ctx: WorldContext, root: THREE.Object3D): Thrift | null {
  if (!thrifty(ctx)) return null;
  let t = all.get(root);
  if (!t) {
    const T: Thrift = (t = { on: true, mesh: true, lamps: true });
    all.set(root, T);
    (globalThis as { __dinegroup2?: unknown }).__dinegroup2 = { set(on: boolean) { T.on = on; }, get on() { return T.on; }, parts: T };
  }
  return t;
}
