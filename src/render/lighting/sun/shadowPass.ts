import { DepthFormat, DepthTexture, Frustum, GreaterEqualCompare, LessEqualCompare, LinearFilter, PCFShadowMap, RedFormat, Sphere, UnsignedIntType, Vector4, WebGLRenderTarget } from 'three';
import type { BatchedMesh, Camera, InstancedMesh, Light, Mesh, Object3D, WebGLRenderer } from 'three';
import { gpuMemOn } from '../../../perf/gpumem/flags';
import type { CascadedSunShadow } from './cascades';

const sphere = new Sphere();

/** Per-object shadow controls read from `object.userData`. */
export interface ShadowUserData {
  /** Number of cascades (from the nearest) this mesh may cast into. 0..4. */
  shadowCascades?: number;
  /** Keep casting into every cascade regardless of size. */
  shadowAlways?: boolean;
}

/** World radius of one caster; for instanced meshes, of a single instance. */
function instanceRadius(im: InstancedMesh): number {
  const g = im.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const a = im.instanceMatrix.array;
  let s = 0;
  // Sample a few instances; some may be parked at zero scale.
  for (let k = 0; k < im.count && k < 4; k++) {
    const o = k * 16;
    s = Math.max(s, Math.hypot(a[o]!, a[o + 1]!, a[o + 2]!), Math.hypot(a[o + 4]!, a[o + 5]!, a[o + 6]!));
  }
  if (s === 0) return Infinity;
  return g.boundingSphere!.radius * s * im.matrixWorld.getMaxScaleOnAxis();
}

/** Cascade frustum that also rejects casters too small to matter at its resolution. */
export class CascadeFrustum extends Frustum {
  index = 0;
  /** Lets shadow-only meshes reject every colour pass in their intersectsFrustum. */
  readonly shadowCascade = true;
  /** Minimum caster radius in metres. */
  minRadius = 0;
  /** Looser limit for instanced batches, whose members add up (tree canopies, crowds). */
  minInstanceRadius = 0;
  culled = 0;

  override intersectsObject(object: Object3D): boolean {
    const o = object as Mesh & { boundingSphere?: Sphere | null; computeBoundingSphere?: () => void };
    if (o.boundingSphere !== undefined) {
      if (o.boundingSphere === null) o.computeBoundingSphere!();
      sphere.copy(o.boundingSphere!).applyMatrix4(o.matrixWorld);
    } else {
      const g = o.geometry;
      if (g.boundingSphere === null) g.computeBoundingSphere();
      sphere.copy(g.boundingSphere!).applyMatrix4(o.matrixWorld);
    }
    if (!this.intersectsSphere(sphere)) return false;
    if (this.index === 0) return true;
    const u = o.userData as ShadowUserData;
    let keep = true;
    if (u.shadowCascades !== undefined) keep = this.index < u.shadowCascades;
    else if (!u.shadowAlways && this.minRadius > 0 && !(o as unknown as BatchedMesh).isBatchedMesh) {
      const im = o as InstancedMesh;
      keep = im.isInstancedMesh ? instanceRadius(im) >= this.minInstanceRadius : sphere.radius >= this.minRadius;
    }
    if (!keep) this.culled++;
    return keep;
  }
}

type ShadowRender = (lights: Light[], scene: Object3D, camera: unknown, ...rest: unknown[]) => void;
const rect = new Vector4();

/** The target three would make for a PCF shadow, with one unused colour channel in place of four. Only depth is ever read. */
export function leanShadowMap(size: number, name: string, reversed: boolean): WebGLRenderTarget {
  const map = new WebGLRenderTarget(size, size, { format: RedFormat });
  const d = new DepthTexture(size, size, UnsignedIntType);
  d.name = name + '.shadowMap'; d.format = DepthFormat;
  d.compareFunction = reversed ? GreaterEqualCompare : LessEqualCompare;
  d.minFilter = LinearFilter; d.magFilter = LinearFilter;
  map.depthTexture = d;
  return map;
}

/**
 * Wraps three's shadow pass so our atlas is redrawn one cascade at a time instead of
 * being cleared and refilled whole. Other shadow-casting lights keep the stock path.
 */
export function installStaggeredShadows(renderer: WebGLRenderer, light: Light, shadow: CascadedSunShadow): () => void {
  const sm = renderer.shadowMap as unknown as { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean; render: ShadowRender };
  const orig = sm.render;
  const only = [light];
  const lean = gpuMemOn('shadow');

  const wrapped: ShadowRender = function (this: unknown, lights, scene, camera, ...rest) {
    if (!sm.enabled || (!sm.autoUpdate && !sm.needsUpdate) || !lights.includes(light)) return orig.call(this, lights, scene, camera, ...rest);
    if (!shadow.autoUpdate && !shadow.needsUpdate) return orig.call(this, lights, scene, camera, ...rest);
    if (lights.length > 1) {
      const requested = sm.needsUpdate;
      orig.call(this, lights.filter((l) => l !== light), scene, camera, ...rest);
      sm.needsUpdate = requested;
    }

    const size = shadow.mapSize.x * 2, fresh = !shadow.map || shadow.map.width !== size;
    if (fresh) shadow.invalidate();
    if (lean && !shadow.map && renderer.shadowMap.type === PCFShadowMap && size <= renderer.capabilities.maxTextureSize) {
      const rev = !!(renderer.state as unknown as { buffers: { depth: { getReversed?(): boolean } } }).buffers.depth.getReversed?.();
      shadow.map = leanShadowMap(size, light.name, rev);
      shadow.camera.updateProjectionMatrix();
    }
    const clear = renderer.clear;
    shadow.beginPass(light, camera as Camera);
    renderer.clear = function (color?: boolean, depth?: boolean, stencil?: boolean) {
      const map = shadow.map;
      if (fresh || !map || shadow.allDirty()) { clear.call(renderer, color, depth, stencil); return; }
      const st = renderer.state, n = map.height / 2;
      st.setScissorTest(true);
      for (const i of shadow.dirty) { st.scissor(rect.set((i % 2) * n, (i >> 1) * n, n, n)); clear.call(renderer, false, true, false); }
      st.setScissorTest(false);
    };
    try { orig.call(this, only, scene, camera, ...rest); } finally { renderer.clear = clear; shadow.endPass(); }
  };
  sm.render = wrapped;
  return () => { if (sm.render === wrapped) sm.render = orig; };
}
