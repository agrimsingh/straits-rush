import { duskLive } from '../dusk-live/api';
import { DataUtils, HalfFloatType, LinearFilter, NearestFilter, RGBAFormat, Vector3, Vector4 } from 'three';
import type { RenderTargetOptions, ShaderMaterial, Texture, WebGLRenderTarget } from 'three';
import { Fullscreen, pass, target } from '../../../post/gpu';
import type { EnvState, RenderContext } from '../../shared';
import { createInShade } from '../../inshade';
import { PROFILES, blendProfile, conditionWeights, daylight } from './profiles';
import type { Condition, Profile } from './profiles';
import * as S from './shaders';

/**
 * Daytime camera response fitted to photographs of clear, overcast and dusk light. It is off at night. It meters a 64x36 copy of the
 * frame and applies its response inside the post composite, so every surface, including lookdev
 * stretches with their own baked light, goes through it.
 *
 * Two independent parts: `ground` meters the road toward measured asphalt levels, `tone` shapes the
 * whole frame. `?step=0` or `?camstep=0` turns both off, `?step=ground` and `?step=tone` keep only one.
 */

const mode = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('step');

export const cameraStep = {
  enabled: mode !== '0' && (typeof location === 'undefined' || new URLSearchParams(location.search).get('camstep') !== '0'),
  ground: mode !== 'tone',
  tone: mode !== 'ground',
  strength: 1,
  profiles: PROFILES,
};

export interface CameraFrame {
  /** The host composite this frame would draw; metering runs a low-resolution copy of it. */
  host: ShaderMaterial; dt: number; snap: boolean; indoor: number;
}

interface GameView {
  race?: { focus: number; pose?(i: number): { pos: { x: number; y: number; z: number } }; sim?: { karts?: { mode?: string; surface?: string; groundY?: number }[] } } | null;
  services?: { get(id: string): { mode?: string } | undefined };
}
const OFF_ROAD = new Set(['water', 'glide', 'wall']);

/** Ground metering is for asphalt seen from a kart: off over water, while gliding, on foot, and weaker on wet roads. */
export function groundShare(game: GameView | undefined, wetness: number): number {
  const how = game?.services?.get('explore')?.mode;
  if (how && how !== 'kart') return 0;
  const k = game?.race?.sim?.karts?.[game.race.focus];
  if (k && (OFF_ROAD.has(k.mode ?? '') || k.surface === 'water')) return 0;
  return 1 - 0.7 * Math.min(1, Math.max(0, wetness));
}

const fin = (x: number, d = 0) => (Number.isFinite(x) ? x : d);

export function createCameraStage(ctx: RenderContext, env: EnvState, fs: Fullscreen) {
  const H: RenderTargetOptions = { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter };
  const HN: RenderTargetOptions = { ...H, minFilter: NearestFilter, magFilter: NearestFilter };
  const mats: ShaderMaterial[] = [], targets: WebGLRenderTarget[] = [];
  const mk: typeof pass = (...a) => { const m = pass(...a); mats.push(m); return m; };
  const F = (n: string, w: number, h: number, o = HN) => { const t = target(`cam.${n}`, w, h, o); targets.push(t); return t; };
  const tex = (t: Texture | null = null) => ({ value: t });
  const v4 = () => ({ value: new Vector4() });

  const meter = F('meter', S.MW, S.MH * 2), hist = F('hist', S.BINS, S.BANDS + 1);
  let sA = F('sA', S.SOLVED, 1), sB = F('sB', S.SOLVED, 1);
  const atlas = F('atlas', S.MW, S.ATLAS_H, H);
  const uCamUp = { value: new Vector3() }, tMeter = tex(meter.texture), tSolve = tex();

  const uCamRad = { value: 1 }, meters = new Map<ShaderMaterial, ShaderMaterial | null>();
  const mHist = mk('camHist', S.HIST, { tMeter });
  const uSolve = { tHist: tex(hist.texture), tPrev: tex(), uT: v4(), uK: v4(), uZ: v4(), uL: v4(), uC: v4(), uG: v4(), uS: v4(), uTime: v4() };
  const mSolve = mk('camSolve', S.SOLVE, uSolve);
  const uF = v4(), mBake = mk('camBake', S.BAKE, { tSolve, tMeter, uF });
  const shade = createInShade(ctx, fs);
  const uniforms = { ...shade.uniforms, uCamUp, tCam: tex(atlas.texture), uCamW: { value: 1 }, uCamB: v4(), uCamC: v4() };

  const game = (ctx as RenderContext & { game?: GameView }).game;
  let fresh = true, share = 1;
  const P: Profile = { ...PROFILES.clear };
  let weights: Record<Condition, number> = conditionWeights(1, 0);

  return {
    get weights() { return weights; },
    control: cameraStep,
    /** Add to the uniforms of a composite built with `fold`. */
    uniforms,
    fold: S.foldCamera,
    /** Solved anchors and gains, for inspection. */
    read(): number[] { const b = new Uint16Array(sA.width * 4); ctx.renderer.readRenderTargetPixels(sA, 0, 0, sA.width, 1, b); return Array.from(b, (x) => +DataUtils.fromHalfFloat(x).toFixed(3)); },
    active: (indoor: number) => cameraStep.enabled && (cameraStep.ground || cameraStep.tone) && cameraStep.strength > 0 && indoor < 0.99 && daylight(fin(env.sunDir?.y, 0.8)) > 0.01,
    reset() { fresh = true; },
    /** Meter and solve. Call before drawing the folded composite; false means draw the host's own. */
    run(f: CameraFrame): boolean {
      let mMeter = meters.get(f.host);
      if (mMeter === undefined) {
        const src = S.meterFrom(f.host.fragmentShader);
        mMeter = src ? mk('camMeter', src, { ...f.host.uniforms, uCamUp, uCamRad }, f.host.defines as Record<string, number>, f.host.vertexShader) : null;
        meters.set(f.host, mMeter);
      }
      if (!mMeter) return false;
      const sunY = fin(env.sunDir?.y, 0.8);
      const gloom = Math.max(fin(env.overcast), fin(env.rain), (fin(env.cloudCover) - 0.1) * 1.2);
      weights = conditionWeights(sunY, gloom);
      blendProfile(weights, P, cameraStep.profiles);
      const snap = f.snap || fresh; fresh = false;
      const how = game?.services?.get('explore')?.mode;
      // The response was fitted to dry chase views; ease it elsewhere.
      const tone = cameraStep.tone ? (how && how !== 'kart' ? 0.5 : 1) * (1 - 0.4 * Math.min(1, fin(env.rain))) : 0, want = cameraStep.ground ? groundShare(game, fin(env.wetness)) : 0;
      share = snap || !cameraStep.ground ? want : share + (want - share) * (1 - Math.exp(-f.dt * 1.5));
      const ground = share > 0.01 ? share : 0;

      const up = uCamUp.value.set(0, 1, 0).transformDirection(ctx.camera.matrixWorldInverse); up.z = -up.z;
      uCamRad.value = fin(env.baseExposure, 1.1) / 1.1;
      fs.draw(mMeter, meter);
      fs.draw(mHist, hist);
      [sA, sB] = [sB, sA];
      uSolve.tPrev.value = sB.texture;
      uSolve.uT.value.set(P.p5, P.p50, P.p95, P.p99);
      uSolve.uK.value.set(P.k5, P.k50, P.k95, P.k99);
      uSolve.uZ.value.set(P.z5, P.z50, P.z95, P.z99);
      uSolve.uL.value.set(P.shift, P.expand, P.squeeze, tone);
      const kart = game?.race?.pose?.(game.race.focus);
      uSolve.uC.value.set(P.local, P.kLocal, kart ? ctx.camera.matrixWorld.elements[13]! - kart.pos.y : 0, 0);
      uSolve.uG.value.set(P.gLit, P.gHold, P.gLift, P.gMax);
      uSolve.uS.value.set(P.gShade, P.gShadeK, P.gSpread, P.gSpreadK);
      uSolve.uTime.value.set(snap ? 1 : 1 - Math.exp(-f.dt * 0.7), !snap && env.lightning > 0.05 ? 1 : 0, P.gSplit, ground > 0 ? 1 : 0);
      fs.draw(mSolve, sA);
      tSolve.value = sA.texture;
      uF.value.set(P.dim * tone, P.rolloff * tone, P.gToe, 0);
      fs.draw(mBake, atlas);
      uniforms.uCamW.value = Math.min(1, cameraStep.strength) * (1 - f.indoor) * daylight(sunY) * (1 - duskLive.weight);
      uniforms.uCamC.value.set(P.tame * tone, P.cool * tone, P.leaf * tone, 0);
      uniforms.uCamB.value.set(P.gWarm, P.gCool, ground, P.gChroma);
      const gy = game?.race?.sim?.karts?.[game.race.focus]?.groundY;
      shade.run(f.host.uniforms, sA.texture, ground, Number.isFinite(gy) ? gy! : kart?.pos.y ?? null, game?.race);
      return true;
    },
    dispose() { shade.dispose(); [...mats, ...targets].forEach((x) => x.dispose()); },
  };
}
