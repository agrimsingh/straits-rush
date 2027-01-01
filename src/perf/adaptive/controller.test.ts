import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import type { QualitySettings } from '../../core/quality';
import type { RenderPipeline, Services, View } from '../../core/world-types';
import { tierBudget } from '../budgets';
import { ScaleApplier } from './applyScale';
import { DynResController, dynResForTier, scaleSteps } from './controller';

const V = 1000 / 60;

interface Plant { gpu: number; fixed?: number; cpu?: number; timer: boolean; noise?: number; vsync?: 'avg' | 'hard'; spikeEvery?: number }

/** Closed-loop simulation: `gpu` ms at full scale, `fixed` ms independent of it. */
function simulate(c: DynResController, p: Plant, seconds: number, seed = 1) {
  const r = new Rng(seed);
  let t = 0, debt = 0, n = 0;
  const log: { t: number; s: number }[] = [];
  while (t < seconds) {
    const nz = () => 1 + (r.next() * 2 - 1) * (p.noise ?? 0.03);
    const gpu = ((p.fixed ?? 0) + p.gpu * c.scale ** 2) * nz(), cpu = (p.cpu ?? 4) * nz();
    const cost = Math.max(gpu, cpu);
    let ms: number;
    if (p.vsync === 'hard') ms = V * Math.max(1, Math.ceil(cost / V - 0.02));
    else { debt += Math.max(cost, V); ms = Math.max(1, Math.round(debt / V)) * V; debt -= ms; if (cost <= V) debt = 0; }
    if (p.spikeEvery && ++n % p.spikeEvery === 0) ms = 180;
    t += ms / 1000;
    if (c.push({ frameMs: ms, cpuMs: cpu, submitMs: cpu / 2, gpuMs: p.timer ? gpu : null })) log.push({ t, s: c.scale });
  }
  return log;
}

describe('dynamic resolution', () => {
  it('quantises steps down to the budget floor', () => {
    expect(scaleSteps(0.7)).toEqual([1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7]);
    expect(scaleSteps(0.72).at(-1)).toBe(0.72);
    expect(new Set(scaleSteps(0.6)).size).toBe(9);
    for (const t of ['low', 'medium', 'high', 'ultra'] as const) expect(dynResForTier(t).minScale).toBe(tierBudget(t).renderScaleMin);
  });

  for (const timer of [true, false]) describe(timer ? 'with GPU timer' : 'frame time only', () => {
    it('holds full scale when comfortably within budget', () => {
      const c = new DynResController();
      expect(simulate(c, { gpu: 12, timer, noise: 0.1 }, 120)).toEqual([]);
    });

    it('lowers under load, settles, and recovers more slowly', () => {
      const c = new DynResController();
      simulate(c, { gpu: 8, timer }, 5);
      const down = simulate(c, { gpu: 19, fixed: 4, timer }, 90);
      expect(down[0].t).toBeLessThan(2.5);
      expect(c.scale).toBeLessThan(0.9);
      expect(c.scale).toBeGreaterThanOrEqual(0.7);
      expect(down.filter((e) => e.t > 45).length).toBeLessThanOrEqual(1);
      const up = simulate(c, { gpu: 8, timer }, 150);
      expect(c.scale).toBe(1);
      expect(up[0].t).toBeGreaterThan(down[0].t);
      expect(up.at(-1)!.t).toBeGreaterThan(10);
    });

    it('does not oscillate near the limit or under heavy noise', () => {
      for (const gpu of [16, 17.5, 20, 24]) for (const vsync of ['avg', 'hard'] as const) {
        const c = new DynResController();
        const log = simulate(c, { gpu, timer, noise: 0.08, vsync }, 600, Math.round(gpu * 10));
        expect(log.filter((e) => e.t > 180).length, `gpu ${gpu} ${vsync}`).toBeLessThanOrEqual(4);
      }
      const c = new DynResController();
      expect(simulate(c, { gpu: 21, timer, noise: 0.2 }, 600).filter((e) => e.t > 240).length).toBeLessThanOrEqual(4);
    });

    it('ignores isolated spikes, loading bursts and suspensions', () => {
      const c = new DynResController();
      simulate(c, { gpu: 8, timer, spikeEvery: 40 }, 60);
      c.suspend(3);
      simulate(c, { gpu: 60, timer }, 2.5);
      for (let i = 0; i < 20; i++) { c.push({ frameMs: 2500 }); simulate(c, { gpu: 8, timer }, 2); }
      expect(c.changes).toBe(0);
      // A single half-second burst is not enough either.
      simulate(c, { gpu: 8, timer }, 3);
      simulate(c, { gpu: 20, timer }, 0.5);
      simulate(c, { gpu: 8, timer }, 5);
      expect(c.scale).toBe(1);
    });

    it('holds resolution when CPU bound', () => {
      const c = new DynResController();
      simulate(c, { gpu: 6, cpu: 26, timer }, 60);
      expect(c.changes).toBe(0);
      expect(c.status).toBe('cpu-bound');
    });

    it('requests one tier drop after a sustained shortfall at the floor', () => {
      const c = new DynResController();
      simulate(c, { gpu: 80, timer }, 10);
      expect(c.atMin).toBe(true);
      expect(c.dropRequested).toBe(false);
      simulate(c, { gpu: 80, timer }, 20);
      expect(c.consumeDrop()).toBe(true);
      c.reset();
      simulate(c, { gpu: 80, timer }, 60);
      expect(c.consumeDrop()).toBe(false);
    });

    it('leaves a mild shortfall at the floor alone', () => {
      const c = new DynResController();
      simulate(c, { gpu: 40, timer }, 90);
      expect(c.scale).toBe(0.7);
      expect(c.dropped).toBe(false);
    });
  });

  it('treats 120 Hz frames slower than refresh but under 60 fps target as fine', () => {
    const c = new DynResController();
    for (let i = 0; i < 3000; i++) c.push({ frameMs: i % 3 ? 8.33 : 16.67, cpuMs: 5, gpuMs: 11 });
    expect(c.changes).toBe(0);
  });

  it('reacts to bursty deltas seen under heavy GPU load', () => {
    const c = new DynResController(), pat = [17, 17, 17, 50, 100, 83, 283];
    for (let i = 0; i < 150; i++) c.push({ frameMs: pat[i % pat.length], cpuMs: 1, gpuMs: 90 });
    expect(c.atMin).toBe(true);
  });

  it('restores scale under a 30 fps browser cap and resumes when it lifts', () => {
    for (const cpu of [3, null]) for (const jitter of [0, 1]) {
      const r = new Rng(7), c = new DynResController();
      let low = 1;
      for (let i = 0; i < 30 * 180; i++) { c.push({ frameMs: 2 * V + (r.next() - 0.5) * 2 * jitter, cpuMs: cpu }); low = Math.min(low, c.scale); }
      expect(low).toBeLessThan(0.9);
      expect([c.scale, c.status, c.changes, c.dropped]).toEqual([1, 'limited', 3, false]);
      simulate(c, { gpu: 8, timer: false }, 5);
      simulate(c, { gpu: 23, timer: false }, 10);
      expect(c.scale).toBeLessThan(1);
    }
  });

  it('keeps a reduction that helps slowly', () => {
    const c = new DynResController();
    simulate(c, { gpu: 10, fixed: 12, timer: false, noise: 0.01 }, 60);
    expect(c.scale).toBeLessThan(0.85);
  });

  it('discards an impossible GPU timer', () => {
    const c = new DynResController({ graceS: 0 });
    for (let i = 0; i < 1200; i++) c.push({ frameMs: V, cpuMs: 4, gpuMs: 60 });
    expect(c.usingGpu).toBe(false);
  });
});

describe('ScaleApplier', () => {
  const mk = (extra: Record<string, unknown> = {}) => {
    const calls: number[][] = [];
    const pipe: RenderPipeline = { render() {}, resize: (w, h, d) => void calls.push([w, h, d]) };
    const map = new Map<string, unknown>([['pipeline', pipe], ...Object.entries(extra)]);
    const ctx = { services: { get: (k: string) => map.get(k) } as Services, views: [{}] as View[], quality: { tier: 'low', pixelRatio: 1 } as QualitySettings };
    return { calls, pipe, map, ctx, a: new ScaleApplier(ctx, [1000, 500], () => 2) };
  };

  it('scales dpr and survives resize and pipeline swaps', () => {
    const { a, pipe, calls, map } = mk();
    const orig = pipe.resize;
    a.set(0.8);
    expect(calls.at(-1)).toEqual([1000, 500, 0.8]);
    pipe.resize(800, 600, 1); a.onResize(800, 600);
    expect(calls.at(-1)).toEqual([800, 600, 0.8]);
    const other: number[] = [];
    map.set('pipeline', { render() {}, resize: (_w: number, _h: number, d: number) => void other.push(d) });
    a.tick();
    expect(pipe.resize).toBe(orig);
    expect(other).toEqual([0.8]);
  });

  it('prefers an explicit hook', () => {
    const got: number[] = [];
    const { a, calls } = mk({ render: { pipeline: { post: { setRenderScale: (s: number) => got.push(s) } } } });
    a.set(0.9);
    expect([a.path, got, calls.length]).toEqual(['hook', [0.9], 0]);
  });

  it('multiplies the tier base of an options hook and restores it', () => {
    let opt: number | null = null;
    const post = { setOptions: (o: { renderScale: number | null }) => { opt = o.renderScale; }, getOptions: () => ({ renderScale: opt }), getStats: () => ({ width: 750 }) };
    const { a } = mk({ render: { pipeline: { post } } });
    a.set(0.8); a.tick(); a.tick();
    expect(opt).toBeCloseTo(0.6);
    a.set(1);
    expect(opt).toBeNull();
    a.set(0.8);
    opt = 0.9; a.tick(); // the player changed their own render scale
    expect(opt).toBeCloseTo(0.72);
    a.set(1);
    expect(opt).toBe(0.9);
  });

  it('does not take its own scale for the base after a tier change without a drawn frame', () => {
    let opt: number | null = null, width = 1000, tier = 'high';
    const own = () => (tier === 'low' ? 0.75 : 1), draw = () => { width = Math.round(1000 * (opt ?? own())); };
    const post = { setOptions: (o: { renderScale: number | null }) => { opt = o.renderScale; }, getOptions: () => ({ renderScale: opt }), getStats: () => ({ width, tier, tierScale: own() }) };
    const { ctx } = mk({ render: { pipeline: { post } } });
    ctx.quality.tier = 'high';
    const a = new ScaleApplier(ctx, [1000, 500], () => 1, true);
    a.bind(); a.tick(); a.tick(); a.set(0.7); draw();
    expect(width).toBe(700);
    for (const next of ['medium', 'low'] as const) {
      // Same order as the engine: this system hears of the change before the renderer does.
      ctx.quality.tier = next; a.set(1); a.onQuality(); tier = next; a.onResize(1000, 500);
      for (let i = 0; i < 5; i++) a.tick();
      draw(); a.set(0.7); draw();
      expect(width).toBe(Math.round(700 * own()));
    }
  });
});
