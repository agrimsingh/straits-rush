import { DataTexture, FloatType, NearestFilter, RGBAFormat, Vector3 } from 'three';
import type { ColorRepresentation, Vector3Like } from 'three';
import { addGlobalHook, attachBackend, bakedLighting, installSharedShaders, lookTuning, registerSharedTexture, setSlot, slotIndex } from '../shared';
import type { CityBackend, LocalLightDesc, MovingLight, QualityTier, Release, RenderContext, RenderSystem } from '../shared';
import { CITY_DIRECT, CITY_EVAL, STREAK_FAR, STREAK_NEAR, STREAK_SPAN, cityPars } from './glsl';
import { LightGrid, LightStore, StreakBins } from './grid';
import type { Entry } from './grid';
import { Halos } from './halos';
import { BIN_CAP, DATA_H, DATA_W, GRID_N, MOVING_BASE, MOVING_SLOTS, STREAK_BASE, STREAK_SLOTS, sstep, writeLight } from './layout';
import { cheapLight, foliageLight } from './paths';
import { POOL_N, PoolAtlas } from './pools';
import { LIGHT_PRESETS, MAX_RANGE, PROFILE, cosCone, resolveLight, toLinear } from './presets';
import type { ResolvedLight } from './presets';
import { Shows } from './shows';
import { fieldInput, nightFieldOn } from '../step/night-field/api';
import { FIELD_BODY, FIELD_ENCLOSE, FIELD_FRAG_PARS, FIELD_LATE, FIELD_PARS } from '../step/night-field/glsl';
import { setFieldStage } from '../shared/shader';
import { NightField } from '../step/night-field';
import { DuskLive } from '../step/dusk-live';
import { DUSK_LATE, DUSK_PARS, D_HEAD, D_ROWS } from '../step/dusk-live/glsl';
import { duskLiveOn } from '../step/dusk-live/api';
import type { DuskExtension } from '../step/dusk-live/api';
import { trimBody } from '../step/night-field/trim';

export { LIGHT_PRESETS } from './presets';
export type { LightPreset, PresetDef } from './presets';

interface Tier {
  /** Distance at which analytic lights have fully handed over to the baked pools. */
  radius: number;
  /** Static lights per cell, and the cell total including moving lights. */
  cap: number; total: number; moving: number;
  streaks: number; binCap: number;
  /** Metres per texel of the far pools. */
  pool: number; halos: boolean;
}

const TIERS: Record<QualityTier, Tier> = {
  low: { radius: 90, cap: 5, total: 8, moving: 6, streaks: 0, binCap: 0, pool: 8, halos: false },
  medium: { radius: 130, cap: 7, total: 10, moving: 10, streaks: 40, binCap: 2, pool: 8, halos: true },
  high: { radius: 180, cap: 10, total: 14, moving: 20, streaks: 56, binCap: 6, pool: 6, halos: true },
  ultra: { radius: 220, cap: 12, total: 16, moving: 40, streaks: 72, binCap: 7, pool: 6, halos: true },
};
const CELL = 4;

/**
 * GLSL for the fragment stage of a custom ShaderMaterial that uses `bindSharedUniforms(uniforms)`.
 * Place after `SR_GLSL`. Defines `vec3 srCityIrradiance(vec3 worldPos)`, the irradiance reaching a point.
 * Pass the preceding source so samplers already declared by `fogGlsl()` are reused.
 */
export function cityLightGlsl(preceding = ''): string {
  if (!installed) return '\nvec3 srCityIrradiance(vec3 p) { return vec3(0.0); }\n';
  const tex = preceding.includes('srCityData') ? '' : '\nuniform highp sampler2D srCityData;\nuniform sampler2D srCityPools;\n';
  return tex + '\n#ifndef saturate\n#define saturate(a) clamp(a, 0.0, 1.0)\n#endif\n#ifndef PI\n#define PI 3.141592653589793\n#endif\n' + cityPars(slotIndex('city', 0)) + CITY_EVAL;
}

/** Handle returned by the backend. Through the shared `addMovingLight`, steer by mutating `desc.direction`. */
export interface CityMovingLight extends MovingLight {
  direction?: Vector3Like;
  cone?: number;
}

export interface CityLightStats {
  registered: number;
  /** Static lights evaluated analytically this frame. */
  active: number;
  /** Nearby lights partly or fully handed to the baked layer in crowded cells. */
  overflow: number;
  maxPerCell: number;
  moving: number;
  movingActive: number;
  streaks: number;
  /** Lights handed to the shared baked lighting. */
  covered: number;
  rebuildMs: number;
}

export interface CityLightSystem extends RenderSystem {
  readonly backend: CityBackend;
  /** Global multiplier on all local lights, 1 = as calibrated. */
  gain: number;
  stats(): CityLightStats;
}

interface Moving {
  handle: CityMovingLight;
  desc: LocalLightDesc;
  light: ResolvedLight;
  /** The shared hook fills omitted values with fixed numbers; remember them to apply presets. */
  autoIntensity: boolean;
  autoRange: boolean;
  lastColor: ColorRepresentation | undefined;
  px: number; pz: number;
  fade: number;
  score: number;
  gain: number;
  streak: number;
}

interface StreakCand { light: ResolvedLight; owner: { streak: number }; gain: number; score: number; target: number }

// Shared textures can be registered once per page, so instances reuse them.
let gpu: { data: Float32Array; tex: DataTexture; pools: PoolAtlas } | null = null;
let installed = false;
const duskExt = duskLiveOn ? Object.values(import.meta.glob<DuskExtension | null>('../../../**/*.dusk.ts', { eager: true, import: 'default' })).find(Boolean) ?? null : null;
function resources() {
  if (gpu) return gpu;
  const rows = DATA_H + (duskLiveOn ? D_ROWS + (duskExt?.rows ?? 0) : 0);
  const data = new Float32Array(DATA_W * rows * 4);
  const tex = new DataTexture(data, DATA_W, rows, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return (gpu = { data, tex, pools: new PoolAtlas() });
}


/** Street lighting comes up early in dusk and is fully on well before full night. */
export function nightGain(night: number): number {
  return sstep(0.08, 0.6, night);
}

const FAR_STEP = 384;
const STREAM_TIME = 0.6;

export function createCityLightSystem(): CityLightSystem {
  const store = new LightStore();
  const grid = new LightGrid();
  const bins = new StreakBins();
  const near: Entry[] = [];
  let streaked: { streak: number }[] = [];
  const kept = new Set<{ streak: number }>();
  const pool: StreakCand[] = [];
  let streakCount = 0;
  let nearDirty = true, nearX = NaN, nearZ = NaN;
  const shows = new Shows();
  const moving = new Map<MovingLight, Moving>();
  const ranked: Moving[] = [];
  let fading: Entry[] = [];
  let tier = TIERS.high;
  let s0 = 19;
  let halos: Halos | null = null;
  let key = 0;
  let started = false;
  let ctxRef: RenderContext | null = null;
  let field: NightField | null = null;
  let dusk: DuskLive | null = null;

  let gridVersion = -1, farVersion = -1;
  let gx = NaN, gz = NaN, farX = NaN, farZ = NaN;
  let gridNight = true, lastLit = -1, overflowDirty = false;
  let sinceNear = 1e9, sinceFar = 1e9;
  let rebuildMs = 0, movingActive = 0, overflowNight = 1;

  const cam = new Vector3(), fwd = new Vector3();

  // Lights whose diffuse share the baked lighting supplies leave the loop and the pools.
  let coverOn = false, coverFn = bakedLighting.covers, coverKey = '', sinceCover = 0;
  const syncCover = (dt: number, now: boolean) => {
    const b = bakedLighting.box, key = b ? b.join() : '';
    sinceCover += dt;
    if (key === coverKey && bakedLighting.covers === coverFn && !(coverOn && (sinceCover > 1 || now))) return;
    sinceCover = 0; coverKey = key; coverFn = bakedLighting.covers; coverOn = !!b;
    if (store.refreshCover(coverOn ? coverFn : null)) { gridVersion = farVersion = -2; sinceNear = sinceFar = 1e9; }
  };

  const insert = (d: LocalLightDesc): Entry | null => {
    const p = d.position;
    if (!p || !Number.isFinite(p.x + p.y + p.z)) return null;
    const light = resolveLight(d);
    if (light.power <= 0) return null;
    const fade = started && !ctxRef?.env.capture ? 0 : 1;
    const e: Entry = { light, fade, key: key++, slot: 0, scale: 1, streak: 0, planned: false, desc: d };
    if (coverOn && light.outdoor) e.covered = bakedLighting.covers(d);
    if (field?.covers(e)) e.covered = true;
    store.add(e);
    if (fade < 1) fading.push(e);
    return e;
  };

  const backend: CityBackend = {
    addLight(d): Release {
      const e = insert(d);
      return () => { if (e) store.remove(e); };
    },
    addLights(list): Release {
      const es: Entry[] = [];
      for (const d of list) { const e = insert(d); if (e) es.push(e); }
      return () => { for (const e of es) store.remove(e); es.length = 0; };
    },
    addMovingLight(d): MovingLight {
      const light = resolveLight(d, 'fx');
      const handle: CityMovingLight = {
        position: { x: d.position.x, y: d.position.y, z: d.position.z },
        color: d.color, intensity: d.intensity !== undefined ? d.intensity * (d.gain ?? 1) : light.intensity, range: d.range ?? light.range,
        enabled: true, direction: d.direction, cone: d.cone,
      };
      moving.set(handle, {
        handle, desc: d, light, autoIntensity: d.intensity === undefined, autoRange: d.range === undefined,
        lastColor: d.color, px: d.position.x, pz: d.position.z, fade: 0, score: 0, gain: 0, streak: 0,
      });
      return handle;
    },
    removeMovingLight(l) { moving.delete(l); },
    setShow(show, s) { shows.set(show, s); },
    showAnchor(show, a) { return shows.add(show, a); },
  };

  const applyTier = (t: QualityTier) => {
    tier = TIERS[t] ?? TIERS.high;
    grid.cell = CELL;
    grid.cap = tier.cap;
    grid.total = tier.total;
    gridVersion = farVersion = -1;
    sinceNear = sinceFar = 1e9;
    gx = farX = NaN;
  };

  const bakeOverflow = (night: number) => {
    const { pools } = resources();
    const had = pools.near.count;
    const span = CELL * GRID_N;
    pools.near.reset(grid.x0 + span / 2, grid.z0 + span / 2, span / POOL_N);
    for (const e of grid.overflow) pools.near.splat(e.light, e.fade * (e.light.always ? 1 : night) * sys.gain, e.slot ? e.scale : 0);
    overflowNight = night;
    if (had || pools.near.count) pools.flush(1);
  };

  const bakeFar = (cx: number, cz: number) => {
    const { pools } = resources();
    pools.far.reset(cx, cz, tier.pool);
    for (const e of store.all()) if ((!e.covered || (!!field?.field && !coverOn)) && !e.light.always && e.light.preset !== 'interior') pools.far.splat(e.light, 1);
    pools.flush(0);
    halos?.build(store);
    farX = cx; farZ = cz;
    farVersion = store.version;
    sinceFar = 0;
  };

  const prepareMoving = (m: Moving) => {
    const h = m.handle, l = m.light;
    const p = LIGHT_PRESETS[l.preset];
    if (m.autoRange || m.autoIntensity) {
      // Replace the shared hook's placeholders on its handle once, so every reader sees real values.
      if (m.autoRange && h.range === 15) h.range = p.range;
      if (m.autoIntensity && h.intensity === 10) {
        const k = Math.min(2, Math.max(0.5, h.range / p.range));
        h.intensity = p.intensity * k * k * (m.desc.gain ?? 1);
      }
      m.autoRange = m.autoIntensity = false;
    }
    const range = h.range, intensity = h.intensity;
    l.range = Math.min(MAX_RANGE, Math.max(0.5, range));
    l.intensity = Math.max(0, intensity);
    l.x = h.position.x; l.y = h.position.y; l.z = h.position.z;
    if (h.color !== m.lastColor || typeof h.color === 'object') {
      if (h.color !== undefined) toLinear(h.color, l);
      m.lastColor = h.color;
    }
    const dir = h.direction ?? m.desc.direction;
    if (dir) {
      const len = Math.hypot(dir.x, dir.y, dir.z);
      if (len > 1e-6) {
        l.dx = dir.x / len; l.dy = dir.y / len; l.dz = dir.z / len;
        if (p.profile !== PROFILE.beam) l.profile = PROFILE.spot;
      }
    } else if (l.profile === PROFILE.beam) {
      // No heading given: follow the direction of travel.
      const mx = l.x - m.px, mz = l.z - m.pz, ml = Math.hypot(mx, mz);
      if (ml > 0.02 && ml < 20) {
        const k = 0.35;
        const nx = l.dx + (mx / ml - l.dx) * k, nz = l.dz + (mz / ml - l.dz) * k, nl = Math.hypot(nx, nz) || 1;
        l.dx = nx / nl; l.dz = nz / nl; l.dy = 0;
      }
    }
    if (h.cone !== undefined) l.cosOuter = cosCone(h.cone);
    m.px = l.x; m.pz = l.z;
  };

  const updateMoving = (dt: number, night: number, snap: boolean, fx: number, fz: number): boolean => {
    const { data } = resources();
    let dirty = grid.clearMoving(data);
    movingActive = 0;
    if (moving.size === 0) return dirty;
    ranked.length = 0;
    for (const m of moving.values()) {
      prepareMoving(m);
      m.gain = 0;
      const l = m.light;
      const g = l.always ? 1 : night;
      const dx = l.x - cam.x, dz = l.z - cam.z;
      const dist = Math.hypot(dx, dz);
      if (!m.handle.enabled || l.intensity * g <= 0 || Math.hypot(l.x - fx, l.z - fz) > tier.radius + l.range) { m.fade = 0; continue; }
      // Prefer lights in view and keep incumbents stable.
      const ahead = (dx * fwd.x + dz * fwd.z) / (dist || 1);
      m.score = dist * (1.4 - 0.4 * ahead) * (m.fade > 0.5 ? 0.85 : 1);
      ranked.push(m);
    }
    ranked.sort((a, b) => a.score - b.score);
    const budget = Math.min(MOVING_SLOTS, tier.moving);
    const cut = ranked.length > budget ? ranked[budget]!.score : Infinity;
    for (let i = 0; i < ranked.length; i++) {
      const m = ranked[i]!;
      const target = i >= budget ? 0 : cut < Infinity ? 1 - sstep(cut * 0.75, cut, m.score) : 1;
      m.fade = snap ? target : m.fade + Math.max(-dt * 4, Math.min(dt * 4, target - m.fade));
      if (m.fade <= 0.001 || movingActive >= MOVING_SLOTS) continue;
      const slot = MOVING_BASE + movingActive;
      if (!grid.addMoving(data, slot, m.light)) continue;
      movingActive++;
      m.gain = m.fade * (m.light.always ? 1 : night) * sys.gain;
      writeLight(data, slot, m.light, m.gain);
      dirty = true;
    }
    return dirty;
  };

  /** Pick the lights whose reflections streak across wet or polished ground toward the camera. */
  const updateStreaks = (dt: number, night: number, snap: boolean): boolean => {
    const { data } = resources();
    const had = streakCount;
    streakCount = 0;
    if (tier.streaks === 0) return false;
    if (nearDirty || Number.isNaN(nearX) || Math.hypot(cam.x - nearX, cam.z - nearZ) > 40) {
      nearX = cam.x; nearZ = cam.z; nearDirty = false;
      const r = STREAK_FAR + 60;
      store.query(cam.x - r, cam.z - r, cam.x + r, cam.z + r, near);
    }
    let n = 0;
    const consider = (l: ResolvedLight, gain: number, owner: { streak: number }) => {
      if (gain <= 0 || l.profile === PROFILE.area) return;
      const dx = l.x - cam.x, dz = l.z - cam.z, dist = Math.hypot(dx, dz);
      if (dist >= STREAK_FAR || dist <= STREAK_NEAR[0]) return;
      const ahead = fwd.x === 0 && fwd.z === 0 ? 1 : (dx * fwd.x + dz * fwd.z) / dist;
      if (ahead < -0.1) return;
      if (l.profile === PROFILE.beam && -(l.dx * dx + l.dz * dz) / dist < l.cosOuter - 0.3) return;
      const w = gain * sstep(STREAK_NEAR[0], STREAK_NEAR[1], dist) * (1 - sstep(STREAK_FAR * 0.55, STREAK_FAR, dist)) * sstep(-0.1, 0.25, ahead);
      if (w <= 0.001) return;
      const c = (pool[n] ??= { light: l, owner, gain: 0, score: 0, target: 0 });
      n++;
      c.light = l; c.owner = owner; c.gain = w; c.target = 0;
      const lum = l.intensity * (0.2126 * l.r + 0.7152 * l.g + 0.0722 * l.b) * w;
      c.score = (lum * (owner.streak > 0.05 ? 1.3 : 1)) / (dist * dist * 0.25 + dist * 20 + 100);
    };
    for (const e of near) if (e.light.preset !== 'interior') consider(e.light, e.fade * (e.light.always ? 1 : night) * sys.gain, e);
    for (const m of moving.values()) consider(m.light, m.gain, m);
    const list = pool.slice(0, n).sort((a, b) => b.score - a.score);
    const budget = Math.min(STREAK_SLOTS, tier.streaks);
    const cut = list.length > budget ? list[budget]!.score : 0;
    const spanOf = (l: ResolvedLight) => StreakBins.span(l.x - cam.x, l.z - cam.z, STREAK_SPAN);

    bins.clear();
    let chosen = 0;
    for (const c of list) {
      if (chosen >= budget) break;
      const [first, cnt] = spanOf(c.light);
      if (!bins.add(0, first, cnt, tier.binCap)) continue;
      chosen++;
      c.target = 1 - (cut > 0 ? 1 - sstep(cut, cut * 1.6, c.score) : 0);
    }
    bins.clear();
    const emit = (c: StreakCand, cap: number) => {
      const o = c.owner;
      if (streakCount >= STREAK_SLOTS) return;
      const [first, cnt] = spanOf(c.light);
      if (!bins.add(STREAK_BASE + streakCount, first, cnt, cap)) { o.streak = 0; return; }
      writeLight(data, STREAK_BASE + streakCount++, c.light, c.gain * o.streak, (STREAK_FAR * 1.1) / c.light.range);
      kept.add(o);
    };
    for (const c of list) {
      const o = c.owner;
      o.streak = snap ? c.target : o.streak + Math.max(-dt * 3, Math.min(dt * 3, c.target - o.streak));
      if (c.target > 0 && o.streak > 0.003) emit(c, BIN_CAP);
    }
    // Displaced lights fade out in the spare bin capacity.
    for (const c of list) if (c.target <= 0 && c.owner.streak > 0.003) emit(c, BIN_CAP);
    for (const o of streaked) if (!kept.has(o)) o.streak = 0;
    streaked = [...kept];
    kept.clear();
    if (streakCount || had) bins.pack(data);
    return streakCount > 0 || had > 0;
  };

  const step = (dt: number, ctx: RenderContext) => {
    const { data, tex, pools } = resources();
    const env = ctx.env;
    ctx.camera.getWorldPosition(cam);
    ctx.camera.getWorldDirection(fwd);
    const fl = Math.hypot(fwd.x, fwd.z);
    if (fl > 1e-3) { fwd.x /= fl; fwd.z /= fl; } else { fwd.x = fwd.z = 0; }

    const night = nightGain(env.night);
    const wantNight = night > 0;
    sinceNear += dt; sinceFar += dt;
    syncCover(dt, env.capture && dt > 0);
    if (field) {
      const g = night * sys.gain;
      if ((g > 0 || env.sunDir.y < 0.2 || (field.moved && !!field.field)) && field.sync(dt, store, env.capture)) {
        const fd = field;
        if (store.refreshCover((d, e) => (coverOn && coverFn(d)) || fd.covers(e)) || env.capture) { gridVersion = farVersion = -2; sinceNear = sinceFar = 1e9; }
      }
      field.update(ctx, g);
    }
    dusk?.update(dt, ctx, store);

    // The focus leads the camera a little; the analytic disc must stay inside the grid.
    const span = CELL * GRID_N, snapStep = 32;
    const lead = Math.max(0, Math.min(tier.radius * 0.35, span / 2 - tier.radius - snapStep));
    const fx = cam.x + fwd.x * lead, fz = cam.z + fwd.z * lead;
    const nx = Math.round(fx / snapStep) * snapStep, nz = Math.round(fz / snapStep) * snapStep;
    let dirty = false;

    if (fading.length) {
      let w = 0;
      for (const e of fading) {
        e.fade = env.capture ? 1 : Math.min(1, e.fade + dt / STREAM_TIME);
        if (e.fade < 1) fading[w++] = e;
        else overflowDirty = true;
      }
      fading.length = w;
      lastLit = -1;
    }

    const changed = store.version !== gridVersion && (sinceNear > 0.3 || env.capture || gridVersion < 0);
    if (nx !== gx || nz !== gz || wantNight !== gridNight || changed) {
      const t0 = performance.now();
      store.replan(tier.cap);
      grid.build(store, nx, nz, fx, fz, tier.radius + snapStep * 0.75, wantNight);
      grid.packAll(data);
      bakeOverflow(night);
      nearDirty = true;
      gx = nx; gz = nz; gridNight = wantNight;
      gridVersion = store.version;
      sinceNear = 0;
      rebuildMs = performance.now() - t0;
      dirty = true;
      lastLit = -1;
      overflowDirty = false;
    }
    if (grid.overflow.length && (overflowDirty || Math.abs(night - overflowNight) > 0.05 || (night !== overflowNight && (night === 0 || night === 1)))) {
      if (sinceNear > 0.2 || !overflowDirty) { bakeOverflow(night); overflowDirty = false; sinceNear = 0; }
    }

    const lit = night * 1000 + sys.gain;
    if (lit !== lastLit) {
      for (const e of grid.active) writeLight(data, e.slot, e.light, e.fade * (e.light.always ? 1 : night) * sys.gain, e.scale);
      lastLit = lit;
      dirty = true;
    }

    const tx = Math.round(cam.x / FAR_STEP) * FAR_STEP, tz = Math.round(cam.z / FAR_STEP) * FAR_STEP;
    const farJump = Number.isNaN(farX) || Math.abs(cam.x - farX) > FAR_STEP * 0.75 || Math.abs(cam.z - farZ) > FAR_STEP * 0.75;
    if (farJump || (store.version !== farVersion && (sinceFar > 1.5 || env.capture))) bakeFar(tx, tz);

    if (updateMoving(dt, night, env.capture, fx, fz)) dirty = true;
    if (updateStreaks(dt, night, env.capture)) dirty = true;
    if (dirty) tex.needsUpdate = true;

    const any = sys.gain > 0 && (grid.active.length > 0 || movingActive > 0 || grid.overflow.length > 0 || streakCount > 0 || (night > 0 && pools.far.count > 0) || !!field?.on);
    setSlot(s0, grid.x0, grid.z0, 1 / CELL, any ? 1 : 0);
    setSlot(s0 + 1, fx, fz, tier.radius * 0.55, tier.radius);
    setSlot(s0 + 2, pools.far.x0, pools.far.z0, 1 / (tier.pool * POOL_N), pools.far.count ? night * sys.gain : 0);
    setSlot(s0 + 3, pools.near.count ? 1 : 0, 0.07, tier.streaks > 0 ? 1 : 0, night * sys.gain * (1 - env.indoor * 0.7));
    if (halos) halos.points.visible = tier.halos && night * sys.gain > 0.001;
  };

  const sys: CityLightSystem = {
    name: 'citylight',
    backend,
    gain: 1,
    init(ctx) {
      ctxRef = ctx;
      const { tex, pools } = resources();
      pools.renderer = ctx.renderer ?? null;
      s0 = slotIndex('city', 0);
      installSharedShaders();
      registerSharedTexture('srCityData', tex, 'highp sampler2D');
      registerSharedTexture('srCityPools', pools.texture);
      installed = true;
      let stage = { pars: '', direct: '', enclose: '', late: '' };
      if (nightFieldOn) { field = new NightField(pools.px, pools.texture, (x, y, w, h) => pools.send(x, y, w, h)); fieldInput.live = true; fieldInput.onRoute = () => { try { field?.prewarm(ctx, store); } catch (e) { console.warn('[night-field] prewarm failed', e); } }; stage = ({ pars: '#ifdef SR_NO_DIRECT\n' + FIELD_PARS + '#endif\n' + FIELD_FRAG_PARS, direct: trimBody(FIELD_BODY), enclose: FIELD_ENCLOSE, late: FIELD_LATE }); setFieldStage(stage); }
      if (duskLiveOn) {
        dusk = new DuskLive(resources().data, tex);
        const at = D_HEAD + D_ROWS * DATA_W;
        duskExt?.attach(resources().data.subarray(at * 4), () => { tex.needsUpdate = true; });
        setFieldStage({ ...stage, pars: stage.pars + DUSK_PARS + (duskExt?.pars(at, DATA_W) ?? ''), late: stage.late + (duskExt ? duskExt.late(DUSK_LATE) : DUSK_LATE) });
      }
      addGlobalHook('direct', 'citylight', cityPars(s0), CITY_DIRECT, { order: 10, anyLit: true });
      lookTuning.foliageLight = (sh, leaf) => foliageLight(s0, sh, leaf);
      if (!lookTuning.decorators.includes(cheapLight)) lookTuning.decorators.push(cheapLight);
      applyTier(ctx.env.quality);
      halos = new Halos(s0 + 3);
      ctx.scene.add(halos.points);
      started = false;
      attachBackend.city(backend);
    },
    update(dt, ctx) {
      started = true;
      step(dt, ctx);
    },
    setQuality(t) { applyTier(t); },
    stats() {
      return {
        registered: store.size, active: grid.active.length, overflow: grid.overflow.length,
        maxPerCell: grid.maxOccupancy, moving: moving.size, movingActive, streaks: streakCount, covered: store.coveredCount, rebuildMs,
      };
    },
    dispose() {
      setSlot(s0, 0, 0, 0, 0);
      if (field) fieldInput.onRoute = null;
      field?.dispose(); field = null; dusk?.dispose(); dusk = null;
      setSlot(s0 + 3, 0, 0, 0, 0);
      lookTuning.foliageLight = null;
      const di = lookTuning.decorators.indexOf(cheapLight);
      if (di >= 0) lookTuning.decorators.splice(di, 1);
      halos?.dispose();
      halos = null;
      resources().pools.renderer = null;
      moving.clear();
    },
  };
  return sys;
}
