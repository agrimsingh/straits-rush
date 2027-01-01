/** Development stand-in figures for testing simulation without the character renderer. */
import * as THREE from 'three';
import { BODY, CLIP, type CrowdRenderer } from './contract';

export function createDebugCrowdRenderer(capacity = 2048): CrowdRenderer {
  const geo = new THREE.CapsuleGeometry(0.24, 1.2, 3, 8).translate(0, 0.84, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.count = 0; mesh.castShadow = true;
  mesh.userData.perfLayer = 'crowds';
  const m = new THREE.Matrix4(), c = new THREE.Color();
  return {
    object: mesh,
    update(b) {
      for (let i = 0; i < b.count; i++) {
        const sit = b.clip[i] >= CLIP.sit && b.clip[i] <= CLIP.kneel && b.clip[i] !== CLIP.drinkStand;
        const s = (b.body[i] === BODY.child ? 0.7 : 1) * Math.max(0.001, b.fade[i]);
        m.makeRotationY(b.heading[i]).scale(new THREE.Vector3(s * 0.9 + 0.1, s * (sit ? 0.75 : 1), s * 0.7));
        m.setPosition(b.x[i], b.y[i], b.z[i]);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c.setHSL(((b.seed[i] % 97) / 97) * 0.9, 0.45, 0.4));
      }
      mesh.count = b.count; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    setQuality() {},
    stats: () => ({ visible: mesh.count, draws: 1, triangles: mesh.count * 100, perLod: [mesh.count] }),
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}
