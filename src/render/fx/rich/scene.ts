import * as THREE from 'three';
import { renderKernel } from '../../../vehicles/core/renderBridge';

type SunShadow = THREE.LightShadow & { getMatrix?(i: number): THREE.Matrix4; getViewportCount?(): number };

/**
 * Copies the opaque scene's depth and colour partway through the main pass, so effects drawn
 * after it can read them. Also exposes the sun's shadow cascades.
 */
export class SceneGrab {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uSceneDepth: { value: null as THREE.Texture | null },
    uSceneColor: { value: null as THREE.Texture | null },
    /** xy 1/size, zw depth decode: d = z / (raw + w). */
    uScene: { value: new THREE.Vector4(1, 1, 1, 0) },
    /** x 1 when the grab is valid this pass, y far, z shadow strength, w 1 when colour was copied. */
    uSceneOn: { value: new THREE.Vector4(0, 5000, 0, 0) },
    uSunMap: { value: null as THREE.Texture | null },
    uSunMat: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
  };
  wantColor = false;
  after?: (r: THREE.WebGLRenderer, cam: THREE.Camera) => void;
  private rt: THREE.WebGLRenderTarget | null = null;
  private sun: SunShadow | null | undefined;
  private users: THREE.ShaderMaterial[] = [];
  /** Whether the last main pass produced a grab. */
  ok = false;

  constructor(root: THREE.Object3D, private camera: THREE.Camera, readonly shadows: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const m = new THREE.ShaderMaterial({ name: 'fx-grab', transparent: true, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }' });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'fx-grab';
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    // After water (5), before the effects that read the copy.
    this.mesh.renderOrder = 6;
    this.mesh.userData.noMerge = true; this.mesh.userData.reflection = false;
    this.mesh.onBeforeRender = (r, scene, cam) => this.grab(r, scene, cam);
    this.mesh.onAfterRender = (r, _s, cam) => { if (this.uniforms.uSceneOn.value.x > 0.5) this.after?.(r, cam); };
    root.add(this.mesh);
  }

  use(m: THREE.ShaderMaterial) { this.users.push(m); Object.assign(m.uniforms, this.uniforms); if (this.shadows) m.defines.FX_SUN_SHADOW = ''; }

  private grab(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera) {
    const u = this.uniforms, src = r.getRenderTarget();
    const c = cam as THREE.PerspectiveCamera;
    const secondary = renderKernel?.sharedSlotData?.()[8 * 4 + 3] > 0.5;
    const valid = !secondary && !!src?.depthTexture && src.samples === 0 && src.textures.length === 1 && c.isPerspectiveCamera && !r.capabilities.logarithmicDepthBuffer && (cam === this.camera || src.texture.name === 'post.scene');
    for (const m of this.users) m.uniformsNeedUpdate = true;
    if (!valid) { u.uSceneOn.value.x = 0; u.uSceneOn.value.w = 0; if (!secondary) this.ok = false; return; }
    const w = src.width, h = src.height, dt = src.depthTexture!;
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose();
      const depth = new THREE.DepthTexture(w, h, dt.type);
      depth.format = dt.format; depth.minFilter = depth.magFilter = THREE.NearestFilter;
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: src.texture.type, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true, stencilBuffer: src.stencilBuffer, depthTexture: depth });
      r.initRenderTarget(this.rt);
      r.setRenderTarget(src);
      u.uSceneDepth.value = depth; u.uSceneColor.value = this.rt.texture;
    }
    const props = r.properties as unknown as { get(o: object): { __webglFramebuffer?: WebGLFramebuffer } };
    const from = props.get(src).__webglFramebuffer, to = props.get(this.rt).__webglFramebuffer;
    if (!from || !to) { u.uSceneOn.value.x = 0; return; }
    const gl = r.getContext() as WebGL2RenderingContext;
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT | (this.wantColor ? gl.COLOR_BUFFER_BIT : 0), gl.NEAREST);
    r.state.bindFramebuffer(gl.FRAMEBUFFER, from);
    const e = c.projectionMatrix.elements, A = e[10], B = e[14];
    if ((c as { reversedDepth?: boolean }).reversedDepth) u.uScene.value.set(1 / w, 1 / h, B, A);
    else u.uScene.value.set(1 / w, 1 / h, B / 2, (A - 1) / 2);
    u.uSceneOn.value.set(1, c.far, 0, this.wantColor ? 1 : 0);
    this.ok = true;
    if (this.shadows) {
      if (this.sun === undefined) this.sun = ((scene.getObjectByName('sr-sun') as THREE.DirectionalLight | undefined)?.shadow as SunShadow | undefined) ?? null;
      const s = this.sun, map = s?.map?.depthTexture;
      if (s && map && s.getMatrix && map.compareFunction !== null) {
        u.uSunMap.value = map;
        for (let i = 0; i < 3; i++) u.uSunMat.value[i].copy(s.getMatrix(i));
        u.uSceneOn.value.z = s.intensity;
      }
    }
  }

  dispose() {
    this.rt?.dispose(); this.rt = null;
    this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose();
  }
}

/** True when the sun casts cascaded shadows that custom shaders can sample. */
export function hasSunCascades(r: THREE.WebGLRenderer | null | undefined, root: THREE.Object3D): boolean {
  if (!r?.shadowMap?.enabled || r.shadowMap.type !== THREE.PCFShadowMap) return false;
  let o = root; while (o.parent) o = o.parent;
  const s = (o.getObjectByName('sr-sun') as THREE.DirectionalLight | undefined)?.shadow as SunShadow | undefined;
  return !!s?.getMatrix && s.getViewportCount?.() === 4;
}

export const SCENE_GLSL = /* glsl */ `
uniform highp sampler2D uSceneDepth;
uniform sampler2D uSceneColor;
uniform vec4 uScene;
uniform vec4 uSceneOn;
// View depth of the opaque scene at a screen uv.
float fxSceneDepth(vec2 uv) {
  if (uSceneOn.x < 0.5) return 1e5;
  float den = textureLod(uSceneDepth, uv, 0.0).r + uScene.w;
  return clamp(uScene.z / (abs(den) < 1e-12 ? 1e-12 : den), 0.0, uSceneOn.y);
}
#define fxScreenUv() (gl_FragCoord.xy * uScene.xy)
#ifdef FX_SUN_SHADOW
uniform highp sampler2DShadow uSunMap;
uniform mat4 uSunMat[3];
float fxSunVis(vec3 p) {
  if (uSceneOn.z <= 0.0 || uSceneOn.x < 0.5) return 1.0;
  for (int i = 0; i < 3; i++) {
    vec3 s = (uSunMat[i] * vec4(p, 1.0)).xyz;
    vec2 q = abs(s.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25)) / 0.25;
    if (max(q.x, q.y) < 0.95 && s.z > 0.0 && s.z < 1.0) {
      #ifdef USE_REVERSED_DEPTH_BUFFER
      s.z += 0.0001;
      #else
      s.z -= 0.0001;
      #endif
      return mix(1.0, texture(uSunMap, s), uSceneOn.z);
    }
  }
  return 1.0;
}
#else
float fxSunVis(vec3 p) { return 1.0; }
#endif
`;
