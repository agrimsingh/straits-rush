// Draws LOD1 in place of LOD0 while the water's planar reflection renders.
import * as THREE from 'three';
import type { LandmarkInstance } from './runtime';

export const mirrorStats = { passes: 0, swapped: 0, savedTris: 0 };

const held = (o: THREE.Object3D) => !!Object.getOwnPropertyDescriptor(o, 'visible')?.get;

/** Hook the scene's render callbacks. Returns a disposer. */
export function installMirrorLod(scene: THREE.Scene, all: () => Iterable<LandmarkInstance>): () => void {
  const before = scene.onBeforeRender, after = scene.onAfterRender;
  const swapped: THREE.Object3D[] = [];
  let on = true;
  const restore = () => {
    for (let i = 0; i < swapped.length; i += 2) { swapped[i].visible = true; swapped[i + 1].visible = false; }
    swapped.length = 0;
  };
  const pre = function (this: THREE.Scene, ...args: any[]) {
    restore(); // in case a pass threw
    (before as any).apply(this, args);
    if (!on || (args[3] as THREE.WebGLRenderTarget | null)?.texture?.name !== 'water-reflection') return;
    let saved = 0;
    for (const i of all()) {
      const near = i.levels[0], far = i.levels[1];
      if (i.current !== 0 || !near || !far || far.cold || i.def.update || !i.object.visible) continue;
      if (!near.root.visible || far.root.visible || held(near.root) || held(far.root)) continue;
      for (const c of far.root.children) if ((c as THREE.Group).isGroup && c.name.includes(':')) c.visible = !i.hidden.has(c.name);
      near.root.visible = false; far.root.visible = true;
      swapped.push(near.root, far.root);
      saved += near.stats.tris - far.stats.tris;
    }
    mirrorStats.passes++; mirrorStats.swapped = swapped.length / 2; mirrorStats.savedTris = saved;
  } as unknown as typeof before;
  const post = function (this: THREE.Scene, ...args: any[]) {
    restore();
    (after as any).apply(this, args);
  } as unknown as typeof after;
  scene.onBeforeRender = pre; scene.onAfterRender = post;
  return () => {
    on = false; restore();
    if (scene.onBeforeRender === pre) scene.onBeforeRender = before;
    if (scene.onAfterRender === post) scene.onAfterRender = after;
  };
}
