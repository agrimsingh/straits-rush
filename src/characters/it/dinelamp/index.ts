/**
 * Evening lamplight on the fitted diners and their meals at Lau Pa Sat, Boat Quay and Riverwalk. `?dinelamp=0` lights them as before.
 * `__dinelamp.set({...})` tunes it live and `set(null)` switches it off.
 */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { duskLive } from '../../../render/lighting/step/dusk-live/api';
import type { Hall, Terrace } from '../dinefit/data';
import { LampField } from './field';

export { LF } from './field';

/** `gain` scales the light, `lift` raises dimmer places, `fill` lights people outdoors between lamps, `model` deepens the shaded side. */
export interface LampLook { gain: number; sat: number; model: number; spill: number; fill: number; warm: number; lift: number; roll: number; contrast: number }
export const LAMP_LOOK: LampLook = { gain: 0.55, sat: 0.9, model: 1.2, spill: 0.8, fill: 0.7, warm: 1, lift: 2.5, roll: 0.5, contrast: 1.04 };

/** How far lamplight has taken over, by the share of night. */
export function evening(night: number) {
  const e = Math.min(1, Math.max(0, (night - 0.1) / 0.6));
  return e * e * (3 - 2 * e);
}

export interface DineLamp {
  uniforms: Record<string, THREE.IUniform>;
  /** Sets this frame's light. Returns whether any lamplight shows. */
  frame(night: number): boolean;
  /** Writes the light at (x, z) into an instance record, all zeros outside the lit venues. */
  put(A: Float32Array, at: number, x: number, z: number, indoor: boolean): void;
  dispose(): void;
}

export function dineLamp(ctx: WorldContext, halls: Hall[], terraces: Terrace[], redraw: () => void): DineLamp | null {
  if (ctx.params?.raw?.get('dinelamp') === '0') return null;
  const field = new LampField(halls, terraces);
  const U = { lLook: { value: new THREE.Vector4() }, lLook2: { value: new THREE.Vector4() }, lLook3: { value: new THREE.Vector4() } };
  let look = { ...LAMP_LOOK }, on = true;
  const info = {
    set(o: Partial<LampLook> | null) { on = !!o; if (o) look = { ...LAMP_LOOK, ...o }; redraw(); },
    get on() { return on; },
    get evening() { return U.lLook.value.x; },
  };
  const G = globalThis as { __dinelamp?: unknown };
  G.__dinelamp = info;
  return {
    uniforms: U,
    frame(night) {
      const e = on ? evening(night) : 0;
      U.lLook.value.set(e, look.gain, look.sat, look.model);
      U.lLook2.value.set(look.spill, duskLive.weight, look.warm, look.fill);
      U.lLook3.value.set(look.lift, look.roll, look.contrast, 0);
      return e > 0;
    },
    put(A, at, x, z, indoor) { A.set(field.at(x, z, indoor), at); },
    dispose() { if (G.__dinelamp === info) delete G.__dinelamp; },
  };
}
