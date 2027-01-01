import { HalfFloatType, LinearFilter, Matrix4, RGBAFormat, Vector4 } from 'three';
import type { IUniform, PerspectiveCamera, ShaderMaterial, Texture, WebGLRenderTarget } from 'three';
import { DEFAULT_WATER_Y } from '../../../core/geo';
import { budgetTier } from '../../../perf/budgets';
import type { BudgetTier } from '../../../perf/budgets';
import { reflections } from '../../lighting/shared';
import type { QualityTier, RenderContext } from '../../lighting/shared';
import { pass, target } from '../gpu';
import type { Fullscreen } from '../gpu';
import { Motion } from './motion';
import type { GameLike } from './motion';
import { OUTPUT, RESOLVE } from './shaders';

export interface AATier { phases: number; movers: number; taps: number; search: number; moveAge: number; sharpen: number; prewarm: number }

/** Temporal AA settings per budget tier. Tiers without an entry keep the stock spatial AA. */
export const AA_TIERS: Partial<Record<BudgetTier, AATier>> = {
  high: { phases: 8, movers: 8, taps: 1, search: 4, moveAge: 8, sharpen: 0.15, prewarm: 8 },
  ultra: { phases: 12, movers: 16, taps: 2, search: 6, moveAge: 8, sharpen: 0.15, prewarm: 12 },
  cinematic: { phases: 16, movers: 24, taps: 2, search: 8, moveAge: 10, sharpen: 0.15, prewarm: 16 },
};

const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
export const jitterAt = (i: number, phases: number): [number, number] => {
  const k = (i % phases) + 1;
  return [halton(k, 2) - 0.5, halton(k, 3) - 0.5];
};

/** Longer sequences when upscaling, so every output pixel gets samples. */
export const phaseCount = (base: number, ratio: number) => Math.min(32, Math.round(base * Math.max(1, ratio * ratio)));

export function aaTierFor(game: GameLike | undefined, tier: QualityTier): BudgetTier {
  const q = game?.quality;
  return q && q.tier === tier ? budgetTier(q) : tier;
}

const u = <T>(value: T): IUniform<T> => ({ value });

/** Temporal anti-aliasing and upscaling over the tone-mapped frame. */
export class TemporalAA {
  readonly motion = new Motion();
  /** 0 off, 1 motion vectors, 2 rejected history. */
  debug = 0;
  private game?: GameLike;
  private cfg: AATier | null = null;
  private key = '';
  private a: WebGLRenderTarget | null = null;
  private b: WebGLRenderTarget | null = null;
  private mats = new Map<string, ShaderMaterial>();
  private out: ShaderMaterial;
  private proj = new Matrix4();
  private cam: PerspectiveCamera | null = null;
  private saved: [number, number] = [0, 0];
  private valid = false;
  private frame = 0;
  private sinceCut = 100;
  private warming = false;
  private U;

  constructor(private ctx: RenderContext, private fs: Fullscreen, uDepth: IUniform<Vector4>, uProj: IUniform) {
    this.game = (ctx as RenderContext & { game?: GameLike }).game;
    const m = this.motion;
    this.U = {
      tColor: u<Texture | null>(null), tDepth: u<Texture | null>(null), tHist: u<Texture | null>(null), uDepth, uProj,
      uIn: u(new Vector4()), uOut: u(new Vector4()), uJit: u(new Vector4()), uT: u(new Vector4()), uWater: u(new Vector4()),
      uReproj: u(m.reproject), uReprojSky: u(m.reprojectSky), uToBox: u(m.toBox), uToPrev: u(m.toPrev), uRect: u(m.rects),
      uBounds: u(m.bounds), uMovers: u(0), uSharp: u(0), uDither: u(1),
    };
    this.out = pass('taaOut', OUTPUT, this.U);
    this.debug = Number(this.game?.params?.raw?.get('aadebug') ?? 0) || 0;
  }

  /** Whether temporal AA should run for this tier and requested mode. */
  wants(tier: QualityTier, mode: string | null): boolean {
    const t = aaTierFor(this.game, tier);
    const forced = this.game?.params?.raw?.get('aa');
    const want = mode === 'taa' || (mode === null && (forced ? forced === 'taa' : !!AA_TIERS[t]));
    const cam = this.ctx.camera as { isPerspectiveCamera?: boolean };
    if (!want || !cam.isPerspectiveCamera) { this.cfg = null; this.valid = false; return false; }
    this.key = AA_TIERS[t] ? t : 'high';
    this.cfg = AA_TIERS[this.key as BudgetTier]!;
    this.motion.limit = this.cfg.movers;
    return true;
  }

  reset(): void { this.valid = false; }

  /**
   * In capture mode, gather extra samples right after a cut so one-shot stills are resolved.
   * `again` renders one more frame of the same state.
   */
  prewarm(capture: boolean, again: () => void): void {
    if (this.warming || !this.cfg) return;
    this.sinceCut++;
    if (!capture) return;
    this.ctx.camera.updateMatrixWorld();
    if (this.valid && !this.motion.jumped(this.ctx.camera)) return;
    // A host that cuts every frame must not pay for this every frame.
    const repeat = this.sinceCut < 4;
    this.sinceCut = 0;
    if (repeat) return;
    this.warming = true;
    try { for (let i = 1; i < this.cfg!.prewarm; i++) again(); } finally { this.warming = false; }
  }

  /** Offset the projection for the scene pass. Pair with `end`. */
  begin(cam: PerspectiveCamera, w: number, h: number, outW: number): void {
    cam.updateMatrixWorld();
    this.proj.copy(cam.projectionMatrix);
    if (!this.motion.update(cam, this.proj, w, h, this.game)) this.valid = false;
    const [jx, jy] = jitterAt(this.frame++, phaseCount(this.cfg!.phases, outW / w));
    const e = cam.projectionMatrix.elements;
    this.cam = cam;
    this.saved = [e[8]!, e[9]!];
    e[8] = this.saved[0] - (2 * jx) / w;
    e[9] = this.saved[1] - (2 * jy) / h;
    this.U.uJit.value.set(e[8]! - this.saved[0], e[9]! - this.saved[1], e[8]!, e[9]!);
    this.U.uMovers.value = this.motion.count;
    const level = reflections.planar?.level ?? DEFAULT_WATER_Y;
    const m = cam.matrixWorld.elements;
    this.U.uWater.value.set(m[1]!, m[5]!, m[9]!, m[13]! - level);
  }

  end(): void {
    if (!this.cam) return;
    const e = this.cam.projectionMatrix.elements;
    e[8] = this.saved[0]; e[9] = this.saved[1];
    this.cam = null;
  }

  resolve(color: WebGLRenderTarget, depth: Texture, outW: number, outH: number, to: WebGLRenderTarget | null, face: number, mip: number, dither: number): void {
    const cfg = this.cfg!;
    if (!this.a || this.a.width !== outW || this.a.height !== outH) {
      this.a?.dispose(); this.b?.dispose();
      const o = { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter };
      this.a = target('taaA', outW, outH, o);
      this.b = target('taaB', outW, outH, o);
      this.valid = false;
    }
    const up = color.width !== outW || color.height !== outH;
    const key = `${this.key}${up ? 'u' : ''}`;
    let mat = this.mats.get(key);
    if (!mat) {
      const d: Record<string, string | number> = { TAPS: cfg.taps, SEARCH: cfg.search, MAX_MOVE: cfg.moveAge.toFixed(1), SOFT: '6.0' };
      if (up) d.UPSCALE = 1;
      mat = pass(`taa.${key}`, RESOLVE, this.U, d);
      this.mats.set(key, mat);
    }
    [this.a, this.b] = [this.b!, this.a];
    const U = this.U;
    U.uIn.value.set(color.width, color.height, 1 / color.width, 1 / color.height);
    U.uOut.value.set(outW, outH, 1 / outW, 1 / outH);
    U.tColor.value = color.texture;
    U.tDepth.value = depth;
    U.tHist.value = this.b.texture;
    const moving = Math.min(1, this.motion.shift / 4);
    U.uT.value.set(this.valid ? 1 : 0, this.debug, 0, moving);
    this.fs.draw(mat, this.a);
    this.valid = true;
    if (this.warming) return;
    U.tHist.value = this.a.texture;
    U.uSharp.value = this.debug ? 0 : Math.min(1, cfg.sharpen + 0.2 * moving + (up ? 0.3 : 0));
    U.uDither.value = dither;
    this.fs.draw(this.out, to, face, mip);
  }

  dispose(): void {
    this.a?.dispose(); this.b?.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.out.dispose();
  }
}
