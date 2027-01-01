/** Reflection probes captured from the live station and packed, prefiltered, into one octahedral atlas. */
import * as THREE from 'three';
import { setSecondaryPass } from '../../../../render/lighting/shared';
import type { Shared } from '../material';
import type { V3 } from '../mesh';
import type { ProbeSite } from './manifest';
import type { Frame } from '../../walk';

export const TILE = 256, LEVELS = 5, GUTTER = 4;
/** Width of one probe's strip: every level side by side. */
export const STRIP = Array.from({ length: LEVELS }, (_, i) => TILE >> i).reduce((a, b) => a + b, 0);

export const OCT = /* glsl */ `
vec2 bkOct(vec3 d) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 o = d.xz;
  if (d.y < 0.0) o = (1.0 - abs(o.yx)) * vec2(o.x >= 0.0 ? 1.0 : -1.0, o.y >= 0.0 ? 1.0 : -1.0);
  return o * 0.5 + 0.5;
}
vec3 bkUnoct(vec2 o) {
  o = o * 2.0 - 1.0;
  vec3 d = vec3(o.x, 1.0 - abs(o.x) - abs(o.y), o.y);
  if (d.y < 0.0) d.xz = (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0);
  return normalize(d);
}
`;

const frag = /* glsl */ `
uniform samplerCube uSrc; uniform vec2 uAxis; uniform float uRough; uniform float uInset;
varying vec2 vUv;
${OCT}
void main() {
  vec2 o = (vUv - 0.5) / uInset + 0.5;
  // mirror the gutter across the octahedral seams
  if (o.x < 0.0 || o.x > 1.0) { o.x = o.x < 0.0 ? -o.x : 2.0 - o.x; o.y = 1.0 - o.y; }
  if (o.y < 0.0 || o.y > 1.0) { o.y = o.y < 0.0 ? -o.y : 2.0 - o.y; o.x = 1.0 - o.x; }
  vec3 n = bkUnoct(o);
  vec3 w = vec3(n.x * uAxis.x + n.z * uAxis.y, n.y, -n.x * uAxis.y + n.z * uAxis.x);
  if (uRough <= 0.0) { gl_FragColor = vec4(min(textureLod(uSrc, w, 0.0).rgb, vec3(24.0)), 1.0); return; }
  vec3 t = normalize(cross(abs(w.y) < 0.99 ? vec3(0, 1, 0) : vec3(1, 0, 0), w)), b = cross(w, t);
  float a = uRough * uRough;
  vec3 sum = vec3(0.0); float ws = 0.0;
  const int K = 48;
  for (int i = 0; i < K; i++) {
    float u = (float(i) + 0.5) / float(K), ph = float(i) * 2.39996;
    float ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)), st = sqrt(1.0 - ct * ct);
    vec3 h = t * cos(ph) * st + b * sin(ph) * st + w * ct;
    vec3 l = reflect(-w, h);
    float nl = dot(w, l);
    if (nl > 0.0) { sum += min(textureLod(uSrc, l, 1.0 + uRough * 5.0).rgb, vec3(24.0)) * nl; ws += nl; }
  }
  gl_FragColor = vec4(sum / max(ws, 1e-3), 1.0);
}`;

export const inset = (level: number) => 1 - (2 * Math.max(1, GUTTER >> Math.min(level, 2))) / (TILE >> level);

export class BakedProbes {
  readonly target: THREE.WebGLRenderTarget;
  private src: THREE.WebGLCubeRenderTarget | null = null;
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private done = 0;
  private cc = new THREE.Color();

  constructor(private sh: Shared, private f: Frame, readonly sites: ProbeSite[], private busy: THREE.IUniform<number>) {
    // Packed 32-bit HDR: half the memory of half floats, with no visible loss in reflections.
    this.target = new THREE.WebGLRenderTarget(STRIP, TILE * sites.length, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uSrc: { value: null }, uAxis: { value: new THREE.Vector2(f.c, f.s) }, uRough: { value: 0 }, uInset: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: frag, depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
  }
  /** GPU bytes held. */
  get bytes() { return this.target.width * this.target.height * 4; }
  get pending() { return this.done < this.sites.length; }
  get ready() { return !this.pending; }

  /** Capture the next probe. `show` reveals the content around it and returns a restore function. */
  capture(r: THREE.WebGLRenderer, scene: THREE.Object3D, show: (at: V3) => () => void) {
    if (!this.pending) return;
    const i = this.done, s = this.sites[i];
    const src = (this.src ??= new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
    const cam = new THREE.CubeCamera(0.3, 200, src), p = this.f.w(...s.at);
    cam.position.set(p.x, p.y, p.z); cam.updateMatrixWorld(true);
    const restore = show(s.at);
    const sm = r.shadowMap, sa = sm.autoUpdate, ac = r.autoClear, ca = r.getClearAlpha(), prev = r.getRenderTarget(), scissor = r.getScissorTest();
    r.getClearColor(this.cc);
    const mv = this.sh.uMirror.value as THREE.Vector4, pa = this.sh.uProbeAt.value as THREE.Vector4, was = [mv.z, pa.w];
    mv.z = 0.75; pa.w = 0; this.busy.value = 1;
    sm.autoUpdate = false; r.autoClear = true; r.setClearColor(0x303030, 1); setSecondaryPass(true);
    cam.update(r, scene as THREE.Scene);
    setSecondaryPass(false); mv.z = was[0]; pa.w = was[1]; this.busy.value = 0;
    restore();
    r.autoClear = false;
    this.mat.uniforms.uSrc.value = src.texture;
    let x = 0;
    for (let l = 0; l < LEVELS; l++) {
      const n = TILE >> l;
      this.mat.uniforms.uRough.value = l === 0 ? 0 : (l / (LEVELS - 1)) * 0.8;
      this.mat.uniforms.uInset.value = inset(l);
      this.target.viewport.set(x, i * TILE, n, n); this.target.scissor.set(x, i * TILE, n, n); this.target.scissorTest = true;
      r.setRenderTarget(this.target); r.render(this.quad, this.cam);
      x += n;
    }
    this.target.viewport.set(0, 0, this.target.width, this.target.height); this.target.scissorTest = false;
    r.setRenderTarget(prev); r.setScissorTest(scissor);
    r.setClearColor(this.cc, ca); r.autoClear = ac; sm.autoUpdate = sa;
    if (++this.done === this.sites.length) this.release();
  }
  private release() { this.src?.dispose(); this.src = null; }
  dispose() { this.release(); this.target.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
