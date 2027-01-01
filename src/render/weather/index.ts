import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { addGlobalHook, attachBackend, env, installSharedShaders, registerSharedTexture, setSlot } from '../lighting/shared';
import type { QualityTier, Release, RenderContext, RenderSystem, WeatherBackend, WeatherPreset } from '../lighting/shared';
import { fields, filmAt, puddleAt } from './field';
import { hostGround, SceneGround } from './ground';
import { Bolt, flash, FLASH_LIFE, slotStrike, STRIKE_SLOT } from './lightning';
import type { Strike } from './lightning';
import { DEFAULT_TUNING, kernelPreset, resolvePreset, WeatherModel } from './model';
import type { TargetName, WeatherInput, WeatherTuning } from './model';
import { rand, weatherNoise } from './noise';
import { DRIFT_PERIOD, FALL_SPEED, Precipitation } from './rain';
import { MAP_N, NO_SHELTER, ShelterIndex, WeatherMap } from './shelter';
import type { GroundSampler } from './shelter';
import { SLOT_GROUND, SLOT_MAP, SURFACE_BODY, SURFACE_PARS, TEX } from './wetness';

export { WEATHER_TARGETS } from './model';
export type { WeatherInput, WeatherTuning } from './model';
export type { GroundSampler } from './shelter';

export interface SetWeatherOptions {
  /** Seconds to blend from the current weather. Surfaces still soak and dry at their own pace. */
  transition?: number;
  /** Jump straight to the steady state, surfaces included. */
  immediate?: boolean;
}
export interface SurfaceWater { wetness: number; puddle: number; sheltered: boolean }
export interface LightningEvent { position: THREE.Vector3Like; strength: number; delay: number }
export interface TriggerOptions {
  /** Strike point on the ground. Defaults to a point ahead of the camera. */
  position?: THREE.Vector3Like;
  strength?: number;
  bolt?: boolean;
  /** Seconds into the flash to start from. Negative delays it. */
  age?: number;
}

const model = new WeatherModel();
const shelters = new ShelterIndex();
const listeners = new Set<(e: LightningEvent) => void>();
let started = false;
let groundSampler: GroundSampler | null = null;
let fallbackGround: GroundSampler | null = null;
let active: { map: WeatherMap; strike(o: TriggerOptions): void } | null = null;

const finite = (v: number, d: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
const written = { weather: env.weather as WeatherPreset, rain: 0, wetness: 0, puddles: 0 };

function write(): void {
  const s = model.s;
  env.weather = written.weather = kernelPreset(model.name);
  env.rain = written.rain = s.rain;
  env.wetness = written.wetness = s.wetness;
  env.puddles = written.puddles = s.puddles;
  env.cloudCover = s.cloudCover; env.overcast = s.overcast; env.haze = s.haze;
  model.wind(env.time, env.wind);
}

/** Take over values another module wrote straight into `env`, such as ?wet= overrides. */
function adopt(): void {
  if (env.weather !== written.weather) {
    const p = resolvePreset(env.weather);
    if (p) { if (env.capture) model.snap(p); else model.to(p, model.tuning.transition); }
  }
  if (env.wetness !== written.wetness) model.s.wetness = finite(env.wetness, model.s.wetness);
  if (env.puddles !== written.puddles) model.s.puddles = finite(env.puddles, model.s.puddles);
  if (env.rain !== written.rain) model.s.rain = finite(env.rain, model.s.rain);
}

/** Change the weather. Returns false for an unknown name. */
export function setWeather(preset: WeatherPreset | WeatherInput, o: SetWeatherOptions = {}): boolean {
  const p = resolvePreset(preset);
  if (!p) { console.warn(`[weather] unknown preset '${preset}'`); return false; }
  if (o.immediate || !started || env.capture || o.transition === 0) model.snap(p);
  else {
    adopt();
    if (p !== model.name) model.to(p, Math.max(0, o.transition ?? model.tuning.transition));
  }
  started = true;
  write();
  return true;
}

/** The current preset; 'haze' stays distinct here. */
export function getWeather(): TargetName { return model.name; }

/** Set surface water directly, for example a road still wet after rain. */
export function setSurfaceWetness(wetness: number, puddles = wetness): void {
  if (started) adopt();
  model.s.wetness = finite(wetness, 0); model.s.puddles = finite(puddles, 0);
  started = true;
  write();
}

/** Adjust soaking, drying and transition times in seconds. `dryScale` multiplies drying speed. */
export function configureWeather({ dryScale, ...t }: Partial<WeatherTuning> & { dryScale?: number }): void {
  Object.assign(model.tuning, t);
  if (dryScale !== undefined) model.dryScale = dryScale;
}

/** Supply the height rain lands on. `y` is the camera height; null restores the default. */
export function setWeatherGround(fn: GroundSampler | null): void {
  groundSampler = fn;
  active?.map.invalidate();
}

const groundAt = (x: number, z: number, y: number) => (groundSampler ?? fallbackGround)?.(x, z, y) ?? null;

/** Film and standing water on open, flat ground. With `y`, ground above a shelter's roof is exposed. */
export function getSurfaceWater(x: number, z: number, y?: number): SurfaceWater {
  if (shelters.topAt(x, z, y === undefined ? -Infinity : y + 0.35) !== NO_SHELTER) return { wetness: 0, puddle: 0, sheltered: true };
  if (env.wetness + env.puddles <= 0.002) return { wetness: 0, puddle: 0, sheltered: false };
  const { basin, dry } = fields(x, z);
  const puddle = puddleAt(basin, env.puddles);
  return { wetness: Math.max(filmAt(env.wetness, env.puddles, basin, dry), puddle), puddle, sheltered: false };
}

/** 0 dry .. 1 soaked or puddled at a world xz position. */
export function getSurfaceWetness(x: number, z: number, y?: number): number {
  return getSurfaceWater(x, z, y).wetness;
}

/** Rain falling at a point; 0 under a shelter. */
export function getRainAt(x: number, y: number, z: number): number {
  return shelters.topAt(x, z, y + 0.35) !== NO_SHELTER ? 0 : env.rain;
}

/** Force a lightning strike. */
export function triggerLightning(o: TriggerOptions = {}): void { active?.strike(o); }

const api = { setWeather, getWeather, setSurfaceWetness, configureWeather, setWeatherGround, getSurfaceWetness, getSurfaceWater, getRainAt, triggerLightning };
export type WeatherService = typeof api;
declare module '../../core/world-types' {
  interface ServiceMap { weather: WeatherService }
}

// ---------- shared texture: layer 0 noise, layer 1 shelter and ground map ----------

const LAYER = MAP_N * MAP_N * 4;
let filled = false;
let texData: Uint16Array | null = null;
let tex: THREE.DataArrayTexture | null = null;

function texture(): THREE.DataArrayTexture {
  if (tex) return tex;
  texData = new Uint16Array(LAYER * 2);
  tex = new THREE.DataArrayTexture(texData, MAP_N, MAP_N, 2);
  tex.name = TEX;
  tex.format = THREE.RGBAFormat; tex.type = THREE.HalfFloatType;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

function upload(map: WeatherMap): void {
  const t = texture(), d = texData!, m = map.data;
  if (!filled) {
    const src = weatherNoise().data;
    for (let i = 0; i < LAYER; i++) d[i] = THREE.DataUtils.toHalfFloat(src[i]);
  }
  for (let k = 0; k < 4; k++) {
    let last = NaN, h = 0;
    for (let i = k; i < LAYER; i += 4) {
      if (m[i] !== last) { last = m[i]; h = THREE.DataUtils.toHalfFloat(last); }
      d[LAYER + i] = h;
    }
  }
  // Partial updates are only valid once the whole texture is on the GPU.
  if (filled) t.addLayerUpdate(1);
  t.needsUpdate = true;
}

const backend: WeatherBackend = {
  addShelter: (polygon, topY) => (polygon?.length >= 3 ? shelters.add(polygon.map(([x, z]) => [x, z] as const), topY) : () => {}),
  onLightning: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

export type WeatherSystem = RenderSystem & WeatherBackend & WeatherService;
type Ctx = RenderContext & { game?: WorldContext };

const wrap = (a: number) => ((a % DRIFT_PERIOD) + DRIFT_PERIOD) % DRIFT_PERIOD;

export function createWeatherSystem(): WeatherSystem {
  const map = new WeatherMap();
  let rain: Precipitation | null = null;
  let bolt: Bolt | null = null;
  let scene: THREE.Scene | null = null;
  const cam = new THREE.Vector3(), prev = new THREE.Vector3(), vel = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3();
  const drift = new THREE.Vector3();
  let prevT = NaN, driftT = NaN, lastT = NaN, lastSlot = NaN;
  let strike: Strike | null = null;
  let announced = false;
  let forced: Strike | null = null;
  let host: ReturnType<typeof hostGround> | null = null;
  let probe: SceneGround | null = null;
  let probeT = 0, calm = false;
  let hostId: unknown;
  let maskVersion = -1;
  let maskReleases: Release[] = [];
  let tier: QualityTier = env.quality;
  // ?lightning=x,z holds one strike at its peak, for still captures.
  let held: number[] | null = null;

  const readCam = (ctx: RenderContext) => {
    ctx.camera.updateMatrixWorld();
    ctx.camera.getWorldPosition(cam);
    ctx.camera.getWorldDirection(fwd);
  };

  // Built on first use, once fog and city lights are installed.
  const effects = () => {
    if (!rain) {
      rain = new Precipitation(); bolt = new Bolt();
      rain.setQuality(tier);
      scene!.add(rain.group, bolt.mesh);
    }
    return rain;
  };

  const begin = (s: Strike) => {
    if (!s.origin) {
      // Visible bolts favour the view ahead so players see some of them.
      const az = Math.atan2(fwd.x, fwd.z) + s.angle * (s.bolt ? 0.8 : Math.PI);
      s.origin = { x: cam.x + Math.sin(az) * s.dist, y: 0, z: cam.z + Math.cos(az) * s.dist };
    }
    strike = s; announced = false;
    if (s.bolt) { effects(); bolt!.build(s.seed, s.origin, 650 + rand(s.seed, 50) * 450); }
  };
  const announce = (o: THREE.Vector3Like, strength: number) => {
    announced = true;
    const e = { position: { x: o.x, y: o.y, z: o.z }, strength, delay: Math.hypot(o.x - cam.x, o.z - cam.z) / 343 };
    for (const fn of listeners) fn(e);
  };

  const syncView = (dt?: number) => {
    const elapsed = env.time - prevT;
    // Movement on a frozen frame can only be a camera cut.
    if (dt === 0 && elapsed < 1e-5 && cam.distanceToSquared(prev) > 1e-4) { vel.set(0, 0, 0); prev.copy(cam); }
    if (Number.isNaN(elapsed) || elapsed < -1e-3 || elapsed > 0.5) { vel.set(0, 0, 0); prev.copy(cam); prevT = env.time; }
    else if (elapsed > 1e-5) {
      tmp.subVectors(cam, prev).divideScalar(elapsed);
      // Faster than any kart can drive: a camera cut.
      if (tmp.lengthSq() > 110 * 110) vel.set(0, 0, 0);
      else vel.lerp(tmp, 1 - Math.exp(-elapsed * 15));
      prev.copy(cam); prevT = env.time;
    }
    if (!rain?.group.visible) return;
    const u = rain.uniforms, speed = vel.length();
    u.uCam.value.copy(cam);
    u.uCamVel.value.copy(vel).multiplyScalar(speed > 45 ? 45 / speed : 1);
    u.uShutter.value = THREE.MathUtils.lerp(1 / 32, 1 / 90, Math.min(1, speed / 35));
    const fl = Math.hypot(fwd.x, fwd.z) || 1;
    u.uCenter.value.set(cam.x + (fwd.x / fl) * 5, cam.y + 2.5, cam.z + (fwd.z / fl) * 5);
  };

  const syncGround = (ctx: Ctx, raining: boolean) => {
    const game = ctx.game, masks = game?.world?.masks;
    if (masks && masks.version !== maskVersion) {
      maskVersion = masks.version;
      maskReleases.forEach((r) => r());
      maskReleases = masks.all().filter((m) => m.appliesTo.includes('rain') && m.maxY !== undefined).map((m) => shelters.insert(m, m.maxY!));
    }
    if (!raining || groundSampler) return;
    if (game) host ??= hostGround(game);
    let id: unknown;
    if (host?.available()) { fallbackGround = host.fn; id = host.id(); }
    else {
      probe ??= new SceneGround(ctx.scene);
      if (probe.scanned < 0 || probe.empty || Math.abs(env.time - probeT) > 5) { probeT = env.time; probe.scan(); }
      fallbackGround = probe.sample; id = probe.version;
    }
    if (id !== hostId) { hostId = id; map.invalidate(); }
  };

  const lightning = () => {
    const t = env.time, slot = Math.floor(t / STRIKE_SLOT);
    if (Number.isNaN(lastT) || t < lastT - 1e-3 || t - lastT > 1) {
      lastSlot = NaN;
      if (strike !== forced) strike = null;
    }
    lastT = t;
    if (held) {
      if (!forced) {
        forced = { t, seed: 4242, strength: 1, dist: Math.hypot(held[0] - cam.x, held[1] - cam.z), angle: 0, bolt: true, origin: { x: held[0], y: 0, z: held[1] } };
        begin(forced);
      }
      forced.t = t - 0.03;
    }
    if (!forced && slot !== lastSlot) {
      const cand = slotStrike(slot, model.s.strikes);
      if (cand && t >= cand.t && t - cand.t < FLASH_LIFE) { lastSlot = slot; begin(cand); }
    }
    let f = 0;
    if (strike) {
      const age = t - strike.t;
      if (age > FLASH_LIFE || (age < -1e-3 && strike !== forced)) { strike = forced = null; }
      else if (age >= 0) { if (!announced) announce(strike.origin!, strike.strength); f = flash(strike, age); }
    }
    if (calm && strike) f = 0.25 * strike.strength * Math.sin((Math.PI * Math.min(1, Math.max(0, (t - strike.t) / FLASH_LIFE))));
    env.lightning = f;
    if (bolt) {
      bolt.mesh.visible = !!strike?.bolt && f > 0.05 && env.indoor < 0.5;
      bolt.uniforms.uGlow.value = Math.min(1, f * 1.3);
    }
  };

  const self = {
    map,
    strike(o: TriggerOptions) {
      const seed = 1e7 + Math.floor(rand(Math.round(env.time * 1000), 99) * 1e6);
      const dist = o.position ? Math.hypot(o.position.x - cam.x, o.position.z - cam.z) : 1100;
      forced = { t: env.time - (o.age ?? 0), seed, strength: o.strength ?? 1, dist, angle: 0.15, bolt: o.bolt ?? true, origin: o.position };
      begin(forced);
      lightning();
    },
  };

  return {
    name: 'weather',
    ...backend,
    ...api,
    init(ctx: Ctx) {
      active = self;
      scene = ctx.scene;
      tier = env.quality;
      const hold = ctx.game?.params?.raw?.get('lightning')?.split(',').map(Number);
      held = hold && hold.length === 2 && hold.every(Number.isFinite) ? hold : null;
      if (!started) { model.snap(resolvePreset(env.weather) ?? 'partly-cloudy'); started = true; } else adopt();
      write();
      env.lightning = 0;
      attachBackend.weather(backend);
      ctx.game?.services?.provide('weather', api);
      registerSharedTexture(TEX, texture(), 'highp sampler2DArray');
      filled = false;
      tex!.clearLayerUpdates();
      setSlot(SLOT_MAP, 0, 0, 0);
      setSlot(SLOT_GROUND, 4);
      addGlobalHook('surface', 'weather', SURFACE_PARS, SURFACE_BODY, { order: 10 });
      installSharedShaders();
    },
    update(dt, ctx: Ctx) {
      adopt();
      const sun = THREE.MathUtils.clamp(env.sunDir.y * 2, 0, 1) * (1 - env.overcast * 0.6);
      model.step(THREE.MathUtils.clamp(dt, 0, 0.25), sun);
      write();
      readCam(ctx);

      const raining = env.rain > 0.001;
      if (env.wetness + env.puddles + env.rain > 0.002) {
        syncGround(ctx, raining);
        const changed = map.update(shelters, cam.x, cam.y, cam.z, raining ? (groundSampler ?? fallbackGround) : null);
        if (changed || !filled) {
          upload(map);
          // Noise is generated on first wet weather so clear starts pay nothing.
          if (!filled) { ctx.renderer.initTexture?.(tex!); filled = true; }
        }
        setSlot(SLOT_MAP, map.centerX, map.centerZ, map.hasShelter ? 1 : 0);
      }
      calm = !!ctx.game?.services?.get<{ reducedMotion?: boolean }>('uiSettings')?.reducedMotion;
      lightning();

      const amount = env.rain * (1 - THREE.MathUtils.smoothstep(env.indoor, 0.2, 0.8));
      if (amount > 0.01) effects();
      if (rain) rain.group.visible = amount > 0.01;
      if (rain?.group.visible) {
        setSlot(SLOT_GROUND, groundAt(cam.x, cam.z, cam.y) ?? cam.y - 2.5);
        const u = rain.uniforms;
        u.uAmount.value = amount;
        // Drops travel on the steady wind; gusts only tilt their streaks.
        const [gx, gz] = env.wind, gl = Math.hypot(gx, gz) || 1, k = (model.s.windSpeed * 0.5) / gl;
        const sx = gx * k, sz = gz * k;
        u.uWindVel.value.set(gx * 0.5, -FALL_SPEED, gz * 0.5);
        const step = env.time - driftT;
        if (Number.isNaN(step) || step < -1e-3 || step > 1) drift.set(wrap(sx * env.time), wrap(-FALL_SPEED * env.time), wrap(sz * env.time));
        else drift.set(wrap(drift.x + sx * step), wrap(drift.y - FALL_SPEED * step), wrap(drift.z + sz * step));
        driftT = env.time;
        u.uDrift.value.copy(drift);
      }
      syncView(dt);
    },
    preRender(ctx) { readCam(ctx); syncView(); },
    setQuality(t) { tier = t; rain?.setQuality(t); },
    dispose() {
      rain?.dispose(); bolt?.dispose();
      rain = bolt = null;
      if (active === self) active = null;
      maskReleases.forEach((r) => r());
      maskReleases = [];
      host = null; probe = null; fallbackGround = null;
      strike = forced = null;
      env.lightning = 0;
      setSlot(SLOT_MAP, 0, 0, 0);
      started = false;
    },
  };
}

/** Restore defaults. Intended for tests. */
export function resetWeather(): void {
  Object.assign(model.tuning, DEFAULT_TUNING);
  model.dryScale = 1;
  model.snap('partly-cloudy');
  write();
  started = false;
}
