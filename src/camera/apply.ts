import type * as THREE from 'three';
import type { CameraPose } from './types';

/** Copy a chase camera pose onto a three.js camera. Kept apart from the core so the core runs in Node. */
export function applyCameraPose(cam: THREE.PerspectiveCamera, pose: CameraPose): void {
  cam.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
  cam.up.set(pose.up.x, pose.up.y, pose.up.z);
  cam.lookAt(pose.target.x, pose.target.y, pose.target.z);
  if (cam.fov !== pose.fovDeg) {
    cam.fov = pose.fovDeg;
    cam.updateProjectionMatrix();
  }
  cam.updateMatrixWorld();
}
