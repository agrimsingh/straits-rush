import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../sim/fallback/controller';
import { fallbackRace } from '../../sim/fallback/hooks';
import { createRace } from '../../sim/registry';
import { trackOf } from '../../sim/track';
import { driverHook } from '../../sim/track/driver';
import zones from '../../sim/track/zones.hook';
import def from './track';

describe('chinatown-sprint', () => {
  const t = trackOf(def)!;
  const d = t.data;
  const S = d.paths[0].samples;

  it('compiles a clean two-lap circuit with two shortcuts', () => {
    expect(d.issues).toEqual([]);
    expect(def.laps).toBe(2);
    expect(def.params?.order).toBe(4);
    expect(d.grid).toHaveLength(12);
    expect(d.paths.slice(1).map((p) => p.id)).toEqual(['arcade', 'park-cut']);
    const corners = d.corners.filter((c) => c.path === 0);
    expect(corners.filter((c) => c.dir < 0).length).toBeGreaterThanOrEqual(4);
    for (const q of S) expect(Math.abs(q.curvature)).toBeLessThan(1 / 24);
  });

  it('drives through Lau Pa Sat around the central kiosk', () => {
    const h = d.meta.hall as { x: number; z: number };
    const inside = S.filter((q) => q.kind === 'interior');
    expect(inside.length * d.paths[0].spacing).toBeGreaterThan(60);
    const near = Math.min(...S.map((q) => Math.hypot(q.pos.x - h.x, q.pos.z - h.z) - q.halfWidth));
    expect(near).toBeGreaterThan(4.5);
    expect(near).toBeLessThan(10);
  });

  it('finishes a lap on both routes', () => {
    const sim = createRace({
      track: def, controller: createFallbackController(),
      config: { kartCount: 2, laps: 1, items: false, skipCountdown: true },
      hooks: [fallbackRace, zones, driverHook((k) => ({ bias: 0, take: () => k.id === 1 }))],
    });
    let bad = 0;
    sim.on((e) => { if (e.type === 'respawn' || e.type === 'stuck' || e.type === 'fall') bad++; });
    for (let i = 0; i < 140 && sim.karts.some((k) => !k.progress.finished); i++) sim.stepSeconds(1);
    expect(sim.karts.every((k) => k.progress.finished)).toBe(true);
    expect(bad).toBe(0);
  }, 30000);
});
