import { loadWorld } from '../src/sim/world';
import { Exclusions } from '../src/core/masks';
// Engine contract smoke tests. Keep assertions loose: other teams own the implementations behind these.
import { describe, expect, it } from 'vitest';
import { createArena, createRace } from '../src/sim/registry';
import { greybox } from '../src/sim/fallback/greybox';
import { createFallbackController } from '../src/sim/fallback/controller';
import { createFallbackTrack } from '../src/sim/fallback/track';
import { fallbackAi, fallbackItems, fallbackRace } from '../src/sim/fallback/hooks';
import { parseParams } from '../src/core/params';

const fb = () => createRace({ track: createFallbackTrack(greybox), controller: createFallbackController(), hooks: [fallbackAi, fallbackItems, fallbackRace], config: { recordEvents: true, skipCountdown: true } });

describe('sim contract', () => {
  it('runs 12 karts deterministically', () => {
    const a = fb(), b = fb();
    a.stepSeconds(5); b.stepSeconds(5);
    expect(a.karts.length).toBe(12);
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.karts[5].progress.distance).toBeGreaterThan(40);
  });
  it('boots the registered content', () => {
    const s = createRace({ config: { skipCountdown: true } });
    s.stepSeconds(1);
    for (const k of s.karts) expect(Number.isFinite(k.pos.x + k.pos.y + k.pos.z)).toBe(true);
  });
});
describe('params', () => {
  it('parses cameras', () => {
    expect(parseParams('?cam=1,2,3,4,5,6').cam?.target.z).toBe(6);
    const c = parseParams('?cam=1.283,103.853,90').cam!;
    expect(c.target.x).toBeCloseTo(100);
  });
});
describe('more', () => {
  it('steer left is positive', () => {
    const s = createArena({ controller: createFallbackController() });
    s.forced.set(0, { throttle: 1, steer: 1 });
    s.stepSeconds(2);
    expect(s.karts[0].heading).toBeGreaterThan(0);
    const t = createFallbackTrack(greybox), a = t.sampleAt(100), p = t.pointAt(100, 5);
    expect(t.project(p).lateral).toBeCloseTo(5, 0);
    // left of forward is up x forward
    expect((p.x - a.center.x) * a.tangent.z - (p.z - a.center.z) * a.tangent.x).toBeGreaterThan(0);
  });
  it('masks', async () => {
    const e = new Exclusions();
    e.addMask('x', { corridor: { path: [[0, 0], [100, 0]], halfWidth: 5 }, appliesTo: ['props'], replaces: ['g1'] });
    expect(e.has(50, 3, 'props')).toBe(true); expect(e.has(50, 3, 'roads')).toBe(false); expect(e.isReplaced('g1')).toBe(true);
    await loadWorld();
  });
});
describe('open world', () => {
  it('drops the floor when base ground exists', () => {
    const def = { ...greybox, layout: 'open' as const, inCity: true, shortcuts: [] };
    const t = createFallbackTrack(def, [{ id: 'x', base: true, groundAt: (p, up) => (p.x < 100 && 2 <= p.y + up ? { y: 2, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', offroad: 0, route: 'main' } : null) }]);
    expect(t.groundAt({ x: 0, y: 0, z: 0 }, 1000)?.y).toBe(2);
    expect(t.groundAt({ x: 500, y: 0, z: 0 }, 1000)).toBeNull();
  });
});
