import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WorldContext } from '../../../core/world-types';
import type { Ghost } from '../core/ghost';
import type { SampledPose } from '../core/pose';

const Y = new THREE.Vector3(0, 1, 0), UP = new THREE.Vector3(), TILT = new THREE.Quaternion();

/** Structural view of the optional 'vehicles' service; kept loose so this folder builds without it. */
interface LooseView { root: THREE.Object3D; basePos?: THREE.Vector3; baseQuat?: THREE.Quaternion; dispose(): void; drive?: { input: Record<string, any> } }
interface LooseService { create?(o: object): Promise<LooseView>; tick?(v: LooseView, dt: number): void }

function ghostMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { color: { value: new THREE.Color(0.35, 0.8, 1.6) }, opacity: { value: 1 } },
    vertexShader: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vN; varying vec3 vV;
void main() {
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vN = normalize(normalMatrix * objectNormal);
  vV = -mvPosition.xyz;
}`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying vec3 vN; varying vec3 vV;
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float a = (0.22 + 0.6 * rim * rim) * opacity;
  gl_FragColor = vec4(color * (0.6 + rim), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

function simpleKart(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(1.2, 0.35, 1.9).translate(0, 0.4, 0),
    new THREE.SphereGeometry(0.3, 16, 12).translate(0, 1.1, 0.25),
    new THREE.CylinderGeometry(0.25, 0.32, 0.5, 12).translate(0, 0.75, 0.25),
  ];
  for (const x of [-0.72, 0.72]) for (const z of [-0.62, 0.62]) parts.push(new THREE.CylinderGeometry(0.28, 0.28, 0.28, 14).rotateZ(Math.PI / 2).translate(x, 0.28, z));
  return mergeGeometries(parts);
}

/** Translucent kart with no collision and no shadows. */
export class GhostView {
  readonly root = new THREE.Group();
  private mat = ghostMaterial();
  /** Depth-only pass hides the model's own interior surfaces. */
  private depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
  private view: LooseView | null = null;
  private svc: LooseService | undefined;
  private body: THREE.Group | null = null;
  private dead = false;
  readonly ready: Promise<void>;

  constructor(ctx: WorldContext, g: Ghost, parent: THREE.Object3D) {
    this.root.name = 'replay-ghost';
    parent.add(this.root);
    this.svc = ctx.services.get<LooseService>('vehicles');
    this.ready = (async () => {
      try {
        if (typeof this.svc?.create === 'function') {
          const v = await this.svc.create({ racerId: g.racerId, kartId: g.kartId, seed: 3, minLod: 1 });
          if (this.dead) { v.dispose(); return; }
          if (v.basePos && v.baseQuat) {
            this.ghostify(v.root);
            this.view = v; this.svc.tick?.(v, 1 / 60);
            this.root.add(v.root); return;
          }
          v.dispose();
        }
      } catch (e) { console.warn('[replay] vehicle model unavailable for ghost', e); }
      if (this.dead) return;
      const geo = simpleKart();
      this.body = new THREE.Group(); this.body.add(new THREE.Mesh(geo, this.mat));
      this.ghostify(this.body); this.root.add(this.body);
    })();
  }

  private ghostify(o: THREE.Object3D) {
    const meshes: THREE.Mesh[] = [];
    o.traverse((c) => { if ((c as THREE.Mesh).isMesh) meshes.push(c as THREE.Mesh); else if ((c as THREE.Points).isPoints || (c as THREE.Line).isLine || (c as THREE.Sprite).isSprite) c.visible = false; });
    for (const m of meshes) {
      const src = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      // Decals, glows and pre-blended layers don't belong in a silhouette.
      if (src !== this.mat && src && (src.transparent || src.alphaTest > 0 || src.visible === false || src.colorWrite === false)) { m.visible = false; continue; }
      const pre = m.clone(false);
      Object.assign(pre, { matrixAutoUpdate: false, material: this.depth, renderOrder: 20, castShadow: false, receiveShadow: false, customDepthMaterial: undefined });
      pre.matrix.identity();
      m.material = this.mat; m.renderOrder = 21; m.castShadow = false; m.receiveShadow = false;
      m.customDepthMaterial = undefined as any; m.onBeforeRender = () => {};
      pre.onBeforeRender = () => {};
      m.add(pre);
    }
  }

  place(p: SampledPose, alpha: number, dt: number) {
    this.root.visible = alpha > 0.01;
    if (!this.root.visible) return;
    this.mat.uniforms.opacity.value = alpha;
    const v = this.view;
    if (v) {
      v.basePos!.set(p.pos.x, p.pos.y, p.pos.z);
      v.baseQuat!.setFromAxisAngle(Y, p.heading).premultiply(TILT.setFromUnitVectors(Y, UP.set(p.up.x, p.up.y, p.up.z).normalize()));
      const i = v.drive?.input;
      if (i) Object.assign(i, { speed: p.speed, throttle: p.speed > 1 ? 1 : 0, mode: p.mode, airborne: !p.grounded, drifting: p.drifting, driftDir: p.driftDir, driftLevel: p.driftLevel, slip: p.driftAngle, boosting: p.boosting });
      this.svc?.tick?.(v, Math.max(dt, 1e-4));
    } else if (this.body) {
      this.body.position.set(p.pos.x, p.pos.y, p.pos.z);
      this.body.quaternion.setFromAxisAngle(Y, p.heading + p.driftAngle).premultiply(TILT.setFromUnitVectors(Y, UP.set(p.up.x, p.up.y, p.up.z).normalize()));
    }
  }

  dispose() {
    this.dead = true;
    this.root.removeFromParent();
    this.view?.dispose();
    (this.body?.children[0] as THREE.Mesh | undefined)?.geometry.dispose();
    this.mat.dispose(); this.depth.dispose();
  }
}
