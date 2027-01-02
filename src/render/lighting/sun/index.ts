import { PCFShadowMap, Vector2, Vector3 } from 'three';
import type { Texture } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { addGlobalHook, setSlot, slotIndex, sunMasks } from '../shared';
import type { EnvState, QualityTier, RenderContext, RenderSystem } from '../shared';
import { CascadedSunShadow, patchSunShadowChunk } from './cascades';
import { calmSun, DAYFILL, dayWeight, fillShape, mixedFill, mixedSun, nightFill, photoSky, roughGain } from './dayfill';
import { SkyIbl } from './ibl';
import { SunMaskReceiver } from './mask';
import { shadeFillBody, shadeFillTune } from './shadeFill';
import { installStaggeredShadows } from './shadowPass';
import type { DomeSource } from './ibl';
import { gpuMemOn } from '../../../perf/gpumem/flags';

export type { ShadowUserData } from './shadowPass';
export { CASCADES, CascadedSunShadow } from './cascades';

interface Tier { size: number; splits: number[]; radius: number; casters: number; iblGap: number; every: number[]; cull: number[] }
export const SUN_TIERS: Record<QualityTier, Tier> = {
  low: { size: 1024, splits: [12, 40, 120, 300], radius: 1.2, casters: 300, iblGap: 1.0, every: [1, 3, 6, 12], cull: [0, 0.5, 2, 5] },
  medium: { size: 1536, splits: [14, 48, 150, 450], radius: 1.5, casters: 400, iblGap: 0.4, every: [1, 2, 4, 8], cull: [0, 0.4, 1.6, 4] },
  high: { size: 2048, splits: [16, 56, 190, 650], radius: 1.8, casters: 500, iblGap: 0.25, every: [1, 2, 4, 6], cull: [0, 0.3, 1.2, 3] },
  ultra: { size: 3072, splits: [18, 64, 230, 900], radius: 2.2, casters: 600, iblGap: 0.15, every: [1, 1, 2, 4], cull: [0, 0, 1, 2.5] },
};

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * Share of shadowing kept under the night key. The faint fill used while the moon is down
 * (0.015) casts shadows too weak to see, so the medium tier skips them.
 */
export function nightShadowWeight(tier: QualityTier, sunY: number, intensity: number): number {
  if ((tier !== 'medium' && tier !== 'low') || sunY > -0.06) return 1;
  return smoothstep(0.02, 0.035, intensity);
}
/** Cascade size kept while shadows rest. Every reader ignores the map at zero strength. */
export const REST_SIZE = 64;
const lean = gpuMemOn('shadow');
const S_FILL = slotIndex('lighting', 0), S_SHADE = slotIndex('lighting', 1);
// Diffuse fill and reflections are trimmed in sunshine; mirror reflections least.
const FILL_BODY = `
#if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse) && !defined(SR_LOCAL_ENV)
if (srEnv[${S_FILL}].w > 0.5) {
  vec4 srFill = srEnv[${S_FILL}];
  #ifdef USE_LIGHTMAP
  irradiance = (irradiance - lightMapIrradiance) * srFill.x + lightMapIrradiance;
  #else
  irradiance *= srFill.x;
  #endif
  #if defined(STANDARD) && defined(RE_IndirectSpecular)
  radiance *= mix(srFill.z, mix(srFill.y, srFill.x, 0.5), smoothstep(0.2, 0.8, material.roughness));
  #endif
}
#endif` + shadeFillBody(S_SHADE);
const lumOf = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const sig = (e: EnvState) => [e.sunDir.x, e.sunDir.y, e.sunDir.z, e.skyColor.r / (lumOf(e.skyColor) + 1e-5), e.skyColor.b / (lumOf(e.skyColor) + 1e-5), e.cloudCover, e.overcast, e.rain];

export interface SunSystem extends RenderSystem {
  /** The single permanent sun/moon light. Never remove it or toggle castShadow. */
  readonly light: SunLight;
  readonly shadow: CascadedSunShadow;
  readonly iblUpdates: number;
}

export function createSunSystem(): SunSystem {
  const light = new SunLight(0xffffff, 1);
  light.name = 'sr-sun';
  const shadow = new CascadedSunShadow();
  light.shadow = shadow;
  light.castShadow = true;
  shadow.normalBias = 1.6;           // in texels
  shadow.bias = 1.0 / 3000;          // depth per texel-metre (fixed 3000 m range)
  let ibl: SkyIbl;
  let ctx: RenderContext;
  let tier: Tier, tierName: QualityTier = 'high', resting = false;
  let prevEnv: Texture | null = null;
  let prevInt = 1;
  let src: DomeSource | null = null;
  let lastSig: number[] = [];
  let lastLum = 1, nextLum = 1;
  let lastVersion = -1;
  let since = 0;
  const ambient = new Vector3();

  function applyTier(t: QualityTier) {
    tier = SUN_TIERS[t]; tierName = t;
    shadow.mapSize.set(tier.size, tier.size);
    shadow.splits = tier.splits;
    shadow.radius = tier.radius;
    shadow.casterRange = tier.casters;
    shadow.camera.far = tier.splits[3]!;
    shadow.intervals = tier.every; shadow.cullRadius = tier.cull;
    shadow.invalidate();
  }

  function follow(e: EnvState, c: RenderContext) {
    light.position.copy(e.lightDir);
    if (light.position.lengthSq() < 1e-8) light.position.set(0, 1, 0);
    light.updateMatrixWorld();
    light.color.copy(e.lightColor);
    photoSky.weight = src?.hdri?.weight ?? 0;
    calmSun(light.color, e, photoSky.weight);
    // Enclosure is per surface (srIndoorMix), so the city seen through a window stays lit.
    light.intensity = e.lightIntensity * mixedSun(dayWeight(e), photoSky.weight);
    shadow.fullRefresh = e.capture;
    // A light that contributes nothing leaves its maps frozen, so they can rest as well.
    const weight = lean && light.intensity <= 1e-3 ? 0 : nightShadowWeight(tierName, e.sunDir.y, light.intensity);
    if (resting && weight > 0 && shadow.map) shadow.wake();
    shadow.setStrength((1 - 0.55 * Math.min(1, e.overcast)) * weight);
    resting = weight <= 0;
    const size = lean && resting ? REST_SIZE : tier.size;
    if (shadow.mapSize.x !== size) { shadow.mapSize.set(size, size); shadow.invalidate(); shadow.needsUpdate = true; }
    // Skip redrawing shadow maps while the light contributes nothing or casts no visible shadow.
    shadow.autoUpdate = (light.intensity > 1e-3 && !resting) || !shadow.map;
    shadow.view = c.camera;
  }

  function regenerate(e: EnvState, sliced = false) {
    const u = ibl.u;
    u.uSky.value.set(e.skyColor.r, e.skyColor.g, e.skyColor.b);
    u.uHor.value.set(e.horizonColor.r, e.horizonColor.g, e.horizonColor.b);
    ambient.copy(u.uSky.value);
    // Ground irradiance / pi: sky plus partly occluded sun.
    const sun = (e.lightIntensity * Math.max(0, e.lightDir.y)) / Math.PI;
    const ir = e.lightColor.r * sun, ig = e.lightColor.g * sun, ib = e.lightColor.b * sun;
    // Slightly lifted albedo stands in for inter-reflection between buildings.
    const cityN = e.night * e.night * (1 - 0.4 * smoothstep(-0.1, -0.2, e.sunDir.y));
    // After sunset local lights carry the foreground: dimmer, less blue sky fill and warmer street bounce.
    const dusk = smoothstep(0.04, -0.07, e.sunDir.y);
    const late = smoothstep(-0.1, -0.2, e.sunDir.y);
    const duskGain = 1 - 0.4 * dusk - 0.2 * late;
    u.uDusk.value.set(duskGain, 0.5 * dusk);
    ambient.multiplyScalar(duskGain);
    u.uGround.value.set(
      (ambient.x + ir * 0.5) * 0.24 + 0.011 * cityN,
      (ambient.y + ig * 0.5) * 0.21 + 0.0085 * cityN,
      (ambient.z + ib * 0.5) * 0.18 + 0.0065 * cityN);
    const day = dayWeight(e);
    ibl.shape.srShape.value.set(...fillShape(e, day));
    const hz = Math.hypot(e.lightDir.x, e.lightDir.z) || 1;
    ibl.shape.srSun.value.set(e.lightDir.x / hz, 0, e.lightDir.z / hz, DAYFILL.bounce * day);
    u.uUrban.value.set(
      (ambient.x * 0.7 + ir * 0.35) * 0.42 + 0.016 * cityN,
      (ambient.y * 0.7 + ig * 0.35) * 0.4 + 0.0125 * cityN,
      (ambient.z * 0.7 + ib * 0.35) * 0.38 + 0.0095 * cityN);
    // Partly neutralise daylight fill so shade stays only slightly cool.
    const l = lumOf(e.skyColor) + 1e-5;
    const sat = (1 - smoothstep(0.05, 0.35, e.sunDir.y)) * (1 - smoothstep(0.3, 0.8, e.night));
    const pull = (0.5 + 0.25 * sat) * (1 - e.night);
    const n = (v: number) => Math.min(1.6, Math.max(0.7, 1 + (l / Math.max(v, 1e-5) - 1) * pull));
    // Under a clear sun the visible sky is brighter than the fill that keeps sun and shade apart.
    const sunny = smoothstep(0.02, 0.3, e.sunDir.y) * (1 - smoothstep(0.15, 0.75, Math.max(e.overcast, e.rain)));
    fill = 1.0 - 0.5 * sunny;
    gloss = 1.0 - 0.22 * sunny;
    u.uGain.value.set(n(e.skyColor.r), n(e.skyColor.g), n(e.skyColor.b));
    const ph = src?.hdri;
    if (ph) {
      const w = ph.weight, v = (a: number[]) => new Vector3(a[0], a[1], a[2]);
      fill += (ph.fill - fill) * w; gloss += (ph.gloss - gloss) * w;
      u.uGain.value.lerp(v(ph.gain), w); u.uGround.value.lerp(v(ph.ground), w); u.uUrban.value.lerp(v(ph.urban), w);
      u.uDusk.value.lerp(new Vector2(1, ph.desat), w);
    }
    if (sliced) ibl.begin(src); else ibl.render(src);
    nextLum = l;
    if (!ibl.busy) { lastLum = l; ctx.scene.environment = ibl.texture; }
    lastSig = sig(e); lastVersion = src?.version ?? -1; since = 0;
  }

  function findDome() {
    const o = ctx.scene.getObjectByName('sr-sky-dome');
    src = (o?.userData.skyDome as DomeSource | undefined) ?? null;
  }
  let hadSrc = false;
  let masks: SunMaskReceiver | null = null;
  let maskVersion = 0, maskRedraw = 0;
  let uninstall = () => {};

  let fill = 1, gloss = 1;
  function intensity(e: EnvState) {
    const day = dayWeight(e);
    const nf = nightFill(e);
    setSlot(S_FILL, mixedFill(fill, day, photoSky.weight) * nf, roughGain(1 - (1 - fill) * 0.65, day) * nf, gloss, 1);
    const sk = tierName === 'low' ? 0 : day;
    const race = (ctx as RenderContext & { game?: { race?: { focus: number; pose?(i: number): { pos: { y: number } } } | null } }).game?.race;
    const road = race?.pose?.(race.focus)?.pos.y;
    setSlot(S_SHADE, shadeFillTune.fill * sk, shadeFillTune.gloss * sk, 0.5 * sk, road !== undefined && Number.isFinite(road) ? road : -1e5);
    const track = Math.min(2.5, Math.max(0.4, (lumOf(e.skyColor) + 1e-5) / lastLum));
    const flash = 1 + e.lightning * (1.5 + 4 * e.night);
    ctx.scene.environmentIntensity = track * flash;
  }

  return {
    name: 'sun',
    light, shadow,
    get iblUpdates() { return ibl?.count ?? 0; },
    init(c) {
      ctx = c;
      masks = new SunMaskReceiver();
      patchSunShadowChunk();
      addGlobalHook('indirect', 'sun-fill', '', FILL_BODY, { order: -10, anyLit: true });
      // Inside the game the engine owns this switch (off on the low tier).
      if (!('game' in c)) c.renderer.shadowMap.enabled = true;
      c.renderer.shadowMap.type = PCFShadowMap;
      applyTier(c.env.quality);
      follow(c.env, c);
      c.scene.add(light);
      uninstall = installStaggeredShadows(c.renderer, light, shadow);
      prevEnv = c.scene.environment; prevInt = c.scene.environmentIntensity;
      ibl = new SkyIbl(c.renderer);
      findDome(); hadSrc = !!src;
      regenerate(c.env);
      intensity(c.env);
    },
    update(dt, c) { ctx = c; since += dt; follow(c.env, c); },
    preRender(c) {
      ctx = c;
      const e = c.env;
      shadow.view = c.camera;
      shadow.fullRefresh = e.capture;
      masks?.update(c.camera.position, light.position, tierName !== 'low' && shadow.autoUpdate && c.renderer.shadowMap.enabled);
      // Casters dropped or restored by a mask change reach the cascades a frame or two later.
      if (sunMasks.version !== maskVersion) { maskVersion = sunMasks.version; maskRedraw = 3; }
      if (maskRedraw > 0) { maskRedraw--; shadow.invalidate(); }
      if (!src) findDome();
      if (src?.waiting) { intensity(e); return; }
      const s = sig(e);
      let diff = Math.abs(Math.log((lumOf(e.skyColor) + 1e-5) / lastLum)) * 0.5;
      for (let i = 0; i < s.length; i++) diff = Math.max(diff, Math.abs(s[i]! - lastSig[i]!));
      const stale = (src?.version ?? -1) !== lastVersion;
      if (!!src !== hadSrc) { hadSrc = !!src; regenerate(e); }
      else if (e.capture) { if (diff > 1e-5 || stale || ibl.busy) regenerate(e); }
      else if (diff > 0.35) regenerate(e);
      else if (ibl.busy) {
        if (ibl.step()) { lastLum = nextLum; ctx.scene.environment = ibl.texture; }
      } else if ((diff > 0.01 && since >= tier.iblGap) || (stale && since > 4)) regenerate(e, true);
      intensity(e);
    },
    setQuality(t) { applyTier(t); shadow.needsUpdate = true; },
    dispose() {
      uninstall();
      masks?.release();
      setSlot(S_FILL, 1, 1, 1, 0);
      setSlot(S_SHADE, 0);
      ctx.scene.remove(light);
      if (ctx.scene.environment === ibl.texture) { ctx.scene.environment = prevEnv; ctx.scene.environmentIntensity = prevInt; }
      ibl.dispose(); light.dispose();
    },
  };
}
