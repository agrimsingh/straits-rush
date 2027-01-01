import { describe, expect, it } from 'vitest';
import { parseParams } from '../../core/params';
import { QUALITY_PRESETS, type QualitySettings, type QualityTier } from '../../core/quality';
import type { Services, View } from '../../core/world-types';
import { tierBudget } from '../budgets';
import { ScaleApplier } from './applyScale';
import { cappedScale, classifyDevice, initialScale, pixelFactor, TIER_THRESHOLDS } from './classify';
import { DynResController, dynResForTier } from './controller';
import { selectStartupQuality } from './select';
import { CACHE_VERSION, DROP_TTL_MS, loadCache, loadPrefs, lowered, raised, saveCache, savePrefs, type CachedAuto, type KeyValueStore } from './settings';

const mem = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };
const mac = (n: string) => `ANGLE (Apple, ANGLE Metal Renderer: Apple ${n}, Unspecified Version)`;
const nv = (n: string) => `ANGLE (NVIDIA, NVIDIA GeForce ${n} (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)`;

describe('tier selection on real screens', () => {
  const cases: [string, string, number, number, number, QualityTier][] = [
    ['M2 13"', mac('M2'), 1470, 956, 2, 'medium'],
    ['M3 Pro 14"', mac('M3 Pro'), 1512, 982, 2, 'medium'],
    ['M4 Pro 14"', mac('M4 Pro'), 1512, 982, 2, 'high'],
    ['M4 Max 16"', mac('M4 Max'), 1728, 1117, 2, 'ultra'],
    ['RTX 4050 laptop', nv('RTX 4050 Laptop GPU'), 1920, 1080, 1, 'medium'],
    ['RTX 4060 laptop', nv('RTX 4060 Laptop GPU'), 1920, 1080, 1, 'high'],
    ['RTX 3060 1440p', nv('RTX 3060'), 2560, 1440, 1, 'high'],
    ['RTX 3060 4K', nv('RTX 3060'), 3840, 2160, 1, 'high'],
    ['RTX 4070 1440p', nv('RTX 4070'), 2560, 1440, 1, 'ultra'],
    ['RTX 4070 4K', nv('RTX 4070'), 3840, 2160, 1, 'ultra'],
    ['RTX 3080 4K', nv('RTX 3080'), 3840, 2160, 1, 'ultra'],
  ];
  it.each(cases)('%s', (_n, renderer, width, height, dpr, tier) => {
    expect(classifyDevice({ renderer, width, height, dpr, cores: 8, memoryGB: 8 }).tier).toBe(tier);
    expect(pixelFactor({ width, height, dpr }, tier)).toBe(1);
  });
  it('admits high and ultra only where the measured race cost fits', () => {
    // Median race on medium, GPU ms at score 1 and 1080p.
    const measured = 25;
    for (const t of ['high', 'ultra'] as const) {
      const ms = (measured * tierBudget(t).work) / TIER_THRESHOLDS[t];
      expect(ms).toBeLessThan(16.7);
      expect(ms).toBeGreaterThan(11);
      // A machine at the threshold starts below full scale; one well above it does not.
      expect(initialScale(TIER_THRESHOLDS[t], t)).toBeLessThan(1);
      expect(initialScale(TIER_THRESHOLDS[t] * 1.3, t)).toBe(1);
    }
  });
  it('lets a masked Apple GPU reach high and ultra through the probe', () => {
    const d = { renderer: 'Apple GPU', vendor: 'Apple Inc.', width: 1728, height: 1117, dpr: 2, cores: 4 };
    expect(classifyDevice({ ...d, probeScore: 1.1 }).tier).toBe('medium');
    expect(classifyDevice({ ...d, probeScore: 3 }).tier).toBe('high');
    expect(classifyDevice({ ...d, probeScore: 6 }).tier).toBe('ultra');
    expect(classifyDevice({ ...d, mobile: true, probeScore: 6 }).tier).toBe('medium');
  });
});

describe('pixel cap', () => {
  it('limits internal pixels to maxMPix', () => {
    expect(cappedScale(1920, 1080, 'medium')).toBe(1);
    const s = cappedScale(3456, 2234, 'ultra');
    expect((3456 * 2234 * s * s) / 1e6).toBeCloseTo(tierBudget('ultra').maxMPix, 3);
  });
  it('sits under the dynamic scale and follows resizes', () => {
    let opt: number | null = null;
    const post = { setOptions: (o: { renderScale: number | null }) => { opt = o.renderScale; }, getOptions: () => ({ renderScale: opt }), getStats: () => ({ width: 3840 }) };
    const map = new Map<string, unknown>([['pipeline', { render() {}, resize() {} }], ['render', { pipeline: { post } }]]);
    const ctx = { services: { get: (k: string) => map.get(k) } as Services, views: [{}] as View[], quality: { ...QUALITY_PRESETS.high } as QualitySettings };
    const a = new ScaleApplier(ctx, [3840, 2160], () => 1, true);
    a.bind(); a.tick(); a.tick();
    const cap = cappedScale(3840, 2160, 'high');
    expect(opt).toBeCloseTo(cap);
    a.set(0.8); expect(opt).toBeCloseTo(cap * 0.8);
    a.set(1); expect(opt).toBeCloseTo(cap);
    a.onResize(1280, 720); expect(opt).toBeNull();
    a.onResize(3840, 2160); expect(opt).toBeCloseTo(cap);
    a.release(); expect(opt).toBeNull();
  });
});

describe('learned corrections', () => {
  const base: CachedAuto = { v: CACHE_VERSION, key: 'k', at: 0, tier: 'high', detected: 'high', score: 2.2, cap: 'ultra' };
  it('raises one tier within the device cap and keeps it', () => {
    const s = mem(), up = raised(base, 10)!;
    expect(up.tier).toBe('ultra');
    saveCache(s, up);
    expect(loadCache(s, 'k', 20)?.tier).toBe('ultra');
    expect(raised(up, 20)).toBeNull();
    expect(raised({ ...base, cap: 'high' }, 10)).toBeNull();
  });
  it('expires a step-down after a few days and blocks promotion meanwhile', () => {
    const s = mem(), down = lowered(base, 'medium', 10);
    expect(raised(down, 20)).toBeNull();
    saveCache(s, down);
    expect(loadCache(s, 'k', 20)?.tier).toBe('medium');
    expect(loadCache(s, 'k', 10 + DROP_TTL_MS)?.tier).toBe('high');
  });
  it('advises a raise only with measured headroom', () => {
    const feed = (gpu: number | null) => { const c = new DynResController(dynResForTier('medium')); for (let i = 0; i < 60 * 70; i++) c.push({ frameMs: 1000 / 60, cpuMs: 5, gpuMs: gpu }); return c.consumeRaise(); };
    expect(feed(6)).toBe(true);
    expect(feed(12)).toBe(false);
    expect(feed(null)).toBe(false);
  });
});

describe('cinematic', () => {
  it('is never overridden by automatic selection', () => {
    for (const q of ['cinematic=1', 'quality=cinematic']) expect(selectStartupQuality(parseParams(q), 'ultra', { store: mem(), webdriver: false })).toMatchObject({ tier: 'ultra', mode: 'manual', cinematic: true });
  });
  it('persists only by choice and stays out of capture', () => {
    const s = mem(), env = { store: s, webdriver: false };
    expect(selectStartupQuality(parseParams('autoq=0'), 'medium', env).cinematic).toBeUndefined();
    savePrefs(s, { cinematic: true });
    expect(loadPrefs(s).cinematic).toBe(true);
    expect(selectStartupQuality(parseParams(''), 'medium', env).cinematic).toBe(true);
    expect(selectStartupQuality(parseParams('quality=high'), 'high', env).cinematic).toBeUndefined();
    expect(selectStartupQuality(parseParams('capture=1'), 'medium', env).cinematic).toBeUndefined();
  });
  it('targets 30 fps', () => {
    const c = new DynResController(dynResForTier('cinematic', 30));
    expect(c.cfg.targetMs).toBeCloseTo(33.33, 1);
    for (let i = 0; i < 1800; i++) c.push({ frameMs: 1000 / 30, cpuMs: 8 });
    expect(c.changes).toBe(0);
    for (let i = 0; i < 300; i++) c.push({ frameMs: i % 2 ? 50 : 33.3, cpuMs: 8, gpuMs: 45 * c.scale ** 2 });
    expect(c.scale).toBeLessThan(1);
  });
});
