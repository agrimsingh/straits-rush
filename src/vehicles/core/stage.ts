/** Self-lit stage for menu previews and UI art, independent of the time of day. */
import * as THREE from 'three';
import { makeEnvMap } from './envmap';

export function createStage(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const envMap = makeEnvMap(renderer, 0);
  scene.environment = envMap;
  scene.environmentIntensity = 1.1;
  scene.background = null;
  const key = new THREE.DirectionalLight(0xfff2e2, 2.8);
  key.position.set(3, 5, -4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 15 });
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.01;
  const rim = new THREE.DirectionalLight(0xcfe4ff, 2.2); rim.position.set(-4, 2.5, 4);
  const fill = new THREE.DirectionalLight(0xffffff, 0.6); fill.position.set(-4, 1, -3);
  const pivot = new THREE.Group();
  scene.add(key, rim, fill, pivot);
  return {
    scene, pivot, key, rim, fill,
    dispose() { envMap.dispose(); key.shadow.map?.dispose(); },
  };
}

/** Framing that fits a box inside the camera view from a given azimuth/elevation (degrees; 0 = front). */
export function frameBox(cam: THREE.PerspectiveCamera, box: THREE.Box3, azDeg: number, elDeg: number, margin = 1.08) {
  const az = THREE.MathUtils.degToRad(azDeg), el = THREE.MathUtils.degToRad(elDeg);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();
  cam.position.copy(c).addScaledVector(dir, size * 3);
  cam.lookAt(c); cam.updateMatrixWorld();
  const inv = cam.matrixWorldInverse;
  const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), th = tv * cam.aspect;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
    pts.push(p); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const ox = (minX + maxX) / 2, oy = (minY + maxY) / 2;
  let back = -1e9;
  for (const p of pts) back = Math.max(back, p.z + Math.max(Math.abs(p.x - ox) / th, Math.abs(p.y - oy) / tv) * margin);
  cam.translateX(ox); cam.translateY(oy); cam.translateZ(back);
  cam.near = 0.05; cam.far = 100; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

/** World bounds of visible meshes, sampling vertices for skinned meshes. */
export function visibleBounds(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3(), v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverseVisible((o: any) => {
    if (!o.isMesh || o.userData.noFrame) return;
    const pos = o.geometry.attributes.position;
    const stepN = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += stepN) { o.getVertexPosition(i, v); box.expandByPoint(v.applyMatrix4(o.matrixWorld)); }
  });
  return box;
}
