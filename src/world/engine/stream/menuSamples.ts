import { BufferAttribute, BufferGeometry, type Object3D } from 'three';
import type { WorldContext } from '../../../core/world-types';

/** Throwaway meshes carrying the materials a system will draw, so their shaders compile without building its content. */
export type MenuSample = (ctx: WorldContext) => Object3D | null | Promise<Object3D | null>;

export const menuSamples = new Map<string, MenuSample>();
export function registerMenuSample(id: string, make: MenuSample) { menuSamples.set(id, make); return () => { menuSamples.delete(id); }; }

/** One degenerate triangle, enough geometry to pick a program. */
export function sampleGeometry() {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3));
  return g;
}

/** While `wait` is set, heavy asset work that shaders don't depend on holds off until the menu hands over. */
export const menuHold: { wait: Promise<void> | null; /** Background GPU readbacks in progress; compiles wait for them. */ reading: number } = { wait: null, reading: 0 };
export function holdMenuAssets() {
  let release = () => {};
  const p = (menuHold.wait = new Promise<void>((ok) => { release = ok; }));
  return () => { if (menuHold.wait === p) menuHold.wait = null; release(); };
}
