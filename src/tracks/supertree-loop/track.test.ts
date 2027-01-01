import { describe, expect, it } from 'vitest';
import { createRace } from '../../sim/registry';
import { createRuntime, trackOf } from '../../sim/track';
import { corePose } from '../../sim/track/adapter';
import { driverHook } from '../../sim/track/driver';
import zones from '../../sim/track/zones.hook';
import { landmarkIndex } from '../../world/landmarks/_kit/api';
import skyway from './skyway.hook';
import def from './track';

describe('supertree-loop', () => {
  const t = trackOf(def)!;
  const d = t.data;
  const grove = landmarkIndex.get('supertrees')!;
  const rail = d.rails.find((r) => r.name === 'skyway-grind')!;
  const branch = d.paths[rail.path];

  it('compiles a three-lap circuit without issues', () => {
    expect(d.issues).toEqual([]);
    expect(def.laps).toBe(3);
    expect(def.params?.order).toBe(2);
    expect(d.length).toBeGreaterThan(1400);
    expect(d.length).toBeLessThan(1700);
    expect(d.corners.filter((c) => c.path === 0 && c.dir > 0).length).toBeGreaterThanOrEqual(4);
  });

  it('keeps checkpoints at least 40 m past each branch merge', () => {
    for (const p of d.paths.slice(1)) for (const c of d.checkpoints) {
      expect(((c.s - p.branch!.mainMergeS) % d.length + d.length) % d.length, `${p.id} merge`).toBeGreaterThanOrEqual(40);
    }
  });

  it('grinds along the published skyway handrail', () => {
    const pub = grove.paths.find((p) => p.id === 'skyway-grind')!.points;
    let on = 0;
    for (const [x, y, z] of pub) {
      const l = t.locateOn(rail.path, x, y, z);
      if (Math.abs(l.offset) > 1 || t.sampleAt(rail.path, l.s).kind !== 'rail') continue;
      on++;
      expect(Math.abs(l.y - y)).toBeLessThan(0.6);
    }
    expect(on).toBeGreaterThanOrEqual(9);
  });

  it('keeps drivable ground clear of the trunks', () => {
    for (const c of grove.colliders) {
      if (c.shape !== 'cylinder' || c.tag !== 'trunk') continue;
      for (const p of d.paths) for (const m of p.samples) {
        if (!m.solid || m.pos.y > c.y1) continue;
        expect(Math.hypot(m.pos.x - c.x, m.pos.z - c.z) - c.r - m.halfWidth, `${p.id} at ${Math.round(m.s)}`).toBeGreaterThan(1);
      }
    }
  });

  it('holds karts driven at the barriers around each split', () => {
    const sim = createRace({
      track: createRuntime(def), config: { kartCount: 1, items: false, skipCountdown: true }, hooks: [zones, skyway],
    });
    const k = sim.karts[0];
    let falls = 0;
    sim.on((e) => { if (e.type === 'fall' || e.type === 'respawn') falls++; });
    sim.setInput(0, { throttle: 1 });
    for (const p of d.paths.slice(1)) {
      const split = p.branch!.mainSplitS;
      for (let ds = -25; ds <= 5; ds += 10) for (const turn of [-0.6, 0.6]) {
        const pose = corePose(t.poseAt(0, split + ds, 4));
        sim.teleport(0, { ...pose, heading: pose.heading + turn });
        k.speed = 15;
        sim.stepSeconds(2);
      }
    }
    expect(falls).toBe(0);
  });

  it('grinds the skyway and lands before its exit pad', () => {
    const sim = createRace({
      track: def, config: { kartCount: 1, items: false, skipCountdown: true, speedClass: 'expert' },
      hooks: [zones, skyway, driverHook(() => ({ take: (id) => id === branch.id }))],
    });
    sim.teleport(0, corePose(t.poseAt(rail.path, 120)));
    sim.karts[0].speed = 27;
    const seen: string[] = [];
    let exitPad = false;
    sim.on((e) => {
      if (['railStart', 'respawn', 'fall', 'stuck'].includes(e.type)) seen.push(e.type);
      const k = sim.karts[0];
      if (e.type === 'boost' && e.source === 'pad' && k.route === branch.id && t.toPath(rail.path, k.s) > rail.s1) exitPad = true;
    });
    sim.stepSeconds(12);
    expect(seen).toEqual(['railStart']);
    expect(exitPad).toBe(true);
    expect(sim.karts[0].route).toBe('main');
  });
});
