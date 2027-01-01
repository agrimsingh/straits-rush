import * as THREE from 'three';

const layers = new THREE.Layers();

/** Temporarily override an object's draw state so it can be drawn outside its hierarchy. */
export function borrow(o: any, over: Record<string, any>, into: any[], undo: (() => void)[]) {
  const all: Record<string, any> = { children: [], visible: true, frustumCulled: false, layers, ...over };
  const saved: Record<string, any> = {};
  for (const k in all) { saved[k] = o[k]; o[k] = all[k]; }
  into.push(o);
  undo.push(() => { for (const k in saved) o[k] = saved[k]; });
}
