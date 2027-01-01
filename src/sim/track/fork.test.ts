import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../fallback/controller';
import { createRace } from '../registry';
import type { KartController } from '../sim';
import { corePose } from './adapter';
import { checkSpec } from './check';
import type { GlideForkDef, TrackSpec } from './def';
import { driverHook } from './driver';
import { compileTrack, defineTrack, glideRouteAt, glideRouteOf, trackOf } from './index';
import zones from './zones.hook';

const fork: GlideForkDef = { from: 60, to: 360, routes: [
  { id: 'a', line: [{ along: 150, offset: 14, dy: -2 }, { along: 270, offset: 14, dy: -2 }], rings: [{ at: 400 }, { at: 500 }] },
  { id: 'b', line: [{ along: 150, offset: -14, dy: 4 }, { along: 270, offset: -14, dy: 4 }], rings: [{ at: 400 }, { at: 500 }] },
] };
const spec = (f: GlideForkDef = fork): TrackSpec => ({ id: 'fk', name: 'fk', closed: false, inCity: false, start: 60, boostPads: [],
  main: [[0, 60, 0], [0, 60, -250], [0, 4, -700], [0, 4, -1000]], glides: [{ id: 'g', from: 250, to: 680, halfWidth: 30, below: 16, fork: f }] });

function run(o: { route?: string; steer?: (s: number) => number; f?: GlideForkDef; controller?: KartController }) {
  const def = defineTrack(spec(o.f)), t = trackOf(def)!, g = t.data.glides[0];
  const sim = createRace({ track: def, controller: o.controller, hooks: o.route ? [driverHook(() => ({})), zones] : [zones],
    config: { kartCount: 1, items: false, skipCountdown: true, racers: [{ kind: o.route ? 'ai' : 'player' }], options: o.route ? { glideRoute: o.route } : {} } });
  const picks: string[] = [], rings: string[] = [];
  sim.on((e) => { if (e.type === 'track:glideRoute') picks.push(e.route); if (e.type === 'track:ring') rings.push(e.ring); });
  sim.step(2);
  const k = sim.karts[0];
  sim.teleport(0, corePose(t.poseAt(0, g.s0 - 30))); k.speed = 25;
  let mid = { off: 0, dy: 0, route: '' }, time = 0;
  for (; k.s < g.s1 + 40 && time < 40; time += 0.05) {
    if (o.steer) sim.setInput(0, { throttle: 1, steer: o.steer(k.s - g.s0) });
    sim.stepSeconds(0.05);
    if (!mid.route && k.s > g.s0 + 250) mid = { off: k.lateral, dy: k.pos.y - (g.flightY + g.flightSlope * (k.s - g.s0)), route: glideRouteOf(t, k)?.route ?? '?' };
  }
  return { picks, rings, mid, time, s: k.s - g.s1 };
}

describe('glide fork', () => {
  it('compiles routes with their own rings', () => {
    const d = compileTrack(spec()).data, g = d.glides[0], f = g.fork!;
    expect(d.issues.filter((i) => /glide-fork|unknown/.test(i.code))).toEqual([]);
    expect(f.routes.map((r) => r.share)).toEqual([0.5, 0.5]);
    expect(glideRouteAt(f, f.routes[0], g.s0 + 200).offset).toBeCloseTo(14);
    expect(glideRouteAt(f, f.routes[0], f.s0).offset).toBeCloseTo(0);
    const r = g.rings.find((q) => q.route === 'b')!;
    expect(r.offset).toBeCloseTo(-14);
    expect(r.pos.y - (g.flightY + g.flightSlope * (r.s - g.s0))).toBeCloseTo(4);
  });

  it('warns about routes that do not fit', () => {
    const d = compileTrack(spec({ routes: [{ id: 'a', line: [{ along: 200, offset: 60 }] }, { id: 'b', line: [{ along: 200, offset: -10 }] }] })).data;
    expect(d.issues.some((i) => i.code === 'glide-fork')).toBe(true);
  });

  for (const [name, ctl] of [['default', undefined], ['fallback', createFallbackController]] as const) {
    it(`flies AI along each route (${name} controller)`, () => {
      const a = run({ route: 'a', controller: ctl?.() }), b = run({ route: 'b', controller: ctl?.() });
      expect([a.picks, b.picks]).toEqual([['a'], ['b']]);
      expect(a.rings).toEqual(['g-a-ring1', 'g-a-ring2']);
      expect(b.rings).toEqual(['g-b-ring1', 'g-b-ring2']);
      expect(a.mid.off).toBeGreaterThan(10);
      expect(b.mid.dy - a.mid.dy).toBeGreaterThan(3);
      expect(Math.min(a.s, b.s)).toBeGreaterThan(30);
    });
  }

  it('holds a committed kart on its side of a divided fork', () => {
    const steer = (s: number) => (s < 170 ? 0.5 : -1);
    const held = run({ steer }), open = run({ steer, f: { ...fork, divided: false } });
    expect(held.picks).toEqual(['a']);
    expect(held.mid.off).toBeGreaterThan(-3);
    expect(open.mid.off).toBeLessThan(held.mid.off - 3);
  });

  it('applies a route speed', () => {
    const fast = { ...fork, routes: [{ ...fork.routes[0], speed: 1.2 }, fork.routes[1]] };
    expect(run({ route: 'a', f: fast }).time).toBeLessThan(run({ route: 'a' }).time - 0.5);
  });
});

describe('validation', () => {
  const straight: TrackSpec = { id: 'v', name: 'v', closed: false, main: [[0, 0], [0, -500]] };
  it('warns about absurd funnels', () => {
    const codes = (funnel: number) => checkSpec({ ...straight, branches: [{ id: 'b', kind: 'skill', from: 100, to: 300, funnel }] }).map((i) => i.code);
    expect(codes(3)).toEqual([]);
    expect(codes(30)).toEqual(['funnel-range']);
    expect(codes(-1)).toEqual(['funnel-range']);
  });
  it('reports collider intrusions once per stretch', () => {
    const colliderAt = (x: number, _y: number, z: number, r: number) => (x + r > 4 && z < -200 && z > -260 ? { id: 'tower', part: 'podium' } : null);
    const hits = (s: TrackSpec) => compileTrack(s, { colliderAt }).data.issues.filter((i) => i.code === 'collider-intrusion');
    const h = hits(straight);
    expect(h).toHaveLength(1);
    expect(h[0].message).toContain('tower (podium)');
    expect(hits({ ...straight, clearance: { overrides: [{ action: 'keep', ids: ['tower'] }] } })).toEqual([]);
  });
});
