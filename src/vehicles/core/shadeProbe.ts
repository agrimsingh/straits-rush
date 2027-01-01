import * as THREE from 'three';
import { liveEnv, renderKernel } from './renderBridge';

/** Vehicles followed by the probe. */
export const PROBES = 16;
/** Seconds per stage of the two-stage easing. */
const EASE = 0.07;
/** How far ahead along its path a vehicle is probed, in seconds, to make up for the easing. */
const LEAD = 0.13;

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;
/** Probe centres and the eased sun visibility of each, for vehicle vertex shaders. */
export const probeUniforms = {
  uVsAt: { value: Array.from({ length: PROBES }, () => new THREE.Vector4()) },
  uVsN: { value: 0 },
  uVsHist: { value: blank as THREE.Texture },
};

interface Cascades {
  intensity: number; autoUpdate: boolean; map: THREE.WebGLRenderTarget | null;
  _matrices?: THREE.Matrix4[];
}
export interface ProbeHook { name: string; init(): void; update(): void; preRender(c: { renderer: THREE.WebGLRenderer }): void }

const frag = (mask: string) => /* glsl */ `
${mask || 'float srSunMask(vec3 p) { return 1.0; }'}
uniform highp sampler2DShadow uMap;
uniform highp sampler2D uPrev;
uniform mat4 uM[4];
uniform vec4 uP[${PROBES}]; // probe point, share of the new reading
uniform vec3 uSun;
uniform float uS;
void main() {
  int i = int(gl_FragCoord.x);
  vec4 P = uP[i];
  // Read past the vehicle so its own shadow does not count.
  vec3 at = P.xyz + uSun * 2.8;
  vec3 u = normalize(cross(uSun, vec3(0.0, 1.0, 0.001))) * 1.3, v = cross(uSun, u);
  float open = 1.0;
  for (int c = 0; c < 4; c++) {
    vec3 p = (uM[c] * vec4(at, 1.0)).xyz;
    vec2 lo = vec2(float(c & 1), float(c >> 1)) * 0.5;
    vec2 e = abs(p.xy - lo - 0.25) / 0.25;
    if (max(e.x, e.y) < 0.9 && p.z > 0.0 && p.z < 1.0) {
      vec2 a = (mat3(uM[c]) * u).xy, b = (mat3(uM[c]) * v).xy;
      float sum = 0.0, all = 0.0;
      for (int k = 0; k < 32; k++) {
        float t = (float(k) + 0.5) / 32.0, ang = float(k) * 2.39996, w = 1.0 - 0.7 * t;
        vec2 s = clamp(p.xy + (a * cos(ang) + b * sin(ang)) * sqrt(t), lo + 0.002, lo + 0.498);
        sum += w * texture(uMap, vec3(s, p.z)); all += w;
      }
      open = sum / all;
      break;
    }
  }
  open = mix(1.0, open * srSunMask(P.xyz), uS);
  // Two stages round off both ends of the change.
  vec2 h = P.w >= 1.0 ? vec2(open) : texelFetch(uPrev, ivec2(i, 0), 0).rg;
  h.x += (open - h.x) * P.w;
  h.y += (h.x - h.y) * P.w;
  gl_FragColor = vec4(h, 0.0, 1.0);
}`;

/** The renderer's baked sun mask lookup, where its shadow chunk carries one. */
function maskGlsl(): string {
  const c = (THREE.ShaderChunk as unknown as Record<string, string>).shadowmap_pars_fragment;
  const a = c.indexOf('#ifndef SR_SUN_MASK'), b = c.indexOf('float srSunMask(vec3 p) { return 1.0; }');
  if (a < 0 || b < a || !renderKernel?.sharedUniforms?.srCityPools) return '';
  return `uniform sampler2D srCityPools;\n${c.slice(a, c.lastIndexOf('#else', b))}`;
}

/**
 * Follows how open each vehicle is to the sun and eases that value over time, so fill light
 * fades across a shadow edge. One texel per vehicle, kept on the GPU.
 */
export class ShadeProbe {
  private rts = [0, 1].map(() => new THREE.WebGLRenderTarget(PROBES, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  private cur = 0;
  private last = Array.from({ length: PROBES }, () => new THREE.Vector3(1e9, 0, 0));
  private u: Record<string, THREE.IUniform> = {
    uMap: { value: null }, uPrev: { value: null }, uM: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) },
    uP: { value: Array.from({ length: PROBES }, () => new THREE.Vector4()) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uS: { value: 1 },
  };
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private light: THREE.Object3D | null = null;
  private look = 0;
  private dt = 0;
  private n = 0;
  private hook: ProbeHook = { name: 'veh-inshade', init() {}, update() {}, preRender: (c) => this.draw(c.renderer) };

  constructor(private world: THREE.Object3D, private systems: ProbeHook[], private on: () => boolean) {
    const mask = maskGlsl();
    if (mask) renderKernel!.bindSharedUniforms(this.u);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false, fragmentShader: frag(mask),
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    }));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    systems.push(this.hook);
  }

  /** Call once per frame with the ground position of every vehicle. */
  update(dt: number, count: number, at: (i: number) => THREE.Vector3Like) {
    this.n = Math.min(count, PROBES);
    if (!this.n) { probeUniforms.uVsN.value = 0; return; }
    this.dt += dt;
    const P = this.u.uP.value as THREE.Vector4[];
    for (let i = 0; i < this.n; i++) {
      const p = at(i), l = this.last[i], a = probeUniforms.uVsAt.value[i];
      a.set(p.x, p.y + 0.6, p.z, 0);
      const dx = a.x - l.x, dy = a.y - l.y, dz = a.z - l.z, d = Math.hypot(dx, dy, dz), jump = d > 10;
      const k = jump || dt <= 0 || liveEnv()?.capture ? 0 : Math.min(LEAD / dt, 4 / Math.max(d, 1e-4));
      P[i].set(a.x + dx * k, a.y + dy * k, a.z + dz * k, jump || P[i].w >= 1 ? 1 : 0);
      l.set(a.x, a.y, a.z);
    }
  }

  private draw(r: THREE.WebGLRenderer) {
    if (!this.n || !this.on()) { probeUniforms.uVsN.value = 0; return; }
    if (!this.light && this.look-- <= 0) { this.look = 120; this.light = this.world.getObjectByName('sr-sun') ?? null; }
    const s = (this.light as THREE.DirectionalLight | null)?.shadow as unknown as Cascades | undefined, depth = s?.map?.depthTexture;
    if (!s?.autoUpdate || !depth?.compareFunction || !s._matrices) { probeUniforms.uVsN.value = 0; return; }
    const snap = !!liveEnv()?.capture || probeUniforms.uVsN.value !== this.n;
    const k = snap ? 1 : 1 - Math.exp(-Math.min(this.dt, 0.1) / EASE);
    this.dt = 0;
    const P = this.u.uP.value as THREE.Vector4[];
    for (let i = 0; i < this.n; i++) if (P[i].w < 1) P[i].w = k;
    this.u.uMap.value = depth; this.u.uM.value = s._matrices; this.u.uPrev.value = this.rts[this.cur].texture;
    (this.u.uSun.value as THREE.Vector3).copy(this.light!.position).normalize();
    this.u.uS.value = s.intensity;
    this.cur ^= 1;
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), auto = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.autoClear = false; r.shadowMap.autoUpdate = false;
    try { r.setRenderTarget(this.rts[this.cur]); r.render(this.scene, this.cam); }
    finally { r.setRenderTarget(prev, face, mip); r.autoClear = auto; r.shadowMap.autoUpdate = sh; }
    for (let i = 0; i < this.n; i++) P[i].w = 0;
    probeUniforms.uVsHist.value = this.rts[this.cur].texture; probeUniforms.uVsN.value = this.n;
  }

  dispose() {
    const i = this.systems.indexOf(this.hook);
    if (i >= 0) this.systems.splice(i, 1);
    probeUniforms.uVsN.value = 0; probeUniforms.uVsHist.value = blank;
    for (const t of this.rts) t.dispose();
    this.quad.geometry.dispose(); this.quad.material.dispose();
  }
}
