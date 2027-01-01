import {
  BufferAttribute, BufferGeometry, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending,
  OrthographicCamera, RGBAFormat, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import type { IUniform, PerspectiveCamera, Texture, WebGLRenderer } from 'three';
import type { EnvState, QualityTier, RenderContext } from '../shared/state';
import * as S from './glsl';
import { castToLogChroma, easeWeight, ExposureStep, mixLook, resolveLook } from './profiles';
import type { IndoorKind, IndoorLook } from './profiles';
import { fixturesVersion, IndoorDetector, indoorSettings, meanPool, nearestFixtures } from './registry';
import type { Fixture, IndoorHost } from './registry';

/** The subset of post options this stage honours. */
export interface IndoorPostOptions {
  enabled: boolean; ao: boolean; aoIntensity: number; autoExposure: boolean;
  exposureRange: readonly [number, number]; exposureBias: number;
  tonemapper: string; grading: boolean; debug: string;
}

/**
 * Everything the host pipeline hands over. The stage sits after the host's exposure and AO
 * and before bloom and tone mapping, and works in scene-linear HDR.
 */
export interface IndoorFrame {
  width: number; height: number;
  /** Scene-linear HDR. When `ao` is given, alpha is 1 - the share of light AO may remove. */
  color: Texture;
  depth: Texture;
  /** Texture whose first texel's red channel is the exposure multiplier the host applies. */
  exposure: Texture;
  /** AO visibility in red, or null. */
  ao: Texture | null;
  /**
   * Set while the host's global illumination runs. The stage then adds no contact shading and
   * leaves traced bounce to it. `texture` holds bounce in rgb and visibility in alpha when GI is
   * applied later in the composite, or is null when `color` already includes it. `knee` is the
   * mask share of a full receiver.
   */
  gi?: { texture: Texture | null; knee: number } | null;
  dt: number; snap: boolean; tier: QualityTier;
  options: IndoorPostOptions;
}

interface Tier { light: S.ApplyFlags['light']; div: number; fixtures: number }
const TIERS: Record<QualityTier, Tier> = {
  low: { light: 'none', div: 0, fixtures: 0 },
  medium: { light: 'coarse', div: 0, fixtures: 0 },
  high: { light: 'fine', div: 4, fixtures: 8 },
  ultra: { light: 'fine', div: 3, fixtures: S.MAX_FIXTURES },
};

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fin = (x: number, d: number) => (Number.isFinite(x) ? x : d);
type U = Record<string, IUniform>;

export interface IndoorStatus { kind: IndoorKind | null; id: string | null; weight: number; fixtures: number }

export interface IndoorStage {
  /**
   * Advances detection and returns `env` for the host's outdoor grade, with `indoor` raised to
   * this stage's weight so that grade steps aside inside partly enclosed venues too.
   */
  presence(dt: number, snap: boolean, o: IndoorPostOptions): EnvState;
  /**
   * Returns the HDR colour the host should use from here on. Outdoors that is `f.color` itself.
   * When the stage folds into the host's shaders it is also `f.color`, and `wrap` does the work.
   */
  run(f: IndoorFrame): Texture;
  /** The material to draw in place of the host's composite or bloom prefilter. */
  wrap(m: ShaderMaterial): ShaderMaterial;
  state(): IndoorStatus;
  dispose(): void;
}

let current: IndoorStage | null = null;
/** What the indoor stage is showing now. */
export function indoorState(): IndoorStatus { return current?.state() ?? { kind: null, id: null, weight: 0, fixtures: 0 }; }

/**
 * `fold` optionally names the host's composite and bloom prefilter sources. If their layout is
 * recognised the per-pixel work runs inside them and saves a full-resolution pass; otherwise
 * the stage resolves into its own target.
 */
export function createIndoorStage(ctx: RenderContext, env: EnvState, fold?: { composite: string; bloom: string }): IndoorStage {
  const host = (ctx as RenderContext & { game?: IndoorHost }).game;
  const mode = host?.params?.raw?.get('indoorlook');
  const off = mode === '0';
  const folding = !!fold && mode !== 'resolve' && S.canFold(fold.composite, fold.bloom);
  const detector = new IndoorDetector(host);
  const r: WebGLRenderer = ctx.renderer;

  let weight = 0, kind: IndoorKind | null = null, id: string | null = null;
  let look: IndoorLook = resolveLook('generic');
  let fresh = true, active = false;
  let gpu: ReturnType<typeof build> | null = null;

  function build() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), 3));
    const quad = new Mesh(geo); quad.frustumCulled = false;
    const cam = new OrthographicCamera();
    const mats: ShaderMaterial[] = [];
    const rt = (name: string, w: number, h: number, linear = true) => {
      const f = linear ? LinearFilter : NearestFilter;
      const t = new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: HalfFloatType, format: RGBAFormat, minFilter: f, magFilter: f, depthBuffer: false, generateMipmaps: false });
      t.texture.name = `indoor.${name}`;
      return t;
    };
    const mat = (name: string, fs: string, u: U, defines: Record<string, number> = {}, vs = S.VERT) => {
      const m = new ShaderMaterial({ name: `indoor.${name}`, vertexShader: vs, fragmentShader: fs, uniforms: u, defines, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });
      mats.push(m); return m;
    };
    const draw = (m: ShaderMaterial, to: WebGLRenderTarget) => { quad.material = m; r.setRenderTarget(to); r.render(quad, cam); };
    const tex = (): IUniform<Texture | null> => ({ value: null });
    const v4 = () => ({ value: new Vector4() });

    let auxA = rt('auxA', S.AW, S.AH), auxB = rt('auxB', S.AW, S.AH);
    const tColor = tex(), tDepth = tex(), tAux = tex(), tAO = tex(), tLight = tex();
    const uDepth = v4(), uProj = { value: new Vector2() }, uTexel = { value: new Vector2() };
    const shade = { uUp: { value: new Vector3() }, uLight: v4(), uLight2: v4() };
    const uAux = { tPrev: tex(), tColor, tDepth, tAO, tExposure: tex(), uDepth, uProj, ...shade, uExp: v4(), uExp2: v4(), uTone: v4(), uToneMin: { value: new Vector2() }, uWB: v4(), uTime: v4(), uAOK: { value: 0 }, uKnee: { value: 0 }, uHold: { value: 0 } };
    const arr = () => ({ value: Array.from({ length: S.MAX_FIXTURES }, () => new Vector4()) });
    const uG = { tAux, tDepth, uDepth, uProj, uTexel, ...shade, uFixA: arr(), uFixB: arr(), uFixC: arr() };
    const uAp = { tSrInAux: tAux, tSrInLight: tLight, tSrInAO: tAO, tSrInDepth: tDepth, uSrInSize: { value: new Vector2() }, uSrInDepth: uDepth, uSrInA: v4(), uSrInB: v4(), uSrInC: v4() };

    const variants = new Map<string, ShaderMaterial>();
    const variant = (key: string, make: () => ShaderMaterial) => {
      let m = variants.get(key);
      if (!m) variants.set(key, (m = make()));
      return m;
    };

    let out: WebGLRenderTarget | null = null, g1: WebGLRenderTarget | null = null;
    let sizeKey = '';
    const dropSized = () => { for (const t of [out, g1]) t?.dispose(); out = g1 = null; };
    let flags: S.ApplyFlags = { light: 'none', contact: false }, flagKey = '';

    let picked: { f: Fixture; fade: number }[] = [], pickKey = '';
    const pickAt = new Vector3(Infinity, 0, 0), tmp = new Vector3(), at = new Vector3();
    const toView = (c: PerspectiveCamera, p: { x: number; y: number; z: number }) => { tmp.set(p.x, p.y, p.z).applyMatrix4(c.matrixWorldInverse); tmp.z = -tmp.z; return tmp; };

    return {
      get fixtures() { return picked.length; },
      wrap(m: ShaderMaterial): ShaderMaterial {
        const isComp = m.fragmentShader !== fold!.bloom;
        return variant(`${m.uuid}/${isComp ? flagKey : ''}`, () => {
          const src = isComp ? S.foldComposite(m.fragmentShader, flags) : S.foldBloom(m.fragmentShader);
          return src ? mat(m.name, src, { ...m.uniforms, ...uAp }, m.defines as Record<string, number>, m.vertexShader) : m;
        });
      },
      render(f: IndoorFrame, L: IndoorLook, w: number, snap: boolean): Texture {
        const o = f.options, T = TIERS[f.tier] ?? TIERS.medium, c = ctx.camera;
        const light = c.isPerspectiveCamera === true ? T.light : 'none';
        const key = `${f.width}x${f.height}/${light}/${T.div}`;
        if (key !== sizeKey) {
          dropSized(); sizeKey = key;
          if (!folding) out = rt('out', f.width, f.height);
          if (light === 'fine') {
            const lw = Math.ceil(f.width / T.div), lh = Math.ceil(f.height / T.div);
            g1 = rt('light', lw, lh, false);
            uTexel.value.set(1 / lw, 1 / lh);
            tLight.value = g1.texture;
          } else tLight.value = null;
          uAp.uSrInSize.value.set(f.width, f.height);
        }
        const gi = f.gi ?? null, occ = gi ? gi.texture : f.ao, knee = gi?.texture ? clamp(gi.knee, 0.05, 0.95) : 0;
        tColor.value = f.color; tDepth.value = f.depth; tAO.value = occ;

        const e = c.projectionMatrix.elements, A = e[10]!, B = e[14]!;
        if (r.capabilities.logarithmicDepthBuffer) uDepth.value.set(Math.log2(c.far + 1), 0, 1, c.far);
        else if (c.reversedDepth) uDepth.value.set(B, A, 0, c.far);
        else uDepth.value.set(B / 2, (A - 1) / 2, 0, c.far);
        uProj.value.set(1 / e[0]!, 1 / e[5]!);

        const base = clamp(fin(env.baseExposure, 1), 1e-3, 1e3);
        const auto = !!o.autoExposure, grade = !!o.grading;
        const aoK = o.ao && occ ? clamp(fin(o.aoIntensity, 1), 0, 1.5) : 0;
        const contact = aoK > 0 && !gi ? Math.max(0, L.contact) * aoK : 0;

        // exposureRange scales this stage's limits; the default [-1, 1] keeps them as fitted.
        const lo = Math.max(0, -fin(o.exposureRange?.[0] ?? -1, -1)), hi = Math.max(0, fin(o.exposureRange?.[1] ?? 1, 1));
        // Give back roughly what contact shading and dimmer ceilings take away.
        const repay = contact * 0.2 + (light !== 'none' ? L.ceiling * 0.15 : 0);
        uAux.uExp.value.set(Math.log2(clamp(L.key, 0.01, 2)), clamp(L.adapt, 0, 1), Math.min(0, L.range[0]) * lo, Math.max(0, L.range[1]) * hi);
        uAux.uExp2.value.set(L.bias + repay, base * 2 ** fin(o.exposureBias, 0), base, auto ? 1 : 0);
        if (grade) {
          uAux.uToneMin.value.set(clamp(L.shadows[0], 0.6, 2), clamp(L.highlights[0], 0.6, 2.2));
          uAux.uTone.value.set(L.spread[0], L.spread[1], Math.max(L.shadows[0], L.shadows[1]), Math.max(L.highlights[0], L.highlights[1]));
        } else { uAux.uToneMin.value.set(1, 1); uAux.uTone.value.set(1, 1, 1, 1); }
        const [cr, cb] = castToLogChroma(L.white[0] * 1.4, L.white[1] * 1.4);
        uAux.uWB.value.set(cr, cb, grade ? clamp(L.balance, 0, 1) : 0, Math.max(0, L.balanceLimit));
        uAux.uTime.value.set(f.dt, snap ? 1 : 0, w, env.lightning > 0.05 ? 1 : 0);
        uAux.uHold.value = auto ? steps.hold : 0;
        uAux.uAOK.value = aoK; uAux.uKnee.value = knee;
        uAux.tExposure.value = f.exposure;

        const m = c.matrixWorld.elements;
        shade.uUp.value.set(m[1]!, m[5]!, -m[9]!);
        shade.uLight.value.set(L.falloff, L.bounce, L.ceiling, Math.max(0.5, L.reach));
        shade.uLight2.value.set(0, 1, 0, 0);

        const coarse = light === 'coarse';
        const aux = variant(`aux${coarse}`, () => mat('aux', S.AUX, uAux, coarse ? { COARSE: 1 } : {}));
        // Each stage of the atlas trails the one before by a pass, so a cut needs several.
        for (let i = snap ? (coarse ? 3 : 2) : 1; i > 0; i--) {
          [auxA, auxB] = [auxB, auxA];
          uAux.tPrev.value = auxB.texture;
          draw(aux, auxA);
        }
        tAux.value = auxA.texture;

        if (light === 'fine') {
          const p = c.getWorldPosition(at), ver = `${fixturesVersion()}/${T.fixtures}`;
          if (ver !== pickKey || p.distanceToSquared(pickAt) > 0.25) { picked = nearestFixtures(p, T.fixtures).filter((q) => q.fade * q.f.strength > 0); pickKey = ver; pickAt.copy(p); }
          const nf = picked.length ? T.fixtures : 0;
          for (let i = 0; i < nf; i++) {
            const q = picked[i];
            if (!q) { uG.uFixB.value[i]!.set(0, 0, 0, 0); break; }
            const { f: x, fade } = q;
            const a = toView(c, x.a); uG.uFixA.value[i]!.set(a.x, a.y, a.z, x.range);
            const b = toView(c, x.b); uG.uFixB.value[i]!.set(b.x, b.y, b.z, x.strength * fade);
            uG.uFixC.value[i]!.set(x.color[0], x.color[1], x.color[2], x.focus);
          }
          if (nf) {
            const h = Math.hypot(m[8]!, m[10]!) || 1;
            shade.uLight2.value.z = meanPool(picked, p, tmp.set(-m[8]! / h, 0, -m[10]! / h));
          }
          draw(variant(`shape${nf}`, () => mat('shape', S.SHAPE, uG, { FIXTURES: nf })), g1!);
        } else { picked = []; pickKey = ''; }

        // Without a mask every surface that is not an obvious emitter receives light.
        const unmasked = occ ? clamp(L.unmasked, 0, 1) : Math.max(0.7, clamp(L.unmasked, 0, 1));
        uAp.uSrInA.value.set(contact, unmasked, grade ? L.glow : 0, w);
        uAp.uSrInB.value.set(grade ? L.saturation : 1, grade ? clamp(L.tame, 0, 1) : 0, grade ? L.lift : 0, occ ? 1 : 0);
        // A bounce of 0.4 keeps the host GI as tuned.
        const giGain = 1 + (clamp(L.bounce / 0.4, 0, 2) - 1) * w;
        uAp.uSrInC.value.set(grade ? L.sky : 0, grade ? clamp(L.clarity, -0.5, 0.6) : 0, giGain, knee);
        flags = { light, contact: contact > 0 };
        flagKey = `${light}${flags.contact ? 'C' : ''}`;
        if (folding) return f.color;
        draw(variant(`resolve${flagKey}`, () => mat('resolve', S.resolveGlsl(flags), { tColor, ...uAp })), out!);
        return out!.texture;
      },
      dispose() { dropSized(); auxA.dispose(); auxB.dispose(); for (const m of mats) m.dispose(); geo.dispose(); },
    };
  }

  const pos = new Vector3();
  let tracked = false;
  const steps = new ExposureStep();
  const shaped = () => weight * weight * (3 - 2 * weight);
  const track = (dt: number, snap: boolean, o: IndoorPostOptions) => {
    if (off || !indoorSettings.enabled || !o.enabled || o.tonemapper === 'none' || (o.debug && o.debug !== 'none')) { steps.update(1, 0, 0, true, 0); weight = 0; fresh = true; kind = id = null; return; }
    const here = detector.detect(ctx.camera.getWorldPosition(pos), fin(env.indoor, 0), dt);
    const target = here?.weight ?? 0;
    if (here) {
      const next = resolveLook(here.kind, fin(env.night, 0), here.look, here.id);
      if (snap || weight <= 0 || !kind) look = next; else mixLook(look, next, easeWeight(0, 1, dt, indoorSettings.transition));
      kind = here.kind; id = here.id;
    }
    weight = snap ? target : easeWeight(weight, target, dt, indoorSettings.transition);
    steps.update(clamp(fin(env.baseExposure, 1), 1e-3, 1e3), clamp(fin(env.indoor, 0), 0, 1), dt, snap || !o.autoExposure, indoorSettings.transition);
    if (weight <= 0 && steps.hold === 0) { fresh = true; kind = id = null; }
  };
  const graded = {} as EnvState;
  const stage: IndoorStage = {
    presence(dt, snap, o) {
      track(dt, snap, o); tracked = true;
      const w = shaped();
      if (w <= fin(env.indoor, 0)) return env;
      Object.assign(graded, env); graded.indoor = w;
      return graded;
    },
    run(f) {
      active = false;
      if (!tracked) track(f.dt, f.snap, f.options);
      tracked = false;
      if (weight <= 0 && steps.hold === 0) return f.color;
      gpu ??= build();
      const res = gpu.render(f, look, shaped(), f.snap || fresh);
      fresh = false; active = true;
      return res;
    },
    wrap: (m) => (active && folding && gpu ? gpu.wrap(m) : m),
    state: () => ({ kind, id, weight, fixtures: weight > 0 && gpu ? gpu.fixtures : 0 }),
    dispose() { gpu?.dispose(); gpu = null; if (current === stage) current = null; },
  };
  current = stage;
  return stage;
}
