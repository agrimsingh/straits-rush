/** Builds the dense kit for one layout, swaps out the stock plants it replaces and drives it. */
import { Group, Sphere, Vector3, type Camera, type InstancedMesh, type Material, type Object3D } from 'three';
import { AssetError, assetIO, hasCustomReader, isNotFound, type AssetPack } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { levelOf, type VegDriver } from '../runtime/driver';
import { denseHolds } from './gate';
import { dropPlan, hideReplaced, PALM, planReplaced, replacer, rescanGardens, type Replaced } from './hide';
import { Anchors, areaOf, footprint, mid, readLayout, type LayoutInput } from './layout';
import { guardRoute, seatOn, type Route } from './route';
import { breathe, brokenShader, Jobs, materialsOf, nextFrame, within } from './stream';
import { PALM_FORMS, type ClearWhat, type DenseBed, type DenseClear, type DenseInstance, type DenseLayout, type DenseModule, type DensePartName, type DenseStats, type DenseTree, type V3 } from './types';
import { denseRearrange } from './zones';

export const DENSE_DIR = 'vegetation/dense/';
export const layoutPath = (track: string) => `${DENSE_DIR}layout/${track}.json`;

const found = import.meta.glob<Partial<DenseModule>>(['./trees/index.ts', './hedges/index.ts', './palms/index.ts']);
export const PARTS: DensePartName[] = ['trees', 'hedges', 'palms'];
export const hasPart = (p: DensePartName) => !!found[`./${p}/index.ts`];
export const isPalm = (form: string) => PALM_FORMS.includes(form) || /palm|bamboo/.test(form);

/** Share of the view each part may fill at medium. */
const BUDGET: Record<DensePartName, { tris: number; draws: number }> = { trees: { tris: 300e3, draws: 10 }, hedges: { tris: 150e3, draws: 5 }, palms: { tris: 100e3, draws: 4 } };
const SCALE = [0.5, 1, 1.4, 1.8, 2.4];
/** Forms only drawn by a part that lists them. */
const OPT_IN = /palm|bamboo|^grass$/;
/** A part drawing this many times its budget for several seconds in live play gives way to stock. */
const RUNAWAY = 3, RUNAWAY_CHECKS = 12;

export interface HostOptions {
  parts?: DensePartName[];
  /** Keep stock plants under the layout. */
  keepStock?: boolean;
  /** Derive replaced areas from the plants themselves when the layout lists none. */
  autoClear?: boolean;
  /** Hide every plant inside the cleared areas. */
  clearAll?: boolean;
  /** Racing surface to keep clear. */
  route?: Route | null;
  /** Whether entries marked with `zone` are drawn by `part`. Default: all are. */
  zoneOn?: (zone: string, part: DensePartName) => boolean;
  /** Build without showing; `setActive(true)` reveals. */
  hidden?: boolean;
  timeoutMs?: number;
  /** Triangle budget for every part, in place of the usual share. */
  budget?: number;
  /** Leave this kit's trees out of `denseShown`. */
  unlisted?: boolean;
  /** Override discovered modules. */
  modules?: Partial<Record<DensePartName, DenseModule>>;
}

interface Live { name: DensePartName; inst: DenseInstance; replaced: Replaced; undo: (() => void) | null; count: number; budget: number; ctl: AbortController; jobs: Jobs; mats: Set<Material>; over: number; ms: number; trees?: DenseTree[]; beds?: DenseBed[] }

export interface DenseReport { track: string; tris: number; draws: number; texMB: number; hidden: number; loadMs: number; parts: Record<string, DenseStats & { count: number }>; skipped: Record<string, string>; errors: string[]; route?: { dropped: number; raised: number; seated?: number } }

interface Sharing { owner(t: DenseTree): DensePartName; shared: Anchors | null; on(e: { zone?: string }, n: DensePartName): boolean }

/** Height of embankments the track built, once its dressing is up. */
export const madeGroundOf = (ctx: WorldContext) => ctx.services?.get<{ madeGround?: (x: number, z: number) => number } | undefined>('trackside')?.madeGround;

const hosts = new Set<DenseHost>();
/** Triangles the live kits draw, which the stock renderer leaves room for. */
export function denseTris() { let n = 0; for (const h of hosts) if (h.active) n += h.tris; return n; }
/** Lets another layer patch kit materials before they compile. */
export const denseHook = { prepare: null as ((o: Object3D) => void) | null };
/** Parts now shown, with the plants each kept. */
export const denseShown = () => [...hosts].filter((h) => h.active).flatMap((h) => h.shown());

const quiet = (i: DenseInstance | null | undefined) => { try { i?.dispose?.(); } catch (e) { console.warn('[vegdense]', e); } };
const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export class DenseHost {
  readonly root = new Group();
  private inner = new Group();
  active = true;
  tris = 0;
  readonly level: number;
  private live: Live[] = [];
  private building = new Set<AbortController>();
  private skipped: Record<string, string> = {};
  private errors: string[] = [];
  private loadMs = 0;
  private gone = false;
  private frames = 0;
  private at = new Vector3(1e9, 0, 0);
  private dir = new Vector3();
  private tmp = new Vector3();
  private fov = 0;
  private guarded?: { dropped: number; raised: number; seated?: number };
  /** The embankments this build was seated on. */
  made?: (x: number, z: number) => number;
  private readonly holds: boolean;

  constructor(private ctx: WorldContext, private veg: VegDriver, readonly layout: DenseLayout, private o: HostOptions = {}) {
    this.root.name = `vegetation-dense-${layout.track}`;
    this.root.userData.perfLayer = 'vegetation';
    this.level = levelOf(ctx.quality);
    this.holds = denseHolds(ctx.params);
    this.active = !o.hidden;
    this.inner.visible = this.active;
    this.root.add(this.inner);
  }

  private get camera(): Camera { return this.veg.view?.camera ?? this.ctx.camera; }
  get count() { return this.live.length; }
  // Withheld trees stay listed and stands that replace them list none, so lamps placed from this list keep their places.
  shown() { return this.live.map((l) => ({ part: l.name, object: l.inst.object, trees: this.o.unlisted ? [] : l.trees ?? [], beds: l.beds ?? [] })); }
  private skip: ((t: DenseTree) => boolean) | null = null;
  /** Stop drawing some trees while keeping the stock plants they replaced hidden. */
  withhold(skip: ((t: DenseTree) => boolean) | null) { this.skip = skip; for (const l of this.live) l.inst.withhold?.(skip); this.measure(); this.refresh(); }

  /** Build every part. Each appears when ready; one that fails leaves its stock plants in place. */
  async load() {
    const t0 = performance.now(), L = this.layout;
    const clear = L.clear.length || !this.o.autoClear ? L.clear : footprint(L.trees, L.beds);
    let trees = L.trees, beds = L.beds, dropped: (DenseTree | DenseBed)[] = [], listed: { trees: DenseTree[]; beds: DenseBed[] } | null = null;
    if (this.o.route) {
      this.made = madeGroundOf(this.ctx);
      const seat = this.made ? seatOn(this.made, trees, beds) : null;
      if (seat) ({ trees, beds } = seat);
      const g = guardRoute(this.o.route, trees, beds);
      ({ trees, beds, dropped } = g);
      this.guarded = { dropped: dropped.length, raised: g.raised, ...(seat?.lifted ? { seated: seat.lifted } : {}) };
      const move = denseRearrange();
      if (move) { listed = { trees, beds }; ({ trees, beds } = move(trees, beds)); }
    }
    const ground = (x: number, z: number) => {
      const y = this.veg.field.groundAt(x, z), m = madeGroundOf(this.ctx)?.(x, z) ?? -Infinity;
      return m > y || (Number.isFinite(m) && !Number.isFinite(y)) ? m : y;
    };
    this.follow();
    this.ctx.cityRoot.add(this.root);
    hosts.add(this);
    const reach = reachOf(L);
    const limit = this.o.timeoutMs ?? (this.holds ? 90000 : 30000);
    const has = (n: DensePartName) => (this.o.modules ? !!this.o.modules[n] : hasPart(n));
    const load = (n: DensePartName): Promise<Partial<DenseModule> | undefined> => (this.o.modules ? Promise.resolve(this.o.modules[n]) : has(n) ? within(found[`./${n}/index.ts`](), limit, 'loading') : Promise.resolve(undefined));
    // Palm forms belong to the palms part. Without one, a trees part that lists them keeps them.
    const split = has('palms') || L.trees.some((t) => isPalm(t.form));
    let legacy: Set<string> | null = null;
    if (split && !has('palms') && has('trees')) {
      const m = await load('trees').catch(() => undefined);
      legacy = new Set((m?.forms ?? []).filter(isPalm));
    }
    const owner = (t: DenseTree): DensePartName => (isPalm(t.form) && !legacy?.has(t.form) ? 'palms' : 'trees');
    const shared = new Anchors();
    for (const t of L.trees) shared.add(t.pos, PARTS.indexOf(owner(t)));
    const on = (e: { zone?: string }, n: DensePartName) => !e.zone || !this.o.zoneOn || this.o.zoneOn(e.zone, n);
    const ctxOf = { owner, shared: split ? shared : null, on };
    await Promise.all(PARTS.map(async (name) => {
      const isTrees = name !== 'hedges', total = isTrees ? L.trees.filter((t) => owner(t) === name).length : L.beds.length;
      if (name === 'palms' && !total) return;
      if (this.o.parts && !this.o.parts.includes(name)) { this.skipped[name] = 'off'; return; }
      if (!total) { this.skipped[name] = 'empty'; return; }
      let inst: DenseInstance | null = null;
      const ctl = new AbortController(), jobs = new Jobs(() => this.tmp.setFromMatrixPosition(this.camera.matrixWorld));
      this.building.add(ctl);
      const p0 = performance.now();
      try {
        const mod = await load(name);
        if (!mod?.build) { this.skipped[name] = 'missing'; return; }
        const ok = mod.forms ? new Set(mod.forms) : null;
        const takes = (e: { form: string; zone?: string }) => on(e, name) && (ok ? ok.has(e.form) : name === 'palms' || !OPT_IN.test(e.form));
        const mine = (t: DenseTree) => owner(t) === name;
        const out: (DenseTree | DenseBed)[] = dropped.filter((e) => ('pos' in e ? isTrees && mine(e) : !isTrees));
        const myTrees = isTrees ? trees.filter((t) => mine(t) && (takes(t) || (out.push(t), false))) : [];
        const myBeds = isTrees ? [] : beds.filter((b) => takes(b) || (out.push(b), false));
        if (!myTrees.length && !myBeds.length) { this.skipped[name] = 'no supported forms'; return; }
        // In live play the second part starts a few frames later.
        if (!this.holds) for (let i = 0; i < PARTS.indexOf(name) * 4; i++) await nextFrame();
        const bundle = await within(mountBundle(name), limit, 'bundle');
        if (this.gone) return;
        held.set(name, (held.get(name) ?? 0) + 1);
        const b = BUDGET[name], budget = Math.round((this.o.budget ?? b.tris) * SCALE[this.level]);
        const built = Promise.resolve(mod.build({
          ctx: this.ctx, track: L.track, tier: budgetTier(this.ctx.quality), level: this.level, trees: myTrees, beds: myBeds, dir: `${DENSE_DIR}${name}/`,
          budget: { tris: budget, draws: b.draws }, ground,
          focus: this.focus(), signal: ctl.signal,
          stream: {
            omni: () => (this.ctx.views?.length ?? 1) > 1,
            scale: () => this.ctx.services?.get<{ knobs?: { vegetationBudget?: number } }>('perfBudget')?.knobs?.vegetationBudget ?? 1,
            later: (at, job) => jobs.add(at, job),
            breathe: () => (this.holds ? Promise.resolve() : breathe()),
            warm: async (o) => { this.prepare(o, reach); await this.prewarm(o); const l = this.live.find((x) => x.ctl === ctl); if (l) materialsOf(o, l.mats); },
            reshadow: () => this.reshadow(),
          },
        }));
        // Hold the bundle's bytes only while building; later reads fetch just their range.
        const free = () => { const n = held.get(name)! - 1; held.set(name, n); if (!n) bundle?.unload(); };
        built.then(free, free);
        inst = await within(built, limit, 'build', quiet);
        if (!inst?.object?.isObject3D) throw new Error('build returned no object');
        if (this.gone) { quiet(inst); return; }
        let keptT = myTrees, keptB = myBeds;
        if (inst.declined?.length) {
          const no = new Set(inst.declined);
          for (const e of [...myTrees, ...myBeds]) if (no.has(e.id)) out.push(e);
          keptT = myTrees.filter((t) => !no.has(t.id)); keptB = myBeds.filter((e) => !no.has(e.id));
        }
        if (listed) {
          if (isTrees) keptT = listed.trees.filter((t) => mine(t) && takes(t) && !inst!.declined?.includes(t.id));
          else keptB = listed.beds.filter((b) => takes(b) && !inst!.declined?.includes(b.id));
        }
        const count = keptT.length + keptB.length;
        if (!count) { this.skipped[name] = 'declined'; quiet(inst); jobs.stop(); return; }
        if (!this.holds) await breathe();
        this.prepare(inst.object, reach);
        inst.object.updateMatrixWorld(true);
        this.camera.updateMatrixWorld();
        inst.update?.(this.camera, 0);
        inst.stats?.();
        if (this.holds) await this.settleOne(inst, jobs);
        const warming = this.prewarm(inst.object);
        let replaced: Replaced | null = null;
        if (!this.holds && !this.o.keepStock) {
          // Work out what this part replaces while its shaders compile.
          await breathe();
          replaced = this.replaced(name, clear, keptT, keptB, out, ctxOf);
          await planReplaced(this.veg.field, replaced, breathe);
        }
        await warming;
        if (this.gone) { quiet(inst); jobs.stop(); return; }
        const mats = materialsOf(inst.object);
        const bad = brokenShader(this.ctx.renderer, mats);
        if (bad) throw new Error(`shader '${bad}' failed to compile`);
        replaced ??= this.replaced(name, clear, keptT, keptB, out, ctxOf);
        const l: Live = { name, inst, replaced, undo: null, count, budget, ctl, jobs, mats, over: 0, ms: Math.round(performance.now() - p0), trees: keptT, beds: keptB };
        this.live.push(l);
        if (this.skip) inst.withhold?.(this.skip);
        this.inner.add(inst.object);
        inst.object.updateMatrixWorld(true);
        if (this.active) { this.mask(l); this.measure(); this.refresh(); }
      } catch (e) {
        ctl.abort(); jobs.stop();
        const l = inst && this.live.find((x) => x.inst === inst);
        if (l) { this.drop(l); this.refresh(); } else quiet(inst);
        if (!this.gone) this.fail(name, e);
      } finally { this.building.delete(ctl); }
    }));
    for (const l of this.live) dropPlan(l.replaced);
    this.loadMs = Math.round(performance.now() - t0);
    return this;
  }

  private focus(): V3 {
    const r = this.ctx.race, p = r?.pose?.(r.focus)?.pos;
    if (p && !this.ctx.params.manual) return [p.x, p.y, p.z];
    const e = this.camera.getWorldPosition(this.tmp);
    return [e.x, e.y, e.z];
  }

  private replaced(name: DensePartName, clear: DenseClear[], trees: DenseTree[], beds: DenseBed[], out: (DenseTree | DenseBed)[], c: Sharing): Replaced {
    const isTrees = name !== 'hedges', what: ClearWhat = isTrees ? 'trees' : 'understory';
    clear = clear.filter((e) => c.on(e, name));
    const anchors = new Anchors();
    for (const t of trees) anchors.add(t.pos, /palm/.test(t.form) ? PALM : 0);
    for (const b of beds) for (let i = 0; i < b.inner.length; i++) anchors.add(mid(b, i));
    const outT = out.filter((e): e is DenseTree => 'pos' in e), outB = out.filter((e): e is DenseBed => 'inner' in e);
    let mine = clear;
    if (out.length) {
      // Areas that only served withheld plants are left alone.
      const kept = new Anchors(), lost = new Anchors();
      for (const p of [...trees.map((t) => t.pos), ...beds.flatMap((b) => b.inner.map((_, i) => mid(b, i)))]) kept.add(p);
      for (const p of [...outT.map((t) => t.pos), ...outB.flatMap((b) => b.inner.map((_, i) => mid(b, i)))]) lost.add(p);
      mine = clear.filter((c) => !lost.inside(c.polygon) || kept.inside(c.polygon));
    }
    const except = out.length ? footprint(outT, outB, true) : [];
    const area = (w: ClearWhat) => {
      const a = areaOf(mine, w);
      if (out.length && a.size) a.except = areaOf(except, w);
      return a;
    };
    // Grass clearing in a layout without beds follows the trees.
    const grass = !isTrees || (name === 'trees' && !this.layout.beds.length) ? area('grass') : undefined;
    const r: Replaced = { [what]: area(what), grass, anchors: this.o.clearAll ? undefined : anchors };
    if (isTrees && c.shared) r.share = { all: c.shared, mine: PARTS.indexOf(name), palms: name === 'palms' };
    if (name === 'palms') {
      r.palms = areaOf(clear, 'palms');
      if (out.length && r.palms.size) r.palms.except = areaOf(except, 'trees');
    }
    return r;
  }

  private prepare(root: Object3D, reach: Sphere) {
    denseHook.prepare?.(root);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      o.userData.perfLayer ??= 'vegetation';
      o.userData.noMerge = true;
      const m = o as InstancedMesh;
      // Shadow cascades test bounds even for meshes that cull themselves, and refilled instances leave those stale.
      if (m.isMesh && !m.frustumCulled && m.castShadow) {
        const s = reach.clone();
        s.center.applyMatrix4(m.matrixWorld.clone().invert());
        if (m.isInstancedMesh) m.boundingSphere ??= s;
        else if (m.geometry) m.geometry.boundingSphere = s;
      }
    });
  }

  /** Whether every shadow-casting light rests, as the sun does at night on medium. */
  private shadowsRest() {
    let any = false;
    for (const o of this.ctx.scene.children as (Object3D & { isLight?: boolean; shadow?: { autoUpdate: boolean; needsUpdate: boolean } })[]) {
      if (!o.isLight || !o.castShadow) continue;
      if (!o.shadow || o.shadow.autoUpdate || o.shadow.needsUpdate) return false;
      any = true;
    }
    return any;
  }

  private async prewarm(o: Object3D) {
    const p = this.ctx.services?.get<{ prewarm(o: Object3D, opts: { timeoutMs: number; shadows: boolean }): Promise<unknown> }>('perfPrewarm');
    // In play, giving up early only moves the compile into a frame.
    const ms = this.holds ? 8000 : 15000;
    // Shadow shaders wait while the night is fixed and casts none.
    const rest = !this.holds && !this.ctx.env?.timeScale && this.shadowsRest();
    // Keep the automatic warmer off meshes that are drawn only for their shadows.
    if (rest) o.traverse((c) => { if (c.castShadow && c.userData.casterOnly) c.userData.noPrewarm = true; });
    try {
      if (p) await within(Promise.resolve(p.prewarm(o, { timeoutMs: ms, shadows: !rest })), ms + 2000, 'prewarm');
      else await within(Promise.resolve(this.ctx.renderer.compileAsync(o, this.camera, this.ctx.scene)), this.holds ? ms : 5000, 'prewarm');
    } catch (e) { console.warn('[vegdense] prewarm failed', e); }
  }

  private async settleOne(inst: DenseInstance, jobs: Jobs) {
    await within((async () => { await jobs.drain(); await inst.settle?.(); await jobs.drain(); })(), 30000, 'settling').catch((e) => console.warn('[vegdense]', e));
    inst.update?.(this.camera, 0);
  }

  /** Resolves once the current view is complete. */
  async settle() {
    this.update(0);
    for (const l of [...this.live]) {
      try { await this.settleOne(l.inst, l.jobs); } catch (e) { this.lose(l, e); }
    }
    this.check(); this.measure();
  }

  private fail(name: string, e: unknown) {
    const msg = `${name}: ${(e as Error)?.message ?? e}`;
    this.errors.push(msg);
    console.error('[vegdense]', e);
    this.ctx.events.emit('error', { source: 'vegdense', message: msg });
  }

  private mask(l: Live) { if (!this.o.keepStock) l.undo = hideReplaced(this.veg.field, l.replaced, () => this.camera, this.ctx.scene); }

  private reshadow() {
    for (const o of this.ctx.scene.children) (o as any).shadow?.invalidate?.();
    this.ctx.renderer.shadowMap.needsUpdate = true;
  }
  private refresh() { this.veg.view?.snap(); this.reshadow(); }

  /** Share the stock layer's visibility. */
  private follow() { this.root.visible = this.veg.view?.root?.visible ?? this.ctx.surfaceVisible !== false; }

  private read(l: Live): DenseStats {
    try { return l.inst.stats?.() ?? { tris: 0, draws: 0, texMB: 0 }; } catch (e) { this.lose(l, e); return { tris: 0, draws: 0, texMB: 0 }; }
  }
  private measure() { this.tris = 0; for (const l of [...this.live]) this.tris += finite(this.read(l).tris); }

  private check() {
    for (const l of [...this.live]) {
      materialsOf(l.inst.object, l.mats);
      const bad = brokenShader(this.ctx.renderer, l.mats);
      if (bad) { this.lose(l, new Error(`shader '${bad}' failed to compile`)); continue; }
      if (this.holds) continue;
      l.over = finite(this.read(l).tris) > l.budget * RUNAWAY ? l.over + 1 : 0;
      if (l.over >= RUNAWAY_CHECKS) this.lose(l, new Error(`draws over ${RUNAWAY}x its triangle budget`));
    }
    if ((this.holds || this.frames % 120 === 6) && rescanGardens()) this.reshadow();
  }

  update(dt: number) {
    this.follow();
    if (!this.active || !this.live.length || !this.root.visible) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    this.at.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(this.dir);
    this.fov = cam.projectionMatrix.elements[5];
    for (const l of [...this.live]) {
      try { l.inst.update?.(cam, dt); } catch (e) { this.lose(l, e); }
    }
    const f = this.frames++;
    if (f % 10 === 0) this.measure();
    if (f % 30 === 5) this.check();
  }

  /** Before drawing: catch up when the camera was moved after the frame update. */
  beforeDraw(cam: Camera) {
    this.follow();
    if (cam !== this.camera || !this.live.length || !this.active) return;
    this.tmp.setFromMatrixPosition(cam.matrixWorld);
    if (this.tmp.distanceToSquared(this.at) < 0.01 && cam.getWorldDirection(this.tmp).dot(this.dir) > 0.9999 && Math.abs(cam.projectionMatrix.elements[5] - this.fov) < 1e-3) return;
    this.update(0); this.measure();
  }

  private lose(l: Live, e: unknown) {
    if (!this.live.includes(l)) return;
    this.drop(l); this.fail(l.name, e); this.measure(); this.refresh();
  }

  private drop(l: Live) {
    l.undo?.(); l.undo = null;
    l.ctl.abort(); l.jobs.stop();
    l.inst.object.removeFromParent();
    this.live = this.live.filter((x) => x !== l);
    quiet(l.inst);
  }

  /** Switch between the kit and the stock planting it replaces. */
  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on; this.inner.visible = on;
    for (const l of this.live) { l.undo?.(); l.undo = null; if (on) this.mask(l); }
    if (on) { this.update(0); this.measure(); }
    this.refresh();
  }

  stats(): DenseReport {
    const parts: DenseReport['parts'] = {};
    let tris = 0, draws = 0, texMB = 0, hidden = 0;
    const f = this.veg.field;
    for (const l of [...this.live]) {
      const s = this.read(l);
      parts[l.name] = { ...s, count: l.count, budget: l.budget, loadMs: l.ms };
      tris += finite(s.tris); draws += finite(s.draws); texMB += finite(s.texMB);
      const as = [l.replaced.trees, l.replaced.understory, l.replaced.palms].filter((a) => a?.size);
      if (!l.undo || !as.length) continue;
      const t = replacer(f, l.replaced);
      const b = [Math.min(...as.map((a) => a!.bounds[0])), Math.min(...as.map((a) => a!.bounds[1])), Math.max(...as.map((a) => a!.bounds[2])), Math.max(...as.map((a) => a!.bounds[3]))];
      const one = (i: number) => { if (f.d.hidden[i] && f.present(i) && t.plant(i)) hidden++; };
      f.forCells(b[0], b[1], b[2], b[3], (c) => { for (let i = c.start; i < c.end; i++) one(i); c.extra?.forEach(one); });
    }
    return { track: this.layout.track, tris, draws, texMB: +texMB.toFixed(2), hidden, loadMs: this.loadMs, parts, skipped: this.skipped, errors: this.errors, ...(this.guarded ? { route: this.guarded } : {}) };
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    for (const c of this.building) c.abort();
    const had = this.live.length > 0;
    for (const l of [...this.live]) this.drop(l);
    hosts.delete(this);
    this.root.removeFromParent();
    this.tris = 0;
    if (had) this.refresh();
  }
}

const held = new Map<string, number>();
const bundles = new Map<string, Promise<AssetPack | null>>();
/** What the layout lookup found, so hosts without an asset index need fewer probes. */
let shipped: { packed: boolean; names?: string[] } | null = null;
/** `?vegdensebundle=1` prefers bundles over loose files, to try them in development. */
const force = typeof location !== 'undefined' && new URLSearchParams(location.search).get('vegdensebundle') === '1';
const local = () => !force && (!!(import.meta as any).env?.DEV || hasCustomReader());
const bundlePath = (folder: string) => `${DENSE_DIR}${folder}.pack.bin`;

/**
 * Serve `vegetation/dense/<folder>/` from `vegetation/dense/<folder>.pack.bin` when that bundle
 * ships. Loose working files in the folder win. Resolves to the bundle in use, or null.
 */
export function mountBundle(folder: string): Promise<AssetPack | null> {
  let b = bundles.get(folder);
  if (!b) {
    b = findBundle(folder);
    bundles.set(folder, b);
    b.catch(() => bundles.delete(folder));
  }
  return b;
}
/** Drop mounted bundles. */
export function resetBundles() {
  for (const f of bundles.keys()) assetIO.unmount(bundlePath(f));
  bundles.clear(); shipped = null;
}

async function findBundle(folder: string): Promise<AssetPack | null> {
  const dir = `${DENSE_DIR}${folder}/`, file = bundlePath(folder);
  if (!hasCustomReader() && !/^https?:/.test(String((globalThis as any).location?.href ?? ''))) return null;
  const files = (await assetIO.index())?.files, listed = !!files && file in files;
  if (files && !force && Object.keys(files).some((f) => f.startsWith(dir))) return null;
  // A published index can predate the bundles, so only local builds trust its silence.
  if (files && !listed && local()) return null;
  if (folder !== 'layout' && shipped && !listed && (!shipped.packed || (shipped.names && !shipped.names.includes(folder)))) return null;
  try {
    return await assetIO.mount(file, dir, { mode: folder === 'layout' ? 'range' : 'whole' });
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

/** The layout of a track, or null when it has none. */
export async function loadLayout(track: string): Promise<DenseLayout | null> {
  const loose = () => assetIO.json<LayoutInput>(layoutPath(track));
  const packed = async () => {
    const b = await mountBundle('layout');
    shipped = { packed: !!b, names: b?.meta.bundles };
    return b;
  };
  const read = async (): Promise<LayoutInput> => {
    const files = (await assetIO.index())?.files;
    if (files ? layoutPath(track) in files || local() : local()) {
      try { const l = await loose(); if (!files) shipped ??= { packed: false }; return l; } catch (e) { if (!isNotFound(e)) throw e; }
      const b = await packed();
      if (!b) throw new AssetError(`asset not found: ${layoutPath(track)}`, 404);
      return b.json(`${track}.json`);
    }
    const b = await packed();
    return b ? b.json(`${track}.json`) : loose();
  };
  let raw: LayoutInput;
  try { raw = await within(read(), 20000, 'layout'); } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
  return raw ? readLayout(raw, track) : null;
}

function reachOf(L: DenseLayout) {
  const s = new Sphere().setFromPoints([...L.trees.map((t) => t.pos), ...L.beds.flatMap((b) => b.inner)].map((p) => new Vector3(...p)));
  s.radius = Math.max(0, s.radius) + 40;
  return s;
}
