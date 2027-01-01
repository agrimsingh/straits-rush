// Holds the paved rise beside the timber jump it replaces.
import * as THREE from 'three';
import type { TracksideCut } from '../../types';
import { Batch } from '../stunts/batch';
import { expose, paved, paving, switches, unexpose, type Look } from './flag';
import type { Rise } from './ramp';

type Kind = 'feature' | 'shade';

/** `earlier(on)` shows or hides the timber jump. */
export function mountRise(rise: Rise, first: Look | null, dev: boolean, root: THREE.Object3D, src: Record<Kind, THREE.Mesh | null>, earlier: (on: boolean) => void, cut?: (c: TracksideCut) => () => void) {
  const g = new THREE.Group(), cam = new THREE.Vector3(); g.name = 'waterfront-landing'; root.add(g);
  const pave = new THREE.Mesh(rise.pave); pave.name = 'waterfront-landing-pave'; pave.matrixAutoUpdate = false; pave.receiveShadow = true; pave.userData.bake = { exclude: true };
  // Lay its depth early, as the timber jump did, so the walk beneath isn't shaded too.
  pave.userData.depthFirst = true;
  g.add(pave);
  const batches: { b: Batch; k: Kind }[] = [];
  for (const [k, piece] of [['feature', rise.kit], ['shade', { near: rise.kit.shade }]] as const) {
    const s = src[k]; if (!s) continue;
    const b = new Batch([piece], s.material as THREE.Material, k === 'shade' ? 200 : 90, k === 'shade' ? 200 : 700), m = b.mesh;
    m.name = `waterfront-landing-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder; m.userData.bake = { exclude: true };
    g.add(m); batches.push({ b, k });
  }
  let cur = first, undo: (() => void) | null = null;
  const apply = () => {
    const on = paved(cur) && !!paving.material;
    if (paving.material) pave.material = paving.material;
    g.visible = on; earlier(!on);
    if (on && !undo && cut) undo = cut(rise.hatch); else if (!on && undo) { undo(); undo = null; }
    return { paved: on, tris: on ? rise.pave.index!.count / 3 : 0 };
  };
  paving.lend = (m) => { paving.material = m; apply(); };
  apply();
  if (dev) { switches.set('ramp', (l) => { cur = l; return apply(); }); expose(); }
  return {
    update(c: THREE.Vector3) { cam.copy(c); if (g.visible) for (const { b, k } of batches) { b.mesh.material = src[k]!.material; b.update(cam); } },
    dispose() { undo?.(); pave.geometry.dispose(); for (const { b } of batches) b.mesh.geometry.dispose(); g.removeFromParent(); paving.lend = (m) => { paving.material = m; }; if (dev) unexpose('ramp'); },
  };
}
