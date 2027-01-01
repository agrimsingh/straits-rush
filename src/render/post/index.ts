import { createSkyAerial } from '../it/sky-aerial';
import { readback } from '../../perf/readback';
import { BitReader } from '../../perf/readback/bits';
import { PinnedExposure, pinnedTarget } from '../../perf/readback/pinned';
import { fieldGlare } from '../lighting/step/night-field/api';
import { duskLive } from '../lighting/step/dusk-live/api';
import {
  DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, NoToneMapping,
  RedFormat, RGFormat, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4, DepthTexture,
} from 'three';
import type { Camera, IUniform, Material, ShaderMaterial, Texture, WebGLRenderTarget } from 'three';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { SMAAEdgesShader, SMAAWeightsShader } from 'three/addons/shaders/SMAAShader.js';
import { adaptedEv, ENV_SLOTS, env as sharedEnv, frameTargets, QUALITY_TIERS, setSlot, sharedSlotData } from '../lighting/shared';
import type { QualityTier, RenderContext } from '../lighting/shared';
import { bayFrame, updateBay } from './baybaked';
import { createBayGrade } from './baygrade';
import { TemporalAA } from './aa';
import { createCameraStage } from '../lighting/step/camera';
import { createIndoorStage } from '../lighting/indoor/pipeline';
import { hasKernelFog, installAOMask, setAOMask, uninstallAOMask } from './aoMask';
import { Fullscreen, pass, target, uniforms } from './gpu';
import { createLook, lookAdapt, lookMeter, lookReduce } from './look';
import * as S from './shaders';
import { createSsgi, injectSsgi } from './ssgi';
import { MASK_KNEE } from './ssgi/mask';
import type { SsgiTuning } from './ssgi';
import { createDayBounce } from '../it/day-bounce';
import { ToneLut } from './tonemap';
import type { Tonemapper } from './tonemap';

export type { Tonemapper };
export type AAMode = 'taa' | 'smaa' | 'fxaa' | 'none';
export type PostDebug = 'none' | 'ao' | 'ao-mask' | 'bloom' | 'depth' | 'ao-applied';

export interface PostOptions {
  /** Master switch. When false only base exposure and tone mapping run. */
  enabled: boolean;
  ao: boolean;
  /** 0..1.5 multiplier on ambient occlusion. */
  aoIntensity: number;
  /** Near-field AO radius in metres; grows slowly with distance. */
  aoRadius: number;
  /** How much AO reaches directly lit surfaces (0 = strictly indirect). */
  aoDirect: number;
  /** null follows the quality tier. */
  aa: AAMode | null;
  bloom: boolean;
  /** Multiplier on the default bloom mix. */
  bloomIntensity: number;
  autoExposure: boolean;
  /** Allowed adaptation in stops below / above env.baseExposure. */
  exposureRange: [number, number];
  /** Manual compensation in stops. */
  exposureBias: number;
  tonemapper: Tonemapper;
  grading: boolean;
  contrast: number;
  saturation: number;
  temperature: number;
  vignette: number;
  dither: boolean;
  /** Internal resolution scale; null follows the quality tier. */
  renderScale: number | null;
  debug: PostDebug;
}

export const DEFAULT_POST_OPTIONS: Readonly<PostOptions> = {
  enabled: true, ao: true, aoIntensity: 1, aoRadius: 1.6, aoDirect: 0.3, aa: null,
  bloom: true, bloomIntensity: 1, autoExposure: true, exposureRange: [-1, 1], exposureBias: 0,
  tonemapper: 'filmic', grading: true, contrast: 1, saturation: 1, temperature: 0, vignette: 0.12,
  dither: true, renderScale: null, debug: 'none',
};

interface Tier { slices: number; steps: number; aoPx: number; aoFar: number; aa: AAMode; levels: number; smaaSteps: number; scale: number }
const TIERS: Record<QualityTier, Tier> = {
  low: { slices: 0, steps: 0, aoPx: 0, aoFar: 0, aa: 'fxaa', levels: 5, smaaSteps: 8, scale: 0.75 },
  medium: { slices: 3, steps: 4, aoPx: 56, aoFar: 160, aa: 'smaa', levels: 6, smaaSteps: 8, scale: 1 },
  high: { slices: 3, steps: 5, aoPx: 80, aoFar: 220, aa: 'smaa', levels: 6, smaaSteps: 12, scale: 1 },
  ultra: { slices: 4, steps: 6, aoPx: 110, aoFar: 300, aa: 'smaa', levels: 7, smaaSteps: 16, scale: 1 },
};
const DEBUG: PostDebug[] = ['none', 'ao', 'ao-mask', 'bloom', 'depth', 'ao-applied'];
const BLOOM_CEILING = 128;

/** `tierScale` is the tier's own internal scale, known before any frame is drawn at it. */
export interface PostStats { width: number; height: number; passes: number; tier: QualityTier; aa: AAMode; exposure: number; tierScale?: number }

/** Optional pass over the resolved, display-referred image. */
export interface PostOverlay {
  /** Target that receives the image this frame, or null to skip the pass. */
  begin(w: number, h: number, camera: Camera): WebGLRenderTarget | null;
  end(fs: Fullscreen, depth: Texture, uDepth: IUniform, uProj: IUniform, to: WebGLRenderTarget | null, face: number, mip: number): void;
}

export interface PostPipelineApi {
  overlay?: PostOverlay | null;
  /** While set, `render` draws only the scene pass and leaves exposure and history alone. */
  sceneOnly?: boolean;
  render(dt: number): void;
  setSize(w: number, h: number, dpr: number): void;
  setQuality(tier: QualityTier): void;
  resetHistory(): void;
  setOptions(o: Partial<PostOptions>): void;
  getOptions(): PostOptions;
  getStats(): PostStats;
  /** Resolves once the SMAA lookup tables are decoded. Rendering works before that. */
  ready: Promise<void>;
  /** Temporal AA controls: debug views and extra tracked objects. */
  temporal: TemporalAA;
  dispose(): void;
  /** Screen-space GI on high and ultra. */
  ssgi?: { tuning: SsgiTuning };
  /** Photo-fitted camera response. */
  camera?: ReturnType<typeof createCameraStage>;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const finite = (x: number, d: number) => (Number.isFinite(x) ? x : d);

export function createPostPipeline(ctx: RenderContext, initial: Partial<PostOptions> = {}): PostPipelineApi {
  const r = ctx.renderer;
  const env = ctx.env ?? sharedEnv;
  const opts: PostOptions = { ...DEFAULT_POST_OPTIONS, ...initial };
  let tier: QualityTier = QUALITY_TIERS.includes(env.quality) ? env.quality : 'high';
  let seenEnvTier = env.quality;

  const hdr = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');
  const full = r.extensions.has('EXT_color_buffer_float');
  const fs = new Fullscreen(r);
  const mats: ShaderMaterial[] = [];
  const fixed: WebGLRenderTarget[] = [];
  let sized: WebGLRenderTarget[] = [];
  const mk: typeof pass = (...a) => { const m = pass(...a); mats.push(m); return m; };
  const H = { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter };
  const HN = { ...H, minFilter: NearestFilter, magFilter: NearestFilter };
  const L8 = { type: UnsignedByteType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter };

  const recompile = () => ctx.scene.traverse((o) => {
    const m = (o as { material?: Material | Material[] }).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
  });
  if (installAOMask()) recompile();

  const lut = new ToneLut();
  const indoorStage = createIndoorStage(ctx, env, { composite: S.COMPOSITE, bloom: S.BLOOM_PRE });
  const uDepth = { value: new Vector4() };
  const uProj = { value: new Vector3() };
  const ssgi = createSsgi(ctx, env, fs, uDepth, uProj);
  const ssgiComp = injectSsgi(S.COMPOSITE);
  const taa = new TemporalAA(ctx, fs, uDepth, uProj);

  // Exposure chain is resolution independent.
  const meterRT = target('meter', 32, 16, HN);
  const reduceRT = target('reduce', 8, 4, HN);
  let expA = target('exposureA', 1, 1, HN), expB = target('exposureB', 1, 1, HN);
  fixed.push(meterRT, reduceRT, expA, expB);
  const uMeter = uniforms({ tColor: null as Texture | null, uCell: new Vector2(1 / 32, 1 / 16), uMeter: new Vector4() });
  const meter = mk('meter', lookMeter(S.METER), uMeter);
  const reduce = mk('reduce', lookReduce(S.REDUCE), uniforms({ tSrc: meterRT.texture }));
  const uAdapt = uniforms({ tSrc: reduceRT.texture, tPrev: expB.texture, uA: new Vector4(), uB: new Vector4(), uC: new Vector4() });
  const look = createLook();
  const adapt = mk('adapt', lookAdapt(S.ADAPT), { ...uAdapt, ...look.meter });
  const uExp = { value: expA.texture as Texture };
  const dayBounce = createDayBounce(ctx, env, fs, uDepth, uProj, uExp);

  // Sized targets, (re)built lazily.
  let W = 0, Hh = 0, outW = 0, outH = 0, explicitSize = false;
  let scene!: WebGLRenderTarget, ldr!: WebGLRenderTarget, aoLin!: WebGLRenderTarget, aoA!: WebGLRenderTarget, aoB!: WebGLRenderTarget;
  let edges!: WebGLRenderTarget, weights!: WebGLRenderTarget;
  let down: WebGLRenderTarget[] = [], up: WebGLRenderTarget[] = [];

  const uPrep = { tDepth: { value: null as Texture | null }, uDepth, uProj, uMax: { value: [0, 0] as [number, number] } };
  const prep = mk('aoPrep', S.AO_PREP, uPrep);
  const uGtao = { tLin: { value: null as Texture | null }, uDepth, uProj, uSize: { value: new Vector4() }, uAO: { value: new Vector4() }, uFade: { value: new Vector2() } };
  const gtao = new Map<QualityTier, ShaderMaterial>();
  const uBlur = { tAO: { value: null as Texture | null }, uDir: { value: [1, 0] }, uMax: { value: [0, 0] } };
  const blur = mk('aoBlur', S.AO_BLUR, uBlur);

  const uPre = { tColor: { value: null as Texture | null }, tExposure: uExp, uTexel: { value: new Vector2() }, uLimit: { value: BLOOM_CEILING } };
  const pre = mk('bloomPre', S.BLOOM_PRE, uPre);
  const uDown = { tSrc: { value: null as Texture | null }, uTexel: { value: new Vector2() } };
  const downM = mk('bloomDown', S.BLOOM_DOWN, uDown);
  const uUp = { tLow: { value: null as Texture | null }, tHigh: { value: null as Texture | null }, uHalf: { value: new Vector2() }, uScatter: { value: 0.7 } };
  const upM = mk('bloomUp', S.BLOOM_UP, uUp);

  const uComp = {
    ...look.uniforms,
    tColor: { value: null as Texture | null }, tBloom: { value: null as Texture | null }, tExposure: uExp, tLut: { value: lut.texture as Texture },
    tAO: { value: null as Texture | null }, tDepth: uPrep.tDepth, uDepth, uProj,
    uAOAmount: { value: 1 }, uC: { value: new Vector4() }, uDebug: { value: 0 },
  };
  const cameraStage = createCameraStage(ctx, env, fs);
  const aerial = createSkyAerial(env);
  const camComp = cameraStage.fold(S.COMPOSITE), camGi = ssgiComp && cameraStage.fold(ssgiComp);
  const uCamComp = { ...uComp, ...cameraStage.uniforms }, uCamGi = { ...uCamComp, ...ssgi.uniforms };
  const variants = new Map<string, ShaderMaterial>();
  const variant = (key: string, src: string, u: Record<string, IUniform>, flags: string[]) => {
    let m = variants.get(key);
    if (!m) { m = mk(key, src, u, Object.fromEntries(flags.map((f) => [f, 1]))); variants.set(key, m); }
    return m;
  };
  const bayGrade = createBayGrade(uDepth, uProj);
  const uFinal = { tLdr: { value: null as Texture | null }, tWeights: { value: null as Texture | null }, uTexel: { value: new Vector2() }, uDither: { value: 1 } };

  // SMAA lookup tables come from three's addon, which decodes them asynchronously.
  const smaaRes = { value: new Vector2() };
  const smaaSrc = new SMAAPass();
  const tables = smaaSrc as unknown as { _areaTexture?: Texture; _searchTexture?: Texture };
  let smaaOk = false;
  const imgs = [tables._areaTexture, tables._searchTexture];
  const ready = Promise.all(imgs.map(async (t) => {
    const img = t?.image as HTMLImageElement | undefined;
    if (!img?.decode) throw new Error('no smaa table');
    await img.decode();
    t!.needsUpdate = true;
  })).then(() => { smaaOk = true; }, () => { smaaOk = false; });
  (ctx as RenderContext & { game?: { track?(p: Promise<void>): unknown } }).game?.track?.(ready);
  const uEdge = { tDiffuse: { value: null as Texture | null }, resolution: smaaRes };
  const edgeM = mk('smaaEdges', SMAAEdgesShader.fragmentShader.replace('discard;', 'return vec4( 0.0 );'), uEdge, { SMAA_THRESHOLD: '0.07' });
  edgeM.vertexShader = SMAAEdgesShader.vertexShader;
  const uWt = { tDiffuse: { value: null as Texture | null }, tArea: { value: tables._areaTexture ?? null }, tSearch: { value: tables._searchTexture ?? null }, resolution: smaaRes };
  const weightM = new Map<number, ShaderMaterial>();

  let builtLevels = 0;

  const build = (w: number, h: number) => {
    for (const t of sized) t.dispose();
    sized = [];
    const T: typeof target = (...a) => { const t = target(...a); sized.push(t); return t; };
    W = w; Hh = h;
    const depth = new DepthTexture(w, h, FloatType);
    depth.minFilter = depth.magFilter = NearestFilter;
    scene = T('scene', w, h, { ...H, depthBuffer: true, depthTexture: depth });
    ldr = T('ldr', w, h, { ...L8, type: HalfFloatType });
    edges = T('smaaEdges', w, h, L8);
    weights = T('smaaWeights', w, h, L8);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    aoLin = T('depthHalf', hw, hh, { ...HN, type: full ? FloatType : HalfFloatType, format: full ? RedFormat : RGBAFormat });
    const aoFmt = full ? RGFormat : RGBAFormat;
    aoA = T('aoA', hw, hh, { ...HN, format: aoFmt });
    aoB = T('aoB', hw, hh, { ...HN, format: aoFmt });

    down = []; up = [];
    let bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    for (let i = 0; i < TIERS[tier].levels && (i < 3 || Math.min(bw, bh) >= 4); i++) {
      down.push(T(`bloomDown${i}`, bw, bh, H));
      if (i < TIERS[tier].levels - 1) up.push(T(`bloomUp${i}`, bw, bh, H));
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
    }

    uMeter.tColor.value = uPre.tColor.value = uComp.tColor.value = scene.texture;
    uPrep.tDepth.value = depth;
    uPrep.uMax.value = [w - 1, h - 1];
    uGtao.tLin.value = aoLin.texture;
    uGtao.uSize.value.set(hw, hh, 1 / w, 1 / h);
    uBlur.uMax.value = [hw - 1, hh - 1];
    uPre.uTexel.value.set(1 / w, 1 / h);
    uFinal.uTexel.value.set(1 / w, 1 / h);
    smaaRes.value.set(1 / w, 1 / h);
    uComp.tAO.value = aoA.texture;
    uComp.tBloom.value = up[0]!.texture;
    uFinal.tLdr.value = uEdge.tDiffuse.value = ldr.texture;
    uWt.tDiffuse.value = edges.texture;
    uFinal.tWeights.value = weights.texture;
    builtLevels = TIERS[tier].levels;
  };
  const buf = new Vector2();
  const ensure = () => {
    if (!explicitSize) { r.getDrawingBufferSize(buf); outW = buf.x; outH = buf.y; }
    const s = clamp(finite(opts.renderScale ?? TIERS[tier].scale, 1), 0.25, 2);
    const w = Math.max(2, Math.round(outW * s)), h = Math.max(2, Math.round(outH * s));
    if (w !== W || h !== Hh || builtLevels !== TIERS[tier].levels) build(w, h);
  };

  let snap = true, sinceRead = 0, readFrames = 0, reading = false, disposed = false, cpuEv = 0, passes = 0, usedAA: AAMode = 'none';
  const readBuf = new Uint16Array(4);
  const evNow = new Uint16Array(4);
  let evAge = 0;
  const pinned = new PinnedExposure();
  let evBits: BitReader | null = null;
  const readEv = (): Promise<number> => {
    const pixels = () => r.readRenderTargetPixelsAsync(expA, 0, 0, 1, 1, readBuf).then(() => DataUtils.fromHalfFloat(readBuf[1]!));
    if (!readback.on || env.capture || evBits?.broken) return pixels();
    try { evBits ??= new BitReader(r, 1, 'uniform sampler2D tE; float value(int i) { return texelFetch(tE, ivec2(0), 0).g; }', { tE: { value: null } }); }
    catch { readback.on = false; return pixels(); }
    evBits.uniforms.tE!.value = expA.texture;
    // A dropped reading is taken the old way, so the mirror never stalls.
    return evBits.read().then((v) => v?.[0] ?? (disposed ? NaN : pixels()));
  };

  const api: PostPipelineApi = {
    ready,
    ssgi,
    camera: cameraStage,
    temporal: taa,
    setSize(w, h, dpr = 1) {
      explicitSize = true;
      const k = dpr > 0 ? dpr : 1;
      outW = Math.max(1, Math.floor(w * k)); outH = Math.max(1, Math.floor(h * k));
    },
    setQuality(t) {
      if (TIERS[t]) tier = t;
      seenEnvTier = env.quality;
    },
    resetHistory() { snap = true; ssgi.reset(); taa.reset(); cameraStage.reset(); },
    setOptions(o) { Object.assign(opts, o); },
    getOptions() { return { ...opts, exposureRange: [...opts.exposureRange] }; },
    getStats() { return { width: W, height: Hh, passes, tier, aa: usedAA, exposure: frameTargets.exposure, tierScale: TIERS[tier].scale }; },

    render(dtIn) {
      if (disposed) return;
      if (!hdr) { r.render(ctx.scene, ctx.camera); return; }
      if (env.quality !== seenEnvTier) api.setQuality(env.quality);
      const temporal = opts.enabled && opts.debug === 'none' && (opts.renderScale ?? 1) <= 1 && taa.wants(tier, opts.aa);
      if (temporal) taa.prewarm(env.capture, () => api.render(0));
      const dt = clamp(finite(dtIn, 0), 0, 0.25);
      const t = TIERS[tier];
      const cam = ctx.camera;
      ensure();
      cam.updateMatrixWorld();
      updateBay(cam, finite(env.hours, 12), clamp(finite(env.indoor, 0), 0, 1));

      const prevRT = r.getRenderTarget(), prevFace = r.getActiveCubeFace(), prevMip = r.getActiveMipmapLevel();
      const prevClear = r.autoClear, prevClearC = r.autoClearColor, prevClearD = r.autoClearDepth, prevClearS = r.autoClearStencil;
      const prevTM = r.toneMapping, prevXR = r.xr.enabled, prevReset = r.info.autoReset;
      const prevAlpha = r.getClearAlpha();
      const slot = sharedSlotData(), vo = ENV_SLOTS.view * 4;
      const prevView = [slot[vo]!, slot[vo + 1]!, slot[vo + 2]!, slot[vo + 3]!] as const;
      const scaled = W !== outW || Hh !== outH;
      const persp = (cam as { isPerspectiveCamera?: boolean }).isPerspectiveCamera === true;
      const on = opts.enabled;
      const ao = on && opts.ao && t.slices > 0 && opts.aoIntensity > 0 && persp;

      try {
        if (prevReset) r.info.reset();
        r.info.autoReset = false;
        r.toneMapping = NoToneMapping;
        r.xr.enabled = false;
        r.autoClear = r.autoClearColor = r.autoClearDepth = r.autoClearStencil = true;
        // Background alpha must read as "no AO".
        if (prevAlpha !== 1) r.setClearAlpha(1);

        if (scaled) setSlot(ENV_SLOTS.view, W, Hh, 1 / W, 1 / Hh);
        if (api.sceneOnly) dayBounce.prepare(tier, ao && opts.debug === 'none');
        const dbFar = dayBounce.begin(tier, ao && opts.debug === 'none' && !api.sceneOnly, clamp(finite(opts.aoDirect, 0.3), 0, 1));
        if (ao) setAOMask(true, clamp(finite(opts.aoDirect, 0.3), 0, 1), Math.max(t.aoFar, dbFar));
        const gi = ssgi.begin(tier, ao);
        r.setRenderTarget(scene);
        if (temporal && !api.sceneOnly) taa.begin(cam, W, Hh, outW);
        if (gi) ssgi.drawScene(() => r.render(ctx.scene, cam)); else r.render(ctx.scene, cam);
        if (api.sceneOnly) return;
        taa.end();
        setAOMask(false);
        ssgi.end();
        if (scaled) setSlot(ENV_SLOTS.view, ...prevView);
        r.autoClear = false;
        fs.calls = 0;

        const e = cam.projectionMatrix.elements;
        const A = e[10]!, B = e[14]!;
        if (r.capabilities.logarithmicDepthBuffer) { uDepth.value.set(Math.log2(cam.far + 1), 0, 0, cam.far); uProj.value.z = 1; }
        else {
          uProj.value.z = 0;
          if (cam.reversedDepth) uDepth.value.set(B, A, 0, cam.far); else uDepth.value.set(B / 2, (A - 1) / 2, 0, cam.far);
        }
        uProj.value.x = 1 / e[0]!; uProj.value.y = 1 / e[5]!;

        // Exposure
        const night = clamp(finite(env.night, 0), 0, 1), indoor = clamp(finite(env.indoor, 0), 0, 1);
        const base = clamp(finite(env.baseExposure, 1), 1e-3, 1e3);
        // The darker night key only applies once a sky system is compensating through baseExposure.
        const key = Math.log2(0.2 + (0.05 - 0.2) * night * clamp((base - 1) / 3, 0, 1) * (1 - indoor * 0.6));
        const auto = on && opts.autoExposure;
        const bias = finite(opts.exposureBias, 0) + bayFrame.ev;
        const doSnap = snap || env.capture;
        uMeter.uMeter.value.set(base, key - 4, key + 3, 0);
        if (auto) { fs.draw(meter, meterRT); fs.draw(reduce, reduceRT); }
        [expA, expB] = [expB, expA];
        uAdapt.tPrev.value = expB.texture;
        const lo = Math.min(0, finite(opts.exposureRange?.[0] ?? -1, -1)), hi = Math.max(0, finite(opts.exposureRange?.[1] ?? 1, 1));
        uAdapt.uA.value.set(key, auto ? 0.55 : 0, auto ? lo : 0, auto ? hi : 0);
        const seen = indoorStage.presence(dt, doSnap, opts);
        look.update(seen, uAdapt.uA.value, on && opts.grading, auto, opts.exposureRange ?? [-1, 1]);
        uAdapt.uB.value.set(dt, 1.1, 2.4, doSnap || !auto ? 1 : 0);
        // Hold adaptation through lightning so the flash still reads as a flash.
        uAdapt.uC.value.set(base, bias, env.lightning > 0.05 ? 1 : 0, 0);
        fs.draw(adapt, expA);
        if ((readback.on || readback.cpu) && !env.capture) {
          const A = uAdapt.uA.value, B = uAdapt.uB.value;
          pinned.step(auto ? pinnedTarget(A.y, A.z, A.w, look.meter.uTrim.value) : NaN, B.x, B.w > 0.5, uAdapt.uC.value.z > 0.5);
        } else pinned.step(NaN, 0, false, false);
        uExp.value = expA.texture;

        // AO
        uComp.tColor.value = scene.texture;
        if (gi) {
          ssgi.render({ width: W, height: Hh, color: scene.texture, depth: uPrep.tDepth.value!, camera: cam, exposure: frameTargets.exposure });
          if (!ssgiComp) uComp.tColor.value = ssgi.resolve(clamp(finite(opts.aoIntensity, 1), 0, 1.5));
        } else if (ao) {
          let g = gtao.get(tier);
          if (!g) { g = mk(`gtao.${tier}`, S.GTAO, uGtao, { SLICES: t.slices, STEPS: t.steps }); gtao.set(tier, g); }
          // Kernel fog can't be measured in-material without re-evaluating it, so pull the fade in under heavy weather.
          const murk = hasKernelFog() && ctx.scene.fog ? clamp(0.5 * finite(env.rain, 0) + 0.25 * Math.max(0, finite(env.haze, 1) - 1), 0, 0.6) : 0;
          const far = t.aoFar * (1 - murk);
          uGtao.uAO.value.set(Math.max(0.05, finite(opts.aoRadius, 1.6)), 0.025, t.aoPx * (Hh / 900), far);
          uGtao.uFade.value.set(far * 0.5, 1.7);
          fs.draw(prep, aoLin);
          fs.draw(g, aoA);
          uBlur.tAO.value = aoA.texture; uBlur.uDir.value = [1, 0]; fs.draw(blur, aoB);
          uBlur.tAO.value = aoB.texture; uBlur.uDir.value = [0, 1]; fs.draw(blur, aoA);
        }

        dayBounce.render({ width: W, height: Hh, color: scene.texture, depth: uPrep.tDepth.value! }, gi);

        // Indoor light and camera response; returns the scene untouched outdoors.
        uPre.tColor.value = uComp.tColor.value = indoorStage.run({ width: W, height: Hh, color: uComp.tColor.value!, depth: uPrep.tDepth.value!, exposure: uExp.value, ao: ao && !gi ? aoA.texture : null, gi: gi ? { texture: ssgiComp ? ssgi.uniforms.tGi!.value as Texture : null, knee: MASK_KNEE } : null, dt, snap: doSnap, tier, options: opts });

        // Bloom
        const weather = clamp(finite(env.rain, 0) * 0.6 + finite(env.overcast, 0) * 0.2 + (finite(env.haze, 1) - 1) * 0.3, 0, 1);
        const bloomMix = on && opts.bloom ? clamp((0.045 + 0.06 * night + 0.03 * weather) * finite(opts.bloomIntensity, 1) * bayFrame.bloom * (1 + fieldGlare() + duskLive.glare * duskLive.weight), 0, 0.5) : 0;
        const bloom = bloomMix > 0;
        if (bloom) {
          fs.draw(indoorStage.wrap(pre), down[0]!);
          for (let i = 1; i < down.length; i++) {
            const s = down[i - 1]!;
            uDown.tSrc.value = s.texture; uDown.uTexel.value.set(1 / s.width, 1 / s.height);
            fs.draw(downM, down[i]!);
          }
          let src = down[down.length - 1]!;
          uUp.uScatter.value = 0.68 + 0.05 * night;
          for (let i = down.length - 2; i >= 0; i--) {
            uUp.tLow.value = src.texture; uUp.tHigh.value = down[i]!.texture; uUp.uHalf.value.set(0.6 / src.width, 0.6 / src.height);
            fs.draw(upM, up[i]!);
            src = up[i]!;
          }
        }

        const grade = on && opts.grading;
        lut.update({
          tonemapper: opts.tonemapper,
          contrast: grade ? clamp(finite(opts.contrast, 1), 0.5, 1.6) : 1,
          saturation: grade ? clamp(finite(opts.saturation, 1), 0, 2) : 1,
          temperature: grade ? clamp(finite(opts.temperature, 0), -1, 1) : 0,
          neutral: !grade,
        });
        uComp.uAOAmount.value = clamp(finite(opts.aoIntensity, 1), 0, 1.5);
        uComp.uC.value.set(bloomMix, grade ? clamp(finite(opts.vignette, 0), 0, 1) : 0, grade ? 0.25 * night : 0, BLOOM_CEILING);
        uComp.uDebug.value = Math.max(0, DEBUG.indexOf(opts.debug));
        const flags = [ao && (!gi || ssgiComp) ? 'USE_AO' : '', bloom ? 'USE_BLOOM' : ''].filter(Boolean);
        const useGi = gi && !!ssgiComp, name = `${useGi ? 'ssgi' : 'comp'}${flags.join('')}`;
        let comp = useGi ? variant(name, ssgiComp!, { ...uComp, ...ssgi.uniforms }, flags) : variant(name, S.COMPOSITE, uComp, flags);
        const inside = clamp(finite(seen.indoor, 0), 0, 1), folded = useGi ? camGi : camComp;
        if (folded && grade && persp && opts.debug === 'none' && cameraStage.active(inside) && cameraStage.run({ host: comp, dt, snap: doSnap, indoor: inside }))
          comp = variant(`cam${name}`, folded, useGi ? uCamGi : uCamComp, flags);
        else cameraStage.reset();
        if (grade && persp && opts.debug === 'none') comp = aerial.wrap(comp, cam, inside);

        let aa: AAMode = temporal ? 'taa' : on ? (opts.aa && opts.aa !== 'taa' ? opts.aa : t.aa) : 'none';
        if (aa === 'smaa' && !smaaOk) aa = 'fxaa';
        usedAA = aa;
        uFinal.uDither.value = on && opts.dither ? 1 : 0;
        fs.draw(indoorStage.wrap(dayBounce.wrap(comp)), ldr);
        const ov = on && opts.debug === 'none' ? api.overlay?.begin(outW, outH, cam) ?? null : null;
        const bg = on && opts.debug === 'none' ? bayGrade.begin(outW, outH) : null;
        const dst = bg ?? ov ?? prevRT, dFace = bg || ov ? 0 : prevFace, dMip = bg || ov ? 0 : prevMip;
        if (temporal) taa.resolve(ldr, scene.depthTexture!, outW, outH, dst, dFace, dMip, uFinal.uDither.value);
        if (aa === 'smaa') {
          fs.draw(edgeM, edges);
          let wm = weightM.get(t.smaaSteps);
          if (!wm) { wm = mk('smaaWeights', SMAAWeightsShader.fragmentShader, uWt, { ...SMAAWeightsShader.defines, SMAA_MAX_SEARCH_STEPS: String(t.smaaSteps) }, SMAAWeightsShader.vertexShader); weightM.set(t.smaaSteps, wm); }
          fs.draw(wm, weights);
        }
        const fl = aa === 'smaa' ? ['SMAA'] : aa === 'fxaa' ? ['FXAA'] : [];
        if (!temporal) fs.draw(variant(`final${fl.join('')}`, S.FINAL, uFinal, fl), dst, dFace, dMip);
        if (bg) bayGrade.end(fs, cam, scene.depthTexture!, uExp.value, bloom ? up[1]!.texture : null, bloom ? up[Math.min(3, up.length - 1)]!.texture : null, ov ?? prevRT, ov ? 0 : prevFace, ov ? 0 : prevMip);
        if (ov) api.overlay!.end(fs, scene.depthTexture!, uDepth, uProj, prevRT, prevFace, prevMip);
        passes = fs.calls;

        // Non-blocking mirror of the GPU exposure for CPU consumers.
        if (!auto) cpuEv = 0;
        else if (pinned.known) cpuEv = pinned.ev;
        frameTargets.exposure = base * 2 ** (cpuEv + bias);
        if (adaptedEv.wanted) {
          // Captures render their warm-up in one go, before an asynchronous reading can arrive.
          if (auto && env.capture && night > 0.05) {
            if (snap || evAge++ % 8 === 0) {
              r.readRenderTargetPixels(expA, 0, 0, 1, 1, evNow);
              adaptedEv.ev = finite(DataUtils.fromHalfFloat(evNow[1]!), 0);
            }
          } else adaptedEv.ev = cpuEv;
        }
        sinceRead += dt; readFrames++;
        if (auto && !pinned.known && !reading && (sinceRead > 0.2 || readFrames > 15 || snap)) {
          sinceRead = readFrames = 0; reading = true;
          const spell = pinned.spell;
          readEv().then((ev) => {
            if (!disposed && Number.isFinite(ev) && !pinned.known) { cpuEv = ev; pinned.settle(ev, spell); }
          }, () => {}).finally(() => { reading = false; });
        }
        snap = false;
      } finally {
        taa.end();
        setAOMask(false);
        ssgi.end();
        if (scaled) setSlot(ENV_SLOTS.view, ...prevView);
        r.setRenderTarget(prevRT, prevFace, prevMip);
        r.autoClear = prevClear; r.autoClearColor = prevClearC; r.autoClearDepth = prevClearD; r.autoClearStencil = prevClearS;
        r.toneMapping = prevTM; r.xr.enabled = prevXR; r.info.autoReset = prevReset;
        if (prevAlpha !== 1) r.setClearAlpha(prevAlpha);
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const t of [...sized, ...fixed]) t.dispose();
      for (const m of mats) m.dispose();
      indoorStage.dispose(); lut.dispose(); fs.dispose(); smaaSrc.dispose();
      ssgi.dispose(); bayGrade.dispose(); dayBounce.dispose();
      cameraStage.dispose();
      evBits?.dispose();
      aerial.dispose();
      taa.dispose();
      if (uninstallAOMask()) recompile();
      frameTargets.exposure = 1;
      adaptedEv.ev = 0;
    },
  };
  return api;
}
