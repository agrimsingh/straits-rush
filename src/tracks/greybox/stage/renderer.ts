import * as THREE from 'three';
import type { CameraPose } from '../../../camera/types';
import { tuning } from '../../../sim/kart';
import { applyCameraPose } from '../../../camera/apply';
import { createPost, type StagePost } from './post';

export interface StageRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  /** Fixed pixel size pins the buffer at ratio 1 (capture). */
  setSize(w: number, h: number, fixed?: boolean): void;
  applyPose(p: CameraPose): void;
  render(dt: number, speedFx: number): void;
  dispose(): void;
}

export function createStageRenderer(w = 1280, h = 720, fixed = false): StageRenderer {
  const t = tuning.stage;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
  // Defaults; lighting setup may override tone mapping afterwards.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = t.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(fixed ? 1 : Math.min(devicePixelRatio || 1, t.maxPixelRatio));
  renderer.setSize(w, h, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, w / h, t.cameraNear, t.cameraFar);
  const post: StagePost = createPost(renderer, scene, camera, w, h);
  let exposure = t.exposure;

  return {
    renderer,
    scene,
    camera,
    canvas: renderer.domElement,
    setSize(cw, ch, fix = false) {
      const ratio = fix ? 1 : Math.min(devicePixelRatio || 1, tuning.stage.maxPixelRatio);
      renderer.setPixelRatio(ratio);
      renderer.setSize(cw, ch, false);
      post.setSize(cw, ch, ratio);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
    },
    applyPose(p) {
      const s = tuning.stage;
      if (camera.near !== s.cameraNear || camera.far !== s.cameraFar) {
        camera.near = s.cameraNear;
        camera.far = s.cameraFar;
        camera.updateProjectionMatrix();
      }
      applyCameraPose(camera, p);
    },
    render(dt, speedFx) {
      if (exposure !== tuning.stage.exposure) renderer.toneMappingExposure = exposure = tuning.stage.exposure;
      post.render(dt, speedFx);
    },
    dispose() {
      post.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
