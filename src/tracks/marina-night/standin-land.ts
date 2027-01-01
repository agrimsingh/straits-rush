// Temporary land mass that opens the bay while only the placeholder ground exists.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { disposeObject } from '../../core/materials';
import type { ModuleInstance, WorldContext } from '../../core/world-types';
import shoreline from './shoreline.json';

const ring = (f: number[]) => {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < f.length; i += 2) out.push(new THREE.Vector2(f[i], -f[i + 1]));
  return out;
};

export function buildLand(ctx: WorldContext): ModuleInstance {
  ctx.streamer.setLayerEnabled('ground', false);
  const parts = shoreline.map(([outer, ...holes]) => {
    const shape = new THREE.Shape(ring(outer));
    shape.holes.push(...holes.map((h) => new THREE.Path(ring(h))));
    return new THREE.ExtrudeGeometry(shape, { depth: 3.98, bevelEnabled: false }).rotateX(-Math.PI / 2);
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), ctx.materials.get('concrete', { color: 0x9a978e, side: THREE.DoubleSide }));
  parts.forEach((g) => g.dispose());
  mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  return { object: root, dispose() { ctx.streamer.setLayerEnabled('ground', true); disposeObject(root); } };
}
