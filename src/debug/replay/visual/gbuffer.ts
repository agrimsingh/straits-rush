// Direct offscreen G-buffer rendering. Bypasses any post pipeline by swapping materials inside renderBufferDirect.
import * as THREE from 'three';
import { lookOf, pathOf, roleOf, worldBox, type Role } from './classify';
import { CLS_BACK, CLS_FRONT, CLS_SOFT, CLS_WATER, type CamInfo, type SurfaceInfo } from './types';

export interface Frame { cam: CamInfo; ids: Uint32Array; depth: Float32Array }
export interface DrawOpts {
  /** Also draw the culled back faces of solid meshes, classified as CLS_BACK. */
  backs?: boolean;
  /** Minimum depth displacement, relative to view depth, applied to a pseudo-random half of the surfaces. */
  bias?: number; seed?: number; invert?: boolean;
  nearScale?: number;
}
interface Surface { id: number; mesh: THREE.Mesh; mat: THREE.Material; role: Role }

const vert = /* glsl */`
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
uniform float uId;
uniform float uBias;
uniform float uSeed;
uniform float uInvert;
uniform float uDz;
uniform float uOffset;
uniform float uGrow;
uniform mat3 uMapT;
varying float vDepth;
varying float vSub;
varying vec2 vMapUv2;
float vpHash(float n) { vec3 p = fract(vec3(mod(n, 4093.0), mod(n * 1.618, 2039.0), uSeed) * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
void main() {
  vMapUv2 = (uMapT * vec3(uv, 1.0)).xy;
  #include <batching_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinbase_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vDepth = -mvPosition.z;
  float inst = 0.0;
  #ifdef USE_INSTANCING
  inst = float(gl_InstanceID) + 1.0;
  #endif
  #ifdef USE_BATCHING
  inst = getIndirectIndex(gl_DrawID) + 1.0;
  #endif
  vSub = inst > 0.0 ? 1.0 + floor(fract(inst * 0.6180339) * 254.0) : 0.0;
  float k = uOffset;
  if (uBias != 0.0) k += abs(step(0.5, vpHash(uId * 3.17 + inst * 11.31 + 0.5)) - uInvert) * max(uBias, uGrow * vDepth);
  // Shift in window depth equal to moving the vertex k * depth away from the eye.
  gl_Position.z += uDz * k;
}`;

const frag = /* glsl */`
precision highp float;
precision highp int;
#include <clipping_planes_pars_fragment>
uniform float uId;
uniform float uClass;
uniform float uCut;
uniform sampler2D uMap;
varying float vDepth;
varying float vSub;
varying vec2 vMapUv2;
layout(location = 0) out highp vec4 oId;
layout(location = 1) out highp vec4 oDepth;
vec4 bytesOf(uint v) { return vec4(v & 255u, (v >> 8) & 255u, (v >> 16) & 255u, v >> 24) / 255.0; }
void main() {
  #include <clipping_planes_fragment>
  #if CUTMODE == 1
  if (texture2D(uMap, vMapUv2).a < uCut) discard;
  #elif CUTMODE == 2
  if (texture2D(uMap, vMapUv2).g < uCut) discard;
  #endif
  oId = bytesOf(uint(uId + 0.5) | (uint(vSub + 0.5) << 16) | (uint(uClass + 0.5) << 24));
  oDepth = bytesOf(floatBitsToUint(max(vDepth, 1e-4)));
}`;

const noop = () => {};

export function camInfo(c: THREE.PerspectiveCamera, width: number, height: number): CamInfo {
  const e = c.projectionMatrix.elements;
  return { width, height, pos: c.getWorldPosition(new THREE.Vector3()).toArray(), world: c.matrixWorld.toArray(), tanX: 1 / e[0], tanY: 1 / e[5], near: c.near, far: c.far };
}

export class GBufferRenderer {
  private target: THREE.WebGLRenderTarget | null = null;
  private mats = new Map<string, THREE.ShaderMaterial>();
  private byObj = new Map<string, Surface>();
  surfaces: (Surface | undefined)[] = [undefined];
  private box = new THREE.Box3();
  private shared = { uBias: { value: 0 }, uSeed: { value: 0 }, uInvert: { value: 0 }, uDz: { value: 0 }, uGrow: { value: 0 } };
  /** Surfaces drawn in the last frame. */
  private seen = new Set<number>();

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {}

  reset() { this.byObj.clear(); this.surfaces = [undefined]; this.mats.forEach((m, k) => { if (k !== '0') { m.dispose(); this.mats.delete(k); } }); }

  private surface(mesh: THREE.Mesh, mat: THREE.Material): Surface {
    const key = `${mesh.id}:${mat.id}`;
    let s = this.byObj.get(key);
    if (s) return s;
    if (this.surfaces.length > 65000) { this.reset(); return this.surface(mesh, mat); }
    s = { id: this.surfaces.length, mesh, mat, role: roleOf(mesh, mat, worldBox(mesh, this.box)) };
    this.surfaces.push(s);
    this.byObj.set(key, s);
    return s;
  }
  lookup(id: number) { return this.surfaces[id]; }

  describe(ids: Iterable<number>): SurfaceInfo[] {
    const out: SurfaceInfo[] = [];
    for (const id of new Set(ids)) {
      const s = this.surfaces[id];
      if (s) out.push({ id, name: pathOf(s.mesh, s.mat), material: s.mat.name || s.mat.type.replace(/Mesh|Material/g, ''), look: lookOf(s.mat) });
    }
    return out;
  }
  drawn() { return [...this.seen]; }

  private material(src: any, role: Role): THREE.ShaderMaterial {
    const cut = role === 'soft' && (src.alphaTest > 0 || src.alphaToCoverage) ? (src.alphaMap ? 2 : src.map ? 1 : 0) : 0;
    const tex: THREE.Texture | null = cut === 2 ? src.alphaMap : cut === 1 ? src.map : null;
    const clip = src.clippingPlanes?.length ? src.clippingPlanes : null;
    const key = tex || clip ? `${src.uuid}` : '0';
    let m = this.mats.get(key);
    if (m) return m;
    if (tex?.matrixAutoUpdate) tex.updateMatrix();
    m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, defines: { CUTMODE: cut },
      blending: THREE.NoBlending, clipping: !!clip, clippingPlanes: clip,
      uniforms: { ...this.shared, uId: { value: 0 }, uClass: { value: 0 }, uOffset: { value: 0 }, uCut: { value: src.alphaTest || 0.4 }, uMap: { value: tex }, uMapT: { value: tex ? tex.matrix.clone() : new THREE.Matrix3() } },
    });
    this.mats.set(key, m);
    return m;
  }

  private ensure(w: number, h: number) {
    if (this.target && this.target.width === w && this.target.height === h) return this.target;
    this.target?.dispose();
    this.target = new THREE.WebGLRenderTarget(w, h, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true, samples: 0 });
    return this.target;
  }

  draw(source: THREE.PerspectiveCamera, w: number, h: number, o: DrawOpts = {}): Frame {
    const r = this.renderer, scene = this.scene, target = this.ensure(w, h);
    const cam = source.clone();
    source.updateMatrixWorld();
    source.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale);
    cam.layers.mask = source.layers.mask;
    if (o.nearScale) cam.near *= o.nearScale;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    const info = camInfo(cam, w, h);

    const prevTarget = r.getRenderTarget(), prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    const prevAuto = r.autoClear, prevShadow = r.shadowMap.autoUpdate, prevDirect = r.renderBufferDirect, prevScissor = r.getScissorTest();
    const prevOverride = scene.overrideMaterial;
    scene.overrideMaterial = null;
    const hooks: [any, any, any][] = [];
    const strip = (obj: any) => {
      if (obj.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || obj.onAfterRender !== THREE.Object3D.prototype.onAfterRender) {
        hooks.push([obj, obj.onBeforeRender, obj.onAfterRender]);
        obj.onBeforeRender = noop; obj.onAfterRender = noop;
      }
    };
    strip(scene);
    scene.traverseVisible((obj: any) => { if (obj.isMesh) strip(obj); });

    let phase: 'front' | 'back' = 'front';
    const bias = o.bias ?? 0;
    this.seen.clear();
    r.renderBufferDirect = (c, s, g, mat, obj, group) => {
      if (!(obj as any).isMesh || s !== scene) return;
      const surf = this.surface(obj as THREE.Mesh, mat);
      if (surf.role === 'skip') return;
      const side = mat.side;
      if (phase === 'back' && (surf.role !== 'solid' || side === THREE.DoubleSide)) return;
      const m = this.material(mat, surf.role), u = m.uniforms;
      let cls = surf.role === 'solid' ? CLS_FRONT : surf.role === 'water' ? CLS_WATER : CLS_SOFT;
      if (phase === 'back') { m.side = side === THREE.FrontSide ? THREE.BackSide : THREE.FrontSide; cls = CLS_BACK; }
      else m.side = surf.role === 'solid' ? side : THREE.DoubleSide;
      // Respect authored decal offsets, widened so correctly offset decals win decisively.
      const po = mat.polygonOffset ? (mat.polygonOffsetFactor || mat.polygonOffsetUnits) : 0;
      u.uOffset.value = phase === 'back' ? 5e-4 : po ? Math.sign(po) * (1 + Math.min(8, Math.abs(po)) * 2) * 6e-4 : 0;
      u.uId.value = surf.id; u.uClass.value = cls;
      this.shared.uBias.value = surf.role === 'solid' ? bias : 0;
      m.uniformsNeedUpdate = true;
      this.seen.add(surf.id);
      prevDirect.call(r, c, s, g, m, obj, group);
    };
    try {
      r.shadowMap.autoUpdate = false;
      r.setRenderTarget(target);
      r.setClearColor(0x000000, 0);
      r.autoClear = false;
      r.clear(true, true, false);
      if ((r.capabilities as any).reversedDepthBuffer) { (cam as any)._reversedDepth = true; cam.updateProjectionMatrix(); }
      this.shared.uDz.value = -cam.projectionMatrix.elements[14];
      // About six steps of a 24-bit depth buffer.
      this.shared.uGrow.value = 6 / (cam.near * 16777216);
      this.shared.uSeed.value = (o.seed ?? 0) + 1.3;
      this.shared.uInvert.value = o.invert ? 1 : 0;
      r.render(scene, cam);
      if (o.backs) { phase = 'back'; r.render(scene, cam); }
      const a = new Uint8Array(w * h * 4), b = new Uint8Array(w * h * 4);
      r.readRenderTargetPixels(target, 0, 0, w, h, a, undefined, 0);
      r.readRenderTargetPixels(target, 0, 0, w, h, b, undefined, 1);
      const ia = new Uint32Array(a.buffer), ib = new Float32Array(b.buffer);
      const ids = new Uint32Array(w * h), depth = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { const s0 = (h - 1 - y) * w; ids.set(ia.subarray(s0, s0 + w), y * w); depth.set(ib.subarray(s0, s0 + w), y * w); }
      return { cam: info, ids, depth };
    } finally {
      r.renderBufferDirect = prevDirect;
      for (const [obj, b0, a0] of hooks) { obj.onBeforeRender = b0; obj.onAfterRender = a0; }
      scene.overrideMaterial = prevOverride;
      r.shadowMap.autoUpdate = prevShadow;
      r.autoClear = prevAuto;
      r.setClearColor(prevClear, prevAlpha);
      r.setRenderTarget(prevTarget);
      r.setScissorTest(prevScissor);
    }
  }
}
