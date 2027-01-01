import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import type { Services } from '../../core/world-types';
import { DynResController, dynResForTier } from './controller';
import { loadLearned, saveLearned, LEARNED_TTL_MS, type KeyValueStore } from './settings';
import { ShedApplier, shedKnobs } from './shed';

const V = 1000 / 60;
interface P { gpu: number; fixed?: number; cpu?: number; timer?: boolean; report?: number; gain?: number }

function run(c: DynResController, p: P, seconds: number) {
  const r = new Rng(3);
  let t = 0, debt = 0, last = V;
  const at: { t: number; scale: number; shed: number }[] = [];
  while (t < seconds) {
    const k = (1 - (p.gain ?? 0.15)) ** c.shed, nz = 1 + (r.next() - 0.5) * 0.06;
    const gpu = ((p.fixed ?? 0) + p.gpu * c.scale ** 2) * k * nz, cpu = (p.cpu ?? 4) * k * nz, cost = Math.max(gpu, cpu);
    debt += Math.max(cost, V);
    const ms = Math.max(1, Math.round(debt / V)) * V; debt = cost <= V ? 0 : debt - ms;
    t += ms / 1000; last = cost;
    if (c.push({ frameMs: ms, cpuMs: cpu, submitMs: cpu / 2, gpuMs: p.timer === false ? null : gpu * (p.report ?? 1) })) at.push({ t, scale: c.scale, shed: c.shed });
  }
  return { at, cost: last };
}
const mk = () => new DynResController(dynResForTier('medium'));

describe('second stage', () => {
  for (const timer of [true, false]) {
    it(`sheds once resolution is exhausted and restores later (timer ${timer})`, () => {
      const c = mk();
      const { at, cost } = run(c, { gpu: 10, fixed: 16, timer }, 60);
      const first = at.find((e) => e.shed > 0)!;
      expect(first.scale).toBe(0.7);
      expect(c.shed).toBeGreaterThan(0);
      expect(cost).toBeLessThan(18.5);
      expect(at.filter((e) => e.t > 40).length).toBeLessThanOrEqual(1);
      run(c, { gpu: 5, timer }, 120);
      expect([c.shed, c.scale]).toEqual([0, 1]);
    });
    it(`sheds without blurring when CPU bound (timer ${timer})`, () => {
      const c = mk();
      run(c, { gpu: 5, cpu: 21, timer }, 40);
      expect(c.shed).toBeGreaterThan(0);
      expect(c.scale).toBe(1);
    });
    it(`undoes shedding that saves nothing (timer ${timer})`, () => {
      const c = mk();
      run(c, { gpu: 10, fixed: 20, timer, gain: 0 }, 40);
      expect(c.shed).toBe(0);
      expect(c.dropped).toBe(true);
    });
  }
  it('does not keep retrying resolution when render submission dominates without a timer', () => {
    const c = mk(), r = new Rng(3); c.beginRace();
    let t = 0;
    while (t < 120) {
      const cpu = 28 * (1 + (r.next() - 0.5) * 0.2);
      t += cpu / 1000;
      c.push({ frameMs: cpu, cpuMs: cpu, submitMs: cpu * 0.7, gpuMs: null });
    }
    // One futile descent per back-off period (30 s, then 60 s) plus the shed levels.
    expect(c.changes).toBeLessThan(16);
    expect(c.shed).toBe(2);
    expect(c.dropped).toBe(true);
  });
  it('leaves a 30 fps cap alone', () => {
    const c = mk();
    for (let i = 0; i < 1800; i++) c.push({ frameMs: 2 * V, cpuMs: 3, gpuMs: 6 });
    expect([c.scale, c.shed]).toEqual([1, 0]);
    const d = mk();
    for (let i = 0; i < 1800; i++) d.push({ frameMs: 2 * V, cpuMs: 3 });
    expect([d.scale, d.shed, d.dropped]).toEqual([1, 0, false]);
  });
});

describe('controller tuning', () => {
  it('asks for a tier drop near 45 fps and near 25', () => {
    const c = new DynResController();
    run(c, { gpu: 0, fixed: 22 }, 60);
    expect(c.dropped).toBe(true);
    const d = new DynResController();
    run(d, { gpu: 0, fixed: 40 }, 60);
    expect(d.dropped).toBe(true);
  });
  it('stops trusting a GPU timer that under-reports', () => {
    const c = new DynResController();
    run(c, { gpu: 24, report: 0.4 }, 15);
    expect(c.usingGpu).toBe(false);
    expect(c.scale).toBeLessThan(1);
  });
  it('descends quickly without a timer', () => {
    const c = new DynResController({ graceS: 0 });
    run(c, { gpu: 30, timer: false }, 4);
    expect(c.scale).toBeLessThanOrEqual(0.75);
  });
  it('starts from a remembered level', () => {
    const c = mk();
    c.seed(0.83, 1);
    expect([c.scale, c.shed]).toEqual([0.85, 1]);
    c.seed(0.1, 9);
    expect([c.scale, c.shed]).toEqual([0.7, 2]);
    c.reset();
    expect([c.scale, c.shed]).toEqual([1, 0]);
  });
  it('persists the learned level per tier', () => {
    const m = new Map<string, string>();
    const s: KeyValueStore = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
    saveLearned(s, 'medium', { scale: 0.8, shed: 1 }, 1000);
    expect(loadLearned(s, 'medium', 2000)).toEqual({ scale: 0.8, shed: 1 });
    expect(loadLearned(s, 'high', 2000)).toBeNull();
    expect(loadLearned(s, 'medium', 1000 + LEARNED_TTL_MS)).toBeNull();
  });
});

describe('ShedApplier', () => {
  it('drives existing knobs and restores them', () => {
    const iv = [1, 2, 4, 8], cr = [0, 0.4, 1.6, 4];
    const sun = { name: 'sun', shadow: { intervals: iv, cullRadius: cr } }, water = { name: 'water', reflectionsEnabled: true, reflectionInterval: 0 };
    let veg = 1;
    let ao = true, crowd = 1;
    const post = { setOptions: (o: { ao: boolean }) => { ao = o.ao; }, getOptions: () => ({ ao }) };
    const map = new Map<string, unknown>([['render', { pipeline: { systems: [sun, water], post } }], ['vegetation', { setBudgetScale: (k: number) => { veg = k; } }], ['crowds', { setAmbientScale: (s: number) => { crowd = s; } }]]);
    const sim = { density: 1 };
    const a = new ShedApplier({ services: { get: (k: string) => map.get(k) } as Services }, { __trafficService: { road: { sim } } });
    const seen: number[] = [];
    a.onChange((k) => seen.push(k.level));
    a.set(1);
    expect(sun.shadow.intervals).toEqual([1, 4, 8, 16]);
    expect([water.reflectionsEnabled, ao, crowd, sim.density]).toEqual([true, true, 0.6, 0.7]);
    expect([water.reflectionInterval, veg]).toEqual([4, 0.6]);
    a.set(2);
    expect([water.reflectionsEnabled, ao]).toEqual([false, false]);
    expect(sim.density).toBe(0.5);
    a.set(0);
    expect(sun.shadow.intervals).toBe(iv);
    expect(iv).toEqual([1, 2, 4, 8]);
    expect([water.reflectionsEnabled, ao, crowd, sim.density]).toEqual([true, true, 1, 1]);
    expect([water.reflectionInterval, veg]).toEqual([0, 1]);
    expect(seen).toEqual([1, 2, 0]);
  });
  it('tolerates missing systems', () => {
    const a = new ShedApplier({ services: { get: () => undefined } as unknown as Services }, {});
    a.set(5);
    expect(a.knobs).toBe(shedKnobs(2));
  });
});
