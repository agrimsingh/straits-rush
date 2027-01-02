// Rendered buildings layer: streaming, LODs and far-field blocks.
import * as THREE from 'three';
import { assetIO } from '../../core/assets-io';
import { addLights, addShelter } from '../../render/lighting/shared/hooks';
import type { BuildingIndex } from './api';
import { leanBuildings } from '../../perf/mem/buildings/shed';
import { roomsReady } from './rooms/load';
import { roomsHeld } from './rooms/pin';
import { buildBlock, buildErrors, buildPatch, tileDetail } from './core/build';
import { buildHorizon } from './core/farfield';
import type { PatchData } from './core/patch';
import { closeReach, lod0Reach, nearTier, tierQuality } from './core/tiers';
import { LOD_MID, LOD_NEAR, SKYLINE_TIER, hysteresis, midReach, rangeKey, tierOf, tileDist } from './core/lod';
import type { Mod } from './core/build';
import type { MeshData, SpillLight } from './core/sink';
import type { FrontageId, Lod } from './core/types';
import type { OpenMode } from './core/index-impl';
import { ModuleRuntime } from './modules/runtime';
import type { ModuleOptions } from './modules/runtime';
import { HeroRuntime } from './hero/runtime';
import type { HeroOptions } from './hero/runtime';
import { getBuildingMaterials, materialHooks } from './render/material';
import type { BuildingMaterials, MaterialHook, TileMesh } from './render/material';
import { PatchStream } from './render/patches';
import type { PatchJob } from './render/patches';
import type { WorkMsg } from './render/worker';
import { SpareWorkers } from '../../perf/mem/workers/sidePools';

/** Register a patch for the shared building material. Call before the runtime starts. */
export function setBuildingMaterialHook(fn: MaterialHook) { materialHooks.push(fn); }

type Job = Extract<WorkMsg, { t: 'build' }>;
interface Cell { key: string; x: number; z: number; mesh: TileMesh | null; lod: number; want: number; busy: boolean; stale: boolean; rel: (() => void)[]; keys: string[]; slices: Slice[]; spill?: SpillLight[]; /** replaced ids left out of this mesh */ omitted?: Set<string>; patches?: ReturnType<PatchStream['add']> }
/** Buildings of one size tier in one tile: the unit that changes LOD. */
interface Slice { key: string; tile: string; tier: number; ids: string[]; cell: Cell; block: Cell | null; sky: Cell | null; want: Cell | null; shown: Cell | null }

export interface RuntimeOptions { scale?: number; level?: number; /** budget tier index into NEAR_TIERS when it differs from level */ tier?: number; shadows?: boolean; workers?: number; /** world xz filter for previews */ only?: (id: string) => boolean; fixedLod?: Lod; hero?: Omit<HeroOptions, 'onReplace'>; modules?: ModuleOptions }

export class BuildingsRuntime {
  readonly root = new THREE.Group();
  readonly mats: BuildingMaterials;
  readonly ready: Promise<void>;
  lodDist = [LOD_NEAR, LOD_MID];
  stats = { tiles: 0, tris: 0, bytes: 0, pending: 0, buildMs: 0, errors: [] as { id: string; kit: string; error: string }[] };
  private cells = new Map<string, Cell>();
  private blocks: Cell[] = [];
  private skies: Cell[] = [];
  private slices: Slice[] = [];
  private horizon: TileMesh[] = [];
  private focus = new THREE.Vector3(1e9, 0, 1e9);
  private pool: { w: Worker; busy: number }[] = [];
  private waiters = new Map<number, (d: any) => void>();
  private patches: PatchStream;
  private queue: Cell[] = [];
  private job = 0; private inflight = 0;
  private closeOn = false;
  private offs: (() => void)[] = [];
  private resolveReady!: () => void;
  private idle: (() => void)[] = [];
  private envLock = false;
  private disposed = false;
  private needs = true;
  /** Baked hero buildings, when enabled. */
  readonly hero: HeroRuntime | null = null;
  /** Shared baked modules for the kits, when enabled. */
  readonly modules: ModuleRuntime | null = null;

  constructor(readonly index: BuildingIndex, private o: RuntimeOptions = {}) {
    this.root.name = 'buildings-root'; this.root.userData.perfLayer = 'buildings'; this.root.userData.surface = true;
    this.mats = getBuildingMaterials({ level: o.level, tier: o.tier, read: (p) => assetIO.read(p) });
    const lv = o.level ?? 1; this.closeOn = lv >= 1 && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('bclose') === '0');
    this.setScale(o.scale ?? 1);
    // tiles being built take precedence over close detail
    this.patches = new PatchStream((j) => this.buildPatch(j), () => this.mats.close.reach, () => (this.queue.length ? 1 : Math.max(1, this.pool.length)), () => this.settleCheck());
    this.ready = new Promise((r) => (this.resolveReady = r));
    const blocks = new Map<string, Cell>(), skies = new Map<string, Cell>();
    const mk = (key: string, x: number, z: number): Cell => ({ key, x, z, mesh: null, lod: -1, want: -1, busy: false, stale: false, rel: [], keys: [key], slices: [] });
    const group = (m: Map<string, Cell>, pre: string, n: number, tx: number, tz: number) => {
      const gx = Math.floor(tx / n), gz = Math.floor(tz / n), k = `${pre}${gx}_${gz}`;
      let c = m.get(k); if (!c) { c = { ...mk(k, gx * n * 256, gz * n * 256), keys: [] }; m.set(k, c); }
      return c;
    };
    for (const key of index.tiles.keys()) {
      const [tx, tz] = key.split('_').map(Number), c = mk(key, tx * 256, tz * 256);
      if (o.only && !index.tileIds(key).some(o.only)) continue;
      this.cells.set(key, c);
      const fixed = o.fixedLod !== undefined;
      const b = fixed ? null : group(blocks, 'far', 4, tx, tz); if (b) { b.want = 2; b.keys.push(key); }
      const tiers = new Map<number, string[]>();
      for (const e of index.tiles.get(key)!) {
        if (o.only && !o.only(e.src.id)) continue;
        const t = fixed ? 0 : tierOf(index, e.src.id); const l = tiers.get(t); if (l) l.push(e.src.id); else tiers.set(t, [e.src.id]);
      }
      for (const [tier, ids] of tiers) {
        const sky = tier >= SKYLINE_TIER ? group(skies, 'sky', 2, tx, tz) : null;
        if (sky && !sky.keys.includes(key)) sky.keys.push(key);
        const sl: Slice = { key: rangeKey(key, tier), tile: key, tier, ids, cell: c, block: b, sky, want: null, shown: null };
        this.slices.push(sl); c.slices.push(sl); b?.slices.push(sl); sky?.slices.push(sl);
      }
    }
    this.blocks = [...blocks.values()]; this.skies = [...skies.values()];
    if (!o.only && o.fixedLod === undefined && index.file.far?.length) for (let q = 0; q < 4; q++) {
      const rows = index.file.far.filter((r) => ((r[0] > 0 ? 1 : 0) + (r[1] > 0 ? 2 : 0)) === q);
      if (!rows.length) continue;
      const m = this.mats.createTile(buildHorizon(rows, rows[0][0], rows[0][1]), false, undefined, leanBuildings()); m.group.name = 'buildings:horizon';
      this.horizon.push(m); this.root.add(m.group); this.stats.tris += m.tris; this.stats.bytes += m.bytes;
    }
    const n = o.workers ?? (typeof Worker === 'undefined' ? 0 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./render/worker.ts', import.meta.url), { type: 'module' });
      const p = { w, busy: 0 };
      w.onmessage = (ev) => {
        const { job, d, ms, errors, error } = ev.data; p.busy--;
        if (error) console.error('[buildings] worker', error);
        this.stats.buildMs += ms ?? 0; if (errors?.length) this.log(errors);
        this.waiters.get(job)?.(d ?? null); this.waiters.delete(job);
      };
      w.onerror = (e) => console.error('[buildings] worker failed', e.message);
      w.postMessage({ t: 'init', file: index.file, ground: [...index.entries.values()].map((e) => e.src.ground), overrides: [...index.overrides] } satisfies WorkMsg);
      this.pool.push(p);
    }
    if (o.workers === undefined) this.spare = SpareWorkers.adopt(this.pool, () => new Worker(new URL('./render/worker.ts', import.meta.url), { type: 'module' }),
      () => ({ t: 'init', file: index.file, ground: [...index.entries.values()].map((e) => e.src.ground), overrides: [...index.overrides] } satisfies WorkMsg));
    this.offs.push(index.onFrontageChange((id, m) => { const src = index.entries.get(id.slice(0, id.lastIndexOf('#'))); if (src) this.cells.get(src.src.tile)?.mesh?.setOpen(id, m); }));
    if (o.hero) {
      this.hero = new HeroRuntime(index, this.mats, { level: o.level, scale: o.scale, shadows: o.shadows, ...o.hero, onReplace: (ids) => this.swap(ids) });
      this.root.add(this.hero.root);
    }
    if (o.modules) this.modules = new ModuleRuntime(this.mats, { level: o.level, ...o.modules }, (on) => { for (const p of this.pool) p.w.postMessage({ t: 'modules', on } satisfies WorkMsg); });
    this.offs.push(index.onDirty((ts) => { for (const t of ts) { const c = this.cells.get(t); if (!c) continue; c.stale = true; for (const sl of c.slices) { if (sl.block) sl.block.stale = true; if (sl.sky) sl.sky.stale = true; } } this.needs = true; }));
  }
  /** Hide or restore procedural buildings inside their tiles; only a tile built without a span for one is rebuilt. */
  private swap(ids: string[]) {
    if (this.o.fixedLod !== undefined) return;
    const touched = new Set<Cell>();
    for (const id of ids) {
      const c = this.cells.get(this.index.entries.get(id)!.src.tile); if (!c) continue;
      const sl = c.slices.find((s) => s.ids.includes(id)); if (!sl) continue;
      const on = !this.hero!.replaced.has(id);
      for (const q of [c, sl.block, sl.sky]) {
        if (!q) continue;
        if (q.omitted?.has(id)) { if (on) { q.stale = true; this.needs = true; } continue; }
        if (q.mesh && !q.mesh.setPartVisible(id, on)) { q.stale = true; this.needs = true; }
      }
      touched.add(c);
    }
    for (const c of touched) if (c.lod >= 0 && c.spill) this.light(c);
  }
  private log(e: typeof buildErrors) { if (this.stats.errors.length < 50) { this.stats.errors.push(...e); console.warn('[buildings] kit errors', e.slice(0, 3)); } }

  private dist(c: Cell, size = 256) { return tileDist(this.focus.x, this.focus.y, this.focus.z, c.x, c.z, size); }

  /** Call every frame with the streaming focus. */
  update(x: number, y: number, z: number) {
    this.patches.update(x, z);
    this.mats.close.update(x, y, z);
    this.mats.pumpText(2.5);
    this.hero?.update(x, y, z);
    this.modules?.update(x, y, z);
    if (!this.needs && Math.hypot(x - this.focus.x, z - this.focus.z, y - this.focus.y) < 12) return;
    this.focus.set(x, y, z); this.needs = false;
    const [near, mid] = this.lodDist;
    for (const k of this.skies) k.want = -1;
    for (const c of this.cells.values()) {
      const d = this.dist(c);
      if (this.o.fixedLod !== undefined) { c.want = this.o.fixedLod; for (const sl of c.slices) sl.want = c; continue; }
      c.want = -1;
      const lod0 = d < near + (c.lod === 0 ? 25 : 0);
      for (const sl of c.slices) {
        const reach = midReach(sl.tier, mid), held = sl.want !== null;
        if (!lod0 && d >= reach + (held ? hysteresis(reach) : 0)) { sl.want = null; continue; }
        if (sl.sky && d >= mid + (sl.want === c ? hysteresis(mid) : 0)) { sl.want = sl.sky; sl.sky.want = 1; }
        else { sl.want = c; c.want = lod0 ? 0 : 1; }
      }
    }
    this.show();
    const q: [number, Cell][] = [];
    for (const c of this.cells.values()) this.plan(c, this.dist(c), q);
    for (const k of this.skies) this.plan(k, this.dist(k, 512) * 0.8, q);
    for (const b of this.blocks) this.plan(b, this.dist(b, 1024) + near, q);
    this.queue = q.sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    this.pump();
  }
  private plan(c: Cell, d: number, q: [number, Cell][]) {
    if (c.want < 0) { c.stale = false; if (c.lod >= 0 && !c.slices.some((sl) => sl.shown === c)) this.drop(c); return; }
    if (!c.busy && (c.want !== c.lod || c.stale)) q.push([d, c]);
  }
  /** Give each slice to its wanted mesh, holding the previous one until that mesh has loaded. */
  private show() {
    for (const sl of this.slices) {
      const w = sl.want ?? sl.block;
      sl.shown = w && w.lod >= 0 ? w : sl.shown && sl.shown.lod >= 0 ? sl.shown : sl.want && sl.block && sl.block.lod >= 0 ? sl.block : null;
      for (const c of [sl.cell, sl.sky, sl.block]) c?.mesh?.setRangeVisible(sl.key, sl.shown === c);
    }
  }
  private spare: SpareWorkers<Worker> | null = null;
  private pump() {
    this.spare?.demand(this.queue.length);
    const cap = Math.max(1, this.pool.length * 2);
    while (this.inflight < cap && this.queue.length && !this.disposed) {
      const c = this.queue.shift()!; if (c.want < 0 || c.busy) continue;
      this.start(c);
    }
    this.patches.pump();
  }
  private settleCheck() {
    this.stats.pending = this.inflight + this.queue.length + this.patches.pending;
    if (!this.stats.pending) void this.mats.ready.then(() => { if (!this.stats.pending) { this.mats.close.update(this.focus.x, this.focus.y, this.focus.z); this.resolveReady(); for (const r of this.idle.splice(0)) r(); } });
  }
  private send<T>(m: Extract<WorkMsg, { job: number }>): Promise<T | null> {
    const p = this.pool.reduce((a, b) => (b.busy < a.busy ? b : a)); p.busy++;
    return new Promise((r) => { this.waiters.set(m.job, r); p.w.postMessage({ ...m, rooms: roomsHeld() }); });
  }
  private async buildPatch(j: PatchJob): Promise<PatchData | null> {
    if (this.disposed) return null;
    if (this.pool.length) return this.send<PatchData>({ t: 'patch', job: ++this.job, ...j });
    await new Promise((r) => setTimeout(r, 0));
    const d = buildPatch(j.ids.map((id) => ({ ...this.index.visual(id, j.mods[id]?.look), mod: j.mods[id] })), j.spans, j.ox, j.oz, this.index.reg, j.detail, j.level);
    if (buildErrors.length) this.log(buildErrors.splice(0));
    return d;
  }
  /**
   * Resolves when all tiles wanted for the current focus are in place, with hero batches and signs finished.
   * `live` marks the routine wait during play, which leaves that work spread over later frames.
   */
  settle(timeoutMs = 60000, flushText = true, live = false): Promise<void> {
    const fin = () => { if (!live) this.hero?.flush(); };
    if (!this.hero?.loadingStarted || this.hero.pace?.loading) return this.settleTiles(timeoutMs, flushText).then(fin);
    const h = this.hero, wait = new Promise<void>((r) => { const t = setTimeout(r, timeoutMs); void h.settle(live).finally(() => { clearTimeout(t); r(); }); });
    // heroes that arrived after the wait, or changed while tiles settled, are finished too
    return Promise.all([wait, this.settleTiles(timeoutMs, flushText)]).then(() => this.settleTiles(timeoutMs, flushText)).then(fin);
  }
  /** Finishes deferred hero work at once. */
  finish() { this.hero?.flush(); }
  private settleTiles(timeoutMs: number, flushText: boolean): Promise<void> {
    this.needs = true; this.update(this.focus.x, this.focus.y, this.focus.z);
    const fin = () => { if (flushText) { this.mats.pumpText(1e9); this.mats.close.snap(); } };
    if (!this.stats.pending) { fin(); return this.mats.ready; }
    return new Promise((r) => { const t = setTimeout(r, timeoutMs); this.idle.push(() => { clearTimeout(t); fin(); r(); }); });
  }
  private async start(c: Cell) {
    c.busy = true; c.stale = false; this.inflight++;
    if (this.hero) await this.hero.catalogue;
    if (this.modules && c.want === 0) await this.modules.ready;
    await roomsReady(this.o.level ?? 1);
    const lod = c.want as Lod, quality = tierQuality(this.o.level ?? 1);
    const hero = this.o.fixedLod === undefined ? this.hero : null, omitted = new Set<string>();
    const groups = c.slices.map((sl) => {
      let ids = this.o.fixedLod !== undefined ? this.index.tileIds(sl.tile).filter((id) => !this.o.only || this.o.only(id)) : sl.ids.filter((id) => !this.index.entries.get(id)!.excluded);
      let toggle: string[] | undefined;
      if (hero?.candidates.size) {
        // near tiles skip what is already replaced; coarser ones keep a span so distant fallback is instant
        if (lod === 0) ids = ids.filter((id) => !hero.replaced.has(id) || (omitted.add(id), false));
        toggle = ids.filter((id) => hero.candidates.has(id)); if (!toggle.length) toggle = undefined;
      }
      const mods: Record<string, Mod> = {}; for (const id of ids) { const m = this.index.modFor(id); if (m) mods[id] = m; } return { key: sl.key, ids, mods, toggle };
    });
    let d: MeshData | null = null;
    const close = this.closeOn ? 'split' as const : false;
    if (this.pool.length) {
      d = await this.send<MeshData>({ t: 'build', job: ++this.job, lod, ox: c.x, oz: c.z, quality, close, groups });
    } else {
      await new Promise((r) => setTimeout(r, 0));
      d = buildBlock(groups.map((g) => ({ key: g.key, items: g.ids.map((id) => ({ ...this.index.visual(id, g.mods[id]?.look), mod: g.mods[id], toggle: g.toggle?.includes(id) })) })), lod, c.x, c.z, this.index.reg, quality, close);
      if (buildErrors.length) this.log(buildErrors.splice(0));
    }
    await this.mats.ready;
    c.busy = false; this.inflight--;
    if (this.disposed) return;
    if (c.want >= 0) {
      for (const r of c.rel.splice(0)) r();
      this.drop(c, true);
      c.lod = lod; c.omitted = omitted; c.spill = d?.spill ?? [];
      for (const id of omitted) if (!this.hero!.replaced.has(id)) c.stale = true;
      if (d && d.idx.length) {
        c.mesh = this.mats.createTile(d, (this.o.shadows ?? true) && lod < 2 && !c.key.startsWith('sky'), (id) => this.index.getOpenMode(id), true);
        c.mesh.group.name = `buildings:${c.key}:${lod}`;
        if (d.modules) this.modules?.attach(c.mesh, d, this.o.shadows ?? true);
        if (d.parts) for (const id in d.parts) if (this.hero!.replaced.has(id)) c.mesh.setPartVisible(id, false);
        this.root.add(c.mesh.group); this.stats.tiles++; this.stats.tris += c.mesh.tris; this.stats.bytes += c.mesh.bytes;
        if (d.spans) {
          let k = 0;
          const src = groups.flatMap((g) => g.ids.map((id) => { const s = this.index.entries.get(id)!.src; return { id, poly: s.poly, c: s.c, mod: g.mods[id], k: k++, alone: s.area > 3000 }; }));
          c.patches = this.patches.add(c.mesh, src, d.spans, c.x, c.z, tileDetail(k, quality), this.o.tier ?? this.o.level ?? 1);
          this.patches.update(this.focus.x, this.focus.z);
        }
      }
      this.show();
      for (const sl of c.slices) for (const o of [sl.cell, sl.sky]) if (o && o !== c && o.want < 0 && o.lod >= 0 && !o.slices.some((x) => x.shown === o)) this.drop(o);
      this.light(c);
    }
    this.needs = true;
    if (c.stale || (c.want >= 0 && c.want !== c.lod)) this.update(this.focus.x, this.focus.y, this.focus.z); else { this.needs = false; this.pump(); }
  }
  private light(c: Cell) {
    for (const r of c.rel.splice(0)) r();
    const lod = c.lod, spill = (c.spill ?? []).filter((l) => !l.owner || !this.hero?.replaced.has(l.owner));
    if (lod === 0 && !this.o.only) this.extras(c, spill);
    if (spill.length && !this.o.only && !c.key.startsWith('sky')) c.rel.push(addLights(spill.slice().sort((p, q) => q.intensity - p.intensity).slice(0, lod ? 40 : 80).map((l) => ({ position: { x: l.pos[0], y: l.pos[1], z: l.pos[2] }, direction: { x: l.dir[0], y: l.dir[1], z: l.dir[2] }, cone: 1.25, color: l.color, intensity: l.intensity, range: l.range, preset: 'shop' as const }))));
  }
  private extras(c: Cell, own: SpillLight[]) {
    c.rel.push(addLights(this.index.lightEmitters(c.key).filter((l) => !this.hero?.covers(l.position[0], l.position[2])).filter((l) => l.kind === 'void-deck' || !own.some((s) => Math.hypot(s.pos[0] - l.position[0], s.pos[2] - l.position[2]) < 12)).slice(0, 60).map((l) => ({ position: { x: l.position[0], y: l.position[1], z: l.position[2] }, color: l.color, range: l.radius, preset: l.kind === 'arcade' || l.kind === 'void-deck' ? 'arcade' as const : 'shop' as const }))));
    for (const a of this.index.arcadesInTile(c.key).slice(0, 40)) c.rel.push(addShelter(a.footprint, a.topY));
  }
  private drop(c: Cell, swap = false) {
    if (!swap) { for (const r of c.rel.splice(0)) r(); for (const sl of c.slices) if (sl.shown === c) sl.shown = null; }
    if (c.patches) { this.patches.drop(c.patches); c.patches = undefined; }
    if (c.mesh) { this.stats.tiles--; this.stats.tris -= c.mesh.tris; this.stats.bytes -= c.mesh.bytes; c.mesh.dispose(); c.mesh = null; }
    c.lod = -1; c.spill = undefined; c.omitted = undefined;
  }
  /** Engine-driven environment. */
  syncEnv(night: number, wet: number, sun: { x: number; y: number; z: number }) { if (!this.envLock) this.mats.setEnv(night, wet, sun.x, sun.y, sun.z); }
  setEnvironment(e: { night?: number; wetness?: number } | null) {
    this.envLock = !!e; if (!e) return;
    if (e.night !== undefined) this.mats.env.value.x = e.night;
    if (e.wetness !== undefined) this.mats.env.value.y = e.wetness;
    this.mats.syncMode();
  }
  setScale(s: number, tier = this.o.tier) {
    this.hero?.reflections?.forget();
    if (this.hero) this.hero.scale = s;
    this.o.tier = tier;
    const lv = tier ?? this.o.level ?? 1, t = nearTier(lv), C = this.mats.close;
    this.lodDist = [lod0Reach(lv, s), LOD_MID * s];
    C.reach = closeReach(lv, s); C.budget = t.budget; C.castExtent = t.castExtent;
    this.needs = true;
  }
  setFrontageOpen(id: FrontageId, mode: OpenMode) { return this.index.setFrontageOpen(id, mode); }
  dispose() {
    this.disposed = true; this.hero?.dispose(); this.modules?.dispose(); for (const o of this.offs) o();
    this.spare?.stop();
    for (const p of this.pool) p.w.terminate();
    for (const c of [...this.cells.values(), ...this.skies, ...this.blocks]) this.drop(c);
    for (const m of this.horizon) m.dispose();
    this.root.removeFromParent();
  }
}

let current: BuildingsRuntime | null = null;
const waiters: ((r: BuildingsRuntime) => void)[] = [];
export function attachRuntime(r: BuildingsRuntime | null) { current = r; if (r) for (const w of waiters.splice(0)) w(r); }
/** The live runtime, or null before the buildings system has started. */
export const getBuildingsRuntime = () => current;
export const whenBuildingsRuntime = () => (current ? Promise.resolve(current) : new Promise<BuildingsRuntime>((r) => waiters.push(r)));
