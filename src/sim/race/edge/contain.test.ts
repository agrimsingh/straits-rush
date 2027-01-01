import { describe, expect, it } from 'vitest';
import { PLAY_AREA } from '../../../core/geo';
import { createFallbackController } from '../../fallback/controller';
import { createFallbackTrack } from '../../fallback/track';
import { createRace, createTrackRuntime, fallbackRoam } from '../../registry';
import type { TrackDef } from '../../trackTypes';
import { world } from '../../world';
import { CITY_CONTENT } from '../modes/roam/content';
import type { FreeRoam } from '../modes/roam/runtime';
import type { ErrandDef, RoamContent } from '../modes/roam/types';
import { memoryStore } from '../modes/storage';
import { allInside, clampInside, inBounds, waypointInside } from './contain';
import { liveBounds } from './shape';
import { EDGE } from './tuning';

const B = { minX: -500, minZ: -500, maxX: 500, maxZ: 500 };
const arena: TrackDef = { id: 'keep_arena', name: 'Arena', layout: 'open', laps: 1, stub: true, killY: -100, main: { id: 'main', points: [{ x: 0, y: 0, z: 400, width: 800 }, { x: 0, y: 0, z: -400, width: 800 }] }, spawn: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0 }], params: { terrain: true, bounds: B } };
const at = (x: number, z = 0) => ({ x, y: 0, z });
const errand = (id: string, o: Partial<ErrandDef> = {}): ErrandDef => ({ id, name: id, district: 'd', start: at(0, -100), time: 30, objective: { type: 'reach', goal: at(0, -300) }, ...o });

function roam(content: RoamContent, options: Record<string, unknown> = {}) {
  const sim = createRace({ track: createFallbackTrack(arena), controller: createFallbackController(), config: { mode: 'freeroam', skipCountdown: true, options: { roam: content, roamStore: memoryStore(), ...options } } });
  return sim.services.freeroam as FreeRoam;
}

describe('keeping free roam inside the edge', () => {
  it('drops activities that reach outside', () => {
    const r = roam({
      errands: [errand('ok'), errand('start', { start: at(700) }), errand('goal', { objective: { type: 'reach', goal: at(700) } }),
        errand('route', { route: [at(0), at(0, -700)] }), errand('gates', { objective: { type: 'gates', gates: [at(0, -200), at(-700)] } }),
        errand('claim', { objective: { type: 'claim', zones: [at(100)], hold: 2, driver: { from: at(50), speed: 10, legs: { 's>0': [at(800)] } } } })],
      collectibles: [{ id: 'c1', name: 'c', district: 'd', ...at(100) }, { id: 'c2', name: 'c', district: 'd', ...at(900) }],
      rivals: [{ id: 'r1', name: 'r', district: 'd', patrol: [at(0), at(100)], duel: errand('d1'), rematch: errand('d1b', { start: at(900) }) }, { id: 'r2', name: 'r', district: 'd', patrol: [at(0), at(900)], duel: errand('d2') }],
      entries: [{ trackId: 'e1', name: 'e', ...at(200), exit: at(900) }, { trackId: 'e2', name: 'e', ...at(900) }],
    }, { errand: 'goal' });
    expect(r.errands.map((e) => e.id)).toEqual(['ok']);
    expect(r.collectibles.map((c) => c.id)).toEqual(['c1']);
    expect(r.rivals.map((v) => v.id)).toEqual(['r1']);
    expect(r.entries.map((e) => e.trackId)).toEqual(['e1']);
    expect(r.errand('d1b')).toBeUndefined();
    expect(r.active).toBeNull();
    expect(inBounds(B, r.exitOf(r.entries[0]))).toBe(true);
    for (const m of r.markers()) expect(inBounds(B, m)).toBe(true);
  });

  it('moves waypoints from options and calls inside', () => {
    const r = roam({}, { waypoint: { x: 3000, z: -3000, y: 50, label: 'far' } });
    expect(r.waypoint).toEqual({ x: 500 - EDGE.inset, z: -500 + EDGE.inset, label: 'far' });
    r.setWaypoint({ x: -9000, z: 10 });
    expect(r.waypoint).toEqual({ x: -500 + EDGE.inset, z: 10 });
    r.setWaypoint({ x: 100, z: 100 });
    expect(r.waypoint).toEqual({ x: 100, z: 100 });
    expect(r.setWaypoint({ x: NaN, z: 0 })).toBe(false);
  });

  it('snaps moved waypoints to a street clear of the edge', () => {
    const road = (z: number, o = {}) => ({ pts: [-450, 3, z, 0, 3, z, 150, 3, z], width: 8, grade: 'ground', kind: 'primary', ...o });
    const roads = { edgesIn: () => [road(-450), road(-390, { grade: 'elevated' }), road(-380, { kind: 'service' }), road(-300)] };
    const w = waypointInside(B, { x: 140, z: -2000, y: 9 }, roads);
    expect(w).toEqual({ x: 150, y: 3, z: -300 });
    expect(waypointInside(B, w, roads)).toBe(w);
    expect(waypointInside(B, { x: 140, z: -2000 }, { edgesIn: () => [] })).toEqual({ x: 140, z: -500 + EDGE.inset });
  });

  it('keeps all shipped city content', () => {
    expect(allInside(PLAY_AREA, CITY_CONTENT, EDGE.activityInset)).toBe(true);
    const p = { x: 1, z: 2 };
    expect(clampInside(B, p)).toBe(p);
  });

  it('gives the default free roam the full live world bounds', () => {
    const def = fallbackRoam(), kept = world.bounds;
    try {
      expect(liveBounds(createTrackRuntime(def, []))).toEqual(world.bounds);
      world.extendBounds({ ...kept, minZ: kept.minZ - 1000 });
      expect(liveBounds(createTrackRuntime(def, []))).toEqual(world.bounds);
    } finally { world.bounds = kept; }
  });
});
