// Lays down the depth of nearby heroes before the main pass shades them, so each pixel runs the hero shader once.
import * as THREE from 'three';
import { ENV_SLOTS, sharedUniforms } from '../../../render/lighting/shared/state';
import { GLAZE_TEXELS } from './photoglaze-api';
import { GRID_CUT } from './reflections-glsl';

/** Heroes with fewer triangles than this cost more to draw twice than they save. */
export const PREPASS_MIN = 8000;

const GROW = 'transformed += (gt * gd.x + cross(gn, gt) * gd.y) * 0.022 * smoothstep(12.0, 30.0, gdist);';
// Same placement as VERT_MAIN in glsl.ts.
const VERT = /* glsl */ `
attribute vec4 hMisc;
void main() {
  vec3 transformed = vec3( position );
  float gc = floor(floor(hMisc.w + 0.5) / 4096.0);
  if (gc > 0.5) {
    gc -= 1.0; vec2 gd = vec2(floor(gc / 3.0), mod(gc, 3.0)) - 1.0;
    vec3 gn = normalize(normal), gt = abs(gn.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(gn.z, 0.0, -gn.x));
    float gdist = length((modelViewMatrix * vec4(transformed, 1.0)).xyz);
    ${GROW}
  }
  vec4 mvPosition = vec4( transformed, 1.0 );
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;
}`;

interface Item { object: THREE.Object3D; geometry: THREE.BufferGeometry; material: THREE.Material; group: unknown }
interface Prog { id: number; program: WebGLProgram; vertexShader: WebGLShader; fragmentShader: WebGLShader; cacheKey: string }
interface Props { currentProgram?: Prog; __version?: number; uniforms?: Record<string, THREE.IUniform> }
export type Verdict = 'ok' | 'gated' | 'cut' | null;
/** Per-slot exceptions a depth draw can leave out: modelled mullions that are discarded, glazed parts that slide back. */
export const CUT_GRID = 1, CUT_GLAZE = 2;
interface Audit { verdict: Verdict; cut: number; gated: boolean }
/** Depth draws that leave out some of a mesh's triangles. */
const partial = new WeakMap<THREE.Object3D, { geo?: THREE.BufferGeometry; cut: number }>();
/** Admit `mesh` to the prepass. `cut` names the exceptions whose triangles were left out of `geo`; without `geo` the mesh has none. */
export function admit(mesh: THREE.Object3D, cut = 0, geo?: THREE.BufferGeometry) {
  mesh.userData.heroDepth = true;
  if (cut) partial.set(mesh, { geo, cut });
}

/** Whether a hero material's extensions are known, and discard or move vertices only for slots that can be left out. */
export function prepassable(key: string) {
  return /^sr:\|hero-(uber|atlas|finish|finish-atlas|finish-grid|finish-atlas-grid|shared|finish-shared)-1\|/.test(key) && key.split('|').slice(2).every((k) => /^(srm-hooks|bn-pertower|hero-sculpt-3|hero-photoglaze-h?s?1|hero-samplers(-[\w.]+)?)$/.test(k));
}

const GATED = 'if (hShare.y > 0.5 && vS0.w < 199.5 && fMode > 0.5';
// The exceptions `cutSlots` in prepass-cut.ts mirrors. If this code changes, meshes that rely on it are skipped.
const GRID = GRID_CUT.trim(), GRID_GATED = GRID.replace('if (', 'if (hShare.y > 0.5 && ');
const GRID_FRAG = ['fMode = 0.0', 'if (vS0.w < 199.5 && vS3.w < 0.5) { fMode = mod(vS5.w + 0.5, 8.0) - 0.5;'];
const GRID_VERT = ['if (vS3.w < 0.5) vS5 = hF(hs, 5);', 'float fx = hF(hs, 4).x;', 'if (fx > 0.5) {', 'int fi = int(fx - 0.5);', 'if (vS3.w < 0.5) vS5 = hF(fi, 0);'];
const GLAZE = 'transformed += away / max(dl, 1e-3) * 0.6 * smoothstep(rt * 0.7, rt, dl);';
const GLAZE_VERT = ['vPg = texelFetch(pgSlots, ivec2(hs % 1024, hs / 1024), 0).r * 255.0;', 'if (vPg > 0.5 && vS0.w < 199.5) {', `float rt = -pgStyles[(int(vPg + 0.5) - 1) * ${GLAZE_TEXELS} + 10].w;`, 'if (rt > 0.0) {'];
const has = (src: string, l: string[]) => l.every((x) => src.includes(x));
const HIDE = 'if (fHide > 0.5 && vS0.w < 199.5 && mod(vS4.z, 128.0) > 51.0) transformed = vec3(0.0);';
const STOCK = ['vec3 transformed = vec3( position );', 'vec4 mvPosition = vec4( transformed, 1.0 );', 'mvPosition = modelViewMatrix * mvPosition;', 'gl_Position = projectionMatrix * mvPosition;'];
const FEATURES = 'USE_ALPHATEST|USE_ALPHAHASH|USE_DISPLACEMENTMAP|USE_MORPHTARGETS|USE_SKINNING|USE_BATCHING|USE_INSTANCING|USE_LOGARITHMIC_DEPTH_BUFFER|USE_LOGDEPTHBUF';
const ON = new RegExp(`#define\\s+(${FEATURES})\\b|#define\\s+NUM_CLIPPING_PLANES\\s+[1-9]`);
const OFF = new RegExp(`^\\s*#if(def\\s+(${FEATURES})|\\s+defined\\(\\s*(${FEATURES})\\s*\\)|\\s+(NUM_CLIPPING_PLANES|0)\\s*>\\s*0)\\s*$`);

/** Source without comments and without the stock branches of features known to be off. */
function live(src: string) {
  const out: string[] = []; let skip = 0;
  for (const l of src.replace(/\/\/[^\n]*/g, '').split('\n')) {
    if (skip) {
      if (/^\s*#if/.test(l)) skip++;
      else if (/^\s*#endif/.test(l)) skip--;
      else if (skip === 1 && /^\s*#el/.test(l)) skip = 0;
    } else if (OFF.test(l)) skip = 1;
    else out.push(l);
  }
  return out.join('\n');
}

/**
 * Reads the linked source of a hero program. 'ok' when its depth equals the shared shader's, 'gated' when that
 * holds only while the mullion discard is off, 'cut' when it holds for the triangles free of known per-slot
 * exceptions, null otherwise.
 */
export function auditProgram(vert: string, frag: string): Verdict { return audit(vert, frag).verdict; }

const NO: Audit = { verdict: null, cut: 0, gated: false };
/** `cut` lists the per-slot exceptions a depth draw has to leave out. */
export function audit(vert: string, frag: string): Audit {
  if (ON.test(vert) || ON.test(frag)) return NO;
  let f = live(frag), v = live(vert), cut = 0, gated = false;
  if (/gl_FragDepth(EXT)?\s*[-+*/]?=(?!=)|gl_SampleMask/.test(f)) return NO;
  const grid = has(f, GRID_FRAG) && has(v, GRID_VERT) && (f.match(/\bfMode\s*[-+*/]?=(?!=)/g) ?? []).length === 2;
  const g = f.indexOf(GATED);
  if (g >= 0) {
    const e = f.indexOf('discard;', g);
    if (e < 0 || /[\n;{]/.test(f.slice(g, e))) return NO;
    if (grid && f.startsWith(GRID_GATED, g)) cut |= CUT_GRID;
    f = f.slice(0, g) + f.slice(e + 8); gated = true;
  } else if (grid && f.includes(GRID)) { f = f.replace(GRID, ''); cut |= CUT_GRID; }
  if (/\bdiscard\b/.test(f)) return NO;
  if (v.includes(GLAZE) && has(v, GLAZE_VERT)) { v = v.replace(GLAZE, ''); cut |= CUT_GLAZE; }
  if (!v.includes(GROW) || !v.includes('float hm = floor(hMisc.w + 0.5);') || !v.includes('float gc = floor(hm / 4096.0);')) return NO;
  for (const s of [GROW, HIDE, ...STOCK]) v = v.split(s).join('');
  if (/\b(transformed|mvPosition|gl_Position)(\.\w+)?\s*[-+*/]?=(?!=)/.test(v) || /#define\s+(position|transformed|modelViewMatrix|projectionMatrix|gl_Position)\b/.test(v)) return NO;
  return { verdict: cut & ~CUT_GRID || (cut && !gated) ? 'cut' : gated ? 'gated' : 'ok', cut, gated };
}

/** Whether a depth draw that leaves out `left` matches a program with audit `a`. `gridOff`: the mullion gate is off. */
export function covers(a: Audit, left: number, gridOff: boolean) {
  if (!a.verdict) return false;
  let need = a.cut;
  if (a.gated) { if (gridOff) need &= ~CUT_GRID; else if (!(need & CUT_GRID)) return false; }
  return (need & ~left) === 0;
}

/** Render state under which the shaded draw lands exactly on the depth laid down for it. */
export function plainState(m: THREE.Material) {
  return m.visible && !m.transparent && m.opacity === 1 && m.alphaTest === 0 && !m.alphaHash && !m.alphaToCoverage && !m.polygonOffset && m.side === THREE.FrontSide
    && m.depthTest && m.depthWrite && m.colorWrite && m.depthFunc === THREE.LessEqualDepth && m.blending === THREE.NormalBlending && !m.stencilWrite && !(m as THREE.MeshStandardMaterial).wireframe && !m.clippingPlanes?.length;
}

export class HeroPrepass {
  readonly carrier: THREE.Mesh;
  readonly stats = { draws: 0, tris: 0, skipped: 0, rejected: [] as string[] };
  enabled = true;
  private mat = new THREE.ShaderMaterial({ name: 'hero-prepass', vertexShader: VERT, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false,
    // a hair behind, so rounding differences between the two programs can never hide the shaded surface
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
  private verdicts = new Map<number, Audit>();
  private keys = new WeakMap<THREE.Material, { v: number; ok: boolean }>();

  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const c = (this.carrier = new THREE.Mesh(g, this.mat));
    c.name = 'hero-prepass'; c.frustumCulled = false; c.renderOrder = -100; c.matrixAutoUpdate = false; c.castShadow = c.receiveShadow = false;
    c.raycast = () => {};
    Object.assign(c.userData, { bake: { exclude: true }, probe: false, noReflection: true, noMerge: true, noPrewarm: true, noCull: true });
    c.onBeforeRender = (r, s, cam) => { this.draw(r, s, cam); g.setDrawRange(0, 0); };
    c.onAfterRender = () => g.setDrawRange(0, Infinity);
  }

  private verdict(r: THREE.WebGLRenderer, p: Prog): Audit {
    let v = this.verdicts.get(p.id);
    if (v === undefined) {
      const gl = r.getContext(), vs = gl.getShaderSource(p.vertexShader), fs = gl.getShaderSource(p.fragmentShader);
      // A program that failed to link draws nothing, so its depth would leave holes.
      v = vs && fs && gl.getProgramParameter(p.program, gl.LINK_STATUS) ? audit(vs, fs) : NO;
      this.verdicts.set(p.id, v);
      if (!v.verdict && this.stats.rejected.length < 8) this.stats.rejected.push(p.cacheKey.match(/sr:[^,]*/)?.[0] ?? p.cacheKey.slice(0, 60));
    }
    return v;
  }

  private safe(r: THREE.WebGLRenderer, m: THREE.Material, left: number) {
    const p = r.properties.get(m) as Props, prog = p.currentProgram;
    // Only materials already drawn in their current form: first-draw pacing may still hold the others back.
    if (!prog || p.__version !== m.version || !plainState(m)) return false;
    let k = this.keys.get(m);
    if (!k || k.v !== m.version) this.keys.set(m, (k = { v: m.version, ok: prepassable(m.customProgramCacheKey()) }));
    if (!k.ok) return false;
    const v = this.verdict(r, prog), u = p.uniforms;
    if (!v.verdict || (u?.fHide?.value ?? 0) > 0.5) return false;
    return v.verdict === 'ok' || covers(v, left, (u?.hShare?.value as THREE.Vector2 | undefined)?.y === 0);
  }

  private draw(r: THREE.WebGLRenderer, s: THREE.Scene, cam: THREE.Camera) {
    if (!this.enabled || s.overrideMaterial || r.getRenderTarget()?.texture.name !== 'post.scene') return;
    if ((sharedUniforms.srEnv.value as Float32Array)[ENV_SLOTS.camera * 4 + 3] > 0.5 || r.clippingPlanes.length || (cam as THREE.ArrayCamera).isArrayCamera) return;
    const list = (r as unknown as { renderLists?: { get(s: THREE.Scene, d: number): { opaque: Item[] } } }).renderLists?.get(s, 0).opaque;
    if (!list) return;
    let n = 0, t = 0, skip = 0;
    for (const it of list) {
      const o = it.object as THREE.Mesh;
      if (!o.userData.heroDepth) continue;
      const part = partial.get(o);
      if (it.material !== o.material || it.geometry !== o.geometry || it.group || !this.safe(r, it.material, part?.cut ?? 0)) { skip++; continue; }
      const g = part?.geo ?? it.geometry;
      o.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld);
      r.renderBufferDirect(cam, s, g, this.mat, o, null as unknown as THREE.GeometryGroup);
      n++; t += (g.index?.count ?? 0) / 3;
    }
    this.stats.draws = n; this.stats.tris = t; this.stats.skipped = skip;
  }
  dispose() { this.carrier.removeFromParent(); this.carrier.geometry.dispose(); this.mat.dispose(); }
}
