/** Applies a render scale to whichever pipeline is active. */
import type { RenderPipeline, WorldContext } from '../../core/world-types';
import { budgetTier, type BudgetTier } from '../budgets';
import { cappedScale } from './classify';

export type ScalePath = 'hook' | 'post-options' | 'dpr';

/** Optional render-scale hooks a pipeline may offer. Both take a multiplier (1 = untouched). */
export interface RenderScaleHook {
  setRenderScale?: (scale: number) => void;
  setDynamicScale?: (scale: number) => void;
}
/** The options-style hook of src/render/post: `renderScale` is absolute and null follows the tier. */
interface OptionsHook {
  setOptions(o: { renderScale: number | null }): void;
  getOptions(): { renderScale?: number | null };
  getStats?(): { width?: number; tier?: string; tierScale?: number };
}

const hookOf = (o: unknown): ((s: number) => void) | null => {
  const h = o as RenderScaleHook | null | undefined;
  if (!h) return null;
  if (typeof h.setDynamicScale === 'function') return (s) => h.setDynamicScale!(s);
  if (typeof h.setRenderScale === 'function') return (s) => h.setRenderScale!(s);
  return null;
};
const optionsOf = (o: unknown): OptionsHook | null => {
  const h = o as OptionsHook | null | undefined;
  return h && typeof h.setOptions === 'function' && typeof h.getOptions === 'function' && 'renderScale' in (h.getOptions() ?? {}) ? h : null;
};

export class ScaleApplier {
  scale = 1;
  path: ScalePath = 'dpr';
  private pipe: RenderPipeline | null = null;
  private target: unknown = null;
  private hook: ((s: number) => void) | null = null;
  private opts: OptionsHook | null = null;
  private baseOpt: number | null = null;
  private base = 1;
  private baseKnown = true;
  private w: number; private h: number; private dpr: number;
  private unhook: (() => void) | null = null;
  private inner: RenderPipeline['resize'] | null = null;
  private frames = 0;
  private written: number | null = null;
  private unusable: unknown = null;
  private tierBase = new Map<string, number>();

  constructor(private ctx: Pick<WorldContext, 'services' | 'views' | 'quality'>, size: [number, number] = [innerWidth, innerHeight], private deviceDpr = () => (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1), private capPixels = false) {
    [this.w, this.h] = size;
    this.dpr = this.engineDpr();
  }

  /** Base scale after the tier's pixel cap. */
  private capped(base: number) {
    // A render scale the player chose themselves stands.
    if (!this.capPixels || (this.opts && this.baseOpt !== null)) return base;
    const t: BudgetTier = budgetTier(this.ctx.quality);
    return cappedScale(this.w * this.dpr, this.h * this.dpr, t, base);
  }
  /** Multiplier the pixel cap applies on its own. */
  get cap() { return this.opts ? (this.baseKnown ? this.capped(this.base) / this.base : 1) : this.capped(1); }
  private get active() { return this.scale !== 1 || this.cap < 1; }

  private engineDpr() { return Math.min(this.deviceDpr() || 1, this.ctx.quality.pixelRatio || 1); }

  /** Find the current pipeline and its best hook. Call on enable and whenever bindings may have changed. */
  bind(): boolean {
    const pipe = this.ctx.services.get('pipeline');
    if (!pipe) return false;
    const render = this.ctx.services.get<{ pipeline?: { post?: unknown } }>('render');
    const post = this.ctx.views.length <= 1 ? render?.pipeline?.post ?? null : null;
    const cands = [pipe, post];
    let target: unknown = null, path: ScalePath = 'dpr';
    for (const c of cands) if (!target && hookOf(c)) { target = c; path = 'hook'; }
    for (const c of cands) if (!target && (c === null || c !== this.unusable) && optionsOf(c)) { target = c; path = 'post-options'; }
    if (pipe === this.pipe && target === this.target && path === this.path) return false;

    this.release();
    this.pipe = pipe; this.target = target; this.path = path;
    this.hook = path === 'hook' ? hookOf(target) : null;
    this.opts = path === 'post-options' ? optionsOf(target) : null;
    this.dpr = this.engineDpr();
    if (this.opts) this.readBase();
    else if (path === 'dpr') this.wrap(pipe);
    return true;
  }

  private wrap(pipe: RenderPipeline) {
    const inner = pipe.resize;
    const wrapped: RenderPipeline['resize'] = (w, h, dpr) => { this.w = w; this.h = h; this.dpr = dpr; inner.call(pipe, w, h, dpr * this.capped(1) * this.scale); };
    try { pipe.resize = wrapped; } catch { /* frozen */ }
    if (pipe.resize === wrapped) { this.inner = (w, h, d) => inner.call(pipe, w, h, d); this.unhook = () => { if (pipe.resize === wrapped) pipe.resize = inner; }; }
    else this.inner = (w, h, d) => inner.call(pipe, w, h, d);
  }

  private readBase() {
    const v = this.opts!.getOptions().renderScale ?? null;
    this.written = v;
    const known = v ?? this.tierBase.get(this.ctx.quality.tier);
    this.baseOpt = v; this.base = known ?? 1; this.baseKnown = known != null;
  }

  /** The tier's own internal scale is only observable after the post pipeline has drawn. */
  private learnBase(): boolean {
    if (this.baseKnown || !this.opts) return true;
    const st = this.opts.getStats?.(), w = st?.width;
    const outW = Math.max(1, Math.floor(this.w * this.dpr));
    if (!this.opts.getStats) { this.base = this.ctx.quality.tier === 'low' ? 0.75 : 1; this.baseKnown = true; return true; }
    // The last drawn width can predate a tier change or still carry our own scale, so prefer the stated base.
    if (st?.tierScale) {
      if (st.tier !== this.ctx.quality.tier) return false;
      this.base = st.tierScale; this.baseKnown = true;
      return true;
    }
    if (!w || this.frames < 2) return false;
    const r = w / outW;
    if (r < 0.25 || r > 2.01) return false;
    this.base = Math.abs(r - 1) < 0.01 ? 1 : Math.round(r * 20) / 20;
    this.baseKnown = true;
    this.tierBase.set(this.ctx.quality.tier, this.base);
    return true;
  }

  /** Called once per frame after a frame has been drawn at the current binding. */
  /** Someone else (player settings) set the option: adopt it as the new base. */
  private follow() {
    if (!this.opts || (this.opts.getOptions().renderScale ?? null) === this.written) return false;
    this.readBase(); this.frames = 0;
    return true;
  }

  tick() {
    if ((this.bind() || this.follow()) && this.active) this.write();
    else if (!this.baseKnown) {
      this.frames++;
      if (this.learnBase()) { if (this.active) this.write(); }
      else if (this.frames > 60 && !this.opts?.getStats?.()?.width) { this.unusable = this.target; this.bind(); if (this.active) this.write(); }
    }
  }

  set(scale: number) {
    this.bind(); this.follow();
    if (scale === this.scale) return;
    this.scale = scale;
    this.write();
  }

  /** The engine has resized the pipeline with its unscaled ratio. */
  onResize(w: number, h: number) {
    const was = this.active;
    this.w = w; this.h = h;
    this.bind();
    const again = this.active || (was && this.capPixels);
    if (this.path === 'dpr') { if (!this.unhook) { this.dpr = this.engineDpr(); if (again || this.active) this.write(); } }
    else { this.dpr = this.engineDpr(); this.follow(); if ((this.path === 'hook' || this.capPixels) && (again || this.active)) this.write(); }
  }

  onQuality() {
    this.bind();
    this.dpr = this.capPixels ? this.engineDpr() : this.dpr;
    if (this.opts) { this.follow(); this.put(this.baseOpt); this.readBase(); this.frames = 0; if (this.capPixels && this.active) this.write(); }
    else if (this.path === 'hook' && this.active) this.write();
  }

  private put(v: number | null) { this.written = v; this.opts!.setOptions({ renderScale: v }); }

  private write() {
    if (this.hook) this.hook(this.scale * this.capped(1));
    else if (this.opts) {
      if (!this.capPixels && this.scale === 1) this.put(this.baseOpt);
      else if (this.learnBase()) this.put(this.active ? this.capped(this.base) * this.scale : this.baseOpt);
      else if (this.scale === 1) this.put(this.baseOpt);
    } else this.inner?.(this.w, this.h, this.dpr * this.capped(1) * this.scale);
  }

  /** Restore the pipeline untouched. */
  release() {
    const s = this.scale;
    this.follow();
    if (this.active) {
      const cap = this.capPixels;
      this.capPixels = false; this.scale = 1; this.write(); this.scale = s; this.capPixels = cap;
    }
    this.unhook?.();
    this.unhook = this.inner = this.hook = this.opts = this.pipe = null;
    this.target = null; this.path = 'dpr'; this.baseKnown = true; this.frames = 0;
  }
}
