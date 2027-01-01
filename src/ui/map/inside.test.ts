import { describe, expect, it } from 'vitest';
import { PLAY_AREA } from '../../core/geo';
import { inBounds } from '../../sim/race/edge/contain';
import { EDGE } from '../../sim/race/edge/tuning';
import { arriveInside, insideEdge, lineInside, playArea } from './edge';
import { MapModel } from './model';

const B = { minX: -800, minZ: -800, maxX: 800, maxZ: 800 };
const IN = { x: 100, z: 100 }, OUT = { x: 100, z: -1200 };

function setup(live = true) {
  const track = (id: string, p: { x: number; z: number }) => ({ id, artId: id, name: id, inCity: true, layout: 'sprint', outline: [{ ...p, y: 0 }, { x: p.x + 1000, y: 0, z: p.z }], start: { ...p, y: 0, heading: 0 }, def: { id, main: { points: [] }, params: { entry: p } } });
  const kinds = ['errand', 'collectible', 'track', 'landmark', 'custom'];
  const feed = { waypoint: null as any, markers: new Map(kinds.flatMap((kind) => [['in', IN], ['out', OUT]].map(([n, p]: any) => [`${kind}-${n}`, { id: `${kind}-${n}`, kind, name: `${kind} ${n}`, ...p, arrive: n === 'in' ? OUT : undefined }] as const))) };
  const rival = (id: string, p: object) => ({ def: { id, patrol: [p, p], duel: { id, name: id, objective: { type: 'reach' } } }, ent: { pos: p, heading: 0 } });
  const cruisers = [rival('r-in', IN), rival('r-out', OUT)];
  const freeroam = { revision: 0, entryFor: () => undefined, markers: () => [], rivals: cruisers.map((c) => c.def), cruisers };
  const svc: Record<string, any> = { explore: { destinations: () => [{ id: 'd-in', name: 'In', kind: 'venue', pos: { ...IN, y: 0 } }, { id: 'd-out', name: 'Out', kind: 'venue', pos: { ...OUT, y: 0 } }] } };
  const trips: any[] = [];
  const tracks = [track('t-in', IN), track('t-out', OUT)];
  const ui: any = {
    on: () => {}, svc: (n: string) => svc[n], feed, catalog: { tracks, track: (id: string) => tracks.find((t) => t.id === id) },
    ctx: { params: { raw: new URLSearchParams() }, world: { bounds: B, groundHeight: () => 0 }, game: { tracks: [] } },
    race: live ? { sim: { services: { freeroam, edge: { shape: { mode: 'roam', bounds: B, rings: [[0, 0]], spans: [] } } }, entities: [] } } : null,
    service: { setWaypoint: (w: any) => { feed.waypoint = w; } },
    flow: { roaming: true, travel: async (t: any) => { trips.push(t); } },
  };
  return { ui, feed, trips, svc, M: new MapModel(ui) };
}

describe('keeping the map inside the edge', () => {
  for (const live of [true, false]) it(`lists only places inside (${live ? 'in session' : 'from the menu'})`, async () => {
    const { M, trips } = setup(live);
    const all = M.markers(), ids = all.map((m) => m.id);
    for (const id of ['errand-in', 'collectible-in', 'track-in', 'dest:d-in', 'track:t-in']) expect(ids).toContain(id);
    expect(ids.filter((id) => id.endsWith('-out'))).toEqual([]);
    expect(all.some((m) => m.layer === 'mrt')).toBe(true);
    expect(all.some((m) => m.layer === 'landmarks')).toBe(true);
    if (live) expect(ids).toContain('rival:r-in');
    for (const m of all) {
      expect(inBounds(B, m)).toBe(true);
      expect(inBounds(B, M.arrivalFor(m))).toBe(true);
    }
    for (const c of M.courseList()) for (let i = 0; i < c.line.length; i += 2) expect(inBounds(B, { x: c.line[i], z: c.line[i + 1] })).toBe(true);
    await M.travel(M.marker('errand-in')!);
    expect(inBounds(B, trips[0])).toBe(true);
  });

  it('keeps places beyond the edge that can be entered, anchored inside', () => {
    const { M, svc } = setup();
    svc.explore.destinations = () => [{ id: 'dam', name: 'Dam', kind: 'venue', pos: { x: 700, y: 0, z: 20 } }, { id: 'far', name: 'Far', kind: 'venue', pos: { x: 950, y: 0, z: 0 } }];
    const base = M.net.stations[0];
    const st = (id: string, o: object) => ({ ...base, id, name: id, x: 0, z: -1000, exits: [], interior: false, liveId: id, ...o });
    M.net.stations.push(st('door', { exits: [{ id: 'A', x: 50, z: -750 }] }), st('hall', { interior: true, exits: [{ id: 'A', x: 60, z: -900 }] }), st('shut', { exits: [{ id: 'A', x: 0, z: -950 }] }));
    M.city.landmarks.push({ id: 'dam', name: 'Dam', x: 900, z: 0, tier: 2, kind: 'landmark' }, { id: 'far', name: 'Far', x: 900, z: 0, tier: 2, kind: 'landmark' });
    M.refresh();
    expect(M.marker('mrt:door')).toMatchObject({ x: 50, z: -750, travel: true });
    expect(M.marker('mrt:hall')).toMatchObject({ x: 60, z: -800 + EDGE.inset, travel: true });
    expect(inBounds(B, M.arrivalFor(M.marker('mrt:hall')!))).toBe(true);
    expect(M.marker('mrt:shut')).toBeUndefined();
    expect(M.marker('landmark:dam')).toMatchObject({ x: 700, z: 20, dest: 'dam' });
    expect(M.marker('landmark:far')).toBeUndefined();
  });

  it('keeps waypoints and their routes inside', () => {
    const { M, feed, ui } = setup();
    M.toggleWaypoint({ ...OUT, name: 'far' });
    expect(feed.waypoint).toEqual({ x: 100, z: -800 + EDGE.inset, label: 'far' });
    // A waypoint restored without passing through the setter.
    const A = PLAY_AREA;
    ui.race.sim.services.edge.shape.bounds = A;
    feed.waypoint = { x: 300, z: -5000 };
    expect(inBounds(A, M.waypoint!)).toBe(true);
    const line = M.guidance({ x: -250, z: 0 })!;
    expect(line.length).toBeGreaterThan(4);
    for (let i = 0; i < line.length; i += 2) expect(inBounds(A, { x: line[i], z: line[i + 1] })).toBe(true);
  });

  it('uses the world bounds outside a session and during races', () => {
    const ctx = { world: { bounds: PLAY_AREA } }, race = { sim: { services: { edge: { shape: { mode: 'race', bounds: B } } } } };
    expect(playArea({ ctx })).toBe(PLAY_AREA);
    expect(playArea({ ctx, race })).toBe(PLAY_AREA);
    expect(insideEdge({ ctx }, { x: 0, z: -5000 }).z).toBe(PLAY_AREA.minZ + EDGE.inset);
    const near = { x: 0, z: PLAY_AREA.minZ + 15 };
    expect(arriveInside(PLAY_AREA, near)).toBe(near);
    expect(Array.from(lineInside(B, [0, 0, 2000, -2000]))).toEqual([0, 0, 800, -800]);
  });
});
