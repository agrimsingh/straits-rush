import * as THREE from 'three';
import type { GameSystem, RenderPipeline, WeatherKind, WorldContext } from '../../core/world-types';
import { LibraryMaterials } from './materialService';
import type { MaterialsModule } from './materialService';
import { createPipeline } from './pipeline';
import type { Pipeline } from './pipeline';
import * as shared from './shared';
import { addWake, addWaterBody, env, installSharedShaders, onLightning, splash } from './shared';
import type { RenderContext, WakeEmitter, WaterBodyDesc, WeatherPreset } from './shared';
import { available, createSystems, findModule, postFactory } from './systems';

declare module '../../core/world-types' {
  interface ServiceMap { render: RenderService }
}
declare module '../../core/events' {
  interface AppEvents { 'render:lightning': { position: THREE.Vector3Like; strength: number; delay: number } }
}

export type RenderService = typeof shared & { pipeline: Pipeline; setDefaultWater(on: boolean): void };

const WEATHER: Record<WeatherKind, WeatherPreset> = {
  clear: 'clear', cloudy: 'partly-cloudy', overcast: 'overcast', haze: 'haze' as WeatherPreset, rain: 'rain', storm: 'storm',
};

const SLOTS: [string, string][] = [
  ['createWeatherSystem', 'weather'], ['createSkySystem', 'sky'], ['createSunSystem', 'lighting'],
  ['createWaterSystem', 'water'], ['createMaterialsSystem', 'materials'],
];

type SetWeather = (w: WeatherPreset, o?: { transition?: number; immediate?: boolean }) => void;

export default (): GameSystem => {
  let pipe: Pipeline;
  let rc: RenderContext & { game: WorldContext };
  let have = new Set<string>();
  let setWeather: SetWeather | undefined;
  let applied: WeatherKind | null = null;
  let jump = false;
  let wakes: WakeEmitter[] = [];
  let water: THREE.Mesh | null = null;
  let releaseWater: (() => void) | null = null;
  let settingsSeen = false;
  let applySettings: (s?: Record<string, any>) => void = () => {};
  let settleMats: (() => Promise<void>) | undefined;
  let offLightning: (() => void) | null = null;

  const pull = (g: WorldContext) => {
    const e = g.env;
    env.hours = e.timeOfDay;
    env.indoor = e.indoor ?? 0;
    env.indoorExposure = Number(e.indoorExposure ?? 0);
    if (have.has('createWeatherSystem') && setWeather) {
      if (e.weather !== applied) {
        // `env.weatherTransition` (seconds) opts into a gradual change.
        const t = Number(e.weatherTransition ?? 0);
        setWeather(WEATHER[e.weather] ?? 'clear', { immediate: applied === null || env.capture || t <= 0, transition: t });
        applied = e.weather;
      }
    } else {
      env.weather = WEATHER[e.weather] ?? 'clear';
      env.cloudCover = e.cloud; env.rain = e.rain; env.wetness = e.wetness; env.puddles = e.wetness * 0.8;
      env.overcast = THREE.MathUtils.smoothstep(e.cloud, 0.5, 1);
      env.haze = 0.6 + e.fog * 2.5;
      env.wind[0] = e.wind.x; env.wind[1] = e.wind.z;
    }
    if (!have.has('createSkySystem')) { env.night = e.night; env.sunDir.set(e.sunDir.x, e.sunDir.y, e.sunDir.z); }
  };

  const push = (g: WorldContext) => {
    const e = g.env;
    if (have.has('createSkySystem')) {
      e.night = env.night;
      e.sunDir.x = env.sunDir.x; e.sunDir.y = env.sunDir.y; e.sunDir.z = env.sunDir.z;
    }
    if (have.has('createWeatherSystem')) {
      e.cloud = env.cloudCover; e.rain = env.rain; e.wetness = env.wetness;
      e.fog = THREE.MathUtils.clamp((env.haze - 0.6) / 2.5, 0, 1);
      e.wind.x = env.wind[0]; e.wind.z = env.wind[1];
      e.puddles = env.puddles; e.lightning = env.lightning;
    }
    e.exposure = env.baseExposure;
  };

  const setDefaultWater = (on: boolean) => {
    if (!on) { releaseWater?.(); releaseWater = null; water?.removeFromParent(); water = null; return; }
    if (water || !have.has('createWaterSystem')) return;
    water = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
    water.name = 'water';
    water.userData.surface = true;
    water.position.y = 1;
    water.updateMatrixWorld(true);
    rc.game.cityRoot.add(water);
    releaseWater = addWaterBody({ kind: 'bay', mesh: water, level: 1 });
  };

  const present = available();
  return {
    id: 'render',
    slot: 'post',
    order: -100,
    inSandbox: true,
    replaces: SLOTS.filter(([fn]) => present.has(fn)).map(([, s]) => s),
    enabled: (g) => g.params.raw.get('render') !== '0',

    async init(g) {
      installSharedShaders();
      rc = { renderer: g.renderer, scene: g.scene, camera: g.camera, env, game: g };
      env.quality = g.quality.tier;
      env.capture = g.params.manual;
      env.hours = g.env.timeOfDay;
      const mats = findModule('../materials/index.ts') as unknown as MaterialsModule | undefined;
      const getWater = findModule('../water/index.ts')?.getWaterMaterial as ((k: WaterBodyDesc['kind'], level?: number) => THREE.Material) | undefined;
      const lib = mats?.getMaterial ? new LibraryMaterials(mats) : null;
      if (lib) g.services.provide('materials', lib);
      if (getWater) {
        for (const kind of ['bay', 'river', 'sea', 'canal', 'pond'] as const) {
          const f = (o: Record<string, any>) => getWater(kind, o.level);
          g.materials.register?.(`water-${kind}`, f);
          if (kind === 'bay') g.materials.register?.('water', f);
        }
      }
      const skip = (g.params.raw.get('rskip') ?? '').split(',').map((s) => `create${s}System`);
      const made = createSystems(skip);
      have = made.have;
      setWeather = findModule('../weather/index.ts')?.setWeather as SetWeather | undefined;
      const post = skip.includes('createPostSystem') ? undefined : postFactory();
      const q = g.params.raw, ov: Partial<Record<'wetness' | 'puddles' | 'rain', number>> = {};
      for (const [k, f] of [['wet', 'wetness'], ['puddles', 'puddles'], ['rain', 'rain']] as const) if (q.has(k)) ov[f] = Number(q.get(k));
      if (ov.wetness !== undefined && ov.puddles === undefined) ov.puddles = ov.wetness;
      if (Object.keys(ov).length) made.systems.splice(have.has('createWeatherSystem') ? 1 : 0, 0, { name: 'overrides', init() {}, update() { Object.assign(env, ov); } });
      // Interiors keep their own exposure target, independent of the sun outside.
      let outdoor = 1, blended = -1;
      made.systems.unshift({ name: 'outdoor-exposure', init() {}, update() { if (blended > 0 && env.baseExposure === blended) env.baseExposure = outdoor; blended = -1; } });
      made.systems.push({ name: 'indoor-exposure', init() {}, update() {
        if (env.indoor <= 0) return;
        const target = env.indoorExposure > 0 ? env.indoorExposure : 1.5;
        outdoor = env.baseExposure;
        env.baseExposure = blended = outdoor * Math.pow(target / Math.max(outdoor, 1e-3), Math.min(1, env.indoor));
      } });
      pipe = await createPipeline(rc, made.systems, post);
      settleMats = mats?.whenSettled;
      pull(g);
      pipe.update(0);
      push(g);
      offLightning = onLightning((e) => g.events.emit('render:lightning', e));
      g.events.on('env:changed', () => { jump = true; pull(g); pipe.update(0); push(g); });
      if (g.params.raw.get('water') !== '0') setDefaultWater(true);
      g.services.provide('render', { ...shared, pipeline: pipe, setDefaultWater });

      // Player settings from the UI. renderScale 1 keeps the tier's own scale.
      applySettings = (s?: Record<string, any>) => {
        if (!s || !pipe.post?.setOptions) return;
        settingsSeen = true;
        const o: Record<string, unknown> = {};
        if (typeof s.renderScale === 'number' && s.renderScale > 0) o.renderScale = Math.abs(s.renderScale - 1) < 1e-3 ? null : s.renderScale;
        if (s.motionBlur !== undefined) o.motionBlur = s.reducedMotion ? false : s.motionBlur;
        pipe.post.setOptions(o);
      };
      applySettings(g.services.get<Record<string, any>>('uiSettings'));
      (g.events as any).on('ui:settings', (e: { settings?: Record<string, any> }) => applySettings(e.settings));

      let W = 1, H = 1;
      const r = g.renderer;
      const service: RenderPipeline = {
        resize(w, h, pr) { W = w; H = h; pipe.resize(w, h, pr); },
        render(dt, views, time) {
          env.time = time;
          const single = views.length === 1 && pipe.post;
          r.setScissorTest(!single && views.length > 1);
          for (const v of views) {
            const { x, y, w, h } = v.viewport;
            const a = (W * w) / (H * h);
            if (v.camera.aspect !== a) { v.camera.aspect = a; v.camera.updateProjectionMatrix(); }
            if (single) {
              if (rc.camera !== v.camera) pipe.setCamera(v.camera);
              r.setViewport(0, 0, W, H);
              pipe.draw(dt);
            } else {
              rc.camera = v.camera;
              for (const s of pipe.systems) s.preRender?.(rc);
              const tm = r.toneMapping, ex = r.toneMappingExposure;
              if (have.has('createSkySystem') || pipe.post) { r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = env.baseExposure * 0.7; }
              r.setViewport(x * W, y * H, w * W, h * H); r.setScissor(x * W, y * H, w * W, h * H);
              r.render(g.scene, v.camera);
              r.toneMapping = tm; r.toneMappingExposure = ex;
            }
          }
        },
      };
      g.services.provide('pipeline', service);
    },

    lateUpdate(f, g) {
      if (settleMats && (f.dt === 0 || f.frame % 30 === 0)) g.track(settleMats());
      if (!settingsSeen) { settingsSeen = true; applySettings(g.services.get<Record<string, any>>('uiSettings')); }
      env.time = f.time - f.dt;
      pull(g);
      const race = g.race;
      if (race) wakes.forEach((w, i) => {
        const k = race.sim.karts[i], p = race.pose(i).pos;
        w.enabled = k.mode === 'water' || (k.surface === 'water' && !k.airborne);
        w.position.x = p.x; w.position.y = p.y; w.position.z = p.z;
      });
      pipe.update(f.dt);
      push(g);
      if (jump) { jump = false; pipe.post?.resetHistory?.(); }
    },

    onRaceStart(race) {
      pipe.post?.resetHistory?.();
      if (!have.has('createWaterSystem')) return;
      wakes = race.sim.karts.map((_, i) => { const w = addWake(race.pose(i).pos, 1.6); w.enabled = false; return w; });
      race.onType('land', (e) => { if (e.surface === 'water') splash(race.pose(e.kart).pos, THREE.MathUtils.clamp(e.impact / 8, 0.3, 1.5)); });
    },
    onRaceEnd() { for (const w of wakes) w.release(); wakes = []; },
    onQuality(q) { pipe.setQuality(q.tier); },
    dispose() { setDefaultWater(false); offLightning?.(); pipe.dispose(); },
  };
};
