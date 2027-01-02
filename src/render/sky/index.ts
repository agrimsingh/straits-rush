import { bayFrame } from '../post/baybaked';
import { HAZE, cloudHazeScale, deckUniforms, writeHaze } from '../lighting/step/haze';
import { BackSide, DataTexture, DataUtils, FogExp2, HalfFloatType, IcosahedronGeometry, LessEqualDepth, LinearFilter, Mesh, RGBAFormat, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { Scene, Texture, WebGLRenderTarget } from 'three';
import { SR_GLSL, bindSharedUniforms, onLightning, registeredLights, sharedUniforms } from '../lighting/shared';
import type { QualityTier, Release, RenderContext, RenderSystem } from '../lighting/shared';
import { LUT_H, LUT_W } from './atmosphere';
import { CloudDome } from './clouds';
import { DOME_GLSL, Pass, domeTarget } from './gpu';
import { FOG_GLSL, disableFog, installFog, writeFog } from './fog';
import { HdriSky } from './hdri';
import { bootSave } from '../../perf/mem/boot/gate';
import type { HdriLighting } from './hdri';
import { evaluateSky, smooth } from './model';
import type { SkyState, V3 } from './model';
import { createCloudNoise } from './noise';
import type { CloudNoise } from './noise';
import { COMPOSITE_FRAG, SKY_FRAG, SKY_VERT } from './shaders';

export { sunPosition, moonPosition, solarNoon, LATITUDE_DEG } from './astro';
export type { SkyPosition, MoonPosition } from './astro';

/** Handle published on the sky mesh (`mesh.userData.skyDome`) for image-based lighting. */
export interface SkyDome {
  /** Composited upper-hemisphere radiance without sun or moon disc. */
  texture: Texture;
  /** GLSL: vec2 srDomeUv(vec3 dir). */
  glsl: string;
  /** Increments whenever the dome content changes. */
  version: number;
  /** Radiance below the horizon used by the visible sky. */
  below: Vector3;
  /** Lighting overrides from the photographic sky, when it is active. */
  hdri?: HdriLighting;
  /** True while the photograph for the current hour is decoding and the texture is out of date. */
  waiting?: boolean;
}

export const SKY_DOME_NAME = 'sr-sky-dome';
/** GLSL snippet with `vec3 srFogSky(vec3 dir)`, the radiance of the sky at the horizon. Needs SR_GLSL. */
export const skyFogGlsl = SR_GLSL + FOG_GLSL;

interface Tier { res: [number, number]; strips: number; steps: [number, number]; still: number }
const TIERS: Record<QualityTier, Tier> = {
  low: { res: [1536, 384], strips: 48, steps: [72, 3], still: 3 },
  medium: { res: [2560, 640], strips: 40, steps: [110, 4], still: 4 },
  high: { res: [3072, 768], strips: 48, steps: [130, 5], still: 4 },
  ultra: { res: [4096, 1024], strips: 64, steps: [150, 6], still: 4 },
};

/** Deterministic placement of the cloud field for a given day and hour. */
export function cloudDrift(clock: number): { offset: [number, number]; evolve: [number, number] } {
  // `clock` is hours since the start of the year. Slow prevailing drift of about 1 km per hour.
  const k = ((((clock - 8688) % 896) + 896) % 896);
  return { offset: [39.2 + k * 0.8, -8.3 - k * 0.5], evolve: [k * 0.15, -k * 0.08] };
}

const WEST = new Vector2(-0.3, 0.1);
const set3 = (v: Vector3, a: V3) => v.set(a[0], a[1], a[2]);

export function createSkySystem(): RenderSystem {
  let ctx: RenderContext;
  let noise: CloudNoise;
  let clouds: CloudDome;
  let target: WebGLRenderTarget;
  let lut: DataTexture;
  let lutData: Uint16Array;
  let comp: ReturnType<typeof makeComp>;
  let mesh: Mesh<IcosahedronGeometry, ShaderMaterial>;
  let dome: SkyDome;
  let state: SkyState;
  let key = '';
  let tier: QualityTier;
  let prevFog: Scene["fog"] = null;
  let fog: FogExp2;
  let release: Release = () => {};
  const flashDir = new Vector3(0.3, 0.25, -0.9).normalize();
  const drift: [number, number] = [0, 0];
  let lightsSeen = -1;
  const cityDir = new Vector2(-1, 0.3).normalize();
  const camPos = new Vector3();
  let hdri: HdriSky | null = null;

  function makeComp() {
    return new Pass(COMPOSITE_FRAG, {
      uLut: { value: lut as Texture }, uA: { value: clouds.texA }, uB: { value: clouds.texB },
      uBlend: { value: 1 }, uSunAz: { value: new Vector2(1, 0) },
      uSun: { value: new Vector3() }, uTop: { value: new Vector3() }, uBot: { value: new Vector3() },
      uEdge: { value: 0.03 }, uHaze: { value: 0.02 }, uSunSide: { value: 0 }, uWisp: { value: 0 }, uWispFade: { value: 0 }, uCity: { value: new Vector3() }, uCityDir: { value: cityDir }, srEnv: sharedUniforms.srEnv!,
    });
  }

  function build(t: QualityTier) {
    tier = t;
    const q = TIERS[t];
    clouds?.dispose();
    clouds = new CloudDome(ctx.renderer, noise, q.res[0], q.res[1], q.strips, q.steps, q.still);
    if (target) target.setSize(q.res[0], q.res[1]);
    else target = domeTarget(q.res[0], q.res[1]);
    key = '';
  }

  function evaluate(): boolean {
    const e = ctx.env;
    const k = `${e.hours.toFixed(4)}|${e.dayOfYear}|${e.cloudCover.toFixed(3)}|${e.overcast.toFixed(3)}|${e.rain.toFixed(3)}|${e.haze.toFixed(2)}|${HAZE.rev}`;
    if (k === key && !hdri?.poll()) return false;
    key = k;
    state = evaluateSky(e);
    hdri?.apply(state, ctx);
    if (hdri) dome.waiting = hdri.waiting;
    dome.hdri = hdri?.lighting;
    e.sunDir.set(state.sun.x, state.sun.y, state.sun.z);
    e.moonDir.set(state.moon.x, state.moon.y, state.moon.z);
    set3(e.lightDir, state.lightDir);
    e.lightColor.setRGB(...state.lightColor);
    e.lightIntensity = state.lightIntensity;
    e.night = state.night;
    e.baseExposure = state.exposure;
    e.skyColor.setRGB(...state.sky);
    e.horizonColor.setRGB(...state.horizon);

    const t = state.table;
    for (let i = 0, j = 0; i < t.length; i += 3, j += 4) {
      lutData[j] = DataUtils.toHalfFloat(t[i]!);
      lutData[j + 1] = DataUtils.toHalfFloat(t[i + 1]!);
      lutData[j + 2] = DataUtils.toHalfFloat(t[i + 2]!);
    }
    lut.needsUpdate = true;

    const u = comp.uniforms;
    u.uSunAz.value.set(state.sun.x, state.sun.z);
    if (u.uSunAz.value.lengthSq() < 1e-10) u.uSunAz.value.set(1, 0);
    u.uSunAz.value.normalize();
    set3(u.uSun.value, state.cloudSun);
    set3(u.uTop.value, state.cloudTop);
    set3(u.uBot.value, state.cloudBottom);
    set3(u.uCity.value, state.cityGlow);
    u.uSunSide.value = state.sunSide;
    u.uWisp.value = 0.85 * smooth(0.02, -0.05, state.sun.y) * (1 - smooth(0.14, 0.28, state.cover));
    // Wisps read far more strongly against a day sky, so thin them there.
    u.uWispFade.value = 0.45 * smooth(-0.03, 0.06, state.sun.y) * (1 - smooth(0.14, 0.28, state.cover));
    const wet = Math.min(1, Math.max(0, e.rain));
    u.uEdge.value = 0.02 + 0.012 * Math.min(3, e.haze) + 0.25 * wet;
    u.uHaze.value = 0.018 * (0.6 + 0.4 * Math.min(3, e.haze)) + 0.15 * wet;
    u.uHaze.value *= cloudHazeScale(e, state.sun.y);
    writeHaze(state, e);

    const m = (n: string) => mesh.material.uniforms[n]!;
    (m('uSunD').value as Vector3).copy(e.sunDir);
    set3(m('uDisc').value as Vector3, state.discColor);
    (m('uMoonD').value as Vector3).copy(e.moonDir);
    const mo = 0.9 / Math.max(1, state.exposure * 0.5) * (0.15 + 0.85 * state.night) * smooth(-0.02, 0.08, state.moon.y);
    (m('uMoonC').value as Vector3).set(1, 0.95, 0.88).multiplyScalar(mo);
    m('uStars').value = (1 - bayFrame.stars) * 0.12 * smooth(0.9, 1, state.night) * (1 - state.overcast);
    dome.below.set(state.horizon[0] * 0.55, state.horizon[1] * 0.55, state.horizon[2] * 0.55);
    fog.color.copy(e.horizonColor);
    fog.density = state.fogDensity;
    return true;
  }

  function draw(dirty: boolean) {
    dirty = locateCity() || dirty;
    const e = ctx.env;
    if (hdri?.waiting) return;
    if (hdri?.opaque) { if (dirty) { hdri.render(ctx, target); dome.version++; if (!e.capture && bootSave()) clouds.park(); } return; }
    const cd = cloudDrift(cloudClock(e.hours, e.dayOfYear, e.capture));
    deckUniforms.uDeckAt.value.set(cd.offset[0] + drift[0], cd.offset[1] + drift[1]);
    const moved = clouds.update({
      light: state.cloudLightDir, offset: [cd.offset[0] + drift[0], cd.offset[1] + drift[1]],
      evolve: [cd.evolve[0] + drift[0] * 0.3, cd.evolve[1], state.convection],
      cover: state.cover, overcast: state.overcast, rain: Math.min(1, Math.max(0, e.rain)),
    }, e.capture);
    if (!dirty && !moved) return;
    const u = comp.uniforms;
    u.uA.value = clouds.texA; u.uB.value = clouds.texB; u.uBlend.value = clouds.blend;
    comp.render(ctx.renderer, target);
    hdri?.render(ctx, target);
    dome.version++;
  }

  let pending = false;
  let lastClock = NaN, laps = 0;

  /** Hours on a continuous clock; live wraps across midnight don't jump the cloud field. */
  function cloudClock(hours: number, day: number, snap: boolean): number {
    const c = (day - 1) * 24 + hours;
    if (snap) laps = 0;
    else if (!Number.isNaN(lastClock)) {
      if (c - lastClock < -20 && c - lastClock > -24.5) laps += 24;
      else if (c - lastClock > 20 && c - lastClock < 24.5) laps -= 24;
      else if (Math.abs(c - lastClock) > 1) laps = 0;
    }
    lastClock = c;
    return c + laps;
  }

  /** Aim the night glow toward the registered city lights, or the CBD by default. */
  const cityAt = new Vector2(-150, 200), aim = new Vector2();
  function locateCity(): boolean {
    const reg = registeredLights();
    if (reg.version !== lightsSeen) {
      lightsSeen = reg.version;
      let x = 0, z = 0, n = 0;
      for (const b of reg.batches) {
        const stride = Math.max(1, b.length >> 8);
        for (let i = 0; i < b.length; i += stride) {
          const l = b[i]!;
          if (l.preset === 'interior') continue;
          x += l.position.x * stride; z += l.position.z * stride; n += stride;
        }
      }
      if (n > 20) cityAt.set(x / n, z / n); else cityAt.set(-150, 200);
    }
    ctx.camera.getWorldPosition(camPos);
    aim.set(cityAt.x - camPos.x, cityAt.y - camPos.z);
    // Blend toward a fixed heading near the centre so the glow turns smoothly.
    aim.multiplyScalar(1 / 600).add(WEST).normalize();
    if (aim.distanceToSquared(cityDir) < (ctx.env.capture ? 1e-8 : 4e-4)) return false;
    cityDir.copy(aim);
    return state.cityGlow[0] > 0;
  }

  return {
    name: 'sky',
    async init(c) {
      ctx = c;
      hdri = await HdriSky.create(c);
      installFog();
      prevFog = c.scene.fog;
      fog = new FogExp2(0xffffff, 0.0001);
      c.scene.fog = fog;

      noise = createCloudNoise(c.renderer);
      build(c.env.quality);
      lutData = new Uint16Array(LUT_W * LUT_H * 4).fill(DataUtils.toHalfFloat(1));
      lut = new DataTexture(lutData, LUT_W, LUT_H, RGBAFormat, HalfFloatType);
      lut.minFilter = lut.magFilter = LinearFilter;
      comp = makeComp();

      dome = { texture: target.texture, glsl: DOME_GLSL, version: 0, below: new Vector3() };
      deckUniforms.uDeckMap.value = noise.map.texture; deckUniforms.uDeckVol.value = noise.volume.texture;
      const v3 = () => ({ value: new Vector3() });
      const mat = new ShaderMaterial({
        vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: BackSide,
        depthWrite: false, depthFunc: LessEqualDepth, fog: false,
        uniforms: bindSharedUniforms({
          ...deckUniforms, uDome: { value: target.texture }, uSunD: v3(), uDisc: v3(), uMoonD: v3(), uMoonC: v3(),
          uFlashD: { value: flashDir }, uBelow: { value: dome.below }, uStars: { value: 0 }, uFlash: { value: 0 },
        }),
      });
      mesh = new Mesh(new IcosahedronGeometry(10, 3), mat);
      mesh.name = SKY_DOME_NAME;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1e6; // after opaque geometry so early depth rejection applies
      mesh.matrixAutoUpdate = false;
      mesh.userData.skyDome = dome;
      c.scene.add(mesh);

      release = onLightning(({ position }) => {
        flashDir.set(position.x - ctx.camera.position.x, 0, position.z - ctx.camera.position.z);
        if (flashDir.lengthSq() < 1) flashDir.set(1, 0, 0);
        flashDir.normalize().setY(0.25).normalize();
      });

      evaluate();
      locateCity();
      writeFog(state, c.camera.far, 0);
      draw(true);
    },
    update(dt, c) {
      ctx = c;
      const e = c.env;
      if (e.quality !== tier) build(e.quality);
      if (e.capture) { drift[0] = 0; drift[1] = 0; }
      else {
        // km per second, wind aloft is stronger than at street level
        drift[0] -= e.wind[0] * dt * 0.003;
        drift[1] -= e.wind[1] * dt * 0.003;
      }
      pending = evaluate() || pending;
      const flash = Math.min(1, Math.max(0, e.lightning));
      mesh.material.uniforms.uFlash!.value = flash * 0.35 / Math.sqrt(state.exposure);
      writeFog(state, c.camera.far, (flash * 0.08) / state.exposure);
    },
    preRender(c) {
      ctx = c;
      draw(pending);
      pending = false;
    },
    setQuality(t, c) { ctx = c; if (t !== tier) { build(t); pending = true; } },
    dispose() {
      release();
      hdri?.dispose();
      ctx.scene.remove(mesh);
      if (ctx.scene.fog === fog) ctx.scene.fog = prevFog;
      disableFog();
      mesh.geometry.dispose(); mesh.material.dispose();
      clouds.dispose(); target.dispose(); noise.dispose(); lut.dispose(); comp.dispose();
    },
  };
}
