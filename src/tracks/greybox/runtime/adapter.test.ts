import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../../sim/fallback/controller';
import { fallbackAi, fallbackItems, fallbackRace } from '../../../sim/fallback/hooks';
import { flatWorld } from '../../../sim/kart/test-world';
import type { KartWorld, SurfaceKind } from '../../../sim/kart/types';
import { tracks } from '../../../sim/registry';
import { RaceSim } from '../../../sim/sim';
import { trackOutline, type TrackRuntime } from '../../../sim/trackTypes';
import { MAX_KARTS } from '../../../sim/types';
import track from '../track';
import type { GreyboxTrack, RoadSample } from '../layout/types';
import { createGreyboxRuntime, type GreyboxRuntime } from './adapter';

const rt = track.createRuntime!(track) as GreyboxRuntime;

/** Straight synthetic course heading north along x = 0, for features the real layout may lack. */
function synthetic(): GreyboxTrack {
  const samples: RoadSample[] = Array.from({ length: 101 }, (_, i) => ({
    s: i * 4, pos: { x: 0, y: 0, z: -i * 4 }, tangent: { x: 0, y: 0, z: -1 }, left: { x: -1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
    halfWidth: 10, surface: 'road', shoulderL: 0, shoulderR: 0, shoulderSurface: 'grass', wallL: false, wallR: false, solid: true,
  }));
  const surface = (z: number): SurfaceKind => (z < -40 && z > -50 ? 'boostPad' : z < -100 && z > -110 ? 'glidePad' : z < -200 && z > -300 ? 'water' : 'road');
  const base = flatWorld();
  const world: KartWorld = {
    ...base,
    ground(x, y, z, m, out) {
      base.ground(x, y, z, m, out);
      out.surface = surface(z);
      out.ramp = z < -150 && z > -160;
      out.launch = out.ramp ? 7 : 0;
      return out;
    },
    walls(x, _y, _z, r, out) {
      if (Math.abs(x + 10) >= r) return 0;
      Object.assign(out[0], { nx: 1, nz: 0, depth: r - (x + 10), rideable: true });
      return 1;
    },
  };
  return {
    world,
    layout: {
      id: 'greybox', name: 'Synthetic', ribbons: [{ id: 'main', closed: false, length: 400, samples }],
      ramps: [{ id: 'r', x: 0, y: 0, z: -150, heading: 0, width: 6, length: 10, height: 0, launch: 7 }],
      pads: [
        { id: 'b', kind: 'boostPad', x: 0, y: 0, z: -45, heading: 0, width: 6, length: 10 },
        { id: 'g', kind: 'glidePad', x: 0, y: 0, z: -105, heading: 0, width: 6, length: 10 },
      ],
      rails: [{ id: 3, closed: false, points: [{ x: 5, y: 1, z: -300 }, { x: 5, y: 1, z: -380 }] }],
      walls: [{ id: 'w', rideable: true, height: 6, points: [{ x: -10, y: 0, z: -220 }, { x: -10, y: 0, z: -280 }] }],
      water: [{ id: 'lake', y: 0, outline: [[-50, -200], [50, -200], [50, -300], [-50, -300]] }],
      coins: [{ id: 0, x: 2, y: 0.8, z: -20 }], features: [],
      spawns: [{ x: 0, y: 0, z: -5, heading: 0 }], bounds: { minX: -50, minZ: -400, maxX: 50, maxZ: 0 }, baseY: -1,
    },
  };
}

describe('greybox TrackDef', () => {
  it('is registered as an isolated stub track', () => {
    expect(tracks.get('greybox')).toBe(track);
    expect(track).toMatchObject({ id: 'greybox', inCity: false, stub: true });
    expect(track.main.points.length).toBeGreaterThan(10);
    expect(track.pickups!.filter((p) => p.kind === 'coin').length).toBe(rt.source.layout.coins.length);
    const rows = new Set(track.pickups!.filter((p) => p.kind === 'itemBox').map((p) => p.row));
    expect(rows.size).toBeGreaterThanOrEqual(2);
    for (const p of track.pickups!.filter((q) => q.kind === 'itemBox')) expect(rt.groundAt(p.pos)).not.toBeNull();
    expect(trackOutline(rt).length).toBe(1 + (track.shortcuts?.length ?? 0));
  });
});

describe('greybox TrackRuntime', () => {
  it('round-trips projection with and without hints', () => {
    for (let s = 3; s < rt.length; s += 37) {
      const p = rt.pointAt(s, 3);
      expect(Math.hypot(p.x - rt.sampleAt(s).center.x, p.z - rt.sampleAt(s).center.z)).toBeGreaterThan(2.5);
      for (const m of [rt.project(p, s - 5, track.main.id), rt.project(p)]) {
        if (m.route !== track.main.id) continue;
        expect(Math.abs(rt.deltaS(s, m.s))).toBeLessThan(1);
        expect(m.lateral).toBeCloseTo(3, 0);
      }
    }
    if (rt.loop) expect(rt.deltaS(rt.length - 5, 5)).toBeCloseTo(10);
    for (const c of track.shortcuts ?? []) {
      const mid = (c.sStart + c.sEnd) / 2;
      const m = rt.project(rt.pointAt(mid, 0, c.id), mid, track.main.id);
      expect(m.route).toBe(c.id);
      expect(Math.abs(rt.deltaS(mid, m.s))).toBeLessThan(0.5);
      expect(rt.groundAt(m.center, 1.5, m)!.route).toBe(c.id);
    }
  });

  it('puts spawns and respawns on the ground and orders checkpoints', () => {
    for (let i = 0; i < 12; i++) expect(rt.groundAt(rt.spawnPose(i).pos)).not.toBeNull();
    for (let s = 0; s < rt.length; s += 25) {
      const p = rt.respawnPose(s).pos;
      expect(Math.abs(rt.groundAt(p)!.y - p.y)).toBeLessThan(0.2);
    }
    expect(rt.checkpoints.length).toBeGreaterThan(4);
    rt.checkpoints.forEach((c, i) => { expect(c.index).toBe(i); if (i) expect(c.s).toBeGreaterThan(rt.checkpoints[i - 1].s); });
  });

  it('launches through exactly one path', () => {
    const legacy: TrackRuntime = track.createRuntime!({ ...track, params: { ...track.params, launchPath: 'rampAt' } });
    let ground = 0, instant = 0;
    const probe = (p: { x: number; y: number; z: number }) => {
      const g = rt.groundAt(p, 3);
      if (!g) return;
      const q = { ...p, y: g.y };
      expect(rt.rampAt!(q)).toBeNull();
      if (g.trickable) { ground++; expect(g.zoneId).toBeDefined(); }
      expect(legacy.groundAt(q)!.trickable).toBeUndefined();
      if (legacy.rampAt!(q)) instant++;
    };
    for (let s = 0; s < rt.length; s += 0.5) probe(rt.pointAt(s));
    for (const r of track.ramps ?? []) probe(r.shape.box!.center);
    if (track.ramps?.length) { expect(ground).toBeGreaterThan(0); expect(instant).toBeGreaterThan(0); }
  });

  it('maps pads, rails, walls and water', () => {
    const t = createGreyboxRuntime(synthetic());
    const at = (z: number, x = 0, y = 0) => ({ x, y, z });
    expect(t.loop).toBe(false);
    expect(t.boostPadAt!(at(-45))!.id).toBe('b');
    expect(t.boostPadAt!(at(-30))).toBeNull();
    expect(t.groundAt(at(-45))).toMatchObject({ surface: 'boost', zoneId: 'b' });
    expect(t.glideZoneAt!(at(-105))!.id).toBe('g');
    expect(t.groundAt(at(-155))).toMatchObject({ trickable: true, launch: 7, zoneId: 'r' });
    expect(t.waterAt!(at(-250))).toMatchObject({ y: 0, zoneId: 'lake' });
    expect(t.waterAt!(at(-100))).toBeNull();
    const rail = t.railNear!(at(-320, 4, 1), 2)!;
    expect(rail.rail.id).toBe('3');
    expect(rail.railS).toBeCloseTo(20);
    expect(t.railNear!(at(-100), 2)).toBeNull();
    expect(t.railSample!('3', 40)!.point.z).toBeCloseTo(-340);
    const w = t.wallAt(at(-250, -9.5), 1)!;
    expect(w).toMatchObject({ rideZone: 'w', depth: 0.5 });
    expect(w.point.x).toBeCloseTo(-10);
    expect(t.wallsAt!(at(-250), 1)).toEqual([]);
    expect(t.wallRideAt!(at(-250, -8))).toMatchObject({ id: 'w', side: 'left' });
    expect(t.deltaS(10, 4)).toBe(-6);
  });
});

it('lets 12 fallback karts make progress', () => {
  const sim = new RaceSim(track.createRuntime!(track), createFallbackController(), [fallbackRace, fallbackAi, fallbackItems], {
    seed: 1, skipCountdown: true, racers: Array.from({ length: MAX_KARTS }, () => ({ kind: 'ai' as const })),
  });
  const start = sim.karts.map((k) => k.progress.distance);
  sim.stepSeconds(20);
  expect(sim.karts.length).toBe(12);
  sim.karts.forEach((k, i) => expect(k.progress.distance - start[i]).toBeGreaterThan(300));
}, 30000);
