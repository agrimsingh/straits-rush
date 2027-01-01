/**
 * Second stage of adaptive quality: sheds cost that resolution scaling cannot reach.
 * Every knob here changes counts, distances or refresh rates only, so no shader is rebuilt.
 */
import type { WorldContext } from '../../core/world-types';

export interface ShedKnobs {
  /** 0 = full detail. */
  level: number;
  /** Multipliers on the tier's own values. */
  crowdDensity: number;
  trafficDensity: number;
  vegetationBudget: number;
  drawDistance: number;
  lightBudget: number;
  /** Multiplier on frames between refreshes of far shadow cascades. */
  shadowInterval: number;
  /** Frames between water reflection updates; 0 follows the tier. */
  reflectionInterval: number;
  reflections: boolean;
  ambientOcclusion: boolean;
}

export const SHED_LEVELS: readonly ShedKnobs[] = [
  { level: 0, crowdDensity: 1, trafficDensity: 1, vegetationBudget: 1, drawDistance: 1, lightBudget: 1, shadowInterval: 1, reflectionInterval: 0, reflections: true, ambientOcclusion: true },
  { level: 1, crowdDensity: 0.6, trafficDensity: 0.7, vegetationBudget: 0.6, drawDistance: 0.85, lightBudget: 0.75, shadowInterval: 2, reflectionInterval: 4, reflections: true, ambientOcclusion: true },
  { level: 2, crowdDensity: 0.4, trafficDensity: 0.5, vegetationBudget: 0.45, drawDistance: 0.75, lightBudget: 0.6, shadowInterval: 3, reflectionInterval: 4, reflections: false, ambientOcclusion: false },
];

export const shedKnobs = (level: number): ShedKnobs => SHED_LEVELS[Math.min(SHED_LEVELS.length - 1, Math.max(0, Math.round(level) || 0))];

/** `ctx.services.get('perfBudget')`. Systems read `knobs` or subscribe; values stay at level 0 in capture and evaluation. */
export interface BudgetService {
  readonly knobs: Readonly<ShedKnobs>;
  onChange(fn: (k: Readonly<ShedKnobs>) => void): () => void;
}

interface Shadow { intervals?: number[]; cullRadius?: number[] }
interface Post { setOptions?(o: { ao: boolean }): void; getOptions?(): { ao?: boolean } }

/**
 * Drives shadow refresh, reflection rate, vegetation budget, ambient occlusion, crowd and
 * traffic density. `drawDistance` and `lightBudget` are published for their owners to read.
 * Missing systems are skipped.
 */
export class ShedApplier implements BudgetService {
  knobs: Readonly<ShedKnobs> = SHED_LEVELS[0];
  private subs = new Set<(k: Readonly<ShedKnobs>) => void>();
  private undo: (() => void)[] = [];
  private touched = false;

  constructor(private ctx: Pick<WorldContext, 'services'>, private g: any = globalThis) {}

  onChange(fn: (k: Readonly<ShedKnobs>) => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }

  set(level: number) {
    const k = shedKnobs(level);
    if (k === this.knobs) return;
    this.restore();
    this.knobs = k;
    if (k.level > 0) this.apply(k);
    for (const f of this.subs) try { f(k); } catch (e) { console.warn('[perf]', e); }
  }

  /** Put every driven knob back. */
  restore() {
    for (const f of this.undo.splice(0).reverse()) try { f(); } catch { /* system gone */ }
    this.touched = false;
  }

  private apply(k: ShedKnobs) {
    if (this.touched) return;
    this.touched = true;
    const svc = this.ctx.services;
    const safe = (f: () => void) => { try { f(); } catch (e) { console.warn('[perf] shed', e); } };
    const pipe = svc.get<{ pipeline?: { systems?: any[]; post?: Post | null } }>('render')?.pipeline;
    const sys = (n: string) => pipe?.systems?.find((s) => s?.name === n);

    safe(() => {
      const sh: Shadow | undefined = sys('sun')?.shadow;
      if (!sh || !Array.isArray(sh.intervals) || !Array.isArray(sh.cullRadius)) return;
      const iv = sh.intervals, cr = sh.cullRadius;
      const niv = (sh.intervals = iv.map((v, i) => (i ? v * k.shadowInterval : v)));
      const ncr = (sh.cullRadius = cr.map((v) => v * (1 + 0.5 * k.level)));
      this.undo.push(() => { if (sh.intervals === niv) sh.intervals = iv; if (sh.cullRadius === ncr) sh.cullRadius = cr; });
    });
    safe(() => {
      const w = sys('water');
      if (w && typeof w.reflectionInterval === 'number') {
        const iv = w.reflectionInterval;
        w.reflectionInterval = k.reflectionInterval;
        this.undo.push(() => { w.reflectionInterval = iv; });
      }
      if (k.reflections || w?.reflectionsEnabled !== true) return;
      w.reflectionsEnabled = false;
      this.undo.push(() => { w.reflectionsEnabled = true; });
    });
    safe(() => {
      const p = pipe?.post;
      if (k.ambientOcclusion || p?.getOptions?.().ao !== true) return;
      p.setOptions!({ ao: false });
      this.undo.push(() => p.setOptions!({ ao: true }));
    });
    safe(() => {
      const c = svc.get<{ setAmbientScale?(s: number): void }>('crowds');
      if (!c?.setAmbientScale) return;
      const base = this.g.__crowds?.sim?.ambientScale ?? 1;
      c.setAmbientScale(base * k.crowdDensity);
      this.undo.push(() => c.setAmbientScale!(base));
    });
    safe(() => {
      type Veg = { setBudgetScale?(k: number): void };
      svc.get<Veg>('vegetation')?.setBudgetScale?.(k.vegetationBudget);
      this.undo.push(() => svc.get<Veg>('vegetation')?.setBudgetScale?.(1));
    });
    safe(() => {
      const sim = this.g.__trafficService?.road?.sim;
      if (typeof sim?.density !== 'number') return;
      const base = sim.density;
      sim.density = base * k.trafficDensity;
      this.undo.push(() => { sim.density = base; });
    });
  }
}
