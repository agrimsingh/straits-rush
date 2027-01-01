import { GLSL3, HalfFloatType, LinearFilter, Matrix4, NearestFilter, RGBAFormat, Vector3, Vector4 } from 'three';
import type { IUniform, ShaderMaterial, Texture, WebGLRenderTarget } from 'three';
import { currentGeoData, sharedGeoData } from '../../../world/data/shared';
import { sharedSlotData, slotIndex } from '../../lighting/shared';
import type { EnvState, QualityTier, RenderContext } from '../../lighting/shared';
import { duskLive } from '../../lighting/step/dusk-live/api';
import { pass, target } from '../../post/gpu';
import type { Fullscreen } from '../../post/gpu';
import { CityMap, HM } from './city';
import type { Geo } from './city';
import * as F from './field';
import * as S from './glsl';

/**
 * Coloured bounce from sunlit ground and neighbouring walls onto shaded facades.
 * A field of probes over the city's building heights gathers the sunlight each wall receives second hand.
 * It is rebuilt only when the camera travels on or the sun moves, and is applied after metering, to facades alone.
 * `?it=0` or `?it.day-bounce=0` turns it off; `?it.day-bounce=<variant>` picks a variant.
 */

type RGB = [number, number, number];
export interface DayBounceTune {
  /** Field: weight of ground and of walls, reach and falloff in metres. */
  ground: number; walls: number; reach: number; falloff: number;
  /** half: bounce read as the midpoint; hi, lo: EV at full and at no bounce. */
  half: number; hi: number; lo: number; sharp: number; sat: number; soffit: number;
  warm: RGB; high: RGB; cool: RGB; lowH: number; low: number;
  /** Exposed wall brightness over which lift fades, and the lift kept above it. */
  w0: number; w1: number; keep: number; bright: number; radius: number;
  blue: number; posts: number; rel: number; vivid: number; deep: RGB; deepL: number;
  s0: number; s1: number; glass: number; beyond: number;
  far: number; farE: number; foot: number; offset: number; near: number;
  leaf: number; faces: number; turn: number; geo: number; tall: number; even: number; lead: number; res: number;
}

const BASE: DayBounceTune = {
  ground: 1.5, walls: 1.5, reach: 200, falloff: 300,
  half: 0.07, hi: 1.5, lo: 0.2, sharp: 1.5, sat: 1, soffit: 1.3,
  warm: [1.16, 1, 0.82], high: [0.97, 1, 1.06], cool: [0.93, 1, 1.12], lowH: 50, low: 0.2,
  w0: 0.07, w1: 0.4, keep: 0.1, bright: 0.5, radius: 10,
  blue: 0.3, posts: 14, rel: 0, vivid: 1.08, deep: [0.94, 1, 1.1], deepL: 0.15,
  s0: 0.4, s1: 0.85, glass: 0.7, beyond: 0.8,
  far: 1200, farE: 1, foot: 4, offset: 9, near: 0.3,
  leaf: 0.1, faces: 2.5, turn: 0.4, geo: 0.3, tall: 0.6, even: 0.6, lead: 300, res: 180,
};

export const VARIANTS: Record<string, Partial<DayBounceTune>> = {
  bounce: {},
  relief: { rel: 1.0, half: 0.14, hi: 1.4, lo: -0.9, sharp: 3.5, faces: 1, turn: 0.6, w0: 0.06, w1: 0.45, keep: 0.4, warm: [1.2, 1, 0.78], high: [1.06, 1, 0.92], cool: [0.86, 1, 1.22], lowH: 70, vivid: 1.15, deep: [0.9, 1, 1.18] },
};

const MASK_FAR = 600;
const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
const pick = query?.get('it.day-bounce') ?? null;
export const dayBounceOn = !!query && query.get('it') !== '0' && pick !== '0';

const S_FILL = slotIndex('lighting', 0);
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sat = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Share of the effect for this light: full in clear daylight, none from dusk on, under heavy cloud or indoors. */
export const dayBounceWeight = (e: EnvState) =>
  smooth(0.1, 0.3, e.sunDir?.y ?? 0) * (1 - smooth(0.15, 0.7, Math.max(e.overcast || 0, e.rain || 0))) * (1 - sat(e.indoor)) * (1 - sat(duskLive.weight));

interface GameView {
  world?: { services?: Map<string, unknown> };
  inCity?: boolean; surfaceVisible?: boolean; race?: unknown;
  track?(p: Promise<unknown>): unknown;
}
export interface DayBounceFrame { width: number; height: number; color: Texture; depth: Texture }

export function createDayBounce(ctx: RenderContext, env: EnvState, fs: Fullscreen, uDepth: IUniform, uProj: IUniform, uExp: IUniform) {
  const tune: DayBounceTune = { ...BASE, ...(pick && Object.hasOwn(VARIANTS, pick) ? VARIANTS[pick] : {}) };
  const game = (ctx as RenderContext & { game?: GameView }).game;
  const u = <T>(value: T): IUniform<T> => ({ value });
  const tex = () => u<Texture | null>(null), v4 = () => u(new Vector4()), v3 = () => u(new Vector3());
  const mats: ShaderMaterial[] = [];
  const mk: typeof pass = (...a) => { const m = pass(...a); mats.push(m); return m; };
  const mk3 = (n: string, f: string, un: Record<string, IUniform>) => { const m = mk(n, f, un, {}, F.VERT3); m.glslVersion = GLSL3; return m; };

  const tH = tex(), tS = tex(), tF0 = tex(), tF1 = tex();
  const uSh = { tH, uSunDir: v3() };
  const shadeM = mk('db.shade', F.SHADE, uSh);
  const uSunC = v3();
  const uField = { tH, tC: tex(), tS, uSun: v4(), uSunC, uK: v4() };
  const fieldM = mk3('db.field', F.FIELD, uField);
  const uSp = { t0: tex(), t1: tex(), uDir: u<[number, number]>([1, 0]) };
  const spreadM = mk3('db.spread', F.SPREAD, uSp);

  const view = { uDepth, uProj, uGrid: v4(), uView: v4(), uDbMask: v4(), tColor: tex(), tDepth: tex() };
  const R = { uMap: v4(), uSun: v4(), uA: v4(), uB: v4(), uC: v4(), uD: v4(), uE: v4(), uF: v4(), uG: v4(), uH: v4(), uWarm: v3(), uHigh: v3(), uCool: v3(), uToWorld: u(new Matrix4()) };
  const resolve = mk('db.resolve', S.RESOLVE, { ...view, ...R, tH, tS, tF0, tF1, tExp: uExp });
  const uBl = { tSrc: tex(), uDir: u<[number, number]>([1, 0]) };
  const blur = mk('db.blur', S.BLUR, uBl);
  const uniforms = { tDb: tex(), uDbA: v4(), uDbB: v4() };
  const wrapped = new Map<ShaderMaterial, ShaderMaterial | null>();

  const HN = { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter };
  const HL = { ...HN, minFilter: LinearFilter, magFilter: LinearFilter, count: 2 };
  let sized: WebGLRenderTarget[] = [], fixed: WebGLRenderTarget[] = [];
  let a!: WebGLRenderTarget, b!: WebGLRenderTarget, shadeRT!: WebGLRenderTarget, fa!: WebGLRenderTarget, fb!: WebGLRenderTarget;
  let W = 0, H = 0, k = 2, res = 0, weight = 0, live = false;
  let city: CityMap | null = null, asked = false, fieldKey = '';
  const flip = new Matrix4().makeScale(1, 1, -1), eye = new Vector3(), fwd = new Vector3();

  const build = (w: number, h: number) => {
    for (const t of sized) t.dispose();
    W = w; H = h; res = tune.res; k = Math.max(2, Math.round(h / res));
    const gw = Math.ceil(w / k), gh = Math.ceil(h / k);
    a = target('db.a', gw, gh, HN); b = target('db.b', gw, gh, HN);
    sized = [a, b];
    if (!fixed.length) {
      const rows = F.FN * F.LEVELS.length;
      shadeRT = target('db.shade', HM, HM, HN);
      fa = target('db.fa', F.FN, rows, HL); fb = target('db.fb', F.FN, rows, HL);
      fixed = [shadeRT, fa, fb];
      tS.value = shadeRT.texture; tF0.value = fa.textures[0]!; tF1.value = fa.textures[1]!;
    }
    uniforms.tDb.value = a.texture;
    view.uGrid.value.set(gw, gh, k, 0);
  };

  const track = (p: Promise<unknown>) => { game?.track?.(p); };
  const cityMap = () => {
    if (city || !game || game.inCity === false) return city;
    const geo = (game.world?.services?.get('geo') ?? currentGeoData()) as Geo | null;
    if (geo) city = new CityMap(geo, track);
    else if (!asked) { asked = true; track(sharedGeoData().then((g) => { if (g && !city) city = new CityMap(g as unknown as Geo, track); }).catch(() => {})); }
    return city;
  };

  const weightFor = (tier: QualityTier, allowed: boolean) => dayBounceOn && allowed && tier !== 'low' && game?.surfaceVisible !== false ? dayBounceWeight(env) : 0;

  const api = {
    /** Starts the city map while frames draw the scene alone, so the first full frame can draw the effect. */
    prepare(tier: QualityTier, allowed: boolean) {
      if (city?.ready || !game?.race || weightFor(tier, allowed) <= 0.01) return;
      const map = cityMap();
      if (!map) return;
      const cam = ctx.camera;
      eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(fwd);
      map.follow(eye.x + fwd.x * tune.lead, eye.z + fwd.z * tune.lead, false);
    },
    /** Call before the scene pass. Returns the depth the receiver mask must reach, or 0 when off. */
    begin(tier: QualityTier, allowed: boolean, direct: number): number {
      live = false;
      weight = weightFor(tier, allowed);
      view.uDbMask.value.set(direct, 0, MASK_FAR, 0);
      return weight > 0.01 ? MASK_FAR + 1 : 0;
    },
    render(f: DayBounceFrame, gi: boolean) {
      if (weight <= 0.01) return;
      const cam = ctx.camera, t = tune;
      eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(fwd);
      const map = cityMap();
      if (!map) return;
      map.follow(eye.x + fwd.x * t.lead, eye.z + fwd.z * t.lead, !env.capture);
      if (!map.ready) return;
      if (f.width !== W || f.height !== H || res !== t.res) build(f.width, f.height);
      const e = cam.projectionMatrix.elements;
      view.tColor.value = f.color; view.tDepth.value = f.depth;
      if (gi) view.uDbMask.value.set(view.uDbMask.value.x, 1, 400, 0);
      view.uView.value.set(e[8]!, e[9]!, 1 / W, 1 / H);
      R.uToWorld.value.multiplyMatrices(cam.matrixWorld, flip);

      const slots = sharedSlotData();
      const fill = slots[S_FILL * 4 + 3]! > 0.5 ? slots[S_FILL * 4]! : 1;
      const skyE = Math.max(0.01, lum(env.skyColor.r, env.skyColor.g, env.skyColor.b) * fill * 0.85);
      const L = env.lightDir, lc = env.lightColor, ll = Math.max(1e-4, lum(lc.r, lc.g, lc.b));
      const ratio = Math.min(8, (env.lightIntensity * ll) / Math.PI / skyE);
      const key = [map.version, L.x, L.y, L.z, ratio, t.ground, t.walls, t.reach, t.falloff].map((v) => v.toFixed(2)).join();
      if (key !== fieldKey) {
        fieldKey = key;
        tH.value = map.height; uField.tC.value = map.colour;
        uSh.uSunDir.value.copy(L);
        uField.uSun.value.set(L.x, L.y, L.z, ratio); uSunC.value.set(lc.r / ll, lc.g / ll, lc.b / ll);
        uField.uK.value.set(t.ground, t.walls, t.reach, t.falloff);
        fs.draw(shadeM, shadeRT);
        fs.draw(fieldM, fa);
        for (const [src, dst, d] of [[fa, fb, [1, 0]], [fb, fa, [0, 1]], [fa, fb, [2, 0]], [fb, fa, [0, 2]]] as [WebGLRenderTarget, WebGLRenderTarget, [number, number]][]) {
          uSp.t0.value = src.textures[0]!; uSp.t1.value = src.textures[1]!; uSp.uDir.value = d; fs.draw(spreadM, dst);
        }
      }
      R.uMap.value.set(map.x0, map.z0, map.x0 + F.FOFF, map.z0 + F.FOFF);
      R.uSun.value.set(L.x, L.y, L.z, weight * (gi ? 0.6 : 1));
      R.uA.value.set(t.half, t.hi, t.lo, t.sharp);
      R.uB.value.set(t.s0, t.s1, t.glass, t.beyond);
      R.uC.value.set(t.far * 0.6, t.far, t.foot, t.offset);
      R.uD.value.set(t.w0, t.w1, t.keep, t.sat);
      R.uE.value.set(t.farE, 0, t.near, t.leaf);
      R.uF.value.set(t.faces, t.turn, t.lowH, t.soffit);
      R.uG.value.set(t.geo, t.tall, t.even, t.low);
      R.uH.value.set(t.blue, t.posts, t.radius, t.rel);
      R.uWarm.value.set(...t.warm); R.uHigh.value.set(...t.high); R.uCool.value.set(...t.cool);
      fs.draw(resolve, a);
      uBl.tSrc.value = a.texture; uBl.uDir.value = [1, 0]; fs.draw(blur, b);
      uBl.tSrc.value = b.texture; uBl.uDir.value = [0, 1]; fs.draw(blur, a);
      uniforms.uDbA.value.set(k, 0, t.bright, t.vivid);
      uniforms.uDbB.value.set(t.deep[0], t.deep[1], t.deep[2], t.deepL);
      live = true;
    },
    /** The composite to draw in place of `m`. */
    wrap(m: ShaderMaterial): ShaderMaterial {
      if (!live) return m;
      live = false;
      let w = wrapped.get(m);
      if (w === undefined) {
        const src = S.foldDayBounce(m.fragmentShader);
        w = src ? mk(`db.${m.name}`, src, { ...m.uniforms, ...uniforms }, m.defines as Record<string, number>, m.vertexShader) : null;
        wrapped.set(m, w);
      }
      return w ?? m;
    },
    dispose() { for (const x of [...sized, ...fixed, ...mats]) x.dispose(); sized = []; fixed = []; city?.dispose(); },
  };
  return api;
}
