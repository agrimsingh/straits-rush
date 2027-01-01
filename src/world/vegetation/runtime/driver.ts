/** Glue between the engine context and a VegRenderer: environment, grass and lifecycle. */
import type { DirectionalLight, HemisphereLight, IUniform, PerspectiveCamera } from 'three';
import type { WorldContext } from '../../../core/world-types';
import type { QualitySettings } from '../../../core/quality';
import { budgetTier, type BudgetTier } from '../../../perf/budgets';
import { host, syncVegUniforms, vegEnv } from '../core/env';
import type { CreateGrassField, GrassField } from '../core/grass';
import { extend, kernel, setHostExtend, type RenderKernel } from './bridge';
import { cachedGround } from './groundCache';
import { INFO, type VegField } from './field';
import { TrunkContact } from './trunkContact';
import { loadLibrary } from './library';
import { plantedVariants } from './usage';
import { overridesOn } from './reserved';
import { setsFor } from '../sitetrees/sets';
import { nearLook } from '../nearleaf';
import type { NearOnly } from '../nearleaf/gate';
import { DetailStream } from './detail';
import { bootTrace } from '../../../core/bootTrace';
import { VegRenderer, type VegSettings } from './renderer';
import type { SpeciesDef } from '../core/model';

const grassMods = import.meta.glob<{ createGrassField?: CreateGrassField }>('../grass/index.ts');

/** Most bytes of nearby detail fetched before play. */
const PRELOAD_BYTES = 1.2 * 1048576;

const TIERS: BudgetTier[] = ['low', 'medium', 'high', 'ultra', 'cinematic'];
/** 0 low … 3 ultra, 4 cinematic. Also the level `SpeciesDef.minLevel` is compared with. */
export const levelOf = (q: QualitySettings) => Math.max(0, TIERS.indexOf(budgetTier(q)));
export const settingsOf = (q: QualitySettings): VegSettings => ({ level: levelOf(q), distanceScale: q.distanceScale, shadows: q.shadows, farRadius: q.farRadius });

export function connectHost(ctx: WorldContext) {
  setHostExtend(ctx.materials.extend ? (m, o) => ctx.materials.extend!(m, o) : null);
  if (kernel?.extendMaterial) host.extend = (m, ext) => {
    extend(m, ext.id, (ext.uniforms ?? {}) as Record<string, IUniform>, ext.apply);
    if (m.name === 'veg-grass') for (const fn of kernel?.lookTuning?.decorators ?? []) fn(m, m.name);
    return m;
  };
}

function scanLights(ctx: WorldContext) {
  let sun: DirectionalLight | null = null, hemi: HemisphereLight | null = null;
  for (const o of ctx.scene.children) {
    if ((o as DirectionalLight).isDirectionalLight && !sun) sun = o as DirectionalLight;
    if ((o as HemisphereLight).isHemisphereLight) hemi = o as HemisphereLight;
  }
  return { sun: sun as DirectionalLight | null, hemi: hemi as HemisphereLight | null };
}

/** Order species by their nearest instance to the starting camera. */
function nearestFirst(field: VegField, at: { x: number; z: number }) {
  const best = new Float32Array(INFO.length).fill(1e12), d = field.d;
  for (let i = 0; i < d.n; i++) { const q = (d.x[i] - at.x) ** 2 + (d.z[i] - at.z) ** 2; if (q < best[d.sp[i]]) best[d.sp[i]] = q; }
  const by = new Map<string, number>(INFO.map((s, i) => [s.id, best[i]]));
  return (id: string) => by.get(id) ?? 1e12;
}

const overridesFor = (ctx: WorldContext) => (ctx.race ? overridesOn(ctx.race.track.def) : !ctx.params.track || overridesOn({ id: ctx.params.track }));

export class VegDriver {
  /** Match the models to the race now running. */
  followRace(track: { id: string; layout?: string }) { this.view?.setOverrides(overridesOn(track)); }
  private nearWanted = false;
  private nearLoad: Promise<void> | null = null;
  private deferNear = false;
  /** Show or hide near foliage, on every grown tree or `only` one set. Its atlas loads the first time it is wanted. */
  showNear(on: boolean, only: NearOnly | null = null): Promise<void> | undefined {
    const v = this.view, q = this.ctx.quality;
    this.nearWanted = on;
    if (!v) return;
    if (on) v.limitNear(only);
    if (v.near) { if (v.near.shown !== on) { v.near.shown = on; v.snap(); } return; }
    if (!on) return;
    if (!this.nearLoad) {
      const look = levelOf(q) >= 1 ? nearLook(this.ctx.params.raw.get('nearleaf')) : null;
      if (!look) return;
      this.nearLoad = this.ctx.track(v.addNearLeaf(this.ctx.renderer, look, Math.min(4, Math.max(2, q.anisotropy))).then(() => { if (v.near) { v.near.shown = this.nearWanted; v.snap(); } }));
    }
    // In live play the loading screen's settling waits for it, and it joins when ready after that.
    return this.deferNear ? undefined : this.nearLoad;
  }
  grass: GrassField | null = null;
  detail: DetailStream | null = null;
  private contact: TrunkContact | null = null;
  private lights: ReturnType<typeof scanLights> | null = null;
  private frames = 0;
  windOverride: [number, number] | null;

  constructor(readonly ctx: WorldContext, readonly field: VegField, readonly view: VegRenderer | null) {
    const w = ctx.params.raw.get('wind');
    this.windOverride = w !== null && isFinite(+w) ? [+w * 0.94, +w * 0.342] : null;
    vegEnv.quality = ctx.quality.tier;
    vegEnv.capture = ctx.params.manual;
    this.syncEnv(0);
    if (view) {
      view.camera = ctx.camera;
      view.triBudget = (Number(ctx.params.raw.get('vegtris')) || 0) * 1000;
      view.omni = ctx.views.length > 1;
      view.onFrame = (cam) => { const e = cam.matrixWorld.elements; syncVegUniforms({ x: e[12], y: e[13], z: e[14] }); this.contact?.update(e[12], e[14]); };
      field.setDensity(ctx.quality.density.vegetation);
    }
  }

  static async create(ctx: WorldContext, field: VegField, o: { test: boolean; grass: boolean; deferImpostors?: boolean; only?: (d: SpeciesDef) => boolean; city?: boolean }) {
    connectHost(ctx);
    let view: VegRenderer | null = null, contact: Record<string, number> = {};
    try {
      if (o.city) field.sync();
      const planted = o.city && field.d.n && ctx.params.raw.get('veghero') !== '1' ? plantedVariants(field.d) : undefined;
      const lib = await loadLibrary(ctx.renderer, { test: o.test, level: levelOf(ctx.quality), anisotropy: ctx.quality.anisotropy, webp: ctx.params.raw.get('vegwebp') === '1', only: o.only, priority: o.city ? nearestFirst(field, ctx.camera.position) : undefined, paced: !!o.deferImpostors, planted, kept: planted, stream: !!o.city && !o.test,
        site: !!o.city && !o.test ? setsFor(ctx.params.track, ctx.params.raw) : undefined });
      if (lib) {
        contact = lib.contact ?? {};
        if (lib.failed.length) console.debug('[vegetation] skipped', lib.failed);
        view = await VegRenderer.create(ctx.renderer, field, lib, { ...settingsOf(ctx.quality), heroPreview: ctx.params.raw.get('veghero') === '1', stretch: !!o.city, fullShading: ctx.params.raw.get('vegfull') === '1', noContact: ctx.params.raw.get('vegcontact') === '0' }, ctx.scene, o.test, o.deferImpostors);
        view.setOverrides(overridesFor(ctx));
        view.prewarm = (obj) => ctx.services?.get<{ prewarm(o: unknown, opts: { timeoutMs: number; shadows: boolean }): Promise<unknown> }>('perfPrewarm')?.prewarm(obj, { timeoutMs: 2000, shadows: false }) ?? Promise.resolve();
      }
    } catch (e) {
      ctx.events.emit('error', { source: 'vegetation', message: String((e as Error)?.message ?? e) });
      console.warn('[vegetation] renderer unavailable', e);
    }
    const d = new VegDriver(ctx, field, view);
    d.deferNear = !!o.deferImpostors;
    if (view && (view.lib.later || view.lib.sharper)) d.detail = new DetailStream(view, view.lib);
    if (view && Object.keys(contact).length) { d.contact = new TrunkContact(field, contact); view.root.add(d.contact.mesh); }
    if (o.grass) await d.startGrass();
    return d;
  }

  private async startGrass() {
    const load = Object.values(grassMods)[0];
    if (!load) return;
    try {
      const make = (await load()).createGrassField;
      if (make) { await this.field.loadGround(); this.grass = await make(cachedGround(this.field.source), this.ctx.renderer); this.grass.setQuality(this.ctx.quality.tier); this.grass.object.userData.noReflection = true; }
    } catch (e) { console.debug('[vegetation] grass unavailable', e); this.grass = null; }
  }

  get objects() {
    const o = [this.view?.root, this.grass?.object].filter((x) => !!x);
    for (const x of o) x.userData.perfLayer = 'vegetation';
    return o;
  }

  syncEnv(time: number, dt = 0) {
    const e = this.ctx.env, v = vegEnv;
    const k = (this.ctx.services.get('render') as RenderKernel | undefined)?.env ?? null;
    let wx = e.wind.x, wz = e.wind.z;
    v.time = time;
    if (k) {
      wx = k.wind[0]; wz = k.wind[1];
      v.wetness = k.wetness; v.overcast = k.overcast; v.night = k.night;
      v.lightDir = [k.lightDir.x, k.lightDir.y, k.lightDir.z]; v.lightColor = [k.lightColor.r, k.lightColor.g, k.lightColor.b];
      v.lightIntensity = k.lightIntensity; v.skyColor = [k.skyColor.r, k.skyColor.g, k.skyColor.b];
      v.capture = k.capture || this.ctx.params.manual;
    } else {
      v.wetness = e.wetness; v.overcast = Math.max(0, Math.min(1, (e.cloud - 0.5) * 2)); v.night = e.night;
      v.lightDir = [e.sunDir.x, e.sunDir.y, e.sunDir.z]; v.lightIntensity = 3.5 * (1 - v.overcast * 0.85) * (1 - e.night * 0.9);
    }
    // A real directional light in the scene is what actually lights the foliage.
    if (!this.lights?.sun || this.frames % 120 === 0) this.lights = scanLights(this.ctx);
    this.frames++;
    const sun = this.lights.sun;
    if (sun && sun.parent) {
      const a = sun.position, b = sun.target.position, dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, l = Math.hypot(dx, dy, dz) || 1;
      v.lightDir = [dx / l, dy / l, dz / l]; v.lightIntensity = sun.intensity; v.lightColor = [sun.color.r, sun.color.g, sun.color.b];
      const h = this.lights.hemi;
      if (h) { const s = h.intensity / Math.PI; v.skyColor = [h.color.r * s, h.color.g * s, h.color.b * s]; }
    }
    if (this.windOverride) [wx, wz] = this.windOverride;
    const f = v.capture || dt <= 0 || this.frames <= 2 ? 1 : 1 - Math.exp(-dt * 1.5);
    v.wind = [v.wind[0] + (wx - v.wind[0]) * f, v.wind[1] + (wz - v.wind[1]) * f];
    syncVegUniforms(this.ctx.camera.position);
  }

  update(time: number, dt: number, cam: PerspectiveCamera = this.ctx.camera) {
    this.field.sync();
    if (!this.surface) return;
    this.syncEnv(time, dt);
    this.view?.tick(dt);
    if (this.view) { this.view.camera = this.ctx.views[0]?.camera ?? cam; this.view.omni = this.ctx.views.length > 1; }
    if (this.detail && bootTrace.on) this.preload();
    // Finer detail waits until boot is over.
    else if (this.detail) {
      const c = this.view?.camera ?? cam;
      c.updateWorldMatrix(true, false);
      const e = c.matrixWorld.elements;
      // The benchmark measures full detail, so its settling waits for what is nearby.
      if (this.detail.update(e[12], e[14], dt) && this.ctx.params.raw.get('perf') === 'bench') void this.ctx.track(this.detail.queue.drain());
    }
    if (this.grass) {
      try { this.grass.update(cam, dt); } catch (e) {
        console.warn('[vegetation] grass disabled', e);
        this.grass.object.removeFromParent(); this.grass = null;
        return;
      }
      // Grass shares the budget, within the headroom left under the studio ceiling.
      if (this.view && this.frames % 30 === 0) this.view.reserved = Math.min(this.grass.stats().triangles, this.view.limit * 0.25);
    }
  }

  private preloaded = false;
  /** Once the starting point is known during boot, fetch some of the detail around it. */
  preload() {
    const race = this.ctx.race;
    if (!this.detail || this.preloaded || !bootTrace.on || !race || !this.ctx.inCity) return;
    this.preloaded = true;
    const p = race.pose(race.focus)?.pos;
    if (p) void this.ctx.track(this.detail.preload(p.x, p.z, PRELOAD_BYTES).catch(() => {}));
  }

  setQuality(q: QualitySettings, thin = true) {
    vegEnv.quality = q.tier;
    if (thin) this.field.setDensity(q.density.vegetation);
    this.view?.setQuality(settingsOf(q));
    this.grass?.setQuality(q.tier);
    this.lights = null;
  }

  stats() {
    return { ...(this.view?.stats ?? { instances: 0, drawCalls: 0, triangles: 0 }), grass: this.grass?.stats() ?? null, ...(this.detail ? { stream: { ...this.detail.queue.stats } } : {}) };
  }

  private shown = true;
  private surface = true;
  setVisible(on: boolean) { this.shown = on; for (const o of this.objects) o.visible = on && this.surface; }
  /** Hide everything while the camera is underground. */
  setSurface(on: boolean) { if (on === this.surface) return; this.surface = on; this.setVisible(this.shown); if (on) this.view?.snap(); }
  dispose() { this.detail?.dispose(); this.contact?.dispose(); this.view?.dispose(); this.grass?.object.removeFromParent(); this.grass?.dispose(); }
}
