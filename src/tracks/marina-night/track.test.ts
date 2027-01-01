import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../sim/fallback/controller';
import { fallbackRace } from '../../sim/fallback/hooks';
import { createRace } from '../../sim/registry';
import { trackOf } from '../../sim/track';
import { driverHook } from '../../sim/track/driver';
import zones from '../../sim/track/zones.hook';
import { buildTrackside } from '../../world/trackside';
import type { DressingMeta } from '../../world/trackside/types';
import { dressMarina, dressingFor, type Dressed } from './setpieces';
import def from './track';

describe('marina-night', () => {
  const t = trackOf(def)!;
  const d = t.data;

  it('compiles a complete one-lap city circuit', () => {
    expect(d.issues).toEqual([]);
    expect(def.inCity).toBe(true);
    expect(def.laps).toBe(1);
    expect(def.name).toBe('Under the Lights');
    expect(def.params?.identityId).toBe('flyer_lights');
    expect(d.paths[0].length).toBeGreaterThan(4200);
    expect(def.env?.timeOfDay).toBeGreaterThanOrEqual(19.5);
    expect(def.env?.timeOfDay).toBeLessThanOrEqual(22);
    expect(d.grid).toHaveLength(12);
    expect(d.itemRows.length).toBeGreaterThanOrEqual(4);
    for (const k of ['pads', 'ramps', 'rails', 'wallRides', 'water'] as const) expect(d[k].length, k).toBeGreaterThan(0);
    expect(def.masks!.length).toBeGreaterThan(0);
  });

  it('runs anticlockwise and faces Marina Bay Sands on the causeway', () => {
    const S = d.paths[0].samples;
    let area = 0;
    S.forEach((a, i) => { const b = S[(i + 1) % S.length]; area += a.pos.x * b.pos.z - b.pos.x * a.pos.z; });
    expect(area).toBeLessThan(0);
    const m = t.sampleAt(0, d.paths[0].anchors['cause-top']);
    const dx = 850 - m.pos.x, dz = -65 - m.pos.z;
    const cos = (dx * -Math.sin(m.heading) + dz * -Math.cos(m.heading)) / Math.hypot(dx, dz);
    expect(cos).toBeGreaterThan(Math.cos((12 * Math.PI) / 180));
  });

  it('passes the lookdev anchors and mixes both turn directions', () => {
    for (const [x, z] of [[690, -743], [150, -740], [140, -148]]) expect(t.locateOn(0, x, 5, z).outside).toBeLessThanOrEqual(0.5);
    const main = d.corners.filter((c) => c.path === 0 && c.driftLevel > 0);
    expect(main.filter((c) => c.dir < 0).length).toBeGreaterThanOrEqual(6);
    expect(main.filter((c) => c.dir > 0).length).toBeGreaterThanOrEqual(6);
    expect(main.find((c) => c.id === 'carousel')!.turnDeg).toBeGreaterThan(160);
    expect(d.paths.slice(1).map((p) => p.branch!.kind).sort()).toEqual(['boost', 'boost', 'skill']);
  });

  it('keeps the main route on the Fullerton Road hero stretch', () => {
    for (const [x, z] of [[115, -460], [84, -320], [50, -230]]) expect(t.locateOn(0, x, 5, z).outside).toBeLessThanOrEqual(0);
  });

  it('adds its set pieces to the kit', () => {
    let d: Dressed | undefined;
    const kit = buildTrackside(t, { theme: 'night-circuit', quality: 'low', groundHeight: () => 4, dressing: dressingFor(t.data.meta?.dressing as DressingMeta), dress: (c) => { d = dressMarina(c); } });
    expect(d!.triangles).toBeGreaterThan(200);
    expect(kit.stats.placed['marina:stage']).toBe(1);
    expect(kit.stats.placed['marina:trussMetres']).toBeGreaterThan(3000);
    expect(kit.stats.placed['lightTowers'] ?? 0).toBe(0);
    expect(kit.stats.placed['marina:fenceMetres']).toBeGreaterThan(3000);
    expect(kit.stats.placed['marina:launchTowers']).toBe(2);
    expect(kit.stats.placed['marina:railCues']).toBe(t.data.rails.length);
    kit.dispose();
  });

  it('leaves the truss and its light to an authored stretch', () => {
    const run = (yieldLight?: [number, number][]) => {
      let fixtures = 0;
      const kit = buildTrackside(t, { theme: 'night-circuit', quality: 'low', groundHeight: () => 4, dressing: dressingFor(d.meta?.dressing as DressingMeta), dress: (c) => { dressMarina(c, { yieldLight }); fixtures = c.fixtures.length + c.lights.length; } });
      const m = kit.stats.placed['marina:trussMetres']!;
      kit.dispose();
      return { m, fixtures };
    };
    const all = run(), part = run([[1294, 1580]]);
    expect(all.m - part.m).toBeGreaterThan(200);
    expect(part.fixtures).toBeLessThan(all.fixtures);
  });

  it('drives a clean lap', () => {
    const sim = createRace({
      track: def, controller: createFallbackController(),
      config: { kartCount: 2, laps: 1, items: false, skipCountdown: true },
      hooks: [fallbackRace, zones, driverHook((k) => ({ bias: k.id ? 3 : -3, take: () => k.id === 1 }))],
    });
    let bad = 0;
    sim.on((e) => { if (e.type === 'respawn' || e.type === 'stuck' || e.type === 'fall') bad++; });
    for (let i = 0; i < 260 && sim.karts.some((k) => !k.progress.finished); i++) sim.stepSeconds(1);
    expect(sim.karts.every((k) => k.progress.finished)).toBe(true);
    expect(bad).toBe(0);
  });
});
