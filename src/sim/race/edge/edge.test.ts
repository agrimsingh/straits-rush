import { describe, expect, it } from 'vitest';
import { createController, createRace, discoverHooks } from '../../registry';
import { RaceSim, type RaceConfig, type StepHooks } from '../../sim';
import { createFallbackTrack } from '../../fallback/track';
import { corePose } from '../../track/adapter';
import { defineTrack, trackOf, type TrackSpec } from '../../track';
import zones from '../../track/zones.hook';
import type { CollisionProvider, TrackDef } from '../../trackTypes';
import { world } from '../../world';
import hook from './edge.hook';
import { inRing, ringArea } from './outline';
import { courseShape, roamShape, type EdgeSite } from './shape';
import { EDGE } from './tuning';
import type { EdgeService, EdgeWarning } from './types';

const B = { minX: -400, minZ: -400, maxX: 400, maxZ: 400 };
const floor: CollisionProvider = { id: 'floor', base: true, groundAt: (p, up) => (p.y + up >= 0 ? { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', offroad: 0, route: 'main' } : null) };
const edge = (s: RaceSim) => s.services.edge as EdgeService;

function roam(x: number, z: number, heading = 0, config: RaceConfig = {}, y = 0, more: StepHooks[] = []) {
  const def: TrackDef = { id: 'field', name: 'Field', layout: 'open', laps: 1, killY: -300, main: { id: 'main', points: [{ x: 0, y: 0, z: 300, width: 20 }, { x: 0, y: 0, z: -300, width: 20 }] }, spawn: [{ pos: { x, y, z }, heading }], params: { terrain: true, floor: false, bounds: { ...B } } };
  const sim = new RaceSim(createFallbackTrack(def, [floor]), createController(), [...more, hook], { kartCount: 1, mode: 'freeroam', skipCountdown: true, ...config });
  return { sim, k: sim.karts[0], e: () => edge(sim) };
}

function run(sim: RaceSim, sec: number, each?: () => void) {
  let closest = Infinity; const seen: EdgeWarning[] = [];
  for (let i = 0; i < Math.round(sec * 120); i++) {
    each?.(); sim.step();
    const p = sim.karts[0].pos;
    closest = Math.min(closest, edge(sim).distance(p.x, p.y, p.z));
    const w = edge(sim).warning(0); if (w) seen.push(w);
  }
  return { closest, seen };
}

const site: EdgeSite = { ground: () => 4, water: (x) => x > 200, waterY: () => 0, roads: () => [{ id: 1, pts: [0, 4, -300, 0, 4, -500], width: 12, kind: 'primary' }, { id: 2, pts: [-300, 4, 100, 300, 4, 100], width: 10, kind: 'primary' }] };

describe('edge shape', () => {
  it('rings the bounds and marks crossings and water', () => {
    const s = roamShape(B, site);
    expect(s.mode).toBe('roam');
    expect(ringArea(s.rings[0])).toBeGreaterThan(0);
    const c = s.spans.filter((q) => q.crossing);
    expect(c).toHaveLength(1);
    expect(c[0].width).toBe(12);
    expect(c[0].inward[0]).toEqual({ x: 0, z: 1 });
    expect(s.spans.some((q) => q.kind === 'water')).toBe(true);
    expect(s.spans.every((q) => !q.dressed && q.inward.length === q.points.length)).toBe(true);
  });

  it('gives each stacked crossing its own span at deck height', () => {
    const road = (id: number, x: number, y: number, grade: string, width = 10) => ({ id, pts: [x, y, -300, x, y, -500], width, grade, kind: 'primary' });
    // Twin carriageways under a deck, a second deck above and a lone flyover.
    const roads = [road(1, -106, 4, 'ground'), road(2, -102, 12, 'elevated', 8), road(3, -95, 4, 'ground'), road(4, -100, 20, 'elevated'), road(6, 100, 11, 'elevated')];
    const s = roamShape(B, { ...site, roads: () => roads, deck: (_x, _z, y) => y + 0.2 });
    const north = s.spans.filter((q) => q.id.startsWith('north'));
    const over = (x: number) => north.filter((q) => q.points[0].x <= x && q.points[q.points.length - 1].x >= x);
    const heights = (x: number) => over(x).map((q) => Math.round(q.points[0].y * 10) / 10).sort((a, b) => a - b);
    expect(heights(-100)).toEqual([4.2, 12.2, 20.2]);
    expect(over(-100).every((q) => q.crossing)).toBe(true);
    expect(over(-100).find((q) => q.points[0].y < 5 && q.points[0].y > 0)!.width).toBe(21);
    expect(over(100).map((q) => [q.kind, Math.round(q.points[0].y * 10) / 10]).sort()).toEqual([['ground', 4], ['road', 11.2]]);
  });

  it('follows bounds that change', () => {
    const { sim, e } = roam(0, 0);
    const v = e().shape.version;
    sim.track.def.params!.bounds = { ...B, maxX: 600 };
    expect(e().shape.version).toBe(v + 1);
    expect(e().distance(500, 0, 0)).toBe(100);
    expect(e().keepInside!(900, 0)).toEqual({ x: 600 - EDGE.inset, z: 0 });
  });

  it('reads world.bounds for the open city', () => {
    const def: TrackDef = { id: 'c', name: 'c', layout: 'open', laps: 1, inCity: true, main: { id: 'main', points: [{ x: 0, y: 0, z: 0, width: 20 }, { x: 0, y: 0, z: -300, width: 20 }] } };
    const sim = new RaceSim(createFallbackTrack(def, [floor]), createController(), [hook], { kartCount: 1, mode: 'freeroam' });
    expect(edge(sim).shape.bounds).toEqual(world.bounds);
  });
});

describe('driving in free roam', () => {
  it('warns, then turns a kart back before the wall', () => {
    const { sim, k, e } = roam(0, -250, 0.1);
    expect(e().warning(0)).toBeNull();
    sim.setInput(0, { throttle: 1 });
    const r = run(sim, 10);
    expect(r.seen[0].turning).toBe(false);
    expect(r.seen[0].context).toBe('drive');
    expect(r.seen.some((w) => w.turning)).toBe(true);
    expect(r.closest).toBeGreaterThan(2);
    expect(Math.cos(k.heading)).toBeLessThan(0);
  });

  it('holds a corner and lets the driver leave freely', () => {
    const { sim, k, e } = roam(300, -300, -Math.PI / 4);
    sim.setInput(0, { throttle: 1 });
    expect(run(sim, 8).closest).toBeGreaterThan(1.5);
    sim.teleport(0, { pos: { x: 0, y: 0, z: -390 }, heading: Math.PI });
    const r = run(sim, 4);
    expect(r.seen.some((w) => w.turning)).toBe(false);
    expect(Math.abs(k.heading)).toBeCloseTo(Math.PI, 1);
    expect(e().warning(0)).toBeNull();
  });

  it('turns back gently and hands control back once heading inward', () => {
    const { sim, k } = roam(0, -200, 0);
    sim.stepSeconds(0.5); k.speed = 30; sim.setInput(0, { throttle: 1 });
    let yaw = 0, dec = 0, h = k.heading, v = k.speed;
    for (let i = 1; i < 1200; i++) {
      sim.step();
      if (i % 30) continue;
      if (k.ext.edge?.side) { yaw = Math.max(yaw, Math.abs(Math.atan2(Math.sin(k.heading - h), Math.cos(k.heading - h))) * 4); dec = Math.max(dec, (v - k.speed) * 4); }
      h = k.heading; v = k.speed;
      if (k.ext.edge?.side && Math.cos(k.heading) < -0.5) break;
    }
    expect(k.ext.edge?.side).toBeTruthy();
    expect(yaw).toBeLessThan(3.5);
    expect(dec).toBeLessThan(22);
    sim.setInput(0, { steer: 0.6 });
    sim.step();
    expect(k.ext.edge).toBeUndefined();
  });

  it('holds very fast and oblique approaches', () => {
    for (const [v, a] of [[70, 0], [35, 1.1], [3, 0.2]]) {
      const { sim, k } = roam(0, v < 5 ? -380 : -150, a);
      sim.stepSeconds(0.5); k.speed = v; sim.setInput(0, { throttle: 1 });
      expect(run(sim, 10).closest).toBeGreaterThan(1.5);
    }
  });

  it('stays quiet when parked or driving parallel, and says so when stopping in reverse', () => {
    const parked = roam(0, -370, 0);
    expect(run(parked.sim, 1).seen).toHaveLength(0);
    const along = roam(-100, -370, Math.PI / 2);
    along.sim.setInput(0, { throttle: 1 });
    expect(run(along.sim, 2).seen).toHaveLength(0);
    const rev = roam(0, -390, Math.PI);
    rev.sim.setInput(0, { brake: 1 });
    const r = run(rev.sim, 4);
    expect(r.closest).toBeGreaterThan(1.5);
    expect(r.seen.some((w) => w.message === EDGE.text.roam.halt)).toBe(true);
  });

  it('holds back the early warning on the way to a waypoint', () => {
    const { sim, k } = roam(0, -200, 0);
    sim.services.freeroam = { waypoint: { x: 0, z: -400 + EDGE.inset } };
    sim.stepSeconds(0.5); k.speed = 28; sim.setInput(0, { throttle: 1 });
    let warned = false;
    for (let i = 0; i < 600 && k.pos.z > -400 + EDGE.inset + 15; i++) { sim.step(); warned ||= !!edge(sim).warning(0); }
    expect(warned).toBe(false);
    delete sim.services.freeroam.waypoint;
    expect(run(sim, 0.2).seen.length).toBeGreaterThan(0);
  });

  it('guides airborne karts', () => {
    const { sim, k } = roam(0, -340, 0, {}, 120);
    sim.teleport(0, { pos: { x: 0, y: 120, z: -340 }, heading: 0 });
    k.speed = 30;
    const r = run(sim, 2.5);
    expect(r.seen.some((w) => w.context === 'air' && w.turning)).toBe(true);
    expect(r.closest).toBeGreaterThan(1.5);
  });

  it('leaves AI, autoplay and carried karts alone', () => {
    for (const cfg of [{ racers: [{ kind: 'ai' as const }] }, { options: { autoplay: true } }]) {
      const { sim, k } = roam(0, -390, 0, cfg);
      sim.setInput(0, { throttle: 1 });
      expect(run(sim, 1).seen).toHaveLength(0);
      expect(k.ext.edge).toBeUndefined();
    }
    const { sim } = roam(0, -390, 0, {}, 0, [{ id: 'carry', preStep: (s) => { s.karts[0].mods.gravity = 0; } }]);
    expect(run(sim, 0.5).seen).toHaveLength(0);
  });

  it('replays identically from a snapshot', () => {
    const { sim, k } = roam(0, -340, 0.2);
    sim.setInput(0, { throttle: 1 });
    for (let i = 0; i < 1200 && !k.ext.edge?.w; i++) sim.step();
    expect(k.ext.edge).toBeDefined();
    const snap = sim.snapshot();
    run(sim, 2);
    const a = JSON.stringify(sim.snapshot().karts);
    sim.restore(snap);
    run(sim, 2);
    expect(JSON.stringify(sim.snapshot().karts)).toBe(a);
  });
});

const spec = (more: Partial<TrackSpec> = {}): TrackSpec => ({ id: 'edge-t', name: 't', closed: false, inCity: false, start: 60, boostPads: [], main: [[0, 4, 0], [0, 4, -800]], defaults: { width: 20, shoulder: 0 }, ...more } as TrackSpec);
function course(s: TrackSpec, hooks: StepHooks[] = [zones, hook]) {
  const sim = createRace({ track: defineTrack(s), hooks, useWorld: false, config: { kartCount: 1, items: false, skipCountdown: true, racers: [{ kind: 'player' }] } });
  const t = trackOf(sim.track)!;
  const put = (at: number, off: number, turn = 0, speed = 22) => { const p = corePose(t.poseAt(0, at, off)); p.heading += turn; sim.teleport(0, p); sim.karts[0].speed = speed; sim.setInput(0, { throttle: 1 }); };
  return { sim, t, k: sim.karts[0], put };
}

describe('racing', () => {
  it('marks dressed walls and side streets', () => {
    const t = trackOf(defineTrack(spec({ main: [[0, 4, 300], [0, 4, -300]] })))!;
    const s = courseShape(t, true, site);
    expect(s.spans.some((q) => q.dressed)).toBe(true);
    expect(s.spans.filter((q) => q.crossing)).toHaveLength(2);
    expect(inRing(s.rings[0], 0, 0)).toBe(true);
    expect(inRing(s.rings[0], 30, 0)).toBe(false);
  });

  it('ignores a flyover above a course crossing', () => {
    const t = trackOf(defineTrack(spec({ main: [[0, 4, 300], [0, 4, -300]] })))!;
    const s = courseShape(t, true, { ...site, roads: () => [{ id: 1, pts: [-300, 14, 100, 300, 14, 100], width: 10 }, { id: 2, pts: [-300, 4, 100, 300, 4, 100], width: 10 }] });
    const c = s.spans.filter((q) => q.crossing);
    expect(c).toHaveLength(2);
    for (const q of c) expect(q.points[0].y).toBeCloseTo(4, 0);
  });

  it('does not touch a kart racing along ordinary barriers', () => {
    const trace = (hooks: StepHooks[]) => { const c = course(spec(), hooks); c.put(100, 8.5, 0.05); c.sim.stepSeconds(3); return JSON.stringify([c.k.pos, c.k.heading, c.k.speed, !!c.k.ext.edge]); };
    expect(trace([zones, hook])).toBe(trace([zones]));
  });

  it('turns back from invisible containment', () => {
    const c = course(spec({ defaults: { width: 20, shoulder: 0, style: 'nobarrier' } }));
    expect(edge(c.sim).shape.spans.some((q) => !q.dressed)).toBe(true);
    c.put(100, 4, 0.6);
    const r = run(c.sim, 2);
    expect(r.seen.some((w) => w.turning)).toBe(true);
    expect(Math.abs(c.k.heading)).toBeLessThan(0.4);
    expect(c.sim.inputs[0].steer).toBe(0);
  });

  it('leaves interiors alone', () => {
    const c = course(spec({ defaults: { width: 20, shoulder: 0, style: 'nobarrier', kind: 'interior' } }));
    c.put(100, 4, 0.6);
    expect(run(c.sim, 1).seen).toHaveLength(0);
  });

  it('guides a kart leaving the course and recovers one that is lost', () => {
    const s = spec({ inCity: true, defaults: { width: 20, shoulder: 0, edge: 'verge' } });
    const c = course(s);
    c.put(200, 15.5, 0.5);
    expect(run(c.sim, 1).seen.length).toBeGreaterThan(0);
    c.put(300, 60, 0, 0);
    c.sim.stepSeconds(0.2);
    expect(c.k.mode === 'respawn' || Math.abs(c.k.pos.x) < 12).toBe(true);
  });

  it('warns in glide corridors without fighting the glide boundary', () => {
    const s = spec({ main: [[0, 34, 0], [0, 34, -250], [0, 4, -700], [0, 4, -1000]], glides: [{ from: 250, to: 680, halfWidth: 20 }] } as Partial<TrackSpec>);
    const fly = (hooks: StepHooks[]) => {
      const c = course(s, hooks), g = c.t.data.glides[0], at = g.s0 + 100;
      const p = corePose(c.t.poseAt(0, at, 19)); p.pos.y = g.flightY + g.flightSlope * 100; p.heading += 0.3;
      c.sim.teleport(0, p); c.k.speed = 28; c.k.mode = 'glide';
      const hs = c.sim.services.handling?.state?.(0); if (hs) { hs.mode = 'glide'; hs.airTime = 1; }
      c.k.airTime = 1;
      let w: EdgeWarning | null = null;
      for (let i = 0; i < 60; i++) { c.sim.step(); w ??= edge(c.sim)?.warning(0) ?? null; }
      return { w, pos: JSON.stringify(c.k.pos) };
    };
    const a = fly([zones, hook]);
    // Only the handling controller glides by itself.
    if (course(s).sim.services.handling) expect(a.w?.context).toBe('air');
    expect(a.pos).toBe(fly([zones]).pos);
  });

  it('turns back airborne karts that no glide is guiding', () => {
    const jump = (s: TrackSpec, at: number, off: number, y: number) => {
      const fly = (h: StepHooks[]) => {
        const c = course(s, h), p = corePose(c.t.poseAt(0, at, off));
        p.pos.y = y; p.heading += 0.35;
        c.sim.teleport(0, p); c.k.speed = 25;
        let acted = false, far = 0;
        for (let i = 0; i < 200; i++) {
          c.sim.step();
          if (c.k.ext.edge?.air && c.k.ext.edge.w > 0) acted = true;
          far = Math.max(far, Math.abs(c.k.pos.x));
        }
        return { acted, far };
      };
      const a = fly([zones, hook]), b = fly([zones]);
      expect(a.acted).toBe(true);
      expect(a.far).toBeLessThan(b.far - 1);
    };
    jump(spec({ inCity: true, defaults: { width: 20, shoulder: 0, edge: 'verge' } }), 300, 8, 40);
    jump(spec({ gaps: [{ from: 200, to: 500 }] } as Partial<TrackSpec>), 300, 6, 40);
  });

  it('keeps AI-only races identical', () => {
    const go = (on: boolean) => {
      const sim = createRace({ track: 'greybox', hooks: discoverHooks('greybox').filter((q) => on || q.id !== 'edge'), config: { seed: 3, kartCount: 4, racers: [0, 1, 2, 3].map(() => ({ kind: 'ai' as const })), skipCountdown: true } });
      if (on) expect(edge(sim).shape.spans.length).toBeGreaterThan(0);
      sim.stepSeconds(6);
      return JSON.stringify(sim.snapshot());
    };
    expect(go(true)).toBe(go(false));
  });
});
