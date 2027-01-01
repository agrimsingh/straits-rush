import { ClampToEdgeWrapping, CustomBlending, LinearFilter, NoBlending, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, SrcAlphaFactor, Texture, Vector3, Vector4, ZeroFactor } from 'three';
import type { WebGLRenderTarget } from 'three';
import { fetchAssetUrl } from '../../../core/assets-io';
import { SR_GLSL, sharedUniforms } from '../../lighting/shared';
import type { RenderContext } from '../../lighting/shared';
import { FOG_GLSL } from '../fog';
import { DOME_GLSL, Pass } from '../gpu';
import type { SkyState } from '../model';
import { applyHdri } from './model';
import type { HdriFrame, HdriId, HdriLighting, HdriStats } from './model';
import { ENCODING, HDRI_STATS } from './stats';

export type { HdriLighting } from './model';

const BASE = '/__cursor/assets/render/hdri/';
const RANGE = Math.log2(1 + ENCODING.max / ENCODING.k).toFixed(5);

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB;
uniform vec4 uMix;    // x blend, y turn, z desaturation mid-blend, w weight
uniform vec3 uGain;
${SR_GLSL}
${FOG_GLSL}
${DOME_GLSL}

// Every baked sky shares one cloud field, so all are sampled at the same place.
vec3 fetchSky(sampler2D tex, vec2 uv) {
  vec3 c = textureLod(tex, uv, 0.0).rgb;
  return (exp2(c * ${RANGE}) - 1.0) * ${ENCODING.k.toFixed(4)};
}

void main() {
  vec3 d = srDomeDir(vUv);
  vec2 uv = vec2(vUv.x - uMix.y, 1.0 - vUv.y);
  vec3 c = fetchSky(uA, uv);
  if (uMix.x > 0.0) {
    c = mix(c, fetchSky(uB, uv), uMix.x);
    // Fading orange into blue passes through grey so the blend does not turn violet.
    c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), uMix.z);
  }
  c *= uGain;
  // Meet the fog at the horizon so distant geometry has no seam.
  float hz = 1.0 - smoothstep(0.002, 0.05, d.y);
  c = mix(c, srFogSky(d), hz * hz);
  o = vec4(min(c, vec3(24.0)), uMix.w);
}`;

interface Host { game?: { params?: { raw?: URLSearchParams }; track?: <T>(p: Promise<T>) => Promise<T> } }

async function loadSky(id: HdriId): Promise<Texture | null> {
  try {
    const res = await fetchAssetUrl(`${BASE}${id}.jpg`);
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return null;
    const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const t = new Texture(bmp);
    t.flipY = false;
    t.colorSpace = NoColorSpace;
    t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping;
    t.minFilter = t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  } catch {
    return null;
  }
}

/** Photographic sky composited into the shared dome. `?hdri=0` keeps the procedural sky. */
export class HdriSky {
  private skies = new Map<HdriId, Texture>();
  private frame: HdriFrame | null = null;
  private fresh = false;
  private dead = false;
  private pass = new Pass(FRAG, {
    uA: { value: null as Texture | null }, uB: { value: null as Texture | null },
    uMix: { value: new Vector4() }, uGain: { value: new Vector3() },
    srEnv: sharedUniforms.srEnv!,
  });

  /** Resolves to null when switched off or when the assets are unavailable. */
  static async create(ctx: RenderContext): Promise<HdriSky | null> {
    if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return null;
    const game = (ctx as RenderContext & Host).game;
    if (game?.params?.raw?.get('hdri') === '0') return null;
    const sky = new HdriSky();
    const all = Promise.all(HDRI_STATS.map(async (s) => {
      const t = await loadSky(s.id);
      if (!t) return;
      if (sky.dead) { t.dispose(); return; }
      sky.skies.set(s.id, t);
      sky.fresh = true;
    }));
    // Live play starts on the procedural sky and switches once the photographs arrive.
    if (!ctx.env.capture && game?.track) { void game.track(all); return sky; }
    await all;
    if (sky.skies.size === HDRI_STATS.length) return sky;
    sky.dispose();
    return null;
  }

  /** True once after more skies arrive. */
  poll(): boolean { const f = this.fresh; this.fresh = false; return f; }

  /** True when the procedural clouds are fully hidden. */
  get opaque(): boolean { return (this.frame?.weight ?? 0) >= 1; }

  get lighting(): HdriLighting | undefined { return this.frame?.lighting; }

  apply(s: SkyState, ctx: RenderContext): void {
    this.frame = this.skies.size === HDRI_STATS.length ? applyHdri(s, ctx.env) : null;
    if (this.frame && this.frame.weight <= 0) this.frame = null;
  }

  render(ctx: RenderContext, target: WebGLRenderTarget): void {
    const f = this.frame;
    if (!f) return;
    const u = this.pass.uniforms;
    const first: HdriStats = f.t >= 1 ? f.b : f.a;
    u.uA.value = this.skies.get(first.id)!;
    u.uB.value = this.skies.get(f.b.id)!;
    u.uMix.value.set(f.t >= 1 ? 0 : f.t, f.turn, f.fade, f.weight);
    u.uGain.value.set(f.tint[0], f.tint[1], f.tint[2]).multiplyScalar(f.level);
    const m = this.pass.material;
    if (f.weight >= 1) m.blending = NoBlending;
    else {
      m.blending = CustomBlending;
      m.blendSrc = SrcAlphaFactor; m.blendDst = OneMinusSrcAlphaFactor;
      m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
    }
    this.pass.render(ctx.renderer, target);
  }

  dispose(): void {
    this.dead = true;
    for (const t of this.skies.values()) t.dispose();
    this.skies.clear();
    this.pass.dispose();
  }
}
