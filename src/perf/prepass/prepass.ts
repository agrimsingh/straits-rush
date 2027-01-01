// Lays down the depth of trackside and landmark meshes before the main pass shades anything, so surfaces behind
// them are not shaded. Same scheme as the hero prepass in world/buildings/hero/prepass.ts.
import * as THREE from 'three';
import { ENV_SLOTS, sharedUniforms } from '../../render/lighting/shared/state';
import { plainState } from '../../world/buildings/hero/prepass';
import { auditDepth, type DepthKind } from './audit';

export type DepthLayer = 'tracks' | 'landmarks';
/**
 * `userData.depthVouched` on a landmark mesh admits it although its program moves some vertices or its material
 * pulls depth forward. The owner vouches that every triangle it draws with area stays where the buffer puts it.
 */
const vouchedVert = (vs: string) => (vs.match(/^#define\s+(USE_|NUM_CLIPPING_PLANES).*$/gm) ?? []).join('\n')
  + '\nvoid main() {\nvec3 transformed = vec3( position );\nvec4 mvPosition = vec4( transformed, 1.0 );\nmvPosition = modelViewMatrix * mvPosition;\ngl_Position = projectionMatrix * mvPosition;\n}';

/** Meshes with fewer triangles than this cost more to draw twice than they save. */
export const DEPTH_MIN: Record<DepthLayer, number> = { tracks: 500, landmarks: 4000 };

const vert = (shrub: boolean) => /* glsl */ `${shrub ? 'attribute vec4 aMat;' : ''}
void main() {
  vec3 transformed = vec3( position );
  vec4 mvPosition = vec4( transformed, 1.0 );
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;
${shrub ? '  // Shrubs cut holes in their outline, so they lay no depth.\n  if (int(mod(floor(aMat.z + 0.5), 32.0)) == 16) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);' : ''}
}`;

/** The layer a program belongs to, for the material families whose shaders are checked here. */
export function depthLayer(key: string): DepthLayer | null {
  const k = key.startsWith('sr:') ? key.slice(3) : key;
  if (/^landmark-uber-1:[^|]*(\|[\w.:-]+)*$/.test(k) && !k.includes('baked-debug')) return 'landmarks';
  if (/^(trackside:(scan-)?(road|solid)|chinatown-kit-4-)/.test(k)) return 'tracks';
  return null;
}

/** The shared prop material of trackside, which is expected to pass. Roads and landmarks are often refused by design. */
export const isProp = (key: string) => /^(sr:)?trackside:(scan-)?solid/.test(key);

interface Item { object: THREE.Object3D; geometry: THREE.BufferGeometry; material: THREE.Material; group: unknown }
interface Prog { id: number; program: WebGLProgram; vertexShader: WebGLShader; fragmentShader: WebGLShader; cacheKey: string }
interface Props { currentProgram?: Prog; __version?: number; instancing?: boolean }
type Mesh = THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };

const HOOK = THREE.Object3D.prototype.onBeforeRender, AFTER = THREE.Object3D.prototype.onAfterRender;

/** plainState, also accepting an offset that only brings the shaded surface nearer. */
function forwardState(m: THREE.Material) {
  if (!m.polygonOffset) return plainState(m);
  if (m.polygonOffsetFactor > 0 || m.polygonOffsetUnits > 0) return false;
  m.polygonOffset = false;
  const ok = plainState(m);
  m.polygonOffset = true;
  return ok;
}

export class DepthPrepass {
  readonly carrier: THREE.Mesh;
  readonly stats = { draws: 0, tris: 0, skipped: 0, rejected: [] as string[] };
  enabled = true;
  /** True while some draws of this frame may be held back. */
  held: () => boolean = () => false;
  /** Audits allowed per frame, so a burst of new programs doesn't stall one frame. */
  budget = 2;
  private warned = false;
  private mats: Record<DepthKind, THREE.ShaderMaterial>;
  private verdicts = new Map<number, DepthKind | null>();
  private vouched = new Map<number, DepthKind | null>();
  private layers = new WeakMap<THREE.Material, { v: number; l: DepthLayer | null }>();

  constructor(readonly on: Record<DepthLayer, boolean> = { tracks: true, landmarks: true }) {
    const make = (shrub: boolean) => new THREE.ShaderMaterial({ name: 'depth-prepass', vertexShader: vert(shrub), fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false,
      // a hair behind, so rounding differences between the two programs can never hide the shaded surface
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
    this.mats = { plain: make(false), shrub: make(true) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const c = (this.carrier = new THREE.Mesh(g, this.mats.plain));
    c.name = 'depth-prepass'; c.frustumCulled = false; c.renderOrder = -99; c.matrixAutoUpdate = false; c.castShadow = c.receiveShadow = false;
    c.raycast = () => {};
    Object.assign(c.userData, { bake: { exclude: true }, probe: false, noReflection: true, noMerge: true, noPrewarm: true, noCull: true, noOcclusion: true, noFrame: true, reflection: false, perfLayer: 'render' });
    c.onBeforeRender = (r, s, cam) => { this.draw(r, s, cam); g.setDrawRange(0, 0); };
    c.onAfterRender = () => g.setDrawRange(0, Infinity);
  }

  private verdict(r: THREE.WebGLRenderer, p: Prog, left: { n: number }, vouch = false): DepthKind | null {
    const seen = vouch ? this.vouched : this.verdicts;
    let v = seen.get(p.id);
    if (v === undefined) {
      if (left.n-- <= 0) return null;
      const gl = r.getContext(), vs = gl.getShaderSource(p.vertexShader), fs = gl.getShaderSource(p.fragmentShader);
      // A program that failed to link draws nothing, so its depth would leave holes.
      const linked = !!(vs && fs && gl.getProgramParameter(p.program, gl.LINK_STATUS)), why = { text: '' };
      v = linked ? auditDepth(vouch ? vouchedVert(vs!) : vs!, fs!, why) : null;
      seen.set(p.id, v);
      if (!v) {
        const key = p.cacheKey.match(/(landmark-uber|trackside|chinatown-kit)[^,]*/)?.[0] ?? p.cacheKey.slice(0, 60);
        if (this.stats.rejected.length < 16) this.stats.rejected.push(key);
        if (linked && !this.warned && isProp(key)) {
          this.warned = true;
          console.warn(`[perf] depth prepass skips trackside props: ${why.text} in ${key}. See src/perf/prepass/audit.ts`);
        }
      }
    }
    return v;
  }

  private kind(r: THREE.WebGLRenderer, m: THREE.Material, left: { n: number }, vouch: boolean, asked: boolean): { l: DepthLayer; k: DepthKind | null } | null {
    let e = this.layers.get(m);
    if (!e || e.v !== m.version) this.layers.set(m, (e = { v: m.version, l: depthLayer(m.customProgramCacheKey()) }));
    const l = e.l ?? (asked ? 'tracks' : null);
    if (!l || !this.on[l]) return null;
    const p = r.properties.get(m) as Props, prog = p.currentProgram;
    // Only materials already drawn in their current form: first-draw pacing may still hold the others back.
    if (!prog || p.__version !== m.version || p.instancing || !(vouch ? e.l === 'landmarks' && forwardState(m) : plainState(m))) return { l, k: null };
    return { l, k: this.verdict(r, prog, left, vouch) };
  }

  private draw(r: THREE.WebGLRenderer, s: THREE.Scene, cam: THREE.Camera) {
    if (!this.enabled || this.held() || s.overrideMaterial || r.getRenderTarget()?.texture.name !== 'post.scene') return;
    if ((sharedUniforms.srEnv.value as Float32Array)[ENV_SLOTS.camera * 4 + 3] > 0.5 || r.clippingPlanes.length || (cam as THREE.ArrayCamera).isArrayCamera) return;
    const list = (r as unknown as { renderLists?: { get(s: THREE.Scene, d: number): { opaque: Item[] } } }).renderLists?.get(s, 0).opaque;
    if (!list) return;
    let n = 0, t = 0, skip = 0;
    const left = { n: this.budget }, none = null as unknown as THREE.GeometryGroup, grp = null as unknown as THREE.Group;
    for (const it of list) {
      const o = it.object as Mesh, g = it.geometry, m = it.material;
      if (o === this.carrier || !m) continue;
      // `userData.depthFirst` lets a mesh that hides much of the view join, whatever its material and size.
      const asked = o.userData.depthFirst === true, c = this.kind(r, m, left, o.userData.depthVouched === true, asked);
      if (!c) continue;
      const hooked = o.onBeforeRender !== HOOK || o.onAfterRender !== AFTER;
      if (!c.k || m !== o.material || g !== o.geometry || it.group || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry
        || (hooked && !o.userData.depthHook && !o.userData.lmRange) || (c.k === 'shrub' && !g.attributes.aMat)) { skip++; continue; }
      // Known hooks only pick the indices this view draws.
      if (hooked) o.onBeforeRender(r, s, cam, g, m, grp);
      const count = Math.min(g.drawRange.count, (g.index?.count ?? g.attributes.position?.count ?? 0) - g.drawRange.start) / 3;
      if (count >= (asked ? 1 : DEPTH_MIN[c.l])) {
        o.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld);
        r.renderBufferDirect(cam, s, g, this.mats[c.k], o, none);
        n++; t += count;
      }
      if (hooked) o.onAfterRender(r, s, cam, g, m, grp);
    }
    this.stats.draws = n; this.stats.tris = t; this.stats.skipped = skip;
  }
  dispose() { this.carrier.removeFromParent(); this.carrier.geometry.dispose(); this.mats.plain.dispose(); this.mats.shrub.dispose(); }
}
