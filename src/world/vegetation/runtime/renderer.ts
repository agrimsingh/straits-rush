/** Instanced near-field renderer with per-instance culling, cross-faded LODs, shadow casters and static impostor batches. */
import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, Sphere, Vector3,
} from 'three';
import type { IUniform } from 'three';
import type { Camera, Object3D, OrthographicCamera, Scene, Material, MeshStandardMaterial, Texture, WebGLRenderer } from 'three';
import { LOD_DISTANCES, SPECIES, SPECIES_IDS, type SpeciesId } from '../core/catalog';
import { vegEnv } from '../core/env';
import { elevation, LIMITS, raisedShadowBudget, raisedShadowReach, type TierLimits } from './budget';
import { CELL, type Cell, type VegField } from './field';
import { LodFades, REST } from './fades';
import { fitHero, WORK_BUDGET, workRanges, heroStandIn, levelOf, LOD3, pickHeroLods, shareBudget, stateOf, STRETCH, TIER_SCALE, type HeroBudget, type HeroCandidate, type HeroFit } from './hero';
import { inStretch, standInFit, standInVariant, stretchStandIn } from './stretch';
import { frameFor, IMP_C, IMP_LEVELS, IMP_R, ImpostorBaker, impostorMaterial, layerMB, planImpostors, type ImpFrame } from './impostor';
import type { AtlasMips } from './jobs';
import type { Img } from './mips';
import { menuHold } from '../../engine/stream/menuSamples';
import { arrayTexture, Pool, uploadAndRelease, uploadSliced, type Library } from './library';
import { kernel } from './bridge';
import { MASKED, atlasUniforms, cfg, instancedMaterials, lodRanges, rtUniforms, type InstMaterials } from './material';
import { BIG_LAYER } from './grade';
import { hasImpostor, KINDS, type MergedLod, type PreparedModel } from './merge';
import { resolveSpecies } from './species';
import { reserved } from './reserved';
import { NearLeaf, type Crown, type NearLook } from '../nearleaf';
import type { NearOnly } from '../nearleaf/gate';
import { FIRST as SITE_FIRST, HOST_INDEX as SITE_HOST } from '../sitetrees/models';
import { siteRanges } from '../sitetrees/sets';
import { LOW_TONE, treeTone } from './treeTone';
import { UplightPicker } from './uplights';
import { LightVolume } from './compact';
import { variesAlongRun } from './weathering';
import { contactFor, contactMaterial, contactRange, type Contact } from './contact';
import { CHUNK, GeometryStore, QUAD, type StoreRange } from './store';

export interface VegSettings { level: number; distanceScale: number; shadows: boolean; farRadius: number; heroPreview?: boolean; stretch?: boolean; fullShading?: boolean; noContact?: boolean }
export interface VegStats {
  instances: number; visible: number; perLod: number[]; impostors: number; casters: number;
  drawCalls: number; triangles: number; shadowCalls: number; shadowTriangles: number;
  cpuMs: number; selectMs: number; budgetScale: number; underScale: number; triBudget: number; models: number; texMB: number;
  loadMs: { mips: number; models: number; impostors: number };
  hero?: { perLod: number[]; triangles: number; lod0: number; budget: number; fit: number[] };
}

/**
 * Plant meshes draw before the opaque scene (order 0), nearest first. Their depth then rejects the
 * costlier ground and building pixels behind them. Impostors stay after it, where buildings hide them.
 */
const MESH_ORDER = -5;

export function baseGeometry(g: MergedLod): BufferGeometry {
  const b = new BufferGeometry();
  b.setAttribute('position', new BufferAttribute(g.position, 3));
  b.setAttribute('normal', new BufferAttribute(g.normal, 4, true));
  b.setAttribute('uv', new BufferAttribute(g.uv, 2));
  b.setAttribute('vegTint', new BufferAttribute(g.tint, 4, true));
  b.setAttribute('vegWindA', new BufferAttribute(g.wind, 4, true));
  b.setAttribute('vegPart', new BufferAttribute(g.part, 4));
  b.setIndex(new BufferAttribute(g.index, 1));
  return b;
}

class Batch {
  readonly geo = new InstancedBufferGeometry();
  readonly mesh: Mesh;
  data!: Float32Array;
  buf!: InstancedInterleavedBuffer;
  n = 0;
  constructor(base: BufferGeometry, mat: Material, readonly stride: number, cap: number) {
    for (const k in base.attributes) this.geo.setAttribute(k, base.attributes[k]);
    this.geo.setIndex(base.index);
    this.grow(cap);
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
    this.mesh.name = 'vegetation-batch';
    this.mesh.userData.perfLayer = 'vegetation';
  }
  /** Swap in other geometry with the same attribute layout. */
  rebase(base: BufferGeometry) {
    this.geo.dispose();
    for (const k in base.attributes) this.geo.setAttribute(k, base.attributes[k]);
    this.geo.setIndex(base.index);
  }
  grow(cap: number) {
    const d = new Float32Array(cap * this.stride);
    if (this.data) { d.set(this.data); this.geo.dispose(); (this.geo as any)._maxInstanceCount = undefined; }
    this.data = d;
    this.buf = new InstancedInterleavedBuffer(d, this.stride, 1).setUsage(DynamicDrawUsage);
    for (let k = 0; k < this.stride / 4; k++) this.geo.setAttribute(`vegI${k}`, new InterleavedBufferAttribute(this.buf, 4, k * 4));
  }
  reserve(extra = 1) { if ((this.n + extra) * this.stride > this.data.length) this.grow(Math.max(Math.ceil(this.data.length / this.stride) * 2, this.n + extra)); }
  commit() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * this.stride); this.buf.needsUpdate = true; }
  }
}

interface HeroSlot { /** Finest level loaded so far. */ have: number; near: Batch; ranges: number[]; tris: number[]; reach: number; vary: boolean; size: number; run: boolean }
interface Slot { m: PreparedModel; cls: number; lod0: Batch; mid: (StoreRange | null)[]; caster: StoreRange | null; imp: number; frame: ImpFrame | null; hero: HeroSlot | null; contact: Contact | null; near?: { crown: Crown; wood: Batch; farWood: Batch } }

/** Impostors live in static blocks; local edits rebuild only the blocks they touch. */
const BLOCK_CELLS = 32;
const blockKey = (c: Cell) => Math.floor(c.i / BLOCK_CELLS) * 4096 + Math.floor(c.j / BLOCK_CELLS);
interface Block { key: number; cells: Cell[]; b: Batch | null; sphere: Sphere }

const MOVE = 3, TURN = 0.12;
const NC = KINDS.length;
/** Lowest LOD scale the budget enforcement may choose. */
const MIN_SCALE = 0.3;
/** The mesh-to-impostor edge holds further out, where impostors hold up. */
const MIN_OUTER = 0.55;
/** Share of the triangle budget understory is guaranteed, and the most it may take. */
const UNDER_SHARE = 0.35, UNDER_MAX = 0.5;
const HYST = 0.04, FULL = [1, 1, 1, 1];
/** The nearest trees in view keep full detail whatever the budget search chose. */
const NEAREST = [1, 3, 4, 6, 8];

/** Copy one model's mip chain into its place in the shared array. */
function paste(dst: Img[][], src: Img[], code: number) {
  const layer = dst[code >> 3], q = code & 7;
  src.forEach((m, l) => {
    const D = layer[l];
    if (!q) { D.data.set(m.data); return; }
    const x = ((q - 1) & 1) * m.w, y = ((q - 1) >> 1) * m.h;
    for (let r = 0; r < m.h; r++) D.data.set(m.data.subarray(r * m.w * 4, (r + 1) * m.w * 4), ((y + r) * D.w + x) * 4);
  });
}
const blank = (w: number, h: number, n: number): Img[] => Array.from({ length: n }, (_, l) => ({ w: w >> l, h: h >> l, data: new Uint8Array((w >> l) * (h >> l) * 4) }));

export class VegRenderer {
  readonly root = new Group();
  readonly stats: VegStats;
  /** 0..2 mesh level, 3 impostor, 4 fourth hero level. */
  forceLod = -1;
  /** Camera used for selection; other passes reuse that selection. */
  camera: Camera | null = null;
  omni = false;
  /** Triangles left out of the budget for other vegetation such as grass. */
  reserved = 0;
  /** Optional override of the main-pass triangle budget. */
  triBudget = 0;
  /** Multiplier on LOD distances, set by adaptive quality. */
  rangeScale = 1;
  onFrame: ((cam: Camera) => void) | null = null;

  private slots: Slot[] = [];
  private bySpecies: (number[] | undefined)[] = [];
  private sited: number[] = [];
  private kept: ({ l: number[]; to: SpeciesId } | null)[] | null = null;
  private before: (number[] | undefined)[] = [];
  private stock = false;
  private mats: InstMaterials;
  private atlases: Record<string, IUniform>;
  private volume: LightVolume | null = null;
  private contacts: Batch;
  private groundY = 0;
  private store: GeometryStore;
  private mid: Batch;
  private outer: Batch;
  private casters: Batch;
  private impMat: MeshStandardMaterial | null = null;
  private impTex: Texture[] = [];
  private blocks = new Map<number, Block>();
  private quad = new BufferGeometry();
  private batches: Batch[] = [];
  private layout = -1;
  private version = -1;
  private last = new Vector3(1e9, 0, 0);
  private lastDir = new Vector3();
  private lastFov = 0;
  private dirty = true;
  private selected = false;
  private disposed = false;
  /** Near and outer scales for trees, then for understory. */
  private sc = [1, 1, 1, 1];
  private target = [1, 1, 1, 1];
  private fades = new LodFades();
  private frozen = true;
  private reach = 0;
  private snapNext = true;
  private since = 0;
  private frustum = new Frustum();
  private planes = new Float32Array(20);
  private mvp = new Matrix4();
  private pos = new Vector3();
  private dir = new Vector3();
  private unhook: () => void;
  private fitS = new Float32Array(SPECIES_IDS.length * 2).fill(1);
  private table = new Float32Array(32);
  private lim: TierLimits;
  private shadowDist = 0;
  private shadowScale = 1;
  // Candidates gathered per selection, so budget search and emission don't rescan the grid.
  private cIdx = new Int32Array(4096);
  private cDist = new Float32Array(4096);
  private cVis = new Uint8Array(4096);
  private cN = 0;

  private constructor(readonly field: VegField, readonly lib: Library, private q: VegSettings, scene: { onBeforeRender: (...a: any[]) => void }, readonly test: boolean) {
    this.lim = LIMITS[q.level];
    this.root.name = 'vegetation';
    this.root.userData.perfLayer = 'vegetation';
    this.root.matrixAutoUpdate = false;
    const rich = q.level >= 2;
    const casterLod = lib.models.map((m) => {
      const kind = SPECIES[m.species as SpeciesId].kind;
      if (m.hero) return hasImpostor(kind) || (rich && (kind === 'segment' || kind === 'shrub') && m.height > 0.6) ? m.lods.length - 1 : -1;
      // Only trees and palms cast in the game; hedges join on the top tiers.
      if (hasImpostor(kind)) return m.lods[2].tris > 150 || q.level < 3 ? 2 : 1;
      return q.level >= 2 && (kind === 'segment' || kind === 'shrub') && m.height > 1.1 ? 2 : -1;
    });
    // Hero LOD1 lives only in its own batch.
    const first = (m: PreparedModel) => (m.hero ? 2 : 1);
    this.store = new GeometryStore(lib.models.flatMap((m) => m.lods.slice(first(m))));
    // Compact lighting on every tier, with per-pixel relief added from high up.
    if (!q.fullShading) this.volume = new LightVolume();
    this.atlases = atlasUniforms(lib);
    this.mats = instancedMaterials(this.atlases, this.store.texture, q.level <= 1, this.volume?.uniforms, rich);
    const tmpl = new BufferGeometry();
    tmpl.setAttribute('position', new BufferAttribute(new Float32Array(CHUNK * 6), 3));
    tmpl.setAttribute('normal', new BufferAttribute(new Float32Array(CHUNK * 6), 3));
    tmpl.setIndex(Array.from({ length: CHUNK * 3 }, (_, k) => Math.floor(k / 6) * 4 + QUAD[k % 6]));
    this.mid = new Batch(tmpl, this.mats.pulled, 16, 2048);
    this.mid.mesh.receiveShadow = true; this.mid.mesh.renderOrder = MESH_ORDER + 1; this.mid.mesh.name = 'vegetation-mid';
    // The coarsest meshes sit beyond the casters and use analytic self-shadowing only.
    this.outer = new Batch(tmpl, this.mats.pulled, 16, 2048);
    this.outer.mesh.renderOrder = MESH_ORDER + 2; this.outer.mesh.name = 'vegetation-outer';
    this.outer.mesh.userData.noReflection = true;
    const c = (this.casters = new Batch(tmpl, this.mats.depth, 16, 1024));
    c.mesh.name = 'vegetation-casters'; c.mesh.castShadow = true; c.mesh.customDepthMaterial = this.mats.depth;
    c.mesh.onBeforeRender = () => { c.geo.instanceCount = 0; };
    c.mesh.onAfterRender = () => { c.geo.instanceCount = c.n; };
    c.mesh.onBeforeShadow = (_r, _o, _c, shadowCam) => { c.geo.instanceCount = this.castersFor(shadowCam as OrthographicCamera); };
    this.add(this.mid); this.add(this.outer); this.add(c);
    const own = new Map<string, number[]>(), old = new Map<string, number[]>();
    lib.models.forEach((m, i) => {
      const kind = SPECIES[m.species as SpeciesId].kind;
      const have = m.hero ? m.held ?? 0 : 0;
      const b = new Batch(baseGeometry(m.lods[have]), this.mats.material, 12, 8);
      b.mesh.receiveShadow = true; b.mesh.renderOrder = MESH_ORDER; this.add(b);
      const into = m.kept ? old : own;
      if (m.site) this.sited[m.variant] = i;
      else into.set(m.species, [...(into.get(m.species) ?? []), i]);
      let hero: HeroSlot | null = null;
      if (m.hero) {
        // The second hero level keeps full-precision UVs and full shading.
        const near = new Batch(baseGeometry(m.lods[Math.max(1, have)]), this.mats.material, 12, 16);
        near.mesh.receiveShadow = true; near.mesh.renderOrder = MESH_ORDER; near.mesh.name = 'vegetation-hero-near'; b.mesh.name = 'vegetation-hero';
        b.mesh.userData.noReflection = near.mesh.userData.noReflection = true;
        this.add(near);
        // Pulled levels are padded to whole chunks.
        const tris = m.lods.map((l, k) => (k < 2 ? l.tris : Math.ceil(this.store.range(l).tris / CHUNK) * CHUNK));
        const vary = SPECIES[m.species as SpeciesId].family !== 'hero', size = vary ? (m.height + m.crown) / 2 : 0;
        hero = { have, near, ranges: m.site ? siteRanges(m.variant, workRanges(kind, m.lods.length, q.level, size)) : workRanges(kind, m.lods.length, q.level, size), tris, reach: m.crown * 0.4, vary, size, run: vary && variesAlongRun(kind) };
        this.hasHero = true;
      }
      this.slots.push({
        m, cls: KINDS.indexOf(kind), lod0: b, mid: m.lods.map((l, k) => (k < first(m) ? null : this.store.range(l))),
        caster: casterLod[i] < 0 ? null : this.store.range(m.lods[casterLod[i]]), imp: -1, frame: null, hero, contact: q.level >= 1 && !q.noContact && !lib.contact?.[m.species] ? contactFor(m, kind) : null,
      });
    });
    SPECIES_IDS.forEach((id, i) => {
      const s = resolveSpecies(id, own, test);
      if (!s) return;
      this.bySpecies[i] = own.get(s);
      if (s === id) return;
      const a = SPECIES[id], b = SPECIES[s];
      const k = Math.max(0.4, Math.min(1.8, a.height / b.height));
      this.fitS[i * 2] = k;
      this.fitS[i * 2 + 1] = Math.max(0.7, Math.min(1.4, a.crown / (b.crown * k)));
    });
    if (old.size) {
      const gone = new Set(lib.models.filter((m) => m.grown).map((m) => m.species));
      const before = new Map([...[...own].filter(([id]) => !gone.has(id)), ...old]);
      this.before = SPECIES_IDS.map((id) => { const to = resolveSpecies(id, before, test); return to ? before.get(to) : undefined; });
      this.kept = SPECIES_IDS.map((id) => { const to = resolveSpecies(id, before, test); return to && (old.has(to) || before.get(to) !== this.bySpecies[SPECIES_IDS.indexOf(id)]) ? { l: before.get(to)!, to } : null; });
    }
    if (q.heroPreview && this.hasHero) {
      const have = [...own.keys()].filter((k) => SPECIES[k as SpeciesId].family === 'hero') as SpeciesId[];
      this.standIn = SPECIES_IDS.map((id) => Array.from({ length: 8 }, (_, s) => { const h = heroStandIn(id, have, s); return h ? own.get(h)! : null; }));
    }
    if (q.stretch && this.hasHero) {
      const have = [...own.keys()].filter((k) => SPECIES[k as SpeciesId].family === 'hero') as SpeciesId[];
      this.mapped = SPECIES_IDS.map((id, i) => {
        const l = this.bySpecies[i];
        if (l && this.slots[l[0]].hero) return null;
        const h = stretchStandIn(id, have);
        return h ? own.get(h)! : null;
      });
    }
    if (q.stretch && q.level >= 1 && this.volume) this.uplit = new UplightPicker(field);
    if (this.hasHero) this.heroStats = { perLod: [0, 0, 0, 0], triangles: 0, lod0: 0, budget: 0, fit: [1, 1, 1, 1] };
    this.quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.quad.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    this.quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.contacts = new Batch(this.quad, contactMaterial(), 12, 256);
    this.contacts.mesh.name = 'vegetation-contact'; this.contacts.mesh.renderOrder = -1; this.contacts.mesh.userData.noReflection = true;
    this.add(this.contacts);
    this.stats = { instances: 0, visible: 0, perLod: [0, 0, 0], impostors: 0, casters: 0, drawCalls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0, cpuMs: 0, selectMs: 0, budgetScale: 1, underScale: 1, triBudget: 0, models: lib.models.length, texMB: lib.textureMB, loadMs: { mips: lib.mipsMs, models: lib.modelsMs, impostors: 0 } };
    if (this.heroStats) this.stats.hero = this.heroStats;
    const prev = scene.onBeforeRender;
    const hook = (...a: any[]) => { prev.apply(scene, a); this.beforeRender(a[2] as Camera, a[0] as WebGLRenderer, scene as Scene); };
    scene.onBeforeRender = hook;
    this.unhook = () => { this.disposed = true; if (scene.onBeforeRender === hook) scene.onBeforeRender = prev; };
  }

  /** Resolves once the impostors are in place. */
  baked: Promise<void> = Promise.resolve();
  /** Compiles the impostor shader off-screen before deferred impostors appear. */
  prewarm: ((o: Object3D) => Promise<unknown>) | null = null;

  /** With `defer`, resolves before the impostors are baked; they join as soon as they are done. */
  static async create(r: WebGLRenderer, field: VegField, lib: Library, q: VegSettings, scene: { onBeforeRender: (...a: any[]) => void }, test: boolean, defer = false) {
    const v = new VegRenderer(field, lib, q, scene, test);
    r.initTexture(v.store.texture); v.store.release();
    const done = v.bake(r, defer).finally(() => {
      for (const s of v.slots) for (const l of s.m.lods.slice(Math.max(1, s.m.held ?? 0))) {
        l.position = l.uv = new Float32Array(0); l.normal = new Int8Array(0); l.tint = l.wind = l.part = new Uint8Array(0); l.index = new Uint16Array(0);
      }
    });
    if (defer) v.baked = done.catch((e) => { console.warn('[vegetation] impostors unavailable', e); });
    else await (v.baked = done);
    return v;
  }

  species(): string[] { return [...new Set(this.slots.map((s) => s.m.species))]; }
  model(id: string, v = 0): PreparedModel | null { const l = (this.stock ? this.before : this.bySpecies)[SPECIES_IDS.indexOf(id as SpeciesId)]; return l ? this.slots[l[v % l.length]].m : null; }

  /** Replace a texture array everywhere it is bound. */
  swapTexture(from: Texture, to: Texture) {
    if (this.disposed) { to.dispose(); return; }
    for (const u of Object.values(this.atlases)) if (u.value === from) u.value = to;
    for (const set of [this.lib, this.lib.bark, this.lib.big]) if (set) for (const k of ['albedo', 'surface'] as const) if (set[k] === from) set[k] = to as typeof set[typeof k];
    from.dispose();
  }

  /** Install finer levels of a model that arrived after loading. */
  supply(i: number, from: number, lods: MergedLod[]) {
    const s = this.slots[i], h = s?.hero;
    if (!h || this.disposed || from >= h.have) return;
    for (let k = from; k < h.have; k++) {
      const l = lods[k];
      if (!l?.count) return;
      (k === 0 ? s.lod0 : h.near).rebase(baseGeometry(l));
      s.m.lods[k] = l; h.tris[k] = l.tris;
    }
    h.have = from;
    if (this.near && !from) this.growNear(i);
    this.dirty = true;
  }

  /** Distance from (x, z) to the nearest instance of each model within `radius`; Infinity beyond. */
  nearest(x: number, z: number, radius: number, out: Float32Array = new Float32Array(this.slots.length)) {
    out.fill(Infinity);
    const d = this.field.d;
    this.field.forCells(x - radius, z - radius, x + radius, z + radius, (c) => {
      const n = c.end - c.start, m = n + (c.extra ? c.extra.length : 0);
      for (let j = 0; j < m; j++) {
        const i = j < n ? c.start + j : c.extra![j - n];
        if (!d.on[i]) continue;
        const s = this.slotOf(i);
        if (s < 0) continue;
        const q = (d.x[i] - x) ** 2 + (d.z[i] - z) ** 2;
        if (q < out[s]) out[s] = q;
      }
    });
    for (let i = 0; i < out.length; i++) out[i] = out[i] <= radius * radius ? Math.sqrt(out[i]) : Infinity;
    return out;
  }
  /** End of level k for model i, in metres. */
  reachOf(i: number, k: number) { const h = this.slots[i].hero; return h ? h.ranges[k] + h.reach : 0; }

  private add(b: Batch) { this.batches.push(b); this.root.add(b.mesh); }

  private warmed = false;
  /** Compile every variant on the first frame, against the target and lights actually in use. */
  private warm(r: WebGLRenderer, cam: Camera, scene: Scene) {
    this.warmed = true;
    const g = new Group();
    const probe = (geo: BufferGeometry, m: Material, recv: boolean) => { const o = new Mesh(geo, m); o.receiveShadow = recv; g.add(o); };
    probe(this.slots[0].lod0.geo, this.mats.material, true);
    probe(this.mid.geo, this.mats.pulled, true); probe(this.outer.geo, this.mats.pulled, false);
    if (this.impMat) probe(this.quad, this.impMat, false);
    probe(this.contacts.geo, this.contacts.mesh.material as Material, false);
    try { r.compile(g, cam, scene); } catch { /* compiles on first use */ }
  }

  private async bake(r: WebGLRenderer, paced: boolean) {
    const t0 = performance.now();
    const tall = this.slots.filter((s) => hasImpostor(KINDS[s.cls]));
    if (!tall.length) return;
    // Importance: how often the model is planted and how large it looks.
    const use = new Map<Slot, number>(), d = this.field.d;
    for (let i = 0; i < d.n; i++) { const si = this.slotOf(i); if (si >= 0 && this.slots[si].cls < 2) { const s = this.slots[si]; use.set(s, (use.get(s) ?? 0) + 1); } }
    // Models waiting for another track still need impostors worth looking at.
    if (this.kept) for (let i = 0; i < d.n; i++) {
      const k = this.kept[d.sp[i]], l = k && (this.stock ? this.bySpecies[d.sp[i]] : k.l);
      if (l) { const s = this.slots[l[d.variant[i] % l.length]]; use.set(s, (use.get(s) ?? 0) + 0.25); }
    }
    this.sited.forEach((i) => use.set(this.slots[i], 6));
    const weight = (s: Slot) => (1 + (use.get(s) ?? 0)) * s.m.crown * s.m.height * (s.hero && !s.hero.vary ? 4 : 1);
    // One impostor per species; only the most planted extra variants get their own.
    const ranked = [...tall].sort((a, b) => weight(b) - weight(a)), lead = new Map<string, Slot>();
    const group = (s: Slot) => (s.m.site ? `site:${s.m.site}` : s.m.kept ? `${s.m.species}!` : s.m.species);
    for (const s of ranked) if (!lead.has(group(s))) lead.set(group(s), s);
    const extra = ranked.filter((s) => !s.m.site && lead.get(group(s)) !== s).slice(0, this.q.level > 1 ? 8 : 4);
    const own = [...lead.values(), ...extra];
    const w = own.map((s) => weight(s) * (lead.get(group(s)) === s ? 1 : 0.5));
    // Geometry for rebuilt plants takes room that impostors would otherwise use.
    const geo = this.hasHero ? (this.store.bytes / 1048576) * 0.5 : 0;
    const budget = Math.max(this.lim.impMB * 0.4, Math.min(this.lim.impMB, this.lim.texMB - this.lib.textureMB - geo));
    const plan = planImpostors(w, this.lim.impTile, budget);
    const W = IMP_C * plan.tile, H = IMP_R * plan.tile;
    const A = Array.from({ length: plan.layers }, () => blank(W, H, IMP_LEVELS + 1)), B = Array.from({ length: plan.layers }, () => blank(W / 2, H / 2, IMP_LEVELS));
    const baker = new ImpostorBaker(r, { ...this.atlases });
    const pool = new Pool();
    const jobs: Promise<void>[] = [], reads: Promise<unknown>[] = [];
    const yieldFrame = () => new Promise((ok) => setTimeout(ok, 0));
    let reading = paced;
    const readDone = () => { if (reading) { reading = false; menuHold.reading--; } };
    if (reading) menuHold.reading++;
    try {
      for (const [i, s] of own.entries()) {
        const code = plan.code[i];
        if (code < 0) continue;
        if (this.disposed) return;
        // Bake the LOD being replaced; very coarse LODs borrow shape from the one above.
        let lod = s.m.lods.length - 1;
        if (s.m.lods[lod].tris < 200 || (s.hero && lod === 3)) lod--;
        // Upper tiers bake from the finer level for crisper crowns.
        if (s.hero && this.q.level >= 2) lod = Math.max(1, s.hero.have);
        const g = baseGeometry(s.m.lods[lod]);
        const tile = code & 7 ? plan.tile / 2 : plan.tile;
        s.frame = frameFor(s.m, s.m.lods[lod]);
        s.imp = code;
        const read = baker.bake(g, s.frame, tile);
        g.dispose();
        reads.push(read);
        const job = read.then(([a, b]) => this.disposed ? undefined
          : pool.run<AtlasMips>({ type: 'imp', a, b, w: IMP_C * tile, h: IMP_R * tile, tile, levels: IMP_LEVELS }, [a.buffer as ArrayBuffer, b.buffer as ArrayBuffer]).then((m) => { paste(A, m.albedo, code); paste(B, m.surface, code); }));
        job.catch(() => {});
        jobs.push(job);
        // Keep a few readbacks in flight; while the game runs, spread the work over frames.
        if (paced) { await read; await yieldFrame(); } else if (reads.length > 3) await reads[reads.length - 4];
        if (jobs.length > 8) await jobs[jobs.length - 8];
      }
      readDone();
      await Promise.all(jobs);
      if (this.disposed) return;
      const donor = tall.find((s) => s.frame)!;
      for (const s of tall) if (!s.frame) { const l = lead.get(group(s))!, o = l.frame ? l : donor; s.frame = o.frame; s.imp = o.imp; }
      let ta: Texture, tb: Texture;
      if (paced) {
        const alive = () => !this.disposed;
        // One slice per displayed frame; the timer keeps it moving in a hidden tab.
        const nextFrame = () => new Promise<void>((ok) => { const id = setTimeout(ok, 50); requestAnimationFrame(() => { clearTimeout(id); ok(); }); });
        ta = await uploadSliced(r, A, true, 1, nextFrame, alive);
        if (this.disposed) { ta.dispose(); return; }
        this.impTex = [ta];
        tb = await uploadSliced(r, B, false, 1, nextFrame, alive);
        if (this.disposed) { tb.dispose(); return; }
        this.impTex = [ta, tb];
      } else {
        const a = arrayTexture(A, true, 1), b = arrayTexture(B, false, 1);
        this.impTex = [ta = a, tb = b];
        uploadAndRelease(r, a); await yieldFrame();
        if (this.disposed) return;
        uploadAndRelease(r, b);
      }
      const mat = impostorMaterial(ta, tb, this.hasHero ? atlasUniforms(this.lib).vegLooks ?? { value: new Float32Array(128).fill(1) } : undefined);
      let warm = false;
      if (paced && this.prewarm) {
        const probe = new Batch(this.quad, mat, 16, 1);
        probe.geo.instanceCount = 0; probe.mesh.receiveShadow = false;
        const res = await this.prewarm(probe.mesh).catch(() => null) as { status?: string } | null;
        probe.geo.dispose();
        if (this.disposed) { mat.dispose(); return; }
        warm = this.warmed && res?.status === 'done';
      }
      this.impMat = mat;
      this.stats.texMB += layerMB(plan.tile) * plan.layers;
      if (this.layout === this.field.layout) { for (const k of this.blocks.values()) this.fillBlock(k); this.dirty = true; }
      if (!warm) this.warmed = false;
    } finally { readDone(); baker.dispose(); pool.dispose(); }
    this.stats.loadMs.impostors = performance.now() - t0;
  }

  setQuality(q: VegSettings) {
    for (const s of this.slots) if (s.hero) { const r = workRanges(KINDS[s.cls], s.m.lods.length, q.level, s.hero.size); s.hero.ranges = s.m.site ? siteRanges(s.m.variant, r) : r; }
    this.q = q; this.lim = LIMITS[q.level]; this.shadowScale = 1; this.snap(); }
  invalidate() { this.dirty = true; }
  /** Draw the overriding models, or everywhere the ones they replaced. */
  setOverrides(on: boolean) {
    if (!this.kept || this.stock === !on) return;
    this.stock = !on;
    this.field.d.slot.fill(-1);
    this.fits.clear();
    this.layout = -1;
    this.snap();
  }
  /** Recompute on the next frame without easing. */
  snap() { this.dirty = this.snapNext = true; }
  /** Run `draw` with plants selected all around `cam` (reflection probes), then restore the main selection. */
  around(cam: Camera, draw: () => void) {
    const main = this.camera;
    if (!main || !this.selected || this.disposed) { draw(); return; }
    const sc = this.sc.slice(), tg = this.target.slice(), omni = this.omni, snap = this.snapNext;
    this.omni = true; this.probing = true; this.snap();
    try { this.select(cam); draw(); } finally {
      this.probing = false;
      for (let i = 0; i < sc.length; i++) { this.sc[i] = sc[i]!; this.target[i] = tg[i]!; }
      this.omni = omni; this.snapNext = snap; this.dirty = true;
      this.select(main);
    }
  }

  get limit() { return this.triBudget || (this.hasHero ? WORK_BUDGET[this.q.level].total : this.lim.tris); }
  get budget() { return Math.max(50e3, this.limit - this.reserved); }

  /** Advance the fade clock. */
  tick(dt: number) { this.frozen = dt <= 0; if (dt > 0) this.fades.clock += dt; }

  /** LOD ranges for [near, outer] scales of trees and of understory, relative to the catalog's medium distances. */
  private ranges(k: readonly number[], T = this.table) {
    const f = (this.q.distanceScale / 0.85) * this.lim.range * this.rangeScale, far = Math.min(this.lim.far, this.q.farRadius);
    for (let c = 0; c < NC; c++) {
      const L = LOD_DISTANCES[KINDS[c]], g = c < 2 ? 0 : 2, s0 = k[g], s1 = k[g + 1];
      T[c * 4] = L[0] * f * s0;
      T[c * 4 + 1] = L[1] * f * (s0 * 0.5 + s1 * 0.5);
      T[c * 4 + 2] = L[2] * f * s1;
      T[c * 4 + 3] = far;
    }
    return T;
  }

  private slotOf(i: number) {
    const d = this.field.d;
    let s = d.slot[i];
    if (s === -1) {
      if (d.variant[i] >= SITE_FIRST && this.sited[d.variant[i] - SITE_FIRST] !== undefined && d.sp[i] === SITE_HOST && d.custom[i]) {
        if (this.fits.size) this.fits.delete(i);
        return (d.slot[i] = this.sited[d.variant[i] - SITE_FIRST]);
      }
      let l = this.bySpecies[d.sp[i]];
      if (this.standIn && d.x[i] > STRETCH[0] && d.z[i] > STRETCH[1] && d.x[i] < STRETCH[2] && d.z[i] < STRETCH[3]) l = this.standIn[d.sp[i]][d.seed[i] & 7] ?? l;
      const k = this.kept?.[d.sp[i]];
      if (k && (this.stock || reserved(d.x[i], d.z[i]))) {
        const from = SPECIES_IDS[d.sp[i]];
        if (k.to === from) this.fits.delete(i);
        else {
          // The same fit `fitS` holds when the overrides are off.
          const a = SPECIES[from], b = SPECIES[k.to], f = Math.max(0.4, Math.min(1.8, a.height / b.height));
          this.fits.set(i, [d.scale[i] * f, d.spread[i] * Math.max(0.7, Math.min(1.4, a.crown / (b.crown * f)))]);
        }
        return (d.slot[i] = k.l[d.variant[i] % k.l.length]);
      }
      const m = this.mapped?.[d.sp[i]];
      if (m && inStretch(d.x[i], d.z[i])) {
        const from = SPECIES_IDS[d.sp[i]], to = this.slots[m[0]].m.species as SpeciesId;
        s = d.slot[i] = m[standInVariant(from, to, d.variant[i], m.length, d.custom[i] ? d.run[i] : 0)];
        this.fits.set(i, standInFit(from, to, d.scale[i], d.spread[i]));
        return s;
      }
      if (this.fits.size) this.fits.delete(i);
      s = d.slot[i] = l ? l[d.variant[i] % l.length] : -2;
    }
    return s;
  }

  /** A model made for one stretch, when the set is loaded. */
  siteModel(v: number): PreparedModel | null { const i = this.sited[v]; return i === undefined || this.stock ? null : this.slots[i].m; }

  /** Size of the model drawn for a species at (x, z) per unit of instance scale and spread. */
  sizeAt(id: SpeciesId, v: number, x: number, z: number) {
    const i = SPECIES_IDS.indexOf(id), k = this.kept?.[i];
    let l = this.bySpecies[i], fs = this.fitS[i * 2], fw = this.fitS[i * 2 + 1];
    if (k && (this.stock || reserved(x, z))) {
      l = k.l; fs = fw = 1;
      if (k.to !== id) { const a = SPECIES[id], b = SPECIES[k.to]; fs = Math.max(0.4, Math.min(1.8, a.height / b.height)); fw = Math.max(0.7, Math.min(1.4, a.crown / (b.crown * fs))); }
    }
    if (!l) return null;
    const m = this.slots[l[v % l.length]].m;
    return { height: m.height * fs, crown: m.crown * fs * fw, variants: l.length };
  }

  private write(b: Batch, i: number) {
    const d = this.field.d, sp = d.sp[i] * 2;
    const o = b.n++ * b.stride, a = b.data;
    a[o] = d.x[i]; a[o + 1] = d.y[i]; a[o + 2] = d.z[i]; a[o + 3] = d.scale[i] * this.fitS[sp];
    a[o + 4] = d.cos[i]; a[o + 5] = d.sin[i]; a[o + 6] = d.spread[i] * this.fitS[sp + 1]; a[o + 7] = (d.seed[i] % 64) / 64;
    if (this.hasHero) {
      const fit = this.fits.size ? this.fits.get(i) : undefined;
      if (fit) { a[o + 3] = fit[0]; a[o + 6] = fit[1]; }
      // A seed offset of one asks the shader for per-instance variation, and two for variation along a run.
      const h = this.slots[d.slot[i]].hero;
      if (fit || h?.vary) a[o + 7] += h?.run ? 2 : 1;
    }
    // Steps of two above the seed carry the uplight level.
    // Indoor light replaces uplighting and sits above it in steps of sixteen.
    if (d.indoor[i]) { if (b !== this.casters) a[o + 7] += 16 * d.indoor[i]; }
    else if (this.uplit && b !== this.casters) a[o + 7] += 2 * this.uplit.level(i);
    return o;
  }

  private emit(b: Batch, r: StoreRange, s: Slot, i: number) {
    b.reserve(Math.ceil(r.tris / CHUNK));
    const m = s.m;
    for (let t = 0; t < r.tris; t += CHUNK) {
      const o = this.write(b, i), a = b.data;
      a[o + 8] = r.start + t * 2; a[o + 9] = Math.min(CHUNK, r.tris - t) * 2; a[o + 10] = m.crown * 0.5 * a[o + 3] * a[o + 6];
      a[o + 12] = m.sway + (b !== this.casters && this.masked(s, i) ? MASKED : 0); a[o + 13] = m.branchSway; a[o + 14] = m.centre; a[o + 15] = i;
    }
  }

  private castList: { n: number; x: number; y: number; z: number; r: number; dist: number }[] = [];
  private castN = 0;
  private maskVersion = 0;
  /** Whether a baked sun mask stands in for this tree's caster. */
  private masked(s: Slot, i: number) {
    if (s.cls >= 2 || !kernel?.sunMasks?.live.length) return false;
    const d = this.field.d;
    return kernel.sunMaskExcludes!(d.x[i], d.y[i], d.z[i]);
  }
  private cast(r: StoreRange, s: Slot, i: number, dist: number) {
    if (this.masked(s, i)) return;
    this.emit(this.casters, r, s, i); this.stats.casters++;
    const d = this.field.d, sc = d.scale[i] * this.fitS[d.sp[i] * 2];
    const e = (this.castList[this.castN++] ??= { n: 0, x: 0, y: 0, z: 0, r: 0, dist: 0 });
    e.n = this.casters.n; e.x = d.x[i]; e.y = d.y[i] + s.m.centre * sc; e.z = d.z[i]; e.r = s.m.radius * sc * 1.3 + 2; e.dist = dist;
  }
  /** Casters are emitted roughly nearest first, so a near cascade needs only a prefix of them. */
  private castersFor(cam: OrthographicCamera) {
    if (!cam.isOrthographicCamera || this.forceLod >= 0) return this.casters.n;
    const e = cam.matrixWorldInverse.elements, half = cam.right;
    for (let k = this.castN - 1; k >= 0; k--) {
      const c = this.castList[k], lim = half + c.r;
      if (Math.abs(e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12]) < lim && Math.abs(e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13]) < lim) return c.n;
    }
    return 0;
  }

  private hasHero = false;
  private uplit: UplightPicker | null = null;
  /** Hand-placed trees vary less than generated ones. */
  private toneOf(s: Slot, i: number) {
    const d = this.field.d;
    return treeTone(d.x[i], d.z[i], s.hero && !s.hero.vary && !this.fits.has(i) ? 0.5 : 1);
  }
  /** Highest LOD state this model can draw. */
  private topState(s: Slot) { return s.hero && s.hero.tris.length > 3 ? LOD3 : REST; }
  private track(s: Slot, i: number, lod: number, snap: boolean) {
    const F = this.fades;
    if (F.untoned(i)) F.tone(i, s.cls >= 2 ? LOW_TONE : this.toneOf(s, i), this.field.d.indoor[i]);
    return F.set(i, lod, s.m.bias, snap, this.topState(s));
  }
  private heroStats: VegStats['hero'] | null = null;
  private standIn: (number[] | null)[][] | null = null;
  private mapped: (number[] | null)[] | null = null;
  private fits = new Map<number, [number, number]>();

  /** Soft occlusion on the ground beneath a plant. */
  private contact(s: Slot, i: number, dist: number) {
    const c = s.contact;
    if (!c || dist > contactRange.value + MOVE) return;
    const d = this.field.d, sp = d.sp[i] * 2, fit = this.fits.size ? this.fits.get(i) : undefined;
    const sc = fit ? fit[0] : d.scale[i] * this.fitS[sp], w = sc * (fit ? fit[1] : d.spread[i] * this.fitS[sp + 1]);
    const co = d.cos[i], si = d.sin[i], x = c.cx * w, z = c.cz * w;
    const b = this.contacts;
    b.reserve();
    const o = b.n++ * 12, a = b.data;
    a[o] = d.x[i] + x * co + z * si; a[o + 1] = d.y[i]; a[o + 2] = d.z[i] - x * si + z * co; a[o + 3] = c.k;
    a[o + 4] = co; a[o + 5] = si; a[o + 6] = c.hx * w; a[o + 7] = c.hz * w; a[o + 8] = c.box;
  }

  private draw(s: Slot, l: number, i: number, dist: number) {
    if (s.hero && this.heroStats) {
      this.heroStats.perLod[l]++; this.heroStats.triangles += s.hero.tris[l];
      if (l === 0) this.heroStats.lod0 += s.hero.tris[0];
    }
    const nl = l === 0 && this.nearOn ? s.near : null;
    if (nl) {
      const far = this.near!.isFar(i);
      const b = far ? nl.farWood : nl.wood;
      if (!b.n) this.nativeDraws++;
      b.reserve();
      const o = this.write(b, i), a = b.data, m = s.m;
      a[o + 8] = m.sway + (this.masked(s, i) ? MASKED : 0); a[o + 9] = m.branchSway; a[o + 10] = m.centre; a[o + 11] = i;
      this.near!.add(nl.crown, i, a, o, far);
      this.stats.perLod[0]++;
      return;
    }
    const native = l === 0 ? s.lod0 : l === 1 && s.hero ? s.hero.near : null;
    if (native && s.hero && !native.n) {
      this.nativeDraws++;
      // Nearest first, so hidden foliage is rejected early.
      native.mesh.renderOrder = MESH_ORDER + 0.5 + Math.min(dist, 400) / 1000;
    }
    if (native) {
      native.reserve();
      const o = this.write(native, i), a = native.data, m = s.m;
      a[o + 8] = m.sway + (this.masked(s, i) ? MASKED : 0); a[o + 9] = m.branchSway; a[o + 10] = m.centre; a[o + 11] = i;
    } else this.emit((l >= 2 || s.hero) && dist > this.shadowDist * 1.1 + MOVE ? this.outer : this.mid, s.mid[l]!, s, i);
    this.stats.perLod[Math.min(l, 2)]++;
  }

  /** Geometric leaf clusters on the grown trees that fill most of the frame. */
  near: NearLeaf | null = null;
  private nearOn = false;
  private lent = false;
  private nearOnly: NearOnly | null = null;
  /** Keep near foliage to one set of site models, or give it back to every grown tree. */
  limitNear(o: NearOnly | null) {
    if (o === this.nearOnly) return;
    this.nearOnly = o;
    if (!this.near) return;
    this.dressNear();
    this.slots.forEach((_, i) => this.growNear(i));
    this.snap();
  }
  private dressNear() {
    const n = this.near!, own = this.nearOnly?.look;
    for (const k of Object.keys(n.look) as (keyof NearLeaf['look'])[]) n.look[k].fromArray(own?.[k] ?? n.cfg[k]);
  }
  private nearTakes(m: PreparedModel) {
    const o = this.nearOnly;
    return !o || (!!m.site && m.variant >= o.base && m.variant < o.base + o.count);
  }
  async addNearLeaf(r: WebGLRenderer, look: NearLook, aniso: number) {
    if (!this.atlases.vegBigAlb || !this.slots.some((s) => s.m.sprays)) return;
    const got = await NearLeaf.load(r, aniso);
    if (!got) return;
    if (this.disposed) { got.tex.forEach((t) => t.dispose()); return; }
    this.near = new NearLeaf(look, got.tex, this.atlases, this.volume?.uniforms, this.root, this.q.level >= 2);
    this.stats.texMB += got.mb;
    this.dressNear();
    this.slots.forEach((_, i) => this.growNear(i));
    this.snap();
  }
  private growNear(i: number) {
    const s = this.slots[i], h = s.hero, g = s.m.lods[0];
    if (!this.near || !h || h.have || !g.count || s.near || !this.nearTakes(s.m)) return;
    let crown: Crown | null = null;
    if (s.m.sprays) {
      crown = NearLeaf.crown(g, i + 1);
    } else {
      const like = NearLeaf.gathers(s.m.species);
      const donor = like ? this.slots.find((o) => o.near && o.m.sprays && o.m.species === like) ?? this.slots.find((o) => o.near && o.m.sprays) : undefined;
      if (donor) crown = NearLeaf.gather(g, i + 1, s.m.species, donor.near!.crown.layer);
    }
    if (!crown) return;
    const cut = (src: BufferGeometry, n: number) => {
      const geo = new BufferGeometry();
      for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]);
      // Bark under the crown sits a little darker than the stock tint.
      const t = src.getAttribute('vegTint'), tint = (t.array as Uint8Array).slice(), k = this.near!.cfg.bark;
      for (let j = 0; j < tint.length; j += 4) { tint[j] *= k; tint[j + 1] *= k; tint[j + 2] *= k * 1.04; }
      geo.setAttribute('vegTint', new BufferAttribute(tint, 4, true));
      const w = this.near!.wood(crown, src.getAttribute('position').array as Float32Array, src.index!.array as Uint16Array | Uint32Array, n);
      geo.setAttribute('position', new BufferAttribute(w.position, 3));
      // The tree is drawn in its finest state, so wood taken from a coarser level must carry the finest level's code to show.
      const code = src.getAttribute('vegPart').array as Uint8Array;
      if (w.index.length && code[w.index[0] * 4 + 3] % 4) {
        const own = code.slice();
        for (let j = 3; j < own.length; j += 4) own[j] -= own[j] % 4;
        geo.setAttribute('vegPart', new BufferAttribute(own, 4));
      }
      geo.setIndex(new BufferAttribute(w.index, 1));
      const b = new Batch(geo, this.mats.material, 12, 8);
      b.mesh.receiveShadow = true; b.mesh.renderOrder = MESH_ORDER + 0.4; b.mesh.name = 'vegetation-hero'; b.mesh.userData.noReflection = true;
      this.add(b);
      return b;
    };
    const wood = cut(s.lod0.geo, crown.wood), f = h.near.geo, part = f.getAttribute('vegPart');
    const n1 = part && f.index ? NearLeaf.woodRange(part.array, part.count, f.index.array) : -1;
    s.near = { crown, wood, farWood: n1 > 0 ? cut(f, n1) : wood };
    // Crowns gathered from small sprays borrow a grown crown's look, so any that arrived first are built now.
    if (s.m.sprays && !this.lent) { this.lent = true; this.slots.forEach((o, j) => { if (!o.m.sprays) this.growNear(j); }); }
  }
  /** The grown trees that cover most of the frame take leaf clusters, inside a budget of their own. */
  private nearView = new Matrix4();
  private nearProj: number[] = [];
  private pickNear(L: Int8Array | number[]) {
    const nl = this.near!, d = this.field.d, k = TIER_SCALE[this.q.level];
    // Crowns just past the frame count too, so the choice lasts until the next selection.
    nl.survey(this.omni ? null : this.nearView.elements, this.nearProj, this.pos, TURN * 1.5);
    for (let n = 0; n < this.hk.length; n++) {
      const c = this.hc[n], i = this.cIdx[this.hk[n]], s = this.slots[d.slot[i]], t = s.near;
      if (!t || !this.nearTakes(s.m)) continue;
      if (L[n] === 0) L[n] = 1;
      if (t.crown.gathered && (this.stock || !nl.cfg.gather || reserved(d.x[i], d.z[i]) || inStretch(d.x[i], d.z[i]) || this.masked(s, i))) continue;
      const fit = this.fits.size ? this.fits.get(i) : undefined, sp = d.sp[i] * 2;
      nl.offer(t.crown, i, d.x[i], d.y[i], d.z[i], fit ? fit[0] : d.scale[i] * this.fitS[sp], fit ? fit[1] : d.spread[i] * this.fitS[sp + 1], c.dist, k, t.wood.geo.index!.count / 3, t.farWood.geo.index!.count / 3);
    }
    nl.pick(k);
    for (let n = 0; n < this.hk.length; n++) if (nl.has(this.cIdx[this.hk[n]])) L[n] = 0;
  }

  private syncBlocks() {
    const F = this.field, d = F.d;
    const full = this.layout !== F.layout || !F.changed;
    let todo: Iterable<Block>;
    // A freed slot may already hold another plant, which must not inherit its fade or tone.
    for (const i of F.released) this.fades.forget(i);
    F.released.clear();
    if (full) {
      this.fits.clear();
      for (const k of this.blocks.values()) this.dropBlock(k);
      this.blocks.clear();
      for (const c of F.cells) this.blockOf(c, true);
      let total = 0;
      for (let i = 0; i < d.n; i++) if (d.on[i] && this.slotOf(i) >= 0) total++;
      this.stats.instances = total;
      this.layout = F.layout;
      this.fades.reset(); this.fades.clearTones();
      todo = this.blocks.values();
    } else todo = new Set([...F.changed!].map((c) => this.blockOf(c, false)));
    this.fades.ensure(d.cap);
    F.changed = new Set();
    this.version = F.version;
    this.dirty = true;
    if (this.impMat) for (const k of todo) this.fillBlock(k);
  }
  private blockOf(c: Cell, fresh: boolean) {
    const key = blockKey(c);
    let k = this.blocks.get(key);
    if (!k) this.blocks.set(key, (k = { key, cells: [], b: null, sphere: new Sphere() }));
    if (fresh || !k.cells.includes(c)) k.cells.push(c);
    return k;
  }
  private dropBlock(k: Block) { if (k.b) { k.b.mesh.removeFromParent(); k.b.geo.dispose(); k.b = null; } }
  private fillBlock(k: Block) {
    const d = this.field.d;
    if (!k.b) {
      k.b = new Batch(this.quad, this.impMat!, 16, 256);
      k.b.mesh.name = 'vegetation-impostors'; k.b.mesh.renderOrder = 3;
      this.root.add(k.b.mesh);
    }
    const b = k.b;
    b.n = 0;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (const c of k.cells) {
      if (c.tall <= 0) continue;
      const n = c.end - c.start, m = n + (c.extra ? c.extra.length : 0);
      for (let j = 0; j < m; j++) {
        const i = j < n ? c.start + j : c.extra![j - n];
        if (!d.on[i]) continue;
        const si = this.slotOf(i);
        if (si < 0) continue;
        const s = this.slots[si], f = s.frame;
        if (!f) continue;
        b.reserve();
        const o = this.write(b, i), a = b.data, mm = s.m;
        // Impostors carry the variation flag in the sign of the sway.
        const sw = a[o + 7] % 2, vary = sw >= 1;
        a[o + 7] = (vary ? sw - 1 : sw) + s.imp;
        this.fades.tone(i, this.toneOf(s, i), d.indoor[i]);
        a[o + 8] = f.c[0]; a[o + 9] = f.c[1]; a[o + 10] = f.c[2]; a[o + 11] = s.hero ? -(f.hw + 1000 * (mm.look ?? 0)) : f.hw;
        a[o + 12] = f.hh; a[o + 13] = i; a[o + 14] = mm.centre; a[o + 15] = vary ? -Math.max(mm.sway, 1e-3) : mm.sway;
        const x = d.x[i], y = d.y[i], z = d.z[i];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
    b.commit();
    if (b.n) { k.sphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); k.sphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 40; }
  }

  private beforeRender(cam: Camera, r: WebGLRenderer, scene: Scene) {
    if (this.disposed || !this.root.parent) return;
    for (let o: { visible: boolean; parent: any } | null = this.root; o; o = o.parent) if (!o.visible) return;
    const main = this.camera ?? cam;
    // Probes and reflections reuse the main selection.
    if (this.near && main === cam && this.near.follow(scene)) this.dirty = true;
    if (main === cam || !this.selected) this.select(main);
    if (this.volume && main === cam) {
      const lead = this.omni ? 0 : 30, h = Math.hypot(this.dir.x, this.dir.z) || 1;
      this.volume.update(r, this.pos.x + (this.dir.x / h) * lead, this.groundY, this.pos.z + (this.dir.z / h) * lead, 4);
    }
    if (!this.warmed && main === cam) this.warm(r, cam, scene);
    lodRanges.set(this.table);
    cfg.y = this.forceLod >= 0 ? 1 : 0;
    cfg.z = this.shadowDist;
    cfg.x = this.fades.clock; cfg.w = this.reach;
    rtUniforms.vegState.value = this.fades.texture;
  }

  select(cam: Camera) {
    const t0 = performance.now();
    cam.updateMatrixWorld();
    if (this.onFrame) this.onFrame(cam);
    const e = cam.matrixWorld.elements;
    this.pos.set(e[12], e[13], e[14]);
    this.dir.set(-e[8], -e[9], -e[10]);
    const fov = cam.projectionMatrix.elements[5];
    if (this.layout !== this.field.layout || this.version !== this.field.version) this.syncBlocks();
    const moved = this.pos.distanceTo(this.last);
    const mv = kernel?.sunMasks?.version ?? 0;
    if (mv !== this.maskVersion) { this.maskVersion = mv; this.dirty = true; }
    if (this.near && this.near.active !== this.nearOn && !this.probing && this.q.level >= 1) this.dirty = true;
    if (moved > 50 || (this.frozen && moved > 0.01)) this.snapNext = this.dirty = true;
    const F = this.fades;
    if (F.busyUntil >= 0 && F.clock > F.busyUntil) { F.busyUntil = -1; this.dirty = true; }
    if (this.sc.some((v, i) => Math.abs(this.target[i] - v) > 0.005) && ++this.since >= 4) {
      this.since = 0;
      for (let i = 0; i < 4; i++) this.sc[i] += Math.max(-0.04, Math.min(0.02, this.target[i] - this.sc[i]));
      this.dirty = true;
    }
    if (this.easing && ++this.since >= 8) { this.since = 0; this.dirty = true; }
    if (this.dirty || moved > MOVE * 0.8 || this.dir.dot(this.lastDir) < 1 - TURN * TURN * 0.4 || Math.abs(fov - this.lastFov) > this.lastFov * 0.06) {
      this.gather(cam);
      this.order();
      this.fit();
      this.fill();
      this.dirty = false; this.selected = true;
      this.last.copy(this.pos); this.lastDir.copy(this.dir); this.lastFov = fov;
      this.stats.selectMs = performance.now() - t0;
    }
    this.stats.cpuMs = performance.now() - t0;
  }

  private inView(x: number, y: number, z: number, r: number) {
    if (this.omni) return true;
    const P = this.planes;
    for (let k = 0; k < 20; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -r) return false;
    return true;
  }

  private base = new Float32Array(32);
  private shadowReach = 0;
  /** How far the camera counts as elevated, 0..1. */
  private raised = 0;
  private probing = false;

  private gather(cam: Camera) {
    this.mvp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.near) { this.nearView.copy(cam.matrixWorldInverse); this.nearProj = cam.projectionMatrix.elements; }
    this.frustum.setFromProjectionMatrix(this.mvp, cam.coordinateSystem, (cam as any).reversedDepth);
    const pl = this.frustum.planes;
    for (let k = 0; k < 5; k++) { const p = pl[k === 4 ? 5 : k]; this.planes[k * 4] = p.normal.x; this.planes[k * 4 + 1] = p.normal.y; this.planes[k * 4 + 2] = p.normal.z; this.planes[k * 4 + 3] = p.constant; }
    const B = this.ranges(FULL, this.base), forced = this.forceLod;
    this.shadowReach = !this.q.shadows || forced === 3 ? 0 : forced >= 0 ? 1000 : this.lim.shadowDist || 60;
    this.raised = 0;
    if (this.shadowReach && forced < 0 && this.lim.shadowDist && this.lim.shadowTris && !this.probing) {
      const up = this.pos.y - this.field.groundAt(this.pos.x, this.pos.z);
      if (up > 10) { this.raised = elevation(up); this.shadowReach = raisedShadowReach(this.shadowReach, up, this.q.level); }
    }
    const shR = this.shadowReach ? this.shadowReach + MOVE : -1;
    let range = this.raised > 0 ? this.lim.shadowDist + MOVE : shR;
    for (let c = 0; c < NC; c++) range = Math.max(range, B[c * 4 + 2] * 1.1 + 0.5 + MOVE);
    if (this.hasHero) range = Math.max(range, workRanges('tree', 4, this.q.level)[3] * 1.05 + 20);
    this.reach = range + 60;
    range = Math.max(range, shR);
    if (forced >= 0) range = 3000;
    const { x: cx, y: cy, z: cz } = this.pos, d = this.field.d;
    this.cN = 0;
    let low = Infinity;
    const [lx, ly, lz] = vegEnv.lightDir, inv = 1 / Math.max(ly, 0.2), horiz = Math.hypot(lx, lz);
    this.field.forCells(cx - range, cz - range, cx + range, cz + range, (c) => {
      const n = c.end - c.start, m = n + (c.extra ? c.extra.length : 0);
      if (!m) return;
      const mx = (c.i + 0.5) * CELL, mz = (c.j + 0.5) * CELL, my = (c.y0 + c.y1) / 2;
      const cr = CELL * 0.72 + (c.y1 - c.y0) / 2 + c.pad + 4;
      const near = Math.sqrt((mx - cx) ** 2 + (my - cy) ** 2 + (mz - cz) ** 2) - cr;
      if (near > range) return;
      const cvis = this.inView(mx, my, mz, cr + MOVE + (near + 2 * cr) * TURN);
      if (!cvis && near > shR) return;
      if (this.cN + m > this.cIdx.length) {
        const cap = (this.cN + m) * 2, I = new Int32Array(cap), D = new Float32Array(cap), V = new Uint8Array(cap);
        I.set(this.cIdx); D.set(this.cDist); V.set(this.cVis);
        this.cIdx = I; this.cDist = D; this.cVis = V;
      }
      for (let j = 0; j < m; j++) {
        const i = j < n ? c.start + j : c.extra![j - n];
        if (!d.on[i]) continue;
        const si = this.slotOf(i);
        if (si < 0) continue;
        const s = this.slots[si], sp = d.sp[i] * 2, sc = d.scale[i] * this.fitS[sp];
        const x = d.x[i], y = d.y[i] + s.m.centre * sc, z = d.z[i];
        const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2);
        let cast = !!s.caster && dist < (this.raised > 0 && s.hero && s.cls >= 2 ? this.shadowReach * 0.3 : shR);
        const lim = s.hero ? s.hero.ranges[s.hero.ranges.length - 1] * this.rangeScale * 1.05 + s.hero.reach * sc : B[s.cls * 4 + 2] * 1.1 + 0.5;
        let vis = cvis && (forced >= 0 || dist < lim + MOVE);
        const r0 = s.m.radius * sc * Math.max(1, d.spread[i] * this.fitS[sp + 1]), r = r0 + 0.5 + MOVE + dist * TURN;
        if (vis) vis = this.inView(x, y, z, r);
        if (cast && !vis && forced < 0) {
          // Off-screen casters matter only if their shadow can fall into view.
          const len = Math.min(60, s.m.height * sc * inv);
          cast = this.inView(x - lx * len * 0.5, y, z - lz * len * 0.5, r + len * 0.5 * horiz);
        }
        if (!vis && !cast) continue;
        if (vis && dist < 80 && d.y[i] < low) low = d.y[i];
        this.cIdx[this.cN] = i; this.cDist[this.cN] = dist; this.cVis[this.cN++] = !vis ? 0 : this.inView(x, y, z, r0) ? 2 : 1;
      }
    });
    this.groundY = low < Infinity ? low : cy - 2;
  }

  private trees = 0;
  private draws = 0;
  private mark = new Int32Array(0);
  private stamp = 0;
  private probe = new Float32Array(32);
  private try4 = [1, 1, 1, 1];

  /** Triangles group g (0 trees, 2 understory) would submit with ranges T. */
  private cost(T: Float32Array, g: number) {
    const d = this.field.d;
    if (this.mark.length < this.slots.length) this.mark = new Int32Array(this.slots.length);
    const stamp = ++this.stamp;
    let tris = 0, trees = 0, draws = 0;
    for (let k = 0; k < this.cN; k++) {
      if (!this.cVis[k]) continue;
      const si = d.slot[this.cIdx[k]], s = this.slots[si];
      if (s.hero || (s.cls < 2) !== (g === 0)) continue;
      const t = s.cls * 4, dist = this.cDist[k];
      if (dist < T[t]) {
        tris += s.m.lods[0].tris;
        if (this.cVis[k] === 2) trees++;
        if (this.mark[si] !== stamp) { this.mark[si] = stamp; draws++; }
      } else if (dist < T[t + 1]) tris += s.m.lods[1].tris + CHUNK / 2;
      else if (dist < T[t + 2]) tris += s.m.lods[2].tris + CHUNK / 2;
    }
    this.trees = trees; this.draws = draws;
    return tris;
  }

  private search(g: number, axis: number, lo: number, ok: (tris: number) => boolean) {
    const k = this.try4;
    const test = (v: number) => { k[g + axis] = v; return ok(this.cost(this.ranges(k, this.probe), g)); };
    if (test(1)) return 1;
    let hi = 1;
    for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if (test(mid)) lo = mid; else hi = mid; }
    k[g + axis] = lo;
    return lo;
  }

  /** Fit one group into its share. The outer range gives way only when it alone would eat most of it. */
  private fitGroup(g: number, budget: number, draws: number, cap: number) {
    const k = this.try4;
    k[g] = k[g + 1] = 1;
    if (this.cost(this.ranges(k, this.probe), g) >= budget) {
      k[g] = 0.6;
      this.search(g, 1, g ? MIN_SCALE : MIN_OUTER, (t) => t < budget * 0.8);
    }
    this.search(g, 0, MIN_SCALE, (t) => t <= budget && this.trees <= cap && this.draws <= draws);
    return this.cost(this.ranges(k, this.probe), g);
  }

  /** Choose LOD scales that keep the view inside its triangle and draw budgets. Trees and understory are fitted apart. */
  private fit() {
    this.cullBlocks(this.base[3] * 1.1 + 10);
    if (this.forceLod >= 0) return;
    let budget = this.budget * 0.94; // headroom for impostors and fades
    let draws = Math.max(8, this.lim.draws - 2 - this.impDraws);
    const k = this.try4;
    k.fill(1);
    const full = this.ranges(k, this.probe);
    const wantT = this.cost(full, 0), drawsT = this.draws, wantU = this.cost(full, 2);
    if (this.hasHero) {
      // One pool: older plants take their share and rebuilt ones get the rest.
      const pool = this.budget - this.stats.impostors * 2 - this.budget * 0.04;
      const heroWant = this.gatherHero(this.snapNext || this.frozen);
      budget = shareBudget(pool, wantT + wantU, heroWant, Math.max(50e3, this.lim.tris - this.reserved) * 0.94);
      this.oldShare = budget;
      const B = WORK_BUDGET[this.q.level];
      // Older plants' near levels count against the same LOD0 pool, at roughly half their share.
      this.heroPool = { ...B, total: Math.max(0, pool - budget), lod0: Math.max(0, Math.min(B.lod0 - budget * 0.5, pool - budget)) };
      if (heroWant > 0) draws = Math.max(4, Math.min(drawsT + this.draws, Math.floor(draws * 0.35)));
    }
    const shareU = Math.min(wantU, Math.max(budget * UNDER_SHARE, Math.min(budget * UNDER_MAX, budget - wantT)));
    const usedU = this.fitGroup(2, shareU, Math.floor(draws * 0.4), Infinity);
    const left = draws - this.draws;
    this.fitGroup(0, budget - usedU, left, this.lim.lod0Trees);
    // Make room for the guaranteed nearest trees.
    const N = this.ranges(k, this.probe);
    let extra = 0, seen = 0;
    for (let q = 0; q < this.cN && seen < NEAREST[this.q.level]; q++) {
      const c = this.cOrd[q], s = this.slots[this.field.d.slot[this.cIdx[c]]];
      if (this.cVis[c] !== 2 || s.cls >= 2 || s.hero) continue;
      const t = s.cls * 4, dist = this.cDist[c];
      if (dist > this.base[t]) break;
      seen++;
      if (dist >= N[t]) extra += s.m.lods[0].tris - s.m.lods[1].tris;
    }
    if (extra > 0) this.fitGroup(0, Math.max(0, budget - usedU - extra), left, this.lim.lod0Trees);
    for (let i = 0; i < 4; i++) {
      const cur = this.target[i], next = k[i];
      this.target[i] = this.snapNext || next < cur || next > cur * 1.08 || next === 1 ? next : cur;
      if (this.snapNext) this.sc[i] = next;
    }
    if (this.snapNext) return;
    // Hard ceiling: never run far over budget while easing.
    const T = this.ranges(this.sc, this.probe);
    if (this.cost(T, 0) + this.cost(T, 2) > (this.hasHero ? this.oldShare : this.budget) * 1.15) for (let i = 0; i < 4; i++) this.sc[i] = Math.min(this.sc[i], k[i] * 1.1);
  }

  private cOrd = new Int32Array(4096);
  private buckets = new Int32Array(257);
  private bucket = (k: number) => { const d = this.cDist[k]; return !this.hasHero ? Math.min(255, (d * 1.5) | 0) : d < 128 ? (d * 1.5) | 0 : Math.min(255, 192 + ((d - 128) * 0.4) | 0); };
  /** Front to back, so nearer foliage rejects hidden fragments behind it. */
  private order() {
    if (this.cOrd.length < this.cN) this.cOrd = new Int32Array(this.cIdx.length);
    const B = this.buckets;
    B.fill(0);
    for (let k = 0; k < this.cN; k++) B[this.bucket(k) + 1]++;
    for (let b = 0; b < 256; b++) B[b + 1] += B[b];
    for (let k = 0; k < this.cN; k++) this.cOrd[B[this.bucket(k)]++] = k;
  }

  private impDraws = 0;
  private cullBlocks(far: number) {
    const forced = this.forceLod, st = this.stats;
    this.impDraws = 0; st.impostors = 0;
    for (const k of this.blocks.values()) {
      if (!k.b || !k.b.n) continue;
      const c = k.sphere.center, bd = c.distanceTo(this.pos);
      k.b.mesh.visible = (forced < 0 || forced === 3) && bd - k.sphere.radius < far && this.inView(c.x, c.y, c.z, k.sphere.radius + 20 + bd * TURN * 2);
      if (k.b.mesh.visible) { k.b.mesh.renderOrder = 3 + bd / 1e4; this.impDraws++; st.impostors += k.b.n; }
    }
  }

  private fill() {
    for (const b of this.batches) b.n = 0;
    this.near?.begin();
    this.nearOn = !!this.near?.active && this.q.level >= 1 && !this.probing;
    const forced = this.forceLod, T = this.ranges(this.sc), d = this.field.d, st = this.stats, F = this.fades;
    const snap = this.snapNext || this.frozen;
    this.snapNext = false;
    this.castN = 0;
    contactRange.value = 50 * TIER_SCALE[this.q.level] * this.rangeScale;
    st.perLod[0] = st.perLod[1] = st.perLod[2] = 0; st.visible = st.casters = st.shadowTriangles = 0;
    if (this.raised > 0) this.fitRaised(snap);
    else if (this.shadowReach && forced < 0 && this.lim.shadowTris) {
      let sh = 0;
      for (let k = 0; k < this.cN; k++) { const s = this.slots[d.slot[this.cIdx[k]]]; if (s.caster && this.cDist[k] < (s.hero && s.cls >= 2 ? 0.3 : 1) * this.shadowReach) sh += s.caster.tris; }
      const cap = this.hasHero ? WORK_BUDGET[this.q.level].shadowTris * 0.75 : this.lim.shadowTris;
      const want = sh > cap ? Math.max(0.45, Math.sqrt(cap / sh)) : 1;
      this.shadowScale = Math.abs(want - this.shadowScale) > 0.1 ? want : this.shadowScale;
    }
    this.shadowDist = this.shadowReach * this.shadowScale;
    const maxDraws = Math.max(8, this.lim.draws - 2 - this.impDraws);
    let draws = 0;
    F.begin();
    let nearest = NEAREST[this.q.level];
    this.nativeDraws = 0; this.drawCap = forced >= 0 ? Infinity : maxDraws;
    if (this.hasHero) { this.fillHero(snap, forced, maxDraws); draws = this.nativeDraws; }
    for (let q = 0; q < this.cN; q++) {
      const k = this.cOrd[q], i = this.cIdx[k], dist = this.cDist[k], s = this.slots[d.slot[i]];
      if (s.hero) continue;
      if (forced !== 3 && this.shadowDist && s.caster && dist < this.shadowDist + MOVE) {
        this.cast(s.caster, s, i, dist);
      }
      if (!this.cVis[k] || forced === 3) continue;
      if (forced >= 0) { this.track(s, i, forced, true); st.visible++; this.draw(s, Math.min(forced, 2), i, dist); this.contact(s, i, dist); continue; }
      const t = s.cls * 4, cur = snap ? -1 : F.current(i, REST);
      let l = 0;
      // Hysteresis keeps plants on a boundary from flickering between LODs.
      while (l < 3 && dist > T[t + l] * (cur < 0 ? 1 : cur > l ? 1 - HYST : 1 + HYST)) l++;
      const keep = nearest > 0 && s.cls < 2 && this.cVis[k] === 2 && dist <= this.base[t] * (cur === 0 ? 1 + HYST : 1);
      if (keep) { nearest--; l = 0; } else if (l === 0 && !s.lod0.n && draws >= maxDraws) l = 1;
      if (l === REST && cur < 0) continue;
      // Untracked plants that come into view sideways appear at once; those crossing the outer edge fade in.
      const from = this.track(s, i, l, snap || (cur < 0 && dist < T[t + 2] * 0.85));
      if (l === REST && from < 0) continue;
      st.visible++;
      if (l !== REST) this.contact(s, i, dist);
      for (let n = 0; n < 2; n++) {
        const m = n ? from : l;
        if (m < 0 || m === REST) continue;
        if (m === 0 && !s.lod0.n) { draws++; this.nativeDraws++; }
        this.draw(s, m, i, dist);
      }
    }
    F.end();
    this.near?.end();
    // Submitted triangles, including chunk padding and the reselection margin.
    st.drawCalls = this.impDraws; st.shadowCalls = 0; st.triangles = st.impostors * 2;
    st.budgetScale = this.sc[0]; st.underScale = this.sc[2]; st.triBudget = this.budget;
    for (const b of this.batches) {
      b.commit();
      if (!b.n) continue;
      if (b === this.casters) { st.shadowCalls++; st.shadowTriangles = b.n * CHUNK; }
      else { st.drawCalls++; st.triangles += b.n * (b.geo.index!.count / 3); }
    }
    if (this.near) { st.drawCalls += this.near.stats.draws; st.triangles += this.near.stats.tris; }
  }

  /**
   * From above, casters lie in the far cascades, which redraw only every few frames, so they get a
   * larger allowance. The reach ends where that allowance runs out.
   */
  private castBins = new Float32Array(128);
  private fitRaised(snap: boolean) {
    const d = this.field.d, bins = this.castBins, step = this.shadowReach / bins.length;
    // Adaptive shedding gives back the extra allowance first.
    const shed = Math.min(1, Math.max(0, (this.rangeScale - 0.4) / 0.6));
    const cap = (this.hasHero ? WORK_BUDGET[this.q.level].shadowTris * 0.75 : this.lim.shadowTris) * raisedShadowBudget(this.raised * shed, this.q.level);
    bins.fill(0);
    for (let k = 0; k < this.cN; k++) {
      const dist = this.cDist[k];
      if (dist >= this.shadowReach) continue;
      const s = this.slots[d.slot[this.cIdx[k]]];
      if (!s.caster || (s.hero && s.cls >= 2 && dist >= this.shadowReach * 0.3)) continue;
      bins[Math.min(bins.length - 1, (dist / step) | 0)] += s.caster.tris;
    }
    let used = 0, end = this.shadowReach;
    for (let b = 0; b < bins.length; b++) {
      used += bins[b];
      if (used > cap) { end = Math.max(b * step, this.lim.shadowDist * 0.45); break; }
    }
    const want = end / this.shadowReach;
    if (snap || Math.abs(want - this.shadowScale) > 0.1) this.shadowScale = want;
  }

  private hc: HeroCandidate[] = [];
  private hpool: HeroCandidate[] = [];
  private hk: number[] = [];
  private hl: number[] = [];
  private hfit: HeroFit = [1, 1, 1, 1];
  private hnext: HeroFit = [1, 1, 1, 1];
  private heroPool: HeroBudget = WORK_BUDGET[1];
  private oldShare = 0;
  private easing = false;
  private nativeDraws = 0;
  private drawCap = Infinity;

  /** Collect visible hero candidates nearest first and return what they would cost at full ranges. */
  private gatherHero(snap: boolean) {
    const d = this.field.d, F = this.fades, C = this.hc, K = this.hk, B = WORK_BUDGET[this.q.level];
    C.length = K.length = 0;
    let want = 0;
    for (let q = 0; q < this.cN; q++) {
      const k = this.cOrd[q], i = this.cIdx[k], s = this.slots[d.slot[i]], h = s.hero;
      if (!h || !this.cVis[k]) continue;
      const cur = snap ? -1 : F.current(i, this.topState(s)), n = h.tris.length;
      const c = (this.hpool[C.length] ??= { dist: 0, tris: h.tris, ranges: h.ranges, tall: false, cur: -1 });
      // Stretching the distance pulls every range in together under adaptive quality.
      c.dist = Math.max(0, this.cDist[k] - h.reach * d.scale[i]) / Math.max(this.rangeScale, 0.1);
      c.tris = h.tris; c.ranges = h.ranges; c.tall = s.cls < 2 && this.cVis[k] === 2; c.low = s.cls >= 2; c.key = d.slot[i];
      c.cur = cur < 0 ? -1 : cur === REST ? n : levelOf(cur);
      let l = B.lod0 > 0 ? 0 : 1;
      while (l < n && c.dist > h.ranges[l]) l++;
      if (l < n) want += h.tris[l];
      C.push(c); K.push(k);
    }
    return want;
  }

  /** Hero plants follow their own distances inside what is left of the shared pool, nearest first. */
  private fillHero(snap: boolean, forced: number, maxDraws: number) {
    const d = this.field.d, st = this.stats, B = WORK_BUDGET[this.q.level], hs = this.heroStats!;
    hs.perLod.fill(0); hs.triangles = hs.lod0 = 0;
    let fine = B.fineCasters, cast = 0;
    if (forced !== 3 && this.shadowDist) for (let q = 0; q < this.cN; q++) {
      const k = this.cOrd[q], i = this.cIdx[k], dist = this.cDist[k], s = this.slots[d.slot[i]], h = s.hero;
      if (dist >= this.shadowDist + MOVE) break;
      if (!h || !s.caster || this.masked(s, i)) continue;
      // Understory casts only near the camera.
      if (s.cls >= 2) { if (dist < this.shadowDist * 0.3) { cast += s.caster.tris; this.cast(s.caster, s, i, dist); } continue; }
      let r = s.caster;
      // The nearest crowns cast from a finer level so their shadows stay attached.
      if (fine > 0 && this.cVis[k] && dist - h.reach * d.scale[i] < h.ranges[0] && cast + s.mid[2]!.tris < B.shadowTris * 0.4) { r = s.mid[2]!; fine--; }
      cast += r.tris; this.cast(r, s, i, dist);
    }
    if (forced >= 0) {
      if (forced !== 3) for (let q = 0; q < this.cN; q++) {
        const k = this.cOrd[q], i = this.cIdx[k], s = this.slots[d.slot[i]];
        if (!s.hero || !this.cVis[k]) continue;
        this.track(s, i, forced, true); st.visible++; this.draw(s, Math.max(s.hero.have, Math.min(levelOf(forced), s.hero.tris.length - 1)), i, this.cDist[k]); this.contact(s, i, this.cDist[k]);
      }
      return;
    }
    const C = this.hc, K = this.hk, P = this.heroPool;
    P.draws = Math.max(6, Math.floor(maxDraws * 0.6));
    hs.budget = P.total;
    const next = fitHero(C, P, this.hnext);
    this.easing = false;
    for (let a = 0; a < 4; a++) {
      const cur = this.hfit[a], v = next[a];
      this.hfit[a] = snap || v < cur * 0.85 ? v : v < cur || v > cur * 1.08 || v === 1 ? cur + Math.max(-0.15, Math.min(0.08, v - cur)) : cur;
      hs.fit[a] = this.hfit[a];
      if (this.hfit[a] !== v && (v < this.hfit[a] || v > this.hfit[a] * 1.08 || v === 1)) this.easing = true;
    }
    const L = pickHeroLods(C, P, this.hl, this.hfit);
    if (this.nearOn) this.pickNear(L);
    // The next loaded level stands in for detail still on its way.
    for (let n = 0; n < K.length; n++) { const have = this.slots[d.slot[this.cIdx[K[n]]]].hero!.have; if (L[n] < have) L[n] = have; }
    // Full-detail batches claim their draws before the second level does.
    for (let pass = 0; pass < 2; pass++) for (let n = 0; n < K.length; n++) {
      if ((L[n] === 0) !== (pass === 0)) continue;
      const k = K[n], i = this.cIdx[k], dist = this.cDist[k], s = this.slots[d.slot[i]], c = C[n];
      // Past the draw limit the second level gives way to the shared batch's next one.
      if (L[n] === 1 && !s.hero!.near.n && this.nativeDraws >= this.drawCap) L[n] = 2;
      const l = L[n] >= c.tris.length ? REST : stateOf(L[n]);
      if (l === REST && c.cur < 0) continue;
      const from = this.track(s, i, l, snap || (c.cur < 0 && c.dist < c.ranges[c.ranges.length - 1] * 0.85));
      if (l === REST && from < 0) continue;
      st.visible++;
      if (l !== REST) this.contact(s, i, dist);
      if (l !== REST) this.draw(s, levelOf(l), i, dist);
      if (from >= 0 && from !== REST) this.draw(s, levelOf(from), i, dist);
    }
  }

  dispose() {
    this.unhook();
    this.near?.dispose();
    this.volume?.dispose();
    this.fades.dispose();
    this.root.removeFromParent();
    for (const b of this.batches) b.geo.dispose();
    for (const k of this.blocks.values()) this.dropBlock(k);
    for (const t of [...this.impTex, this.lib.albedo, this.lib.surface, this.lib.bark.albedo, this.lib.bark.surface, this.lib.big?.albedo, this.lib.big?.surface, this.store.texture]) t?.dispose();
    for (const m of [this.mats.material, this.mats.pulled, this.mats.depth, this.impMat, this.contacts.mesh.material as Material]) m?.dispose();
  }
}
