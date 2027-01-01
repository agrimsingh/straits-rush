// The open wall in the scene: its panes, and the live switch to the opaque wall.
import * as THREE from 'three';
import type { Geo } from '../../../trackside/geo';
import type { Trackside } from '../../../trackside/types';
import type { Mode } from './flag';
import type { Bodies, Body } from './wall';

/** The kit's fence material, which also draws glass. */
export function glassOf(ts: Trackside | undefined): THREE.Mesh | null {
  return (ts?.layers.fence?.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh | undefined) ?? null;
}

/** Adds the open wall to `parent`, with live switches in dev modes. Returns the cleanup. */
export function mount(parent: THREE.Object3D, bodies: Bodies, mode: Mode, mat: THREE.Material, kit: THREE.Mesh, name: string, cast: boolean): () => void {
  const make = (id: string, { Y, panes }: Body) => {
    Y.bake();
    const o = new THREE.Group(), m = new THREE.Mesh(Y.g.b.geometry(), mat);
    m.name = `${name}-${id}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = cast; m.userData.shadowCascades = 2;
    o.add(m);
    if (panes) {
      // After contact shadows (-1) and ahead of the early landmark skins (-0.5), so the base spares shading what it hides.
      m.renderOrder = -0.75;
      o.add(paneMesh(panes, kit, `${name}-${id}-glass`));
    }
    parent.add(o);
    return o;
  };
  const open = new Map<string, THREE.Object3D>([[bodies.cues, make('open', bodies.open)]]);
  for (const [k, b] of bodies.others) open.set(k, make(k, b));
  if (mode !== 'dev' && !bodies.others.length) return () => {};
  const solid = mode === 'dev' ? make('solid', bodies.solid) : null, W = globalThis as { __bayWall?: unknown; __bayCues?: unknown };
  let on = true, pick: string = bodies.cues;
  const sync = () => { for (const [k, o] of open) o.visible = on && k === pick; if (solid) solid.visible = !on; };
  sync();
  if (solid) W.__bayWall = { set(v: boolean) { on = v; sync(); } };
  if (bodies.others.length) W.__bayCues = { set(v: boolean) { pick = v ? 'cued' : 'plain'; sync(); } };
  return () => { delete W.__bayWall; delete W.__bayCues; };
}

function paneMesh(panes: Geo, kit: THREE.Mesh, name: string) {
  const m = new THREE.Mesh(panes.build(), kit.material);
  m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = kit.receiveShadow; m.renderOrder = kit.renderOrder;
  m.userData.bake = { exclude: true }; m.userData.noReflection = true;
  return m;
}
