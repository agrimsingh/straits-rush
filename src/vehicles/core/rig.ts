import * as THREE from 'three';
import { SKELETON, type BoneName, type V3 } from './fit';
import type { Rig } from './types';

/** An extra bone (tail, cloth, antenna, jaw, eyelid...). `pos` is in kart space. */
export interface ExtraBone { name: string; parent: BoneName | (string & {}); pos: V3 }

/** Standard chain helper: chain('tail', 'hips', points) -> tail0, tail1, ... */
export function chain(prefix: string, parent: string, points: readonly V3[]): ExtraBone[] {
  return points.map((pos, i) => ({ name: `${prefix}${i}`, parent: i ? `${prefix}${i - 1}` : parent, pos }));
}

/**
 * Build the shared skeleton. Avoid `overrides` for the major joints; they exist for small
 * adjustments and the animator tolerates them.
 */
export function createRig(extras: ExtraBone[] = [], overrides: Partial<Record<BoneName, V3>> = {}): Rig {
  const byName: Record<string, THREE.Bone> = {};
  const extra: Record<string, THREE.Bone> = {};
  const bind: Record<string, THREE.Vector3> = {};
  const list: THREE.Bone[] = [];
  const add = (name: string, parent: string | null, pos: V3) => {
    const b = new THREE.Bone();
    b.name = name;
    const p = new THREE.Vector3(pos[0], pos[1], pos[2]);
    bind[name] = p;
    b.position.copy(p);
    if (parent) {
      const pb = byName[parent];
      if (!pb) throw new Error(`rig: unknown parent ${parent}`);
      b.position.sub(bind[parent]);
      pb.add(b);
    }
    byName[name] = b;
    list.push(b);
    return b;
  };
  for (const s of SKELETON) add(s.name, s.parent, overrides[s.name] ?? s.pos);
  for (const e of extras) extra[e.name] = add(e.name, e.parent, e.pos);
  const root = byName.root;
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  return { root, bones: byName as Record<BoneName, THREE.Bone>, list, extra, bind, skeleton };
}

export const boneIndex = (rig: Rig, name: string): number => rig.list.findIndex((b) => b.name === name);

/** Tag every vertex of a geometry (authored in kart space) to follow one bone. */
export function rigidSkin(geo: THREE.BufferGeometry, rig: Rig, bone: string): THREE.BufferGeometry {
  const n = geo.attributes.position.count, i = boneIndex(rig, bone);
  if (i < 0) throw new Error(`rig: unknown bone ${bone}`);
  const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) { idx[v * 4] = i; w[v * 4] = 1; }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
  return geo;
}

/** Bind a skinned geometry authored in kart space. Add the result and rig.root to the same parent. */
export function bindSkin(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], rig: Rig): THREE.SkinnedMesh {
  const m = new THREE.SkinnedMesh(geo, mat);
  m.bind(rig.skeleton, new THREE.Matrix4());
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0.1), 1.6);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Attach a rigid object authored in kart space to a bone. */
export function attachToBone(rig: Rig, bone: string, obj: THREE.Object3D): void {
  const b = (rig.bones as Record<string, THREE.Bone>)[bone];
  obj.position.sub(rig.bind[bone]);
  obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  b.add(obj);
}

/** Restore the bind pose. */
export function resetRig(rig: Rig): void {
  for (const b of rig.list) {
    b.quaternion.identity();
    b.scale.set(1, 1, 1);
    b.position.copy(rig.bind[b.name]);
    if (b.parent && rig.bind[b.parent.name]) b.position.sub(rig.bind[b.parent.name]);
  }
}
