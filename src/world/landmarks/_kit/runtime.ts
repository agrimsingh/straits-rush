import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fetchAssetUrl } from '../../../core/assets-io';
import { MeshBuilder } from './builder';
import { loadLightmaps, mergeInstances, patchGlb, type GlbOptions } from './bake/glb';
import { attachBake, glbKtxLoader, overrideSurfaces } from './bake/live';
import type { BakeSpec } from './bake/spec';
import { casterReady, installCappedCaster, usesCappedCaster } from './bake/caster';
import { casterCap, installShadowProxy } from './budget';
import { collectJobs } from './cpurelease';
import { applyGlassPass } from './glasspass';
import { applyMaterialHook, landmarkUniforms, patchStandard } from './material';
import type { LevelBytes } from './residency';
import { isFidelity, lodDistancesFor, type LandmarkMeta, type Lod, type QualityTier } from './pure';

/** Environment fed to landmarks each frame. */
export interface LandmarkEnv {
  /** Seconds. Animations must be pure functions of t so captures are deterministic. */
  t: number;
  /** 0 day … 1 full night. */
  night: number;
  /** 0 dry … 1 soaked. */
  wet: number;
  quality: 'low' | 'medium' | 'high';
  /** Full quality tier; `quality` reports ultra as high. */
  tier?: QualityTier;
  /** Parts other teams asked to hide, e.g. 'contents:flower-dome' or 'capsule:3'. */
  hidden?: ReadonlySet<string>;
}

export interface BuildContext {
  meta: LandmarkMeta;
  lod: Lod;
  quality: LandmarkEnv['quality'];
  /** Full quality tier. Add geometry for higher tiers with b.detail() so the bake stays valid. */
  tier: QualityTier;
  /** Load a glb from /__cursor/assets/landmarks/<id>/<file>. Resolves null when unavailable. */
  loadGlb(file: string, opts?: GlbOptions): Promise<THREE.Group | null>;
}

/** `export default defineBuild({...})` from <id>/build.ts. */
export interface LandmarkBuild {
  /** Generate geometry for one LOD. May be async for glb assets. May also return a ready Object3D. */
  build(b: MeshBuilder, lod: Lod, ctx: BuildContext): void | THREE.Object3D | Promise<void | THREE.Object3D>;
  /** Optional animation. `root` is the visible LOD's object; find parts made with b.group() via root.getObjectByName(). */
  update?(root: THREE.Object3D, lod: Lod, env: LandmarkEnv): void;
  /** Scanned surfaces and baked lighting; may also live in <id>/bake.ts. */
  bake?: BakeSpec;
  movers?: Record<string, (t: number, index: number, out: THREE.Matrix4) => THREE.Matrix4>;
  /** false keeps generation on the main thread. Builds with update(), glbs or custom shaders fall back there by themselves. */
  worker?: boolean;
}

type Built = { root: THREE.Object3D; stats: LodStats };
/** Optional off-thread generator; null means build here. */
export type OffloadBuild = (def: LandmarkDef, lod: Lod, quality: LandmarkEnv['quality'], tier: QualityTier) => Promise<Built | null>;

export type LandmarkDef = LandmarkMeta & LandmarkBuild;
export const defineBuild = (b: LandmarkBuild): LandmarkBuild => b;

/** Per-landmark movers: world matrix of a moving frame. */
export function moverWorld(i: LandmarkInstance, name: string, t: number, index = 0, out = new THREE.Matrix4()): THREE.Matrix4 | null {
  const f = i.def.movers?.[name];
  return f ? f(t, index, out).premultiply(i.object.matrixWorld) : null;
}

export interface LodStats { tris: number; drawCalls: number; buildMs: number }

type GlbSource = (path: string) => Promise<THREE.Object3D>;
let source: GlbSource | null = null;
/** Route glb loading through the engine's asset loader. */
export function setGlbSource(s: GlbSource | null) { source = s; }
let offline: ((path: string) => Promise<THREE.Object3D | null>) | null = null;
/** Geometry-only glb source for the offline baker. */
export function setOfflineGlb(s: typeof offline) { offline = s; }
const glbCache = new Map<string, Promise<THREE.Object3D | null>>();
let glbTexCap = Infinity;
/** Longest edge allowed for uncompressed glb textures. */
export function setGlbTextureCap(px: number) { glbTexCap = px; }
const MAPS = ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const;
async function capTextures(root: THREE.Object3D): Promise<THREE.Object3D> {
  if (!isFinite(glbTexCap) || typeof createImageBitmap === 'undefined') return root;
  const seen = new Map<object, Promise<void>>();
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!mat || Array.isArray(mat)) return;
    for (const k of MAPS) {
      const t = mat[k], img = t?.image as ImageBitmap | undefined;
      if (!t || !img?.width || (t as THREE.CompressedTexture).isCompressedTexture || seen.has(t.source)) continue;
      const f = glbTexCap / Math.max(img.width, img.height);
      if (f >= 1) continue;
      seen.set(t.source, createImageBitmap(img, { resizeWidth: Math.round(img.width * f), resizeHeight: Math.round(img.height * f), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        .then((b) => { t.dispose(); t.source.data = b; t.needsUpdate = true; img.close?.(); }, () => undefined));
    }
  });
  await Promise.all(seen.values());
  return root;
}
/** Start loading a glb that a build is about to ask for. */
export function warmLandmarkGlb(id: string, file: string) {
  const url = '/__cursor/assets/landmarks/' + id + '/' + file;
  if (source && !offline && !glbCache.has(url)) glbCache.set(url, source(`landmarks/${id}/${file}`).then(capTextures).catch((e) => { console.warn('landmark asset missing', url, e?.message); return null; }));
}
export function loadLandmarkGlb(id: string, file: string, opts?: GlbOptions): Promise<THREE.Group | null> {
  if (offline) return offline(`${id}/${file}`).then((g) => (g ? (g.clone(true) as THREE.Group) : null), (e) => { console.warn('glb skipped', file, e?.message); return null; });
  const url = '/__cursor/assets/landmarks/' + id + '/' + file;
  let p = glbCache.get(url);
  if (!p && source) {
    if (typeof document === 'undefined') return Promise.resolve(null);
    warmLandmarkGlb(id, file); p = glbCache.get(url);
  }
  if (!p) {
    if (typeof document === 'undefined') return Promise.resolve(null);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const ktx = glbKtxLoader();
    if (ktx) loader.setKTX2Loader(ktx as any);
    p = fetchAssetUrl(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).then((b) => loader.parseAsync(b, url.slice(0, url.lastIndexOf('/') + 1))).then((g) => g.scene as THREE.Group).catch((e) => { console.warn('landmark asset missing', url, e?.message); return null; });
    glbCache.set(url, p);
  }
  return p.then(async (g) => {
    if (!g) return null;
    const light = await loadLightmaps(id, opts);
    const copies = new Map<string, THREE.Material>();
    const c = g.clone(true) as THREE.Group;
    c.animations = g.animations;
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      m.userData.sharedGeometry = true;
      const fix = (mat: THREE.Material) => {
        const key = mat.uuid + (m.geometry.attributes.uv1 ? '1' : '0'), hit = opts?.instance ? copies.get(key) : undefined;
        if (hit) return hit;
        const copy = mat.clone();
        if (!patchGlb(copy, m.geometry, opts, light(mat.name))) patchStandard(copy);
        copy.userData.owned = true; copy.userData.shared = false;
        const out = applyMaterialHook(copy, { kind: 'asset', landmark: id });
        out.userData.lmAsset = true;
        copies.set(key, out);
        return out;
      };
      m.material = Array.isArray(m.material) ? m.material.map(fix) : fix(m.material);
    });
    if (opts) c.userData.lmFidelity = true;
    if (opts?.castShadow === false) c.traverse((o) => { o.castShadow = false; });
    if (opts?.instance) mergeInstances(c);
    return c;
  });
}

export function measure(root: THREE.Object3D): { tris: number; drawCalls: number } {
  let tris = 0, drawCalls = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry || m.userData.lmProxy) return;
    const g = m.geometry;
    const count = g.index ? g.index.count : g.attributes.position?.count ?? 0;
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (g as THREE.InstancedBufferGeometry).instanceCount : 1;
    if (m.isMesh) tris += (count / 3) * inst;
    drawCalls += Array.isArray(m.material) ? m.material.length : 1;
  });
  return { tris: Math.round(tris), drawCalls };
}

/** `tier` selects optional detail; it defaults to 'medium' so callers that omit it measure the base. */
export async function buildLod(def: LandmarkDef, lod: Lod, quality: LandmarkEnv['quality'] = 'high', tier: QualityTier = 'medium'): Promise<{ root: THREE.Object3D; stats: LodStats }> {
  const t0 = performance.now();
  const b = new MeshBuilder(lod, def.id, tier);
  const ctx: BuildContext = { meta: def, lod, quality, tier, loadGlb: (f, o) => loadLandmarkGlb(def.id, f, o) };
  const remap: Record<string, unknown> = { '': overrideSurfaces(b, def.bake) };
  b.onBakePart = (name, s) => (remap[name] = overrideSurfaces(b, s)) as typeof b.remap;
  const extra = await def.build(b, lod, ctx);
  const root = b.finish();
  root.userData.lmRemap = remap;
  root.userData.lmTier = tier;
  if (def.bake) root.userData.lmHasBake = true;
  if (extra) root.add(extra);
  root.name = `${def.id}:lod${lod}`;
  applyGlassPass(root);
  const m = measure(root);
  // Hideable interior stand-ins are allowed one free draw call.
  if (root.children.some((c) => c.name.startsWith('contents:'))) m.drawCalls--;
  return { root, stats: { ...m, buildMs: Math.round(performance.now() - t0) } };
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    c.userData.lmRelease?.();
    const m = c as THREE.Mesh;
    if (m.geometry && !m.userData.sharedGeometry) m.geometry.dispose();
    if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats) if (mat.userData.owned || mat.userData.lmAsset) mat.dispose();
  });
}

export class LandmarkInstance {
  readonly object = new THREE.Group();
  readonly levels: ({ root: THREE.Object3D; stats: LodStats; bytes?: LevelBytes; cold?: boolean; baked?: Promise<unknown> } | undefined)[] = [undefined, undefined, undefined];
  readonly center: THREE.Vector3;
  current: Lod | -1 = -1;
  /** Force a LOD (debug/capture). */
  forced: Lod | null = null;
  /** Set by the shared budget to hold this landmark off LOD0. */
  capped = false;
  /** World distance to the bounding sphere surface. */
  distance(cam: THREE.Vector3) { return Math.max(0, cam.distanceTo(this.center) - this.def.bounds.radius * 0.6); }
  private unproxy: (() => void) | null = null;
  /** Enable cheaper shadow casting (in game only). */
  shadowProxy = false;
  /** Whether LOD0 casts through a capped proxy in every cascade. */
  get cappedCaster() { const r = this.levels[0]?.root; return !!r && (isFidelity(this.def) || usesCappedCaster(r)); }
  /** Names of hidden parts. A b.group() of the same name is hidden automatically; env.hidden reaches update(). */
  hidden: ReadonlySet<string> = new Set();
  private e: LandmarkEnv = { t: 0, night: 0, wet: 0, quality: 'high' };
  private pending = new Map<Lod, Promise<void>>();
  private lastUsed = [Infinity, Infinity, Infinity];
  private idle = [0, 0, 0];
  /** Residency clock; when set, levels are kept until the shared budget asks for them. */
  clock: (() => number) | null = null;
  /** Levels being prepared for display. */
  pinned = false;
  offload: OffloadBuild | null = null;
  /** Runs on each freshly built level; a returned promise holds the level back. */
  prepare?: (root: THREE.Object3D, lod: Lod) => Promise<void> | void;
  /** Whether `offload` still builds this landmark. */
  offloads?: () => boolean;
  private gone = false;

  constructor(readonly def: LandmarkDef, private quality: LandmarkEnv['quality'] = 'high', readonly tier: QualityTier = 'medium') {
    this.object.name = 'landmark:' + def.id;
    this.object.position.set(...def.origin);
    this.object.rotation.y = def.rotationY ?? 0;
    this.object.updateMatrixWorld(true);
    this.center = this.object.localToWorld(new THREE.Vector3(...def.bounds.center));
  }
  desired(cam: THREE.Vector3, bias = 1): Lod {
    if (this.forced !== null) return this.forced;
    const [d0, d1] = lodDistancesFor(this.def);
    const d = Math.max(0, cam.distanceTo(this.center) - this.def.bounds.radius * 0.6) / bias;
    const h = (i: 0 | 1, lim: number) => (this.current !== -1 && this.current <= i ? d > lim * 1.1 : d > lim);
    return h(1, d1) ? 2 : h(0, d0) ? 1 : 0;
  }
  /** desired() after the shared budget. */
  target(cam: THREE.Vector3, bias = 1): Lod {
    const l = this.desired(cam, bias);
    return l === 0 && this.capped && this.forced === null ? 1 : l;
  }
  ensure(lod: Lod): Promise<void> {
    if (this.levels[lod]) return Promise.resolve();
    let p = this.pending.get(lod);
    if (!p) {
      const here = () => buildLod(this.def, lod, this.quality, this.tier);
      p = (this.offload ? this.offload(this.def, lod, this.quality, this.tier).then((l) => l ?? here()) : here()).then(async (l) => {
        // lmSettled: bakes are done rewriting this level's indices.
        const [wait, baked] = collectJobs(() => attachBake(l.root, this.def.id, lod, this.def.bake));
        void baked.then(() => { l.root.userData.lmSettled = true; });
        const packed = this.prepare?.(l.root, lod);
        await wait;
        if (packed) await packed;
        if (lod === 0 && this.shadowProxy) await casterReady().catch(() => undefined);
        if (this.gone) { disposeTree(l.root); return; }
        l.root.visible = false;
        this.object.add(l.root);
        this.levels[lod] = Object.assign(l, { baked }); this.lastUsed[lod] = Infinity;
        this.idle[lod] = this.clock?.() ?? 0;
      }).finally(() => this.pending.delete(lod));
      this.pending.set(lod, p);
    }
    return p;
  }
  /** Build LOD0's shadow proxy. Call before prewarming so the proxy is warmed too. */
  prepareCaster() {
    if (this.shadowProxy && !this.unproxy && this.levels[0] && this.levels[1]) {
      const near = this.levels[0].root, far = this.levels[1].root;
      this.unproxy = this.cappedCaster ? installCappedCaster(near, far, casterCap(this.def)) : installShadowProxy(near, far);
      this.casterDone = true;
    }
  }
  private casterDone = false;
  /** Whether LOD1 is still needed as the source of LOD0's shadow proxy. */
  get needsCasterSource() { return this.shadowProxy && !this.casterDone; }
  show(lod: Lod) {
    if (!this.levels[lod]) return;
    this.lastUsed[lod] = Infinity;
    if (lod === 0) this.prepareCaster();
    if (this.clock && this.current >= 0 && this.current !== lod) this.idle[this.current] = this.clock();
    this.levels.forEach((l, i) => { if (l) l.root.visible = i === lod; });
    this.current = lod;
  }
  tick(env: LandmarkEnv) {
    if (this.current === -1) return;
    this.lastUsed[this.current] = env.t;
    const root = this.levels[this.current]!.root;
    for (const c of root.children) if ((c as THREE.Group).isGroup && c.name.includes(':')) c.visible = !this.hidden.has(c.name);
    if (this.def.update) { Object.assign(this.e, env); this.e.hidden = this.hidden; this.e.tier = this.tier; this.def.update(root, this.current as Lod, this.e); root.userData.lmWatchCasters?.(); }
  }
  /** Free a detailed LOD that has been unused for a while. */
  evict(now: number, after = 60) {
    const l = this.levels[0];
    if (l && this.current > 0 && now - this.lastUsed[0] > after) this.release(0);
  }
  idleSince(lod: Lod) { return this.idle[lod]; }
  /** Hidden levels may go. A root still visible is being held on screen by the engine. */
  canRelease(lod: Lod) {
    const l = this.levels[lod];
    return !!l && this.current >= 0 && this.current !== lod && this.forced !== lod && !this.pinned && !this.pending.size && !l.root.visible;
  }
  release(lod: Lod) {
    const l = this.levels[lod];
    if (!l || this.current === lod) return;
    if (lod === 0) { this.unproxy?.(); this.unproxy = null; this.casterDone = false; }
    this.object.remove(l.root); disposeTree(l.root); this.levels[lod] = undefined;
  }
  /** Drop every level, the visible one too; the next update builds again. */
  reset() {
    for (const l of this.levels) if (l) l.root.visible = false;
    this.current = -1;
    for (const l of [0, 1, 2] as const) this.release(l);
  }
  dispose() { this.gone = true; disposeTree(this.object); this.object.removeFromParent(); }
}

/** Owns all landmarks: lazy LOD building (one build at a time), switching and shared uniforms. */
export class LandmarkSystem {
  readonly group = new THREE.Group();
  readonly instances = new Map<string, LandmarkInstance>();
  readonly env: LandmarkEnv = { t: 0, night: 0, wet: 0, quality: 'high' };
  /** Scales LOD distances; < 1 switches to cheaper LODs sooner. */
  lodBias = 1;
  private busy = false;

  constructor(defs: readonly LandmarkDef[], quality: LandmarkEnv['quality'] = 'high', tier: QualityTier = 'medium') {
    this.group.name = 'landmarks';
    this.env.quality = quality;
    this.lodBias = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1;
    landmarkUniforms.uLmDetail.value = quality === 'low' ? 0 : 1;
    for (const d of defs) {
      const i = new LandmarkInstance(d, quality, tier);
      this.instances.set(d.id, i);
      this.group.add(i.object);
    }
  }
  /** Build whatever is needed for this camera position before the first frame. */
  async preload(cam: THREE.Vector3) {
    for (const i of this.instances.values()) {
      const l = i.desired(cam, this.lodBias);
      await i.ensure(l); i.show(l);
    }
  }
  update(cam: THREE.Vector3, env: Partial<LandmarkEnv>) {
    Object.assign(this.env, env);
    applyEnv(this.env);
    let next: [LandmarkInstance, Lod, number] | null = null;
    for (const i of this.instances.values()) {
      const want = i.desired(cam, this.lodBias);
      if (i.levels[want]) { if (i.current !== want) i.show(want); }
      else if (!this.busy) {
        const d = cam.distanceTo(i.center);
        // Show the cheapest level first so nothing is missing.
        if (!next || d < next[2]) next = [i, i.current === -1 ? (i.forced ?? 2) : want, d];
      }
      i.tick(this.env);
      i.evict(this.env.t);
    }
    if (next) {
      this.busy = true;
      const [i, l] = next;
      i.ensure(l).then(() => { if (i.current === -1) i.show(l); })
        .catch((e) => { console.error('landmark build failed', i.def.id, e); this.instances.delete(i.def.id); i.dispose(); })
        .finally(() => { this.busy = false; });
    }
  }
  stats() {
    let tris = 0, drawCalls = 0;
    for (const i of this.instances.values()) if (i.current >= 0) { const s = i.levels[i.current]!.stats; tris += s.tris; drawCalls += s.drawCalls; }
    return { tris, drawCalls };
  }
  dispose() { for (const i of this.instances.values()) i.dispose(); this.instances.clear(); }
}

export function applyEnv(e: Partial<LandmarkEnv>) {
  if (e.t !== undefined) landmarkUniforms.uLmTime.value = e.t % 7200;
  if (e.night !== undefined) landmarkUniforms.uLmNight.value = e.night;
  if (e.wet !== undefined) landmarkUniforms.uLmWet.value = e.wet;
}
