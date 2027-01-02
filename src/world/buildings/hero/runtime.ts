// Streams baked hero buildings and swaps them in for their procedural counterparts.
import * as THREE from 'three';
import { heroCut } from '../../roads/iterate/cross-fit/plan';
import { assetIO } from '../../../core/assets-io';
import { addLights, bakedLighting } from '../../../render/lighting/shared/hooks';
import type { LocalLightDesc } from '../../../render/lighting/shared/hooks';
import { extendMaterial, inject } from '../../../render/lighting/shared/shader';
import type { BuildingIndex } from '../api';
import { bbox, distToRing, pointInPoly } from '../core/geom';
import type { BuildingMaterials } from '../render/material';
import type { HeroSign } from './api';
import { fitAtlas, standIn } from '../../../perf/mem/buildings/atlasfit';
import { parkSolo, shedHero } from '../../../perf/mem/buildings/hero';
import { loadAtlas } from './atlas';
import type { AtlasTextures } from './atlas';
import { extraTable } from './finish-extra';
import { sculptSetup } from './sculpt/runtime';
import { loadBaked } from './baked/runtime';
import { tracedSetup } from './traced/runtime';
import { MAX_SLOTS, atlasUnused, mergeWeight, shrinkRelief, slotsOf, splitCell, tableData } from './batch';
import { BatchStore, tableRows } from './batchstore';
import type { Member, Pixels, Span } from './batch';
import { loadCatalogue } from './catalogue';
import { HeroSigns } from './signs';
import { dayRig } from './dayrig';
import { decodeLod, decodeShadow } from './decode';
import type { Decoded } from './decode';
import { HERO_DIR, TABLE_W } from './format';
import type { HeroEntry } from './format';
import { CLEAR_MAIN, CLEAR_OUT, FRAG_PARS, VERT_MAIN, VERT_PARS } from './glsl';
import { mirrorGeometry, mirrorProxy, unmirror } from './mirror';
import type { MirrorGeo } from './mirror';
import { attachGlaze } from './photoglaze';
import { CUT_GLAZE, CUT_GRID, HeroPrepass, PREPASS_MIN, admit, prepassable } from './prepass';
import { cutSlots, depthGeometry, solidIndices } from './prepass-cut';
import { ViewTrack, drawsAlone, heroBudget, heroReach, placeCandidate, planLods } from './plan';
import type { Candidate, HeroBudget, HeroReach, PlanState } from './plan';
import { HeroReflections } from './reflections-probe';
import { ATLAS_SRC, NO_RIG, PLAIN_SRC, buildHero, extendHero, plainFamily, plainId } from './share';
import type { Around, ProbePace } from './reflections-probe';
import { leanAtlas } from '../render/texpack';
import { decodePixels, loadHeroTextures, noiseTexture } from './textures';
import type { HeroTextures } from './textures';

export interface HeroOptions {
  renderer?: THREE.WebGLRenderer | null;
  level?: number; scale?: number; shadows?: boolean;
  /** Passes each material through the engine's render hooks. */
  extend?: (m: THREE.MeshStandardMaterial) => void;
  /** Force one LOD near the focus, for inspection and bakes. */
  fixedLod?: number;
  /** Radius in which `fixedLod` applies. */
  fixedRange?: number;
  /** The shared lighting baker is reading the scene: expose every spill fixture. */
  baking?: boolean;
  /** Lets reflection probes see content culled to the main view. */
  around?: Around;
  /** Keep the single-pass LOD allocation however many heroes are in range. */
  legacyPlan?: boolean;
  /** True while frames are captured or stepped by hand: batches and signs are then finished within the frame. */
  exact?: () => boolean;
  /** Most LOD files loading at once. */
  concurrency?: number;
  /** Called when the set of replaced procedural buildings changes. */
  onReplace: (ids: string[]) => void;
}

interface Loaded { group: THREE.Group; tris: number; bytes: number; dispose(): void; signs: HeroSign[]; /** kept for merging */ src?: Member; batch?: Batch; /** lighter geometry for reflections */ lite?: MirrorGeo | null }
interface Item {
  e: HeroEntry; lods: (Loaded | null)[]; loading: (Promise<void> | null)[]; failed: boolean[]; want: number; shown: number; active: boolean; modKey: string;
  shadow: THREE.Mesh | null; rel: (() => void) | null; lightKey: string; descs: { d: LocalLightDesc; live: boolean }[]; mirror?: THREE.Mesh | null; origin: [number, number, number];
  reach: HeroReach; d: number; retryAt?: number; atlases?: Map<number, { p: Promise<AtlasTextures | null>; n: number; t?: AtlasTextures | null }>; force?: number; hidden: string[]; part?: number[];
}
interface Job { it: Item; l: number; pri: number }
interface Layer { geo: THREE.BufferGeometry; full: Uint32Array; spans: Span[] }
interface Batch { key: string; group: THREE.Group; members: Map<Loaded, number>; on: boolean[]; layers: Layer[]; bytes: number; px: number; store: BatchStore; insert(it: Item, l: number): boolean; dispose(): void }
interface Cell { batch: Batch | null; due: number; full?: boolean; /** ms the last merge took */ cost?: number }
/** A rebuild spread over several frames. */
interface Merge { key: string; l: number; use: Item[]; lods: Loaded[]; steps: Generator<void, BatchStore>; full: boolean; cost: number }

/** LOD0 heroes lighter than this draw whole in the water reflection. */
const MIRROR_MIN = 15000;
/** Cell size for merging LOD1 and LOD2. */
const CELL = [0, 768, 1536];
/** Relief pixels kept per LOD at medium, and across all merged cells. */
const RELIEF_PX = [0, 700000, 120000], RELIEF_TOTAL = 6e6;
/** Most merge weight in one batch while many heroes are in range. */
const PART_CAP = 2.5e6;
/** Share of spare room in a batch for later arrivals, and ms of merging or new lettering per frame. */
const SPARE = 0.25, MERGE_MS = 2;
/** Fixtures of heroes beyond this stay unregistered. */
const LIGHT_REACH = 450, MAX_LIGHTS = 160;

function lightDescs(e: HeroEntry) {
  return e.lights.slice(0, 24).map((q) => {
    const r = Math.min(60, q.range), cone = q.cone === undefined ? 1.2 : q.cone > 3.2 ? (q.cone * Math.PI) / 180 : q.cone;
    const d: LocalLightDesc = { position: { x: q.pos[0], y: q.pos[1], z: q.pos[2] }, color: q.color, range: r, intensity: q.intensity * (r / 3) ** 2 * (q.live ? 0.7 : 0.4), preset: 'shop', ownerBaked: true,
      ...(q.dir ? { direction: { x: q.dir[0], y: q.dir[1], z: q.dir[2] }, cone } : {}) };
    return { d, live: !!q.live };
  });
}

const STOCK = buildHero(PLAIN_SRC), ATLASED = buildHero(ATLAS_SRC);

export class HeroRuntime {
  readonly root = new THREE.Group();
  readonly stats = { buildings: 0, shown: 0, tris: 0, pending: 0, library: '', gpuMB: 0, draws: 0, batches: 0, loading: 0, peakLoading: 0, errors: [] as string[] };
  /** Source ids whose procedural mesh must be hidden. */
  readonly replaced = new Set<string>();
  /** Source ids some hero may replace. */
  readonly candidates = new Set<string>();
  /** Resolves once `candidates` is filled. */
  readonly catalogue: Promise<HeroEntry[]>;
  readonly budget: HeroBudget;
  scale: number;
  private items: Item[] = [];
  private tex: HeroTextures | null = null;
  private noise: THREE.Texture | null = null;
  private blank: THREE.DataTexture;
  private shared: Record<string, THREE.IUniform> = {};
  private started: Promise<void> | null = null;
  private focus = new THREE.Vector3();
  private last = new THREE.Vector3(1e9, 0, 1e9);
  private disposed = false;
  private cover: unknown = null;
  private off: () => void;
  private shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  private queue: Job[] = [];
  private cells = new Map<string, Cell>();
  private cellsDirty = false;
  private merge: Merge | null = null;
  private lightsDirty = false;
  private replan = false;
  private view = new ViewTrack();
  private planState: PlanState = { crowded: false };
  private textDirty = false;
  private text: HeroSigns;
  private settling = 0;
  private near: Item[] = [];
  private idle: (() => void)[] = [];
  /** Present once a hero with `finish` loads. */
  reflections: HeroReflections | null = null;
  /** Depth prepass for nearby heroes in the main view. */
  prepass: HeroPrepass | null = null;
  private pacing: ProbePace | null = null;
  /** Set while heroes load early behind a loading screen. Settling tiles then doesn't wait for them. */
  get pace() { return this.pacing; }
  set pace(p: ProbePace | null) { this.pacing = p; if (this.reflections) this.reflections.pace = p; }

  constructor(private index: BuildingIndex, private bm: BuildingMaterials, private o: HeroOptions) {
    this.root.name = 'hero-buildings'; this.scale = o.scale ?? 1; this.budget = heroBudget(o.level ?? 1); this.budget.legacy = !!o.legacyPlan;
    this.shadowMat.shadowSide = THREE.FrontSide; this.text = new HeroSigns(bm.atlas, bm.text, this.root);
    if (o.renderer && (o.level ?? 1) >= 1 && !o.baking && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('heroprepass') === '0')) this.root.add((this.prepass = new HeroPrepass()).carrier);
    this.blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); this.blank.needsUpdate = true;
    this.catalogue = loadCatalogue().then((l) => { for (const e of l) for (const id of e.replaces) this.candidates.add(id); return l; });
    this.off = index.onDirty((tiles) => {
      let any = false;
      for (const it of this.items) if (it.e.replaces.some((id) => tiles.has(index.entries.get(id)!.src.tile))) any = this.refresh(it) || any;
      if (any) this.plan();
    });
  }

  /** Begin streaming. Safe to call repeatedly. */
  start() {
    this.started ??= this.track(this.boot()).catch((e) => this.fail('start', e));
    return this.started;
  }
  get loadingStarted() { return !!this.started; }
  private fail(what: string, e: unknown) { if (this.stats.errors.length < 50) this.stats.errors.push(`${what}: ${e}`); console.warn(`[hero] ${what}`, e); }
  private async track<T>(p: Promise<T>): Promise<T> { this.stats.pending++; try { return await p; } finally { this.stats.pending--; } }

  private async boot() {
    const buildings = await this.catalogue;
    if (!buildings.length || this.disposed) return;
    const tex = await loadHeroTextures(this.o.renderer ?? null, this.o.level ?? 1);
    if (this.disposed) { tex.dispose(); return; }
    this.tex = tex; this.noise = noiseTexture(); this.stats.library = tex.source;
    this.shared = { hAlb: { value: tex.albedo }, hNrm: { value: tex.normal }, hOrm: { value: tex.orm }, hRooms: { value: tex.rooms }, hNoise: { value: this.noise }, hEnv: this.bm.env, bSun: this.bm.sun, hMat: { value: tex.mats }, hSet: { value: tex.sets } };
    for (const e of buildings) {
      if (e.replaces.some((id) => !this.index.entries.has(id))) continue;
      const origin: [number, number, number] = [Math.round((e.min[0] + e.max[0]) / 2), 0, Math.round((e.min[2] + e.max[2]) / 2)];
      const hidden = this.hiddenOf(e);
      this.items.push({ e, lods: e.lods.map(() => null), loading: e.lods.map(() => null), failed: e.lods.map(() => false), want: -1, shown: -1, hidden, active: this.allowed(e, hidden), modKey: this.modKey(e, hidden),
        shadow: null, rel: null, lightKey: '', descs: lightDescs(e), origin, reach: heroReach(e, this.budget.tier), d: 0 });
    }
    this.stats.buildings = this.items.length;
    this.plan();
  }

  private hiddenOf(e: HeroEntry) {
    return e.replaces.filter((id) => { const en = this.index.entries.get(id); return !en || en.excluded || !!this.index.resolved(id)?.hidden || !!this.index.modFor(id)?.hide; });
  }
  /** A hero over several buildings survives while some of them remain. */
  private allowed(e: HeroEntry, hidden: string[]) { return !e.replaces.length || hidden.length < e.replaces.length; }
  private modKey(e: HeroEntry, hidden: string[]) {
    const k = e.replaces.map((id) => { const m = this.index.modFor(id); return m && (m.hideGround || m.cuts?.length) ? [!!m.hideGround, m.cuts ?? []] : 0; });
    if (heroCut.of(e.id)) k.push(1 as never);
    return JSON.stringify(hidden.length && this.allowed(e, hidden) ? [k, hidden] : k);
  }
  private refresh(it: Item) {
    const h = this.hiddenOf(it.e), a = this.allowed(it.e, h), k = this.modKey(it.e, h);
    if (a === it.active && k === it.modKey) return false;
    it.active = a;
    if (k !== it.modKey) { it.modKey = k; this.unload(it); }
    if (a) it.hidden = h;
    return true;
  }
  private drop(it: Item, i: number) {
    const l = it.lods[i]; if (!l) return;
    if (l.batch) {
      // the rest of the batch stays; the freed space serves a later arrival
      const b = l.batch, k = b.members.get(l)!; this.toggle(l, false); b.members.delete(l); l.batch = undefined; b.store.release(k);
      if (!b.members.size) this.dropBatch(b); else this.cellsDirty = true;
    }
    l.lite?.dispose(); l.dispose(); it.lods[i] = null;
    if (i === 0 && it.shadow) { it.shadow.removeFromParent(); it.shadow.geometry.dispose(); it.shadow = null; }
  }
  private unload(it: Item) {
    this.show(it, -1);
    for (let i = 0; i < it.lods.length; i++) this.drop(it, i);
  }

  /** Horizontal view direction, which steers finer LODs when many heroes are in range. Call before `update`; null ignores direction. */
  look(dir: { x: number; z: number } | null, dt = 0, snap = false) {
    if (dir && !this.o.baking) this.view.follow(dir.x, dir.z, dt, snap); else this.view.clear();
  }
  /** Switch between the single-pass and the crowded allocation. */
  setLegacyPlan(on: boolean) {
    this.budget.legacy = on; this.planState.crowded = false;
    for (const it of this.near) it.want = -1;
    this.plan();
  }
  update(x: number, y: number, z: number) {
    this.focus.set(x, y, z);
    if (!this.items.length) return;
    if (heroCut.due()) { for (const it of this.items) if (it.e.id === heroCut.id) this.refresh(it); this.plan(); }
    if (this.focus.distanceToSquared(this.last) >= 25 || (this.planState.crowded && this.view.turned())) this.plan();
    else if (this.lightsDirty || bakedLighting.covers !== this.cover) this.lights();
    if (this.exact) { if (this.merge || this.cellsDirty || this.textDirty) this.flush(); }
    else {
      if (this.merge) this.stepMerge(MERGE_MS);
      if (this.cellsDirty) this.syncCells(false);
      if (this.textDirty) this.syncText(MERGE_MS);
    }
    this.reflections?.update();
  }
  private get exact() { return !!this.o.baking || !!this.o.exact?.(); }
  /** Finishes every merge and sign still owed, without waiting for loads. */
  flush() {
    if (this.disposed || !this.items.length) return;
    this.syncCells(true); this.syncText(); this.account();
  }
  private dist(e: HeroEntry) {
    const f = this.focus, a = e.min, b = e.max;
    return Math.hypot(Math.max(a[0] - f.x, 0, f.x - b[0]), Math.max(a[1] - f.y, 0, f.y - b[1]), Math.max(a[2] - f.z, 0, f.z - b[2]));
  }
  private plan() {
    if (this.disposed) return;
    this.last.copy(this.focus); this.view.mark();
    const fixed = this.o.fixedLod, range = this.o.fixedRange ?? 600, list: Item[] = [], cand: Candidate[] = [];
    for (const it of this.items) {
      it.d = this.dist(it.e);
      if (it.retryAt && performance.now() > it.retryAt) { it.retryAt = 0; it.failed.fill(false); }
      if (it.failed.every(Boolean)) { this.retire(it); continue; }
      const force = it.force ?? (fixed !== undefined && it.d <= range ? fixed : undefined);
      if (!it.active || (force === undefined && it.d > it.reach.cull * 1.1)) { this.retire(it); continue; }
      const c: Candidate = { d: it.d, tris: it.e.lods.map((l) => l.tris), reach: it.reach, prev: it.want, force, solo: drawsAlone(it.e) };
      if (this.view.on) placeCandidate(c, it.e, this.focus.x, this.focus.z, this.view.x, this.view.z);
      list.push(it); cand.push(c);
    }
    const plan = planLods(cand, this.budget, this.planState);
    const back = this.planState.crowded && this.view.on;
    this.cancelQueue();
    this.near = [];
    list.forEach((it, k) => {
      const w = plan[k], n = it.e.lods.length, d = it.d + (back && (cand[k].off ?? 0) > 1.6 ? 600 : 0);
      if (w < 0) { this.retire(it); return; }
      it.want = w; this.near.push(it);
      // first appearance takes the cheapest LOD so the swap happens early
      if (it.shown < 0 && w < n - 1 && !it.lods[w] && !it.failed[n - 1]) this.load(it, n - 1, d * 0.5);
      if (it.failed[w]) { const alt = it.failed.findIndex((f) => !f); if (alt >= 0) this.load(it, alt, d); }
      this.load(it, w, d);
      this.choose(it);
      this.evict(it);
    });
    this.near.sort((a, b) => a.d - b.d);
    this.queue.sort((a, b) => a.pri - b.pri);
    this.pump();
    this.lights();
    this.account();
  }
  /** Release LODs no longer needed. The coarsest stays as stand-in. */
  private evict(it: Item) {
    const w = it.want, n = it.lods.length; if (w < 0 || it.shown !== w) return;
    for (let i = 0; i < n - 1; i++) if (it.lods[i] && i !== w && (i > w || i > 0 || it.d > 60)) this.drop(it, i);
  }
  private retire(it: Item) {
    it.want = -1;
    if (it.shown >= 0 || it.lods.some(Boolean)) this.unload(it);
  }
  private account() {
    let b = this.tex?.bytes ?? 0, draws = 0;
    for (const it of this.items) for (const l of it.lods) if (l && !l.batch) b += l.bytes;
    for (const c of this.cells.values()) if (c.batch) b += c.batch.bytes;
    for (const it of this.near) if (it.atlases) for (const a of it.atlases.values()) b += a.t?.bytes ?? 0;
    for (const g of this.root.children) if (g.visible) draws += g.type === 'Group' ? g.children.length : g.name === 'hero-text' ? 1 : 0;
    this.stats.gpuMB = Math.round(b / 104857.6) / 10; this.stats.draws = draws;
  }
  private choose(it: Item) {
    if (!it.active || it.want < 0) return;
    let best = -1;
    // prefer a coarser stand-in over holding a finer LOD the budget took away
    const cost = (i: number) => (i >= it.want ? i - it.want : it.want - i + 0.5);
    for (let i = 0; i < it.lods.length; i++) if (it.lods[i] && (best < 0 || cost(i) < cost(best))) best = i;
    this.show(it, best);
  }

  // ---- bounded loading ----
  private done = new Map<Promise<void>, () => void>();
  private load(it: Item, l: number, pri: number) {
    if (it.lods[l] || it.loading[l] || it.failed[l]) return;
    let fin!: () => void; const p = new Promise<void>((r) => (fin = r));
    it.loading[l] = p; this.done.set(p, fin); this.stats.pending++;
    this.queue.push({ it, l, pri });
  }
  private pump() {
    const cap = (this.o.concurrency ?? 4) * (this.settling ? 2 : 1);
    while (this.stats.loading < cap && this.queue.length && !this.disposed) {
      const { it, l } = this.queue.shift()!, p = it.loading[l]!, fin = this.done.get(p)!; this.done.delete(p);
      this.stats.loading++; this.stats.peakLoading = Math.max(this.stats.peakLoading, this.stats.loading);
      const key = it.modKey;
      void (async () => {
        const buf = await assetIO.read(HERO_DIR + it.e.lods[l].file);
        const bk = it.e.baked ? await loadBaked(it.e, l, buf, { ...this.o, env: this.bm.env, cut: (i, p, o) => this.cut(i, p, o, this.cutter(it)) }) : null;
        if (bk) await this.bm.ready;
        const m: Loaded = bk ?? await this.build(it, l, await decodeLod(buf, it.origin));
        // decode the proxy before LOD0 can be shown, or `attach` falls back to another caster
        let proxy: Awaited<ReturnType<typeof decodeShadow>> | null = null;
        if (l === 0 && !bk?.shadow && !it.shadow && it.e.shadow && (this.o.shadows ?? true) && !this.disposed && key === it.modKey && it.want >= 0) {
          try { proxy = await decodeShadow(await assetIO.read(HERO_DIR + it.e.shadow)); } catch (e) { this.fail(`${it.e.id} shadow`, e); }
        }
        if (this.disposed || key !== it.modKey || it.want < 0) { m.dispose(); return; }
        it.lods[l] = m;
        if (bk?.shadow && !it.shadow && (this.o.shadows ?? true)) it.shadow = this.makeShadow(it, bk.shadow.pos, bk.shadow.idx);
        if (proxy && !it.shadow) {
          try { it.shadow = this.makeShadow(it, proxy.pos, proxy.idx); } catch (e) { this.fail(`${it.e.id} shadow`, e); }
        }
        this.choose(it); this.evict(it); this.account();
        if (it.shown === 0 && l === it.lods.length - 1 && l > 0 && !it.shadow) { this.show(it, -1, true); this.show(it, 0, true); }
      })().catch((e) => {
        it.failed[l] = true; this.fail(`${it.e.id} lod${l}`, e);
        if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) it.retryAt = performance.now() + 15000;
      }).finally(() => {
        it.loading[l] = null; this.stats.loading--; this.stats.pending--; fin();
        if (this.disposed) return;
        if (key !== it.modKey || it.failed[l]) this.replan = true;
        if (this.replan && !this.queue.length) { this.replan = false; this.plan(); } else this.pump();
      });
    }
    if (!this.stats.loading && !this.queue.length) for (const r of this.idle.splice(0)) r();
  }
  private cancelQueue() {
    for (const q of this.queue) { const p = q.it.loading[q.l]!; this.done.get(p)?.(); this.done.delete(p); q.it.loading[q.l] = null; }
    this.stats.pending -= this.queue.length; this.queue = [];
  }

  private show(it: Item, l: number, quiet = false) {
    if (l === it.shown) return;
    const was = it.shown >= 0;
    if (it.mirror) { it.mirror.removeFromParent(); it.mirror = null; const c = it.lods[it.shown]!.group.children.find((o) => o.name === 'hero'); if (c) unmirror(c); }
    if (was) { const p = it.lods[it.shown]!; p.group.removeFromParent(); this.stats.tris -= p.tris; if (p.batch) this.toggle(p, false); if (p.src) this.cellsDirty = true; if (p.signs.length) this.textDirty = true; }
    it.shown = l;
    if (l >= 0) {
      const m = it.lods[l]!; this.stats.tris += m.tris;
      if (m.src) this.cellsDirty = true;
      if (m.signs.length) this.textDirty = true;
      if (m.batch) this.toggle(m, true);
      else this.attach(it, m, l);
    } else it.shadow?.removeFromParent();
    if (!quiet && was !== l >= 0 && it.descs.length) this.lightsDirty = true;
    if (!quiet && was !== l >= 0) {
      const ids = it.e.replaces.filter((id) => !it.hidden.includes(id));
      for (const id of ids) if (l >= 0) this.replaced.add(id); else this.replaced.delete(id);
      this.stats.shown += l >= 0 ? 1 : -1;
      this.o.onReplace(ids);
    }
  }
  private attach(it: Item, m: Loaded, l: number) {
    this.root.add(m.group);
    const cast = (this.o.shadows ?? true) && l < 2;
    // without a baked proxy, cast from the coarsest LOD
    const coarse = l === 0 && cast && !it.shadow && it.lods.length > 1 ? it.lods[it.lods.length - 1]?.src : null;
    if (coarse?.idx.length) it.shadow = this.makeShadow(it, coarse.d.pos.map((v, i) => v + coarse.d.origin[i % 3]), coarse.idx, false);
    const proxy = l === 0 && !!it.shadow;
    for (const c of m.group.children) if (c.name === 'hero') {
      c.castShadow = cast && !proxy;
      // at medium, water reflections leave out the smallest triangles of heavy heroes
      if (l === 0 && this.budget.tier === 'medium' && !this.o.baking && m.tris >= MIRROR_MIN) {
        if (m.lite === undefined) { m.lite = mirrorGeometry((c as THREE.Mesh).geometry); if (m.lite) m.bytes += m.lite.geo.index!.array.byteLength; }
        if (m.lite) this.root.add((it.mirror = mirrorProxy(c as THREE.Mesh, m.lite.geo, m.group.position, this.o.renderer)));
      }
    }
    if (it.shadow) { if (proxy) this.root.add(it.shadow); else it.shadow.removeFromParent(); }
  }

  // ---- merged coarse LODs ----
  private toggle(m: Loaded, on: boolean) {
    const b = m.batch!, k = b.members.get(m)!; if (b.on[k] === on) return;
    b.on[k] = on;
    for (const L of b.layers) {
      const s = L.spans[k]; if (!s.count) continue;
      const ia = L.geo.index!, a = ia.array as Uint32Array;
      if (on) a.set(L.full.subarray(s.start, s.start + s.count), s.start); else a.fill(L.full[s.start], s.start, s.start + s.count);
      ia.addUpdateRange(s.start, s.count); ia.needsUpdate = true;
    }
    b.group.visible = b.on.some(Boolean);
  }
  private dropBatch(b: Batch) {
    for (const m of b.members.keys()) m.batch = undefined;
    b.dispose(); this.stats.batches--;
    const c = this.cells.get(b.key); if (c) { c.batch = null; c.due = 0; }
    // `items`, since `near` is only partly refilled while `plan` evicts
    for (const it of this.items) { const m = it.shown >= 0 ? it.lods[it.shown] : null; if (m && b.members.has(m)) this.attach(it, m, it.shown); }
    this.cellsDirty = true;
  }
  private syncCells(now: boolean) {
    if (now && this.merge) this.stepMerge(Infinity);
    const t = performance.now(), want = new Map<string, Item[]>();
    for (const it of this.near) if (it.shown > 0 && it.lods[it.shown]!.src) {
      const S = CELL[Math.min(2, it.shown)], k = `${Math.floor(it.origin[0] / S)}_${Math.floor(it.origin[2] / S)}:${it.shown}`, l = want.get(k); if (l) l.push(it); else want.set(k, [it]);
    }
    const crowded = this.planState.crowded;
    if (!crowded) for (const it of this.near) it.part = undefined;
    else for (const [k, list] of [...want]) {
      const l = list[0].shown, cap = PART_CAP * Math.max(1, this.reliefScale());
      const parts = splitCell(list.map((it) => ({ it, w: mergeWeight(it.lods[l]!.src!), part: it.part?.[l], held: !!it.lods[l]!.batch })), cap);
      want.delete(k);
      parts.forEach((p, i) => { if (!p.length) return; for (const q of p) (q.it.part ??= [])[l] = i; want.set(i ? `${k}#${i}` : k, p.map((q) => q.it)); });
    }
    let waiting = false, built = false; const exact = now && this.exact;
    for (const [k, c] of this.cells) if (!want.has(k)) { if (c.batch) this.dropBatch(c.batch); this.cells.delete(k); }
    for (const [k, list] of want) {
      let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { batch: null, due: 0 }));
      if (this.merge?.key === k) continue;
      let loose = list.filter((it) => !it.lods[it.shown]!.batch);
      const b = c.batch;
      // captures get the layout of a fresh merge, whatever came before
      if (b && exact && (b.store.edited || (loose.length && list.length > 1 && !c.full))) { this.dropBatch(b); c.full = false; loose = list; }
      else if (b && loose.length) loose = loose.filter((it) => !b.insert(it, it.shown));
      // reclaim space once most of the batch is dead, without hurry
      const tidy = !now && !!b && !loose.length && b.store.waste > 0.5;
      if (!tidy && (!loose.length || list.length < 2 || (c.batch && c.full))) { c.due = 0; continue; }
      // let a burst of arrivals land before merging, and merge one cell at a time
      // a costly batch waits longer for a few arrivals, which draw on their own meanwhile
      if (!now) { c.due ||= t + (tidy ? 4000 : crowded && c.batch && loose.length < 4 ? Math.min(2500, 400 + 60 * (c.cost ?? 0)) : 400); if (t < c.due || built || this.merge) { waiting = true; continue; } }
      c.due = 0; built = true;
      this.merge = this.planMerge(k, list);
      this.stepMerge(now ? Infinity : MERGE_MS);
    }
    this.cellsDirty = waiting;
    if (built) this.account();
  }
  private memberId(it: Item, l: number) { return `${it.e.id}:${l}:${it.modKey}`; }
  private planMerge(key: string, list: Item[]): Merge {
    const l = list[0].shown, use: Item[] = []; let slots = 0;
    for (const it of list) { const s = slotsOf(it.lods[l]!.src!.d); if (slots + s > MAX_SLOTS && use.length) continue; slots += s; use.push(it); }
    const lods = use.map((it) => it.lods[l]!), q = this.reliefScale(), old = this.cells.get(key)?.batch;
    let held = 0; for (const c of this.cells.values()) if (c.batch && c.batch !== old) held += c.batch.px;
    const room = Math.max(150000 * q, Math.min(2.5e6 * q, RELIEF_TOTAL * q - held));
    return { key, l, use, lods, cost: 0, full: use.length < list.length, steps: BatchStore.build(use.map((it, i) => ({ id: this.memberId(it, l), m: lods[i].src! })), (this.o.level ?? 1) >= 1 ? 2048 : 1024, room, SPARE) };
  }
  private stepMerge(ms: number) {
    const J = this.merge!, end = performance.now() + ms;
    for (;;) {
      const t0 = performance.now(), r = J.steps.next(); J.cost += performance.now() - t0;
      if (r.done) {
        this.merge = null; this.cellsDirty = true;
        const c = this.cells.get(J.key); if (!c) return;
        if (!J.use.some((it, i) => it.lods[J.l] === J.lods[i] && it.shown === J.l)) return;
        if (c.batch) { for (const m of c.batch.members.keys()) m.batch = undefined; c.batch.dispose(); c.batch = null; this.stats.batches--; }
        c.batch = this.makeBatch(J, r.value); c.full = J.full; c.cost = J.cost;
        for (const it of this.near) { const m = it.shown === J.l ? it.lods[J.l] : null; if (m?.src && !m.batch && !m.group.parent) this.attach(it, m, J.l); }
        this.account();
        return;
      }
      if (performance.now() >= end) return;
    }
  }
  private makeBatch(J: Merge, S: BatchStore): Batch {
    const { key, l, use } = J, M = S.M;
    const o = new THREE.Vector3().fromArray(M.origin).negate(), bounds = (it: Item) => new THREE.Box3(new THREE.Vector3().fromArray(it.e.min), new THREE.Vector3().fromArray(it.e.max)).translate(o).expandByScalar(2);
    const box = new THREE.Box3(); for (const it of use) box.union(bounds(it));
    const { group, trash, bytes, U } = this.assemble(M, M.table, M.relief, new THREE.Vector4(0, 0, 2, 1 / this.tex!.roomBack - 1), box);
    group.name = `hero-batch:${key}`;
    const layers: Layer[] = [], geos: THREE.BufferGeometry[] = [];
    const layer: Partial<Record<'i' | 'c', Layer>> = {};
    for (const c of group.children as THREE.Mesh[]) {
      const q = c.name === 'hero' ? 'i' : 'c', full = q === 'i' ? M.idx : M.clear;
      if (q === 'i') c.castShadow = (this.o.shadows ?? true) && l < 2;
      c.geometry.setIndex(new THREE.BufferAttribute(full.slice(), 1)); c.geometry.setDrawRange(0, S.used[q]);
      const L = (layer[q] = { geo: c.geometry, full, spans: S.slots.map((s) => ({ start: s.at[q], count: s.size[q] })) });
      layers.push(L); geos.push(c.geometry);
    }
    const touch = (a: THREE.BufferAttribute, start: number, n: number) => { if (n > 0) { a.addUpdateRange(start * a.itemSize, n * a.itemSize); a.needsUpdate = true; } };
    // three uploads only the given rows even on first use, so ranges wait until the texture is resident
    const resident = new Set<THREE.Texture>();
    for (const t of [U.hTable.value, U.hRelief.value] as THREE.Texture[]) if (t !== this.blank) t.onUpdate = () => { resident.add(t); };
    const rows = (t: THREE.Texture, y: number, n: number) => { const w = (t.image as { width: number }).width; if (resident.has(t)) for (let j = 0; j < n; j++) t.addUpdateRange((y + j) * w * 4, w * 4); t.needsUpdate = true; };
    const b: Batch = {
      key, group, members: new Map(), on: use.map(() => true), layers, bytes, px: M.relief ? M.relief.w * M.relief.h : 0, store: S,
      dispose: () => { group.removeFromParent(); for (const x of trash) x.dispose(); },
      insert: (it, lod) => {
        const m = it.lods[lod]!;
        // a layer the batch was built without needs a rebuild
        if ((m.src!.idx.length && !layer.i) || (m.src!.clear.length && !layer.c)) return false;
        const w = S.insert(this.memberId(it, lod), m.src!); if (!w) return false;
        const s = S.slots[w.slot];
        if (w.fresh) {
          const g = geos[0].attributes;
          for (const n in g) touch(g[n] as THREE.BufferAttribute, s.at.v, s.size.v);
          const [ty, tn] = tableRows(s.at.t, s.size.t); rows(U.hTable.value, ty, tn);
          if (s.rect) rows(U.hRelief.value, s.rect[1], s.rect[3]);
        }
        b.on[w.slot] = false;
        for (const q of ['i', 'c'] as const) {
          const L = layer[q]; if (!L) continue;
          L.spans[w.slot] = { start: s.at[q], count: s.size[q] };
          if (w.fresh && s.cap[q] > s.size[q]) { (L.geo.index!.array as Uint32Array).fill(0, s.at[q] + s.size[q], s.at[q] + s.cap[q]); touch(L.geo.index!, s.at[q] + s.size[q], s.cap[q] - s.size[q]); }
          L.geo.setDrawRange(0, S.used[q]);
        }
        b.members.set(m, w.slot); m.batch = b; m.group.removeFromParent(); parkSolo(m); this.toggle(m, true);
        if (w.fresh) { box.union(bounds(it)); for (const g of geos) box.getBoundingSphere(g.boundingSphere!); }
        return true;
      },
    };
    use.forEach((it, i) => {
      const m = J.lods[i];
      // members may have changed while the merge ran
      if (it.lods[l] !== m) { this.hide(b, i); S.release(i); return; }
      b.members.set(m, i); m.batch = b; m.group.removeFromParent(); parkSolo(m);
      if (it.shown !== l) this.toggle(m, false);
    });
    this.root.add(group); this.stats.batches++;
    return b;
  }
  private hide(b: Batch, k: number) {
    b.on[k] = false;
    for (const L of b.layers) {
      const s = L.spans[k]; if (!s.count) continue;
      const ia = L.geo.index!; (ia.array as Uint32Array).fill(L.full[s.start], s.start, s.start + s.count);
      ia.addUpdateRange(s.start, s.count); ia.needsUpdate = true;
    }
    b.group.visible = b.on.some(Boolean);
  }

  private reliefScale() { return [0.4, 1, 1.6, 2.5][this.o.level ?? 1] ?? 1; }
  /** Every shown hero's signs in one draw. */
  private syncText(ms = Infinity) {
    const near: HeroSign[] = [], far: HeroSign[] = [];
    for (const it of this.near) if (it.shown >= 0) for (const s of it.lods[it.shown]!.signs) (it.shown ? far : near).push(s);
    this.textDirty = this.text.sync(near, far, this.focus.x, this.focus.z, ms, this.exact);
  }

  private lights() {
    this.cover = bakedLighting.covers; this.lightsDirty = false;
    let n = 0;
    for (const it of this.items) {
      if (!it.descs.length) continue;
      const on = it.shown >= 0 && (this.o.baking ? it.d < 600 : it.d < LIGHT_REACH && n < MAX_LIGHTS);
      // other fixtures only join where the shared bake already holds them, so they cost nothing live
      const pick = on ? it.descs.filter((q) => q.live || this.o.baking || bakedLighting.covers(q.d)) : [];
      n += pick.length;
      const key = pick.length ? pick.map((q) => it.descs.indexOf(q)).join() : '';
      if (key === it.lightKey) continue;
      it.rel?.(); it.rel = pick.length ? addLights(pick.map((q) => q.d)) : null; it.lightKey = key;
    }
  }

  /** Predicate for triangles removed by mods. */
  private cutter(it: Item): ((x: number, y: number, z: number) => boolean) | null {
    const e = it.e, tests: ((x: number, y: number, z: number) => boolean)[] = [];
    const own = heroCut.of(e.id); if (own) tests.push(own);
    if (it.hidden.length) {
      // each triangle belongs to the nearest source footprint
      const own = e.replaces.map((id) => { const en = this.index.entries.get(id)!; return { p: en.src.poly, bb: bbox(en.src.poly), off: it.hidden.includes(id) }; });
      tests.push((x, _y, z) => {
        let best = Infinity, off = false;
        for (const o of own) {
          const gap = Math.hypot(Math.max(o.bb[0] - x, 0, x - o.bb[2]), Math.max(o.bb[1] - z, 0, z - o.bb[3]));
          if (gap >= best) continue;
          const d = pointInPoly(x, z, o.p) ? (o.off ? 0.01 : 0) : Math.max(0.02, distToRing(x, z, o.p));
          if (d < best) { best = d; off = o.off; }
        }
        return off;
      });
    }
    for (const id of e.replaces) {
      const m = this.index.modFor(id); if (!m) continue;
      for (const c of m.cuts ?? []) tests.push((x, y, z) => y > c.minY && y < c.maxY && pointInPoly(x, z, c.ring));
      if (m.hideGround) {
        const b = this.index.getBuilding(id)!, top = b.groundY + b.groundFloorHeight, solo = e.replaces.length === 1;
        tests.push((x, y, z) => y < top && (solo || pointInPoly(x, z, b.footprint)));
      }
    }
    return tests.length ? (x, y, z) => tests.some((t) => t(x, y, z)) : null;
  }
  private cut(idx: Uint32Array, pos: Float32Array, o: number[], t: ((x: number, y: number, z: number) => boolean) | null) {
    if (!t) return idx;
    const out = new Uint32Array(idx.length); let n = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, m = (k: number) => (pos[a + k] + pos[b + k] + pos[c + k]) / 3 + o[k];
      if (t(m(0), m(1), m(2))) continue;
      out[n++] = idx[i]; out[n++] = idx[i + 1]; out[n++] = idx[i + 2];
    }
    return out.slice(0, n);
  }
  private makeShadow(it: Item, pos: Float32Array, idx: Uint32Array, cut = true) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(this.cut(idx, pos, [0, 0, 0], cut ? this.cutter(it) : null), 1));
    g.computeBoundingSphere();
    const full = g.index!.count; g.setDrawRange(0, 0);
    const m = new THREE.Mesh(g, this.shadowMat); m.name = 'hero-shadow'; m.castShadow = true; m.userData.bake = { exclude: true }; m.matrixAutoUpdate = false;
    m.onBeforeShadow = () => g.setDrawRange(0, full); m.onAfterShadow = () => g.setDrawRange(0, 0);
    return m;
  }

  /** The opaque variants, for compiling their shaders ahead. */
  sampleMaterials() { const t = { value: this.blank }, a = { value: new THREE.Texture() }; return [this.material({ hRelief: t }, false), this.material({ hRelief: t, hAtA: a, hAtN: a, hAtO: a }, false)]; }

  private material(uniforms: Record<string, THREE.IUniform>, clear: boolean) {
    const atlas = !clear && !!uniforms.hAtA;
    const m = clear
      ? new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
      : new THREE.MeshStandardMaterial({ roughness: 0.8 });
    m.name = clear ? 'hero-clear' : 'hero-uber'; m.userData.pbr = 'own';
    if (!clear) m.shadowSide = THREE.FrontSide;
    if (clear) {
      extendMaterial(m, {
        id: 'hero-clear-1', order: -10, uniforms,
        apply: (s) => {
          s.uniforms.hRig ??= NO_RIG;
          s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
          const f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
          s.fragmentShader = inject(inject(f, 'emissivemap_fragment', CLEAR_MAIN), 'opaque_fragment', CLEAR_OUT);
        },
      });
      this.o.extend?.(m);
      return m;
    }
    const limit = extendHero(m, {
      id: plainId(atlas), family: plainFamily(), uniforms,
      idle: ['hRelief', 'hAtN', 'hAtO'].filter((k) => uniforms[k]?.value === this.blank),
      own: atlas ? ATLASED : STOCK,
    });
    this.o.extend?.(m);
    limit();
    return m;
  }

  private assemble(d: Pick<Decoded, 'origin' | 'pos' | 'nrm' | 'uv' | 'light' | 'misc' | 'idx' | 'clear'>, td: Float32Array, im: Pixels | null, bld: THREE.Vector4, box?: THREE.Box3, more?: Record<string, THREE.IUniform>) {
    const table = new THREE.DataTexture(td, TABLE_W, td.length / (TABLE_W * 4), THREE.RGBAFormat, THREE.FloatType); table.needsUpdate = true;
    let relief: THREE.Texture | null = null;
    if (im) {
      relief = new THREE.DataTexture(new Uint8Array(im.data.buffer, im.data.byteOffset, im.data.byteLength), im.w, im.h);
      relief.magFilter = THREE.LinearFilter; relief.minFilter = THREE.LinearMipmapLinearFilter; relief.generateMipmaps = true; relief.anisotropy = 4; relief.needsUpdate = true;
    }
    const U = { ...this.shared, ...more, hTable: { value: table }, hRelief: { value: relief ?? this.blank }, hBld: { value: bld } };
    const attrs: [string, THREE.BufferAttribute][] = [['position', new THREE.BufferAttribute(d.pos, 3)], ['normal', new THREE.BufferAttribute(d.nrm, 4, true)], ['hUv', new THREE.BufferAttribute(d.uv, 2)],
      ['hLight', new THREE.BufferAttribute(d.light, 4, true)], ['hMisc', new THREE.BufferAttribute(d.misc, 4, false)]];
    const group = new THREE.Group(); group.position.fromArray(d.origin); group.updateMatrix(); group.matrixAutoUpdate = false;
    if (!box) box = new THREE.Box3().setFromBufferAttribute(attrs[0][1]).expandByScalar(2);
    const trash: { dispose(): void }[] = [table]; if (relief) trash.push(relief);
    for (const [idx, clear] of [[d.idx, false], [d.clear, true]] as const) {
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry(); for (const [n, a] of attrs) g.setAttribute(n, a);
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mat = this.material(U, clear), mesh = new THREE.Mesh(g, mat);
      mesh.name = clear ? 'hero-clear' : 'hero'; if (clear) { mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true; } mesh.receiveShadow = !clear; mesh.matrixAutoUpdate = false;
      group.add(mesh); trash.push(g, mat);
    }
    const bytes = d.pos.byteLength + d.nrm.byteLength + d.uv.byteLength + d.light.byteLength + d.misc.byteLength + d.idx.byteLength + d.clear.byteLength + td.byteLength + (im ? im.w * im.h * 5.3 : 0);
    return { group, trash, bytes, U };
  }

  /** Coarser LODs take smaller copies of the atlas. */
  private async atlasFor(it: Item, l: number, d?: Decoded) {
    if (!it.e.atlas) return null;
    const max = [512, 2048, 4096, 4096][this.o.level ?? 1] ?? 2048, size = l === 0 ? max : l === 1 ? Math.min(max, 1024) : 512;
    const fit = fitAtlas(it.e, this.o.baking ? undefined : d, l, size), key = fit ? size + fit.bits / 8 : size;
    const all = (it.atlases ??= new Map()); let a = all.get(key);
    if (!a) { const q: { p: Promise<AtlasTextures | null>; n: number; t?: AtlasTextures | null } = (a = { n: 0, p: loadAtlas(fit?.maps ?? it.e.atlas, this.o.renderer ?? null, size, fit ? standIn() : this.blank, !this.o.baking && leanAtlas(this.o.level ?? 1, l)).then((t) => (q.t = t), (e) => { this.fail(`${it.e.id} atlas`, e); return null; }) }); all.set(key, q); }
    const held = a; held.n++;
    const t = await held.p;
    return { t, dispose: () => { if (--held.n === 0) { all.delete(key); t?.dispose(); } } };
  }

  private async build(it: Item, l: number, d: Decoded): Promise<Loaded> {
    // most LOD2s of atlased heroes sample nothing from the atlas
    const atlas = l > 0 && it.e.atlas && atlasUnused(it.e, d) ? null : await this.atlasFor(it, l, d);
    const im = d.relief ? shrinkRelief(await decodePixels(d.relief), RELIEF_PX[Math.min(2, Math.max(1, l))] * this.reliefScale()) : null;
    const t = this.cutter(it), idx = this.cut(d.idx, d.pos, d.origin, t), clear = this.cut(d.clear, d.pos, d.origin, t);
    const o = new THREE.Vector3().fromArray(d.origin);
    const box = new THREE.Box3(new THREE.Vector3().fromArray(it.e.min).sub(o), new THREE.Vector3().fromArray(it.e.max).sub(o)).expandByScalar(2);
    const sc = sculptSetup(d.table, atlas?.t ? d.header.sculpt : undefined);
    const tc = tracedSetup(sc.table, atlas?.t ? d.header.traced : undefined);
    const xt = extraTable(tc.table, d.header.finishExtra);
    const rig = this.o.baking ? null : dayRig(it.e.id);
    let { group, trash, bytes, U } = this.assemble({ ...d, idx, clear }, tableData(xt.table), im, new THREE.Vector4(it.e.ground, it.e.max[1], im ? 1 : 0, 1 / this.tex!.roomBack - 1), box, rig ? { ...atlas?.t?.uniforms, hRig: rig } : atlas?.t?.uniforms);
    if (atlas) trash.push(atlas);
    const glaze = it.e.photoGlaze ? await attachGlaze(it.e, d, group, this.o.renderer ?? null, this.o.level ?? 1, l, atlas?.t?.uniforms.hAtA) : null;
    if (glaze) trash.push(glaze);
    group.name = `hero:${it.e.id}:${l}`;
    const R = d.faces && this.o.renderer && !this.o.baking ? (this.reflections ??= new HeroReflections(this.o.renderer, this.root, this.o.level ?? 1, this.o.extend, this.o.around)) : null, fin = !!R?.accepts(l);
    if (R && this.pacing) R.pace = this.pacing;
    if (fin) bytes += R!.attach(group, d, trash, U, l, xt.base);
    sc.attach(group); // after `finish`, which replaces the material
    tc.attach(group);
    const solid = group.children.find((c) => c.name === 'hero') as THREE.Mesh | undefined;
    if (this.prepass && solid && idx.length >= PREPASS_MIN * 3 && !d.header.traced && prepassable((solid.material as THREE.Material).customProgramCacheKey())) {
      const grid = fin && !!d.header.finish?.mullions, cut = (grid ? CUT_GRID : 0) | (glaze ? CUT_GLAZE : 0);
      const keep = cut ? solidIndices(idx, d.misc, cutSlots({ table: (U.hTable.value as THREE.DataTexture).image.data as Float32Array, grid, glaze: glaze ? { runs: d.header.photoGlaze!, styles: it.e.photoGlaze!.styles } : undefined })) : idx;
      if (keep === idx) admit(solid, cut);
      else if (keep.length >= PREPASS_MIN * 3) { const G = depthGeometry(solid.geometry, keep); trash.push(G); bytes += keep.byteLength; admit(solid, cut, G.geo); }
    }
    await this.bm.ready;
    const list = d.header.signs.filter((s) => !t || !t(...s.quad[0]));
    shedHero(d, group, U, l > 0 && !atlas?.t && !fin && !glaze && !rig, !!fin || this.o.baking === true || this.o.fixedLod !== undefined);
    return { group, tris: (idx.length + clear.length) / 3, bytes, signs: list, src: l > 0 && !atlas?.t && !fin && !glaze && !rig ? { d, idx, clear, relief: im, ground: it.e.ground, top: it.e.max[1] } : undefined,
      dispose: () => { group.removeFromParent(); for (const x of trash) x.dispose(); } };
  }

  /** Whether a point lies on a replaced building. */
  covers(x: number, z: number) {
    for (const it of this.near) {
      if (it.shown < 0 || x < it.e.min[0] - 2 || x > it.e.max[0] + 2 || z < it.e.min[2] - 2 || z > it.e.max[2] + 2) continue;
      for (const id of it.e.replaces) { const p = this.index.entries.get(id)!.src.poly; if (pointInPoly(x, z, p) || distToRing(x, z, p) < 1.5) return true; }
    }
    return false;
  }

  /** What each hero in range shows. */
  list() { return this.near.map((it) => ({ id: it.e.id, dist: Math.round(it.d), want: it.want, shown: it.shown, merged: it.shown >= 0 && !!it.lods[it.shown]!.batch })); }

  /** Pin one hero, or every hero within `radius` of a point, to a LOD outside the budget. `null` releases. */
  async forceLod(target: string | { x: number; z: number; radius: number } | null, lod: number | null) {
    await this.start();
    for (const it of this.items) {
      const hit = target === null || (typeof target === 'string' ? it.e.id === target || it.e.site === target : Math.hypot(Math.max(it.e.min[0] - target.x, 0, target.x - it.e.max[0]), Math.max(it.e.min[2] - target.z, 0, target.z - it.e.max[2])) <= target.radius);
      if (hit) it.force = lod ?? undefined;
    }
    await this.settle();
  }

  /** Resolves once every wanted LOD is loaded. `live` leaves merging and lettering to the following frames. */
  async settle(live = false) {
    await this.start();
    this.settling++;
    try {
      for (let i = 0; i < 4 && !this.disposed; i++) {
        this.plan();
        if (!this.stats.loading && !this.queue.length) break;
        await new Promise<void>((r) => this.idle.push(r));
      }
    } finally { this.settling--; }
    if (this.disposed) return;
    if (!live || this.exact) { this.syncCells(true); this.syncText(); }
    this.lights(); this.account(); this.reflections?.update();
  }

  dispose() {
    this.disposed = true; this.off(); this.cancelQueue();
    for (const r of this.idle.splice(0)) r();
    this.merge = null; for (const c of this.cells.values()) c.batch?.dispose();
    this.cells.clear(); this.text.dispose();
    for (const it of this.items) { it.rel?.(); it.lods.forEach((l) => { l?.lite?.dispose(); l?.dispose(); }); it.shadow?.geometry.dispose(); }
    this.reflections?.dispose(); this.prepass?.dispose(); this.items = []; this.near = []; this.replaced.clear(); this.tex?.dispose(); this.noise?.dispose(); this.blank.dispose(); this.shadowMat.dispose(); this.root.removeFromParent();
  }
}
