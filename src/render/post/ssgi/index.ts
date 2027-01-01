import {
  FloatType, GLSL3, HalfFloatType, LinearFilter, Matrix4, NearestFilter,
  RedFormat, RGBAFormat, Vector2, Vector3, Vector4,
} from 'three';
import type { IUniform, Material, PerspectiveCamera, ShaderMaterial, Texture, WebGLRenderTarget } from 'three';
import { ENV_SLOTS, kartOcclusion, sharedSlotData, slotIndex } from '../../lighting/shared';
import type { EnvState, QualityTier, RenderContext } from '../../lighting/shared';
import { pass, target } from '../gpu';
import type { Fullscreen } from '../gpu';
import { installSsgiMask, keepMaskUnderGlow, setSsgiMask, uninstallSsgiMask } from './mask';
import * as S from './shaders';

/**
 * Screen-space global illumination for the high and ultra tiers: one visibility-bitmask gather
 * yields contact and wide occlusion, a bent normal and one bounce of diffuse light.
 */

interface Tier { slices: number; steps: number; wSlices: number; wSteps: number; nearPx: number; widePx: number; far: number; maxH: number }
export type SsgiTier = 'high' | 'ultra' | 'cinematic';
export const SSGI_TIERS: Record<SsgiTier, Tier> = {
  high: { slices: 2, steps: 5, wSlices: 3, wSteps: 6, nearPx: 64, widePx: 150, far: 420, maxH: 720 },
  ultra: { slices: 3, steps: 6, wSlices: 4, wSteps: 8, nearPx: 84, widePx: 160, far: 600, maxH: 1100 },
  cinematic: { slices: 4, steps: 8, wSlices: 6, wSteps: 10, nearPx: 110, widePx: 200, far: 800, maxH: 2200 },
};
const KARTS = 6;
const S_FILL = slotIndex('lighting', 0);

export interface SsgiTuning {
  enabled: boolean;
  nearRadius: number;
  wideRadius: number;
  thickness: number;
  wideAo: number;
  aoPower: number;
  bent: number;
  /** Bounce gain by day and by night. */
  gain: number;
  nightGain: number;
  /** Share of direct light that occlusion may remove, by day and by night. */
  directAo: number;
  nightDirectAo: number;
  kart: number;
  temporal: number;
  widePower: number;
  groundAo: number;
  /** Gain indoors. */
  indoorGain: number;
  indoorLimit: number;
  /** Gain of the gather beyond the traced reach after dark. */
  spill: number;
  nightFloor: number;
  srcInd: number;
  srcSat: number;
  groundNight: number;
  albedo: number;
  limit: number;
  nightLimit: number;
  /** 1 occlusion, 2 bounce, 3 receiver mask. */
  debug: number;
}

export const SSGI_DEFAULTS: Readonly<SsgiTuning> = {
  enabled: true, nearRadius: 2.2, wideRadius: 14, thickness: 1.3, wideAo: 0.8, aoPower: 2.4, bent: 0.8,
  gain: 3, nightGain: 6, indoorGain: 3, directAo: 0.35, nightDirectAo: 0.7, kart: 0.32, temporal: 0.8,
  widePower: 1.6, groundAo: 0.7, spill: 6, nightFloor: 0.012, srcInd: 0.25, srcSat: 0.75, groundNight: 0.25,
  albedo: 0.3, limit: 0.8, nightLimit: 1.2, indoorLimit: 0.35, debug: 0,
};

interface KartLike { mode: string; surface: string; groundY: number; groundNormal: { x: number; y: number; z: number }; ext?: { race?: { out?: boolean } } }
interface GameLike {
  race?: { sim: { karts: KartLike[] }; pose(i: number): { pos: Vector3; heading: number } } | null;
  quality?: { custom?: { cinematic?: boolean } };
  params?: { raw?: URLSearchParams };
}

export function ssgiTier(t: QualityTier, cinematic = false): SsgiTier | null {
  if (t === 'ultra') return cinematic ? 'cinematic' : 'ultra';
  return t === 'high' ? 'high' : null;
}

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sat = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Lighting estimates for the current hour, in scene radiance (irradiance / pi). */
export function ssgiLight(e: EnvState, fill = 1) {
  const night = sat(e.night), indoor = sat(e.indoor);
  const sky = lum(e.skyColor.r, e.skyColor.g, e.skyColor.b);
  const sun = (Math.max(0, e.lightIntensity) * lum(e.lightColor.r, e.lightColor.g, e.lightColor.b)) / Math.PI;
  const dusk = smooth(0.04, -0.07, e.sunDir.y) * 0.4 + smooth(-0.1, -0.2, e.sunDir.y) * 0.2;
  let ambient = Math.max(0.004, sky * fill * (1 - dusk) * 0.85);
  let direct = Math.max(0.02, sun * Math.max(0.25, e.lightDir.y) * 0.8);
  direct = mix(direct, 0.6 / Math.PI, night);
  ambient = mix(ambient, 0.25, indoor);
  direct = mix(direct, 0.3, indoor);
  return { ambient, direct, night: night * (1 - indoor), indoor };
}

const ANCHOR_UP = 'float ao = upsampleAO( gl_FragCoord.xy );';
const ANCHOR_APPLY = 'c = applyAO( c, a, ao );';

/** Composite source with the stock AO replaced by the GI resolve, or null if its shape changed. */
export function injectSsgi(composite: string): string | null {
  const main = composite.lastIndexOf('void main()');
  if (main < 0 || !composite.includes(ANCHOR_UP) || !composite.includes(ANCHOR_APPLY)) return null;
  return (composite.slice(0, main) + S.APPLY + composite.slice(main))
    .replace(ANCHOR_UP, 'vec4 sgG = sgResolve( gl_FragCoord.xy ); float ao = sgG.a;')
    .replace(ANCHOR_APPLY, `c = sgApply( c, a, sgG, uAOAmount );
    if ( uGiA.w > 0.5 ) {
      vec3 dbg = uGiA.w < 1.5 ? vec3( sgG.a ) : uGiA.w < 2.5 ? sqrt( clamp( sgG.rgb * uGiA.z * 2.0, 0.0, 1.0 ) ) : vec3( 1.0 - a );
      gl_FragColor = vec4( dbg, 1.0 ); return;
    }`);
}

export interface SsgiFrame {
  width: number; height: number; color: Texture; depth: Texture; camera: PerspectiveCamera; exposure: number;
}

export function createSsgi(ctx: RenderContext, env: EnvState, fs: Fullscreen, uDepth: IUniform<Vector4>, uProj: IUniform<Vector3>) {
  const game = (ctx as RenderContext & { game?: GameLike }).game;
  const tune: SsgiTuning = { ...SSGI_DEFAULTS };
  const q = game?.params?.raw;
  if (q?.get('ssgi') === '0') tune.enabled = false;
  if (q?.get('ssgidebug')) tune.debug = Number(q.get('ssgidebug')) || 0;

  const full = ctx.renderer.extensions.has('EXT_color_buffer_float');
  const recompile = () => ctx.scene.traverse((o) => {
    const m = (o as { material?: Material | Material[] }).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
  });
  if (installSsgiMask()) recompile();

  const u = <T>(value: T): IUniform<T> => ({ value });
  const tex = () => u<Texture | null>(null);
  const uView = u(new Vector4()), uGrid = u(new Vector4());
  const view = { uDepth, uProj, uView, uGrid };
  const tDepth = tex(), tColor = tex(), tLin = tex(), tL1 = tex(), tL2 = tex();
  const vecs = () => u(Array.from({ length: KARTS }, () => new Vector4()));
  const karts = { uKart: vecs(), uKartF: vecs(), uKartU: vecs(), uKartN: u(0) };
  const K = { KARTS };

  const mats: ShaderMaterial[] = [];
  const mk: typeof pass = (...a) => { const m = pass(...a); mats.push(m); return m; };
  const prepD = mk('ssgi.depth', S.PREP_DEPTH, { ...view, tDepth });
  const uSrc = u(new Vector4());
  const uSrcInd = u(new Vector2());
  const prepL = mk('ssgi.light', S.PREP_LIGHT, { ...view, ...karts, tLin, tColor, uSrc, uSrcInd }, K);
  const uPyr = { tSrc: tex() };
  const pyr = mk('ssgi.pyramid', S.PYRAMID, uPyr);
  const uUp = u(new Vector4());
  const tSpill = tex();
  const spillM = mk('ssgi.spill', S.SPILL, { tSrc: tL2, uCells: u(new Vector2(32, 18)) });
  const traceU = () => ({ ...view, ...karts, tLin, tL1, tL2, uUp, uR: u(new Vector4()), uShape: u(new Vector4()), uGain: u(new Vector4()), uGain2: u(new Vector4()), tSpill });
  const uNear = traceU(), uWide = traceU();
  const traces = new Map<SsgiTier, [ShaderMaterial, ShaderMaterial]>();
  const uBlur = { tSrc: tex(), tLin, uDir: u<[number, number]>([1, 0]) };
  const blur = mk('ssgi.blur', S.BLUR, uBlur);
  const uBlurW = { tSrc: tex(), tLin: tL1, uDir: u<[number, number]>([1, 0]) };
  const blurW = mk('ssgi.blurWide', S.BLUR, uBlurW, { WIDE: 1 });
  const uTemp = { ...view, tSrc: tex(), tLin, tWide: tex(), tWideD: tL1, tHist: tex(), tHistD: tex(), uReproj: u(new Matrix4()), uT: u(new Vector4()) };
  const temporal = mk('ssgi.temporal', S.TEMPORAL, uTemp, {}, S.TEMPORAL_VERT);
  temporal.glslVersion = GLSL3;

  const applyUniforms = { tGi: tex(), tGiDepth: tLin, uGiA: u(new Vector4()), uGiB: u(new Vector4()), uGiC: u(new Vector4()), uGiD: u(new Vector2()) };
  const uAmount = u(1);
  let fallback: ShaderMaterial | null = null;
  let fallbackRT: WebGLRenderTarget | null = null;

  let targets: WebGLRenderTarget[] = [];
  let lin!: WebGLRenderTarget, l0!: WebGLRenderTarget, l1!: WebGLRenderTarget, l2!: WebGLRenderTarget;
  let a!: WebGLRenderTarget, b!: WebGLRenderTarget, wa!: WebGLRenderTarget, wb!: WebGLRenderTarget;
  let spill!: WebGLRenderTarget;
  let hist!: WebGLRenderTarget, prev!: WebGLRenderTarget;
  let W = 0, H = 0, k = 2, builtMax = 0;
  let valid = false, frame = 0;
  let active: SsgiTier | null = null;

  const H4 = { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter };
  const build = (w: number, h: number, maxH: number) => {
    for (const t of targets) t.dispose();
    targets = []; fallbackRT = null;
    const T: typeof target = (...args) => { const t = target(...args); targets.push(t); return t; };
    W = w; H = h; builtMax = maxH;
    k = Math.max(2, Math.ceil(h / maxH - 0.05));
    const gw = Math.ceil(w / k), gh = Math.ceil(h / k);
    lin = T('ssgiDepth', gw, gh, { ...H4, type: full ? FloatType : HalfFloatType, format: full ? RedFormat : RGBAFormat });
    const qw = Math.ceil(gw / 2), qh = Math.ceil(gh / 2);
    l0 = T('ssgiL0', gw, gh, H4); l1 = T('ssgiL1', qw, qh, H4); l2 = T('ssgiL2', Math.ceil(qw / 2), Math.ceil(qh / 2), H4);
    const R = { ...H4, format: full ? RedFormat : RGBAFormat };
    a = T('ssgiA', gw, gh, R); b = T('ssgiB', gw, gh, R);
    wa = T('ssgiWA', qw, qh, H4); wb = T('ssgiWB', qw, qh, H4);
    hist = T('ssgiHist0', gw, gh, { ...H4, count: 2 }); prev = T('ssgiHist1', gw, gh, { ...H4, count: 2 });
    spill = T('ssgiSpill', 32, 18, H4);
    tSpill.value = spill.texture;
    tLin.value = lin.texture; tL1.value = l1.texture; tL2.value = l2.texture;
    uGrid.value.set(gw, gh, k, 0);
    valid = false;
  };

  const flip = new Matrix4().makeScale(1, 1, -1);
  const prevVP = new Matrix4(), curVP = new Matrix4();
  const camPos = new Vector3(), lastPos = new Vector3(), fwd = new Vector3(), lastFwd = new Vector3();
  const tmp = new Vector3(), inv = new Matrix4();
  const toView = (out: Vector4, x: number, y: number, z: number, w: number, point: boolean) => {
    tmp.set(x, y, z);
    if (point) tmp.applyMatrix4(inv); else tmp.transformDirection(inv);
    out.set(tmp.x, tmp.y, -tmp.z, w);
  };

  const gatherKarts = () => {
    let n = 0;
    const race = game?.race;
    if (race) {
      const list: [number, number][] = [];
      race.sim.karts.forEach((kt, i) => {
        if (kt.ext?.race?.out || kt.surface === 'water' || (kt.mode !== 'ground' && kt.mode !== 'air')) return;
        const d2 = race.pose(i).pos.distanceToSquared(camPos);
        if (d2 < 60 * 60) list.push([d2, i]);
      });
      list.sort((x, y) => x[0] - y[0]);
      for (const [, i] of list.slice(0, KARTS)) {
        const kt = race.sim.karts[i]!, p = race.pose(i);
        const air = Math.max(0, p.pos.y - kt.groundY);
        const s = kartOcclusion.owned ? 0 : tune.kart * (1 - smooth(0.05, 1.5, air));
        if (air > 1.5) continue;
        const g = kt.groundNormal;
        toView(karts.uKart.value[n]!, p.pos.x, air < 0.05 ? p.pos.y : kt.groundY, p.pos.z, s, true);
        toView(karts.uKartF.value[n]!, -Math.sin(p.heading), 0, -Math.cos(p.heading), 0, false);
        toView(karts.uKartU.value[n]!, g.x, g.y, g.z, 0, false);
        n++;
      }
    }
    karts.uKartN.value = n;
  };

  const farFor = (t: Tier) => t.far * (1 - 0.5 * sat(env.rain));

  return {
    tuning: tune,
    uniforms: applyUniforms as Record<string, IUniform>,
    get active() { return active; },

    /** Call before the scene pass. Returns true when GI replaces the stock AO this frame. */
    begin(tier: QualityTier, allowed: boolean): boolean {
      active = allowed && tune.enabled ? ssgiTier(tier, game?.quality?.custom?.cinematic === true) : null;
      if (!active) { valid = false; setSsgiMask(false); return false; }
      setSsgiMask(true, farFor(SSGI_TIERS[active]) + 1);
      return true;
    },
    end() { setSsgiMask(false); },
    drawScene(draw: () => void) { if (active) keepMaskUnderGlow(ctx.renderer, draw); else draw(); },
    reset() { valid = false; },

    render(f: SsgiFrame) {
      if (!active) return;
      const t = SSGI_TIERS[active];
      if (f.width !== W || f.height !== H || t.maxH !== builtMax) build(f.width, f.height, t.maxH);
      const cam = f.camera, e = cam.projectionMatrix.elements;
      tDepth.value = f.depth; tColor.value = f.color;
      uView.value.set(e[8]!, e[9]!, 1 / W, 1 / H);
      inv.copy(cam.matrixWorldInverse);
      camPos.setFromMatrixPosition(cam.matrixWorld);
      cam.getWorldDirection(fwd);

      const slots = sharedSlotData();
      // Follow the diffuse fill gain the sky light applies, when it is running.
      const fill = slots[S_FILL * 4 + 3]! > 0.5 ? slots[S_FILL * 4]! : 1;
      const L = ssgiLight(env, fill);
      const n = L.night, ind = L.indoor;
      const bake = sat(slots[ENV_SLOTS.cover * 4]!) * (1 - ind);
      const expo = Math.max(0.25, Number.isFinite(f.exposure) && f.exposure > 0 ? f.exposure : env.baseExposure);
      const far = farFor(t);
      const scale = (H / k) / 540;

      // Day: the sky fill already holds general inter-reflection, so sunlit surfaces carry the
      // bounce. Night: only lamps and lit pools emit.
      // Indoors the baked light already holds general inter-reflection, so only fixtures and
      // bright pools emit. Thresholds follow exposure.
      const floor = mix(mix(L.ambient * 0.08, tune.nightFloor, n), 0.2 / expo, ind);
      const ceil = mix(mix(2.4 / Math.max(0.5, env.baseExposure), 0.6, n), 2.5 / expo, ind);
      uSrc.value.set(floor, ceil, mix(tune.srcSat, 0.8, n), far * 1.3);
      uSrcInd.value.set(mix(mix(tune.srcInd, 0.7, n), 0.6, ind), mix(mix(0.25, 1, n), 1, ind));
      gatherKarts();
      fs.draw(prepD, lin);
      fs.draw(prepL, l0);
      uPyr.tSrc.value = l0.texture; fs.draw(pyr, l1);
      uPyr.tSrc.value = l1.texture; fs.draw(pyr, l2);

      let m = traces.get(active);
      if (!m) {
        m = [mk(`ssgi.near.${active}`, S.TRACE, uNear, { ...K, SLICES: t.slices, STEPS: t.steps }),
          mk(`ssgi.wide.${active}`, S.TRACE, uWide, { ...K, SLICES: t.wSlices, STEPS: t.wSteps, WIDE: 1 })];
        traces.set(active, m);
      }
      frame = (frame + 1) % 8;
      const phase = tune.temporal > 0 ? ((frame * 5) % 8) / 8 / 16 : 0;
      const bent = tune.bent * (1 - 0.6 * Math.max(n, ind));
      toView(uUp.value, 0, 1, 0, 0.45, false);
      uNear.uR.value.set(tune.nearRadius * mix(1, 0.8, ind), 0.03, t.nearPx * scale, tune.thickness);
      uNear.uShape.value.set(tune.aoPower, far * 0.55, far, bent);
      uNear.uGain.value.set(0, phase, 0, 0);
      uWide.uR.value.set(tune.wideRadius * mix(1, 0.5, ind), 0.15 * (1 - ind), t.widePx * scale, tune.thickness);
      uWide.uShape.value.set(tune.widePower, far * 0.55, far, bent);
      const gain = mix(mix(tune.gain, tune.nightGain, n) * (1 - 0.5 * bake), tune.indoorGain, ind);
      const farGain = tune.spill * n * (1 - 0.5 * bake);
      uWide.uGain.value.set(gain, phase, mix(1, tune.groundNight, n), farGain);
      uWide.uGain2.value.set(mix(tune.groundAo, 0.8, ind), mix(0.7, 0.25, n), 0.6 * n, 70);
      if (farGain > 0) fs.draw(spillM, spill);
      fs.draw(m[0], a);
      fs.draw(m[1], wa);

      uBlur.tSrc.value = a.texture; uBlur.uDir.value = [1, 0]; fs.draw(blur, b);
      uBlur.tSrc.value = b.texture; uBlur.uDir.value = [0, 1]; fs.draw(blur, a);
      uBlurW.tSrc.value = wa.texture; uBlurW.uDir.value = [1, 0]; fs.draw(blurW, wb);
      uBlurW.tSrc.value = wb.texture; uBlurW.uDir.value = [0, 1]; fs.draw(blurW, wa);

      curVP.multiplyMatrices(cam.projectionMatrix, inv);
      const cut = camPos.distanceTo(lastPos) > 8 || fwd.dot(lastFwd) < 0.9;
      [hist, prev] = [prev, hist];
      uTemp.tSrc.value = a.texture; uTemp.tWide.value = wa.texture;
      uTemp.tHist.value = prev.textures[0]!; uTemp.tHistD.value = prev.textures[1]!;
      uTemp.uReproj.value.multiplyMatrices(prevVP, cam.matrixWorld).multiply(flip);
      uTemp.uT.value.set(sat(tune.temporal), valid && !cut && tune.temporal > 0 ? 1 : 0, tune.wideAo * mix(1, 0.6, n) * (1 - 0.5 * bake), 0);
      fs.draw(temporal, hist);
      applyUniforms.tGi.value = hist.textures[0]!;
      valid = true;
      prevVP.copy(curVP); lastPos.copy(camPos); lastFwd.copy(fwd);

      const sl = Math.max(1e-5, lum(env.skyColor.r, env.skyColor.g, env.skyColor.b));
      const invT = (c: number) => mix(Math.min(1.5, Math.max(0.7, Math.sqrt(sl / Math.max(c, 1e-5)))), 1, Math.max(0.7, n, ind));
      applyUniforms.uGiA.value.set(mix(tune.directAo, tune.nightDirectAo, n), k, f.exposure, tune.debug);
      applyUniforms.uGiB.value.set(invT(env.skyColor.r), invT(env.skyColor.g), invT(env.skyColor.b), L.ambient);
      applyUniforms.uGiC.value.set(L.direct, tune.albedo, mix(mix(tune.limit, tune.nightLimit, n), tune.indoorLimit, ind), n);
      applyUniforms.uGiD.value.set(ind, 0.016);
    },

    /** Standalone resolve for a composite that cannot host the injected one. */
    resolve(amount: number): Texture {
      fallback ??= mk('ssgi.apply', S.APPLY_PASS, { ...applyUniforms, uDepth, uProj, tDepth, tColor, uAOAmount: uAmount });
      if (!fallbackRT) { fallbackRT = target('ssgiOut', W, H, { ...H4, minFilter: LinearFilter, magFilter: LinearFilter }); targets.push(fallbackRT); }
      uAmount.value = amount;
      fs.draw(fallback, fallbackRT);
      return fallbackRT.texture;
    },

    dispose() {
      for (const t of targets) t.dispose();
      for (const m of mats) m.dispose();
      if (uninstallSsgiMask()) recompile();
    },
  };
}
