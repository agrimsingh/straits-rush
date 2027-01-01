import { describe, expect, it } from 'vitest';
import { createRace, discoverHooks } from '../../sim/registry';
import { trackOf } from '../../sim/track';
import { corePose } from '../../sim/track/adapter';
import { ownedGround, ownedS } from './owned';
import { routeAt, skyPlan } from './sky-routes';
import def from './track';

describe('skyline-glide', () => {
  const t = trackOf(def)!;
  const d = t.data, A = d.paths[0].anchors;

  it('compiles a point-to-point course with a launch, a glide and three cuts', () => {
    expect(d.issues).toEqual([]);
    expect(d.closed).toBe(false);
    expect(d.sectors).toHaveLength(2);
    expect(d.grid).toHaveLength(12);
    expect(d.transfers).toHaveLength(1);
    expect(d.glides).toHaveLength(1);
    expect(d.paths.slice(1).map((p) => p.branch!.kind).sort()).toEqual(['boost', 'skill', 'skill']);
  });

  it('keeps new dressing out of the lookdev-owned meadows stretch', () => {
    const owned = ownedGround(t), at = (s: number, o = 0) => { const p = t.pointAt(0, s, o); return owned(p.x, p.z); };
    expect(at(1100)).toBe(true);
    expect(at(1200, 50)).toBe(true);
    expect(at(930)).toBe(false);
    expect(at(1360, 20)).toBe(false);
    type Mark = { at: string; plus: number };
    for (const r of d.meta!.foamRuns as { from: Mark; to: Mark }[]) for (const m of [r.from, r.to]) expect(ownedS(A[m.at] + m.plus)).toBe(false);
  });

  it('sits on the rooftop deck', () => {
    for (const m of d.paths[0].samples) if (m.s > A['deck-land'] + 20 && m.s < A.leap) expect(m.pos.y).toBeCloseTo(195, 0);
  });

  it('keeps both sky routes inside the corridor and on their rings', () => {
    const plan = skyPlan(d)!, g = plan.glide;
    expect(plan.routes).toHaveLength(2);
    for (const r of plan.routes) {
      const rings = g.rings.filter((q) => q.id.startsWith(`${r.id}-`));
      expect(rings.length).toBeGreaterThan(0);
      for (const q of rings) {
        expect(Math.abs(q.offset) + q.radius).toBeLessThan(g.halfWidth);
        expect(Math.abs(routeAt(r, (q.s - g.s0) / plan.length).off - q.offset)).toBeLessThan(2);
      }
    }
  });

  it('flies AI racers along their chosen route and lands them', () => {
    const sim = createRace({
      track: def, hooks: discoverHooks(def.id),
      config: { kartCount: 2, items: false, skipCountdown: true, racers: [{ kind: 'ai' }, { kind: 'ai' }] },
    });
    sim.step(2);
    const g = d.glides[0], picks: Record<number, string> = {};
    let bad = 0;
    sim.on((e) => {
      if (e.type === 'skyline:route') picks[e.kart] = e.route;
      if (e.type === 'respawn' || e.type === 'stuck' || e.type === 'fall') bad++;
    });
    sim.karts.forEach((k, i) => {
      (sim.data.skylineSky as { want: number }[])[i].want = i;
      sim.teleport(k.id, corePose(t.poseAt(0, g.s0 - 30 - i * 12, 0)));
      k.speed = 25;
    });
    for (let i = 0; i < 40 && sim.karts.some((k) => k.s < g.s1 + 60); i++) sim.stepSeconds(1);
    expect(picks).toEqual({ 0: 'low', 1: 'high' });
    expect(sim.karts.every((k) => k.s > g.s1)).toBe(true);
    expect(bad).toBe(0);
  }, 30000);
});
