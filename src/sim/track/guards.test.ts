import { describe, expect, it } from 'vitest';
import { createRace } from '../registry';
import { corePose, createRuntime, defineTrack, trackOf } from './adapter';
import type { TrackSpec } from './def';
import { boostTrigger, driverHook } from './driver';
import { makeSurfaceHit, type Track } from './track';
import zones from './zones.hook';

const loop = (extra: Partial<TrackSpec>): Track => trackOf(defineTrack({
  id: 'g', name: 'g', inCity: false, boostPads: [], defaults: { width: 20, kind: 'deck' },
  main: [[0, 0], [0, -200], [-150, -350], [0, -500], [0, -900], [400, -900], [400, 100], [0, 100]], ...extra,
}))!;
const defOf = (t: Track) => defineTrack(t.spec);
const cfg = { kartCount: 1, items: false, skipCountdown: true };

describe('validator boost timing', () => {
  const cut = (from: number, to: number, boostAt?: number) => loop({ branches: [{ id: 'cut', kind: 'boost', from: 150, to: 680, points: [[0, -250], [0, -450]], defaults: { width: 10 }, ranges: [{ from, to, surface: 'grass' }], ai: { needsBoost: 1, boostAt } }] });

  it('centres the boost over the slow ground', () => {
    const t = cut(100, 200), p = t.data.paths[1];
    const slow = p.samples.filter((m) => m.surface === 'grass');
    const mid = (slow[0].s + slow[slow.length - 1].s) / 2;
    expect(boostTrigger(t, p, 28)).toBeCloseTo(mid - (28 * 1.2 * 1.5) / 2, 3);
  });

  it('never fires before an authored trigger', () => {
    const t = cut(100, 200, 350), p = t.data.paths[1];
    expect(boostTrigger(t, p, 28)).toBeCloseTo(200, 3);
  });

  it('fires on the branch', () => {
    const t = cut(100, 160);
    const sim = createRace({ track: defOf(t), config: cfg, hooks: [zones, driverHook(() => ({ take: () => true }))] });
    sim.teleport(0, corePose(t.poseAt(0, 60)));
    const k = sim.karts[0]; k.speed = 25;
    let at = -1;
    sim.on((e) => { if (e.type === 'boost' && e.source === 'item' && at < 0) at = k.route === 'cut' ? t.toPath(1, k.s) : 0; });
    sim.stepSeconds(8);
    expect(at).toBeGreaterThan(90);
    expect(at).toBeLessThan(115);
  });
});

describe('raised branch mouths', () => {
  const t = loop({ branches: [{ id: 'up', kind: 'split', from: 150, to: 680, points: [{ x: -4, z: -190, lift: 1.2 }, { x: 0, z: -260, lift: 3 }, { x: 0, z: -450, lift: 0 }], defaults: { width: 10 }, smooth: { verticalSmooth: 5 } }] });
  const p = t.data.paths[1];
  // A point on the branch, clear of the parent, where the deck stands above the step-up.
  const spot = (() => {
    const h = makeSurfaceHit();
    for (const m of p.samples) for (const f of [0.9, -0.9]) {
      const q = t.pointAt(1, m.s, f * m.halfWidth), base = t.pointAt(0, m.mainS).y;
      if (q.y - base > 0.9 && q.y - base < 1.6 && !t.ground(q.x, base, q.z, 0.8, h)) return { q, base, s: m.s };
    }
    return null;
  })();

  it('carries a kart from below the ledge onto the deck', () => {
    expect(spot).not.toBeNull();
    const { q, base } = spot!;
    const g = createRuntime(defOf(t)).groundAt({ x: q.x, y: base, z: q.z }, 0.8);
    expect(g?.y).toBeCloseTo(q.y, 1);
  });

  it('leaves tall drops and plain queries alone', () => {
    const { q, base } = spot!;
    expect(createRuntime(defOf(t)).groundAt({ x: q.x, y: base - 4, z: q.z }, 0.8)).toBeNull();
    expect(t.ground(q.x, base, q.z, 0.8, makeSurfaceHit())).toBeNull();
  });
});

describe('hazard pockets', () => {
  const make = (offset: number) => loop({ hazards: [{ id: 'tyres', at: 750, offset, radius: 1.6 }] });

  it('reports only slots narrower than a kart', () => {
    expect(make(5).pockets).toEqual([]);
    for (const sg of [1, -1]) {
      const [k] = make(sg * 7).pockets;
      expect(k.side).toBe(sg);
      expect(k.gap).toBeCloseTo(1.4, 1);
    }
  });
});
