import * as THREE from 'three';

/** Copy a subset of the kit's road into geometry for the replacement surface. */
export function roadFrom(g: THREE.BufferGeometry, idx: number[]) {
  const P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.aUv, M = g.attributes.aMat;
  const map = new Map<number, number>(), pos: number[] = [], nor: number[] = [], road: number[] = [], out: number[] = [];
  for (const v of idx) {
    let k = map.get(v);
    if (k === undefined) {
      k = map.size; map.set(v, k);
      pos.push(P.getX(v), P.getY(v), P.getZ(v)); nor.push(N.getX(v), N.getY(v), N.getZ(v));
      road.push(UV.getX(v), UV.getY(v), M.getX(v), M.getZ(v));
    }
    out.push(k);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 4));
  o.setIndex(out); o.computeBoundingSphere();
  return o;
}
