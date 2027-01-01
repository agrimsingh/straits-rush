/**
 * Gathers the city light that reaches each body of a crowd once per frame, in a small pass of its own,
 * so the crowd's vertex shader reads one result per body instead of walking the lamp list at every corner.
 */
import * as THREE from 'three';
import { bindSharedUniforms, sharedSlotData, sharedUniforms, slotIndex, SR_GLSL } from '../../../render/lighting/shared';
import { FIELD_SLOT } from '../../../render/lighting/step/night-field/glsl';

/** Bodies per row of the tables. */
const PER = 128;

/** Declares `void prGather(vec3 p, out vec3 E, out vec3 dir)` reading what the pass gathered for this instance. */
export const LIT_GLSL = /* glsl */ `
uniform highp sampler2D prLit;
attribute float aLit;
void prGather(vec3 p, out vec3 E, out vec3 dir) {
  int i = int(aLit + 0.5);
  ivec2 at = ivec2((i & ${PER - 1}) * 2, i >> 7);
  E = texelFetch(prLit, at, 0).rgb; dir = texelFetch(prLit, at + ivec2(1, 0), 0).rgb;
}
`;

interface Source { data: Float32Array; n: number; cap: number }

const byUniform = new WeakMap<object, BodyLight>(), byMaterial = new WeakMap<THREE.Material, BodyLight>();

/** The pass that belongs to a set of uniforms, when one was made for them. */
export const lightOf = (U: Record<string, THREE.IUniform>) => (U.prLit ? byUniform.get(U.prLit) : undefined);
export const lightFor = (m: THREE.Material) => byMaterial.get(m);

const WATCH = [9 * 4 + 3, ...Array.from({ length: 16 }, (_, i) => slotIndex('city', 0) * 4 + i), ...Array.from({ length: 4 }, (_, i) => FIELD_SLOT * 4 + i)];

export class BodyLight {
  readonly uniforms: { prLit: THREE.IUniform<THREE.Texture | null> } = { prLit: { value: null } };
  private src: { s: Source; stride: number; row: number; rows: number }[] = [];
  private rows = 0;
  private at = new Float32Array(0);
  private where: THREE.DataTexture | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private cam = new THREE.Camera();
  private seen = new Float32Array(WATCH.length + 2).fill(NaN);
  private dirty = true;
  private lost = () => { this.dirty = true; };

  /** Null when the renderer cannot hold the result; the crowd then gathers light per vertex. */
  static async make(r: THREE.WebGLRenderer, city: string, gather: string) {
    if (!city.includes('srCityFetch(') || !r.extensions?.has('EXT_color_buffer_float')) return null;
    const L = new BodyLight(r, city, gather);
    await L.warm();
    return L;
  }

  /** Compiles the pass ahead of its first use. */
  private async warm() {
    const r = this.r, prev = r.getRenderTarget(), T = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
    try {
      r.setRenderTarget(T);
      const done = r.compileAsync(this.quad, this.cam);
      r.setRenderTarget(prev);
      await Promise.race([done, new Promise((ok) => setTimeout(ok, 5000))]);
    } catch { r.setRenderTarget(prev); } finally { T.dispose(); }
  }

  private constructor(private r: THREE.WebGLRenderer, city: string, gather: string) {
    byUniform.set(this.uniforms.prLit, this);
    this.mat = new THREE.ShaderMaterial({
      uniforms: bindSharedUniforms({ prWhere: { value: null } as THREE.IUniform }), depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: SR_GLSL + city + gather + /* glsl */ `
uniform highp sampler2D prWhere;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 w = texelFetch(prWhere, ivec2(c.x >> 1, c.y), 0);
  vec3 E = vec3(0.0), dir = vec3(0.0);
  if (w.w > 0.5) prGather(w.xyz + vec3(0.0, 1.3, 0.0), E, dir);
  gl_FragColor = vec4((c.x & 1) == 0 ? E : dir, 1.0);
}`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    r.domElement.addEventListener('webglcontextrestored', this.lost);
  }

  /** Marks `m` as reading this pass. */
  adopt(m: THREE.Material) {
    m.defines = { ...m.defines, PR_LIT: '' };
    byMaterial.set(m, this);
  }

  /** Gives each instance of `geo` its place in the table. `s.data` holds x y z first in every `stride` floats. */
  join(s: Source, stride: number, geo: THREE.BufferGeometry) {
    const rows = Math.ceil(s.cap / PER), row = this.rows, slot = new Float32Array(s.cap);
    for (let i = 0; i < s.cap; i++) slot[i] = row * PER + i;
    geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(slot, 1));
    this.src.push({ s, stride, row, rows });
    this.rows += rows;
    this.free();
    this.at = new Float32Array(this.rows * PER * 4);
    this.where = new THREE.DataTexture(this.at, PER, this.rows, THREE.RGBAFormat, THREE.FloatType);
    this.where.needsUpdate = true;
    this.target = new THREE.WebGLRenderTarget(PER * 2, this.rows, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    this.mat.uniforms.prWhere!.value = this.where;
    this.uniforms.prLit.value = this.target.texture;
    this.dirty = true;
  }

  /** Gathers again when bodies moved or the lamps changed. Call outside rendering. */
  run() {
    const T = this.target, W = this.where;
    if (!T || !W) return;
    const A = this.at;
    let last = 0, moved = false;
    for (const { s, stride, row, rows } of this.src) {
      const D = s.data, n = Math.min(s.n, s.cap);
      let o = row * PER * 4;
      for (let i = 0, k = 0; i < n; i++, k += stride, o += 4) {
        const x = D[k]!, y = D[k + 1]!, z = D[k + 2]!;
        if (A[o] !== x || A[o + 1] !== y || A[o + 2] !== z || A[o + 3] !== 1) { A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = 1; moved = true; }
      }
      if (n) last = row + Math.ceil(n / PER);
      for (const end = (row + rows) * PER * 4; o < end && A[o + 3] === 1; o += 4) A[o + 3] = 0;
    }
    if (!last) { if (moved) { W.needsUpdate = true; this.dirty = true; } return; }
    const E = sharedSlotData(), S = this.seen;
    for (let i = 0; i < WATCH.length; i++) { const v = E[WATCH[i]!]!; if (S[i] !== v) { S[i] = v; this.dirty = true; } }
    const a = (sharedUniforms.srCityData?.value as THREE.Texture | undefined)?.version ?? 0, b = (sharedUniforms.srCityPools?.value as THREE.Texture | undefined)?.version ?? 0;
    if (S[WATCH.length] !== a || S[WATCH.length + 1] !== b) { S[WATCH.length] = a; S[WATCH.length + 1] = b; this.dirty = true; }
    if (moved) W.needsUpdate = true;
    if (!moved && !this.dirty) return;
    this.dirty = false;
    const r = this.r, prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), auto = r.autoClear, xr = r.xr.enabled, sh = r.shadowMap.autoUpdate;
    T.scissorTest = true; T.scissor.set(0, 0, T.width, last);
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(T);
    r.render(this.quad, this.cam);
    r.setRenderTarget(prev, face, mip);
    r.autoClear = auto; r.xr.enabled = xr; r.shadowMap.autoUpdate = sh;
  }

  private free() { this.where?.dispose(); this.target?.dispose(); this.where = this.target = null; }
  dispose() { this.r.domElement.removeEventListener('webglcontextrestored', this.lost); this.free(); this.src = []; this.mat.dispose(); this.quad.geometry.dispose(); }
}
