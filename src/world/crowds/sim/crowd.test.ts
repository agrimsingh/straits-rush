import { Rng } from '../../../core/rng';
import { barrierLine } from './barrierline';
import { SignShadow } from './crowdplan';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createTrackRuntime, getTrackDef } from '../../../sim/registry';
import type { TrackDef } from '../../../sim/trackTypes';
import type { CrowdSpot } from '../api';
import { BODY, CLIP, CLIPS, FLAG, MAX_ZONES } from '../shared/contract';
import { City } from './city';
import { clearsFor, corridorFor } from './clearance';
import { CrowdSim } from './crowd';
import { Occupancy, onlookers } from './onlookers';
import { DrawnFloor } from './drawnfloor';
import { SceneFloor } from './scenefloor';
import { Edge, GraphBuilder, K_WALK } from './network';
import { activity, jogShare, P } from './profiles';
import { ROAD, WATER } from './raster';
import { emptyTile, geoWalkExcluded, loadCitySource, type CitySource, type TileSrc } from './sources';
import { CityStream } from './stream';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const rect = (a: number, b: number, c: number, d: number): [number, number][] => [[a, b], [c, b], [c, d], [a, d]];
const run = (s: CrowdSim, t: number, dt = 1 / 30) => { for (let i = 0; i < Math.round(t / dt); i++) s.update(dt); };
const edge = (g: GraphBuilder, id: string, pts: number[][], o: object = {}) =>
  g.add({ id, geo: id, pts: pts.flatMap((p) => [p[0], NaN, p[1]]), width: 6, measured: true, kind: K_WALK, footClass: 'pedestrian', deck: false, covered: false, passage: false, street: false, crossing: false, signal: false, name: null, ...o });

async function makeCity(opts: { cross?: boolean; signal?: boolean; seed?: number; events?: string[]; haunt?: boolean } = {}) {
  const g = new GraphBuilder();
  if (opts.cross) {
    edge(g, 'a', [[60, 128], [118, 128]]); edge(g, 'x', [[118, 128], [138, 128]], { crossing: true, signal: !!opts.signal, width: 3 }); edge(g, 'b', [[138, 128], [200, 128]]);
  } else {
    edge(g, 'a', [[20, 128], [236, 128]]); edge(g, 'c', [[20, 150], [236, 150]]);
  }
  const d: TileSrc = emptyTile();
  if (opts.cross) d.roads.push({ pts: [[128, 0], [128, 256]], half: 7, minor: false, deck: false });
  d.water.push({ ring: rect(0, 160, 256, 256) });
  d.buildings.push({ ring: rect(0, 0, 256, 100) });
  const src: CitySource = { graph: g, anchors: [], decks: [], shelters: [], solids: [], origin: 'test', loadTile: async (tx, tz) => (tx === 0 && tz === 0 ? d : emptyTile()) };
  const hs: any[] = opts.haunt ? [{ id: 'h', name: 'h', x: 128, z: 140, radius: 60, flow: 5, profile: 'tourist', peak: 12, view: [0, 0, 0, 0], rows: [], pockets: [{ ring: rect(100, 132, 160, 155), n: 60, roam: 0, look: [128, 300] }] }] : [];
  const city = new City(src, () => 0, hs);
  await new CityStream(city, 10).ensure(128, 128);
  for (const e of city.edges) if (e && !e.cross) e.density = 0.8;
  const sim = new CrowdSim({ seed: opts.seed ?? 4, emit: (t) => opts.events?.push(t) });
  sim.setCity(city); sim.setEnv(12.5, 0, 1); sim.setFocus(128, 0, 128);
  sim.update(0);
  return sim;
}
const sim0 = (o = {}) => { const s = new CrowdSim({ seed: 1, ...o }); s.setFocus(0, 0, 0); s.update(0); return s; };
const spots = (n: number, o: Partial<CrowdSpot> = {}) => Array.from({ length: n }, (_, i) => ({ pos: v((i % 20) * 1.5, 0, Math.floor(i / 20) * 1.5), heading: 0, ...o }));

describe('crowds service', () => {
  it('fills, scales, replaces and releases groups', () => {
    const s = sim0({ tier: 0 });
    const h = s.service.place({ id: 't:a', owner: 't', count: 20, spots: spots(30) });
    expect(h.active).toBe(10);
    h.setCount(10); run(s, 1);
    expect(h.active).toBe(5);
    const h2 = s.service.place({ id: 't:a', owner: 't', count: 100, fixedCount: true, spots: spots(8) });
    expect(h.active).toBe(0); expect(h2.active).toBe(8);
    h.release(); expect(s.n).toBe(8);
    h2.setVisible!(false); expect(s.n).toBe(0);
    h2.setVisible!(true); run(s, 1); expect(h2.active).toBe(8);
    expect(s.service.stats!().groups).toBe(1);
    h2.release(); h2.release(); expect(s.n).toBe(0);
  });
  it('keeps pinned spots and splits mixed groups', () => {
    const s = sim0();
    s.service.place({ id: 'm', owner: 't', count: 20, spots: [...spots(40), { pos: v(-9, 0, 0), heading: 0, pinned: true, pose: 'work' }], paths: [{ points: [v(-30, 0, -10), v(30, 0, -10)] }] });
    expect(s.near(-9, 0, 0, 0.5, 1)[0].pose).toBe('work');
    s.update(0);
    expect(s.census().walking).toBe(8);
  });
  it('answers density and near queries', () => {
    const s = sim0();
    s.service.place({ id: 'q', owner: 't', count: 2, spots: [{ pos: v(0, 0, 0), heading: 1, pose: 'nonsense' }, { pos: v(3, 10, 0), heading: 0, pose: 'sit' }] });
    const k = 100 / (Math.PI * 100);
    expect(s.service.densityAt(0, 0, 10)).toBeCloseTo(2 * k);
    expect(s.service.densityIn!(0, 0, 0, 10)).toBeCloseTo(k);
    const n = s.service.near!(0, 0, 1, 20);
    expect(n.map((p) => [p.pose, p.group])).toEqual([['stand', 'q'], ['sit', 'q']]);
    expect(s.buf.seat[0]).toBeCloseTo(0.45);
  });
  it('only activates groups in range', () => {
    const s = sim0();
    const h = s.service.place({ id: 'far', owner: 't', count: 5, radius: 50, spots: [{ pos: v(500, 0, 0), heading: 0 }] });
    expect(h.active).toBe(0);
    s.setFocus(480, 0, 0); s.update(0);
    expect(h.active).toBe(1);
  });
  it('caps light zones and favours near groups under budget', () => {
    const s = sim0({ tier: 0 });
    for (let i = 0; i < 24; i++) s.service.place({ id: 'z' + i, owner: 't', count: 2, indoor: i === 0, lighting: i ? { indoor: 0.5, irradiance: [i, 1, 1] } : undefined, spots: [{ pos: v(i * 2, 0, 0), heading: 0 }] });
    run(s, 0.1);
    expect(s.buf.zones.length).toBe(MAX_ZONES);
    expect(s.buf.zones[1]).toEqual({ indoor: 1, skyVis: 0, r: 1.3, g: 1.3, b: 1.3 });
    const t = sim0();
    const path = (z: number) => [{ points: [v(-100, 0, z), v(100, 0, z)], width: 10 }];
    const far = t.service.place({ id: 'f', owner: 't', count: 600, radius: 500, paths: path(200) });
    const near = t.service.place({ id: 'n', owner: 't', count: 600, radius: 500, paths: path(5) });
    run(t, 1.5);
    expect(near.active).toBe(600); expect(far.active).toBe(300);
  });
  it('follows moving parents', () => {
    const s = sim0(), car = new THREE.Object3D();
    const h = s.service.place({ id: 'car', owner: 'transit', count: 1, parent: car, spots: [{ pos: v(0, 0, -2), heading: 0, pose: 'hold' }] });
    car.position.set(10, 5, 0); car.rotation.y = Math.PI / 2; s.update(0.03);
    expect(s.buf.x[0]).toBeCloseTo(8); expect(s.buf.y[0]).toBeCloseTo(5); expect(s.buf.heading[0]).toBeCloseTo(Math.PI / 2);
    car.visible = false; s.update(0.03); expect(h.active).toBe(0);
  });
  it('runs every path kind and keeps roamers inside areas', () => {
    const s = sim0();
    const P2 = (x: number) => [v(x, 0, 0), v(x, 5, -10)];
    s.service.place({ id: 'up', owner: 't', count: 4, paths: [{ points: P2(0), kind: 'stairs' }] });
    s.service.place({ id: 'dn', owner: 't', count: 4, paths: [{ points: P2(5).reverse(), kind: 'stairs' }] });
    s.service.place({ id: 'es', owner: 't', count: 4, paths: [{ points: P2(10), kind: 'escalator' }] });
    s.service.place({ id: 'rn', owner: 't', count: 4, paths: [{ points: [v(15, 0, 0), v(15, 0, -40)], kind: 'run', recycle: false }] });
    s.service.place({ id: 'lp', owner: 't', count: 6, paths: [{ points: [v(20, 0, 0), v(40, 0, 0), v(40, 0, 20), v(20, 0, 20)], loop: true, both: true }] });
    s.service.place({ id: 'ar', owner: 't', count: 30, areas: [{ ring: rect(-40, 0, -10, 30), holes: [rect(-30, 10, -20, 20)], y: 2, roam: 1 }] });
    s.update(0);
    const c = s.census().byClip;
    for (const k of ['stairsUp', 'stairsDown', 'ride', 'run']) expect(c[k]).toBe(4);
    expect(c.walk).toBeGreaterThan(20);
    for (let k = 0; k < 10; k++) {
      run(s, 3);
      for (const p of s.near(-25, 2, 15, 25, 100)) if (p.group === 'ar') {
        expect(p.pos.y).toBeCloseTo(2);
        expect(p.pos.x > -30 && p.pos.x < -20 && p.pos.z > 10 && p.pos.z < 20).toBe(false);
      }
    }
    for (const p of s.near(10, 2, -5, 8, 20)) if (p.group === 'es') { expect(p.speed).toBe(0); expect(p.pos.x).toBeLessThan(10); }
    expect(s.census().deepOverlaps).toBe(0);
  });
  it('walks around seated spots and shifts idle poses', () => {
    const s = sim0();
    const bench = Array.from({ length: 5 }, (_, i) => ({ pos: v(i * 0.8 - 1.6, 0, 0.3), heading: 0, pose: 'sit' as const }));
    s.service.place({ id: 'b', owner: 't', count: 5, spots: bench });
    s.service.place({ id: 'w', owner: 't', count: 8, paths: [{ points: [v(-20, 0, 0), v(20, 0, 0)], width: 3, both: true }] });
    s.service.place({ id: 'i', owner: 't', count: 6, spots: spots(6, { pose: 'stand' }).map((q) => ({ ...q, pos: v(q.pos.x, 0, 20) })) });
    for (let k = 0; k < 60; k++) { run(s, 0.5); for (const p of s.near(0, 0, 0, 4, 20)) if (p.group === 'w') for (const b of bench) expect(Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z)).toBeGreaterThan(0.5); }
    expect(new Set(s.near(4, 0, 20, 8, 10).map((p) => p.pose)).size).toBeGreaterThan(1);
  });
  it('steps around an on-foot player', () => {
    const s = sim0();
    s.service.place({ id: 'w', owner: 't', count: 6, paths: [{ points: [v(0, 0, 20), v(0, 0, -20)], width: 3 }] });
    Object.assign(s.walker, { x: 0, y: 0, z: 0 }); s.hasWalker = true;
    run(s, 3);
    let min = Infinity;
    for (let i = 0; i < 400; i++) { s.update(1 / 30); for (let k = 0; k < s.buf.count; k++) min = Math.min(min, Math.hypot(s.buf.x[k], s.buf.z[k])); }
    expect(min).toBeGreaterThan(0.55);
  });
});

describe('street crowds', () => {
  it('populates at once, stays on footpaths and accumulates travel', async () => {
    const s = await makeCity();
    expect(s.n).toBeGreaterThan(80);
    expect(Array.from(s.buf.fade.subarray(0, s.buf.count)).every((f) => f === 1)).toBe(true);
    const i = Array.from({ length: s.n }, (_, k) => s.out[k]).find((k) => s.spd[k] > 1)!;
    const uid = s.uid[i];
    let moved = 0;
    for (let k = 0; k < 60 && s.uid[i] === uid; k++) {
      const x = s.x[i], z = s.z[i], t = s.travel[i], h = s.h[i];
      s.update(1 / 30);
      const d = Math.hypot(s.x[i] - x, s.z[i] - z); moved += d;
      expect(Math.abs(s.travel[i] - t)).toBeCloseTo(d, 6);
      expect(Math.abs(Math.atan2(Math.sin(s.h[i] - h), Math.cos(s.h[i] - h)))).toBeLessThan(0.12);
    }
    expect(moved).toBeGreaterThan(0.5);
    run(s, 5);
    for (let k = 0; k < s.buf.count; k++) expect(s.city!.cell(s.buf.x[k], s.buf.z[k])).not.toBe(WATER);
    expect(s.census().offWalkable).toBe(0);
    expect(s.body.subarray(0, s.n).includes(BODY.child)).toBe(true);
  });
  it('is deterministic and survives large steps', async () => {
    const a = await makeCity(), b = await makeCity();
    for (const s of [a, b]) { run(s, 2); s.update(6); s.update(0); }
    expect(Array.from(a.buf.x.subarray(0, a.buf.count))).toEqual(Array.from(b.buf.x.subarray(0, b.buf.count)));
  });
  it('honours suppression and ambient scale', async () => {
    const s = await makeCity();
    expect(s.density(128, 0, 128, 15, Infinity)).toBeGreaterThan(0);
    const off = s.service.suppress('z', { ring: rect(100, 100, 160, 160) });
    run(s, 4);
    expect(s.density(128, 0, 128, 15, Infinity)).toBe(0);
    off(); off();
    s.service.setAmbientScale!(0); s.rewarm(); s.update(0);
    expect(s.n).toBe(0);
  });
  it('never lets anyone inside a kart footprint', async () => {
    const ev: string[] = [];
    const s = await makeCity({ events: ev });
    for (const speed of [6, 25]) {
      for (let x = 20; x < 236; x += speed / 60) { s.setKart(0, x, 0, 128.5, speed, 0, -Math.PI / 2); s.update(1 / 60); }
      s.setKart(0, 130, 0, 150, 0, 0, 0); s.update(0); // teleported onto people
      run(s, 1);
    }
    expect(s.minClear).toBeGreaterThan(0);
    expect(s.dodges).toBeGreaterThan(3);
    expect(ev).toContain('crowds:avoid');
  });
  it('respects traffic at crossings and holds yieldTo', async () => {
    const s = await makeCity({ cross: true });
    let busy = true, held = 0, total = 0;
    s.traffic = { approaching: () => busy, occupied: () => busy, yieldTo: () => { held++; total++; return () => { held--; }; } };
    const onRoad = () => { let n = 0; for (let i = 0; i < s.buf.count; i++) if (s.city!.cell(s.buf.x[i], s.buf.z[i]) === ROAD) n++; return n; };
    run(s, 10, 1 / 15);
    expect(onRoad()).toBe(0); expect(total).toBe(0); expect(s.census().byClip.wait).toBeGreaterThan(0);
    busy = false; run(s, 5, 1 / 15);
    expect(onRoad()).toBeGreaterThan(0); expect(held).toBe(1);
    s.clearAmbient(); expect(held).toBe(0);
  });
  it('keeps waiting crowds and joggers off the carriageway', async () => {
    for (const seed of [1, 2, 3]) {
      const s = await makeCity({ cross: true, seed });
      s.traffic = { approaching: () => true };
      s.setEnv(7, 0, 1); s.ambientScale = 4; s.rewarm(); s.update(0);
      for (let k = 0; k < 20; k++) {
        run(s, 1, 1 / 15);
        for (let i = 0; i < s.buf.count; i++) if (s.city!.cell(s.buf.x[i], s.buf.z[i]) === ROAD) expect.unreachable(`on road at ${s.buf.x[i]}`);
      }
    }
  });
  it('obeys shared and fallback signals', async () => {
    let t = 30, st = 0;
    const s = await makeCity({ cross: true, signal: true });
    s.opts.clock = () => t;
    const c = s.city!.edges[1]!.cross!; c.phase = 0;
    run(s, 10, 1 / 15);
    expect(s.census().crossingsHeld).toBe(0);
    t = 5; run(s, 1); expect(s.census().crossingsHeld).toBe(1);
    s.city!.src.signal = () => st; s.clearAmbient();
    let held = 0; s.traffic = { yieldTo: () => { held++; return () => {}; } };
    s.rewarm(); run(s, 30, 1 / 10); expect(c.open).toBe(false);
    st = 1; run(s, 2); expect(s.census().crossingsHeld).toBe(1); expect(held).toBe(1);
  });
  it('reacts to rain and time of day', async () => {
    const s = await makeCity(), dry = s.n;
    s.setEnv(12.5, 0.9, 0); s.update(0);
    expect(s.n).toBeLessThan(dry * 0.75);
    expect(s.census().umbrellas).toBeGreaterThan(s.n * 0.6);
    s.service.place({ id: 'in', owner: 't', count: 1, indoor: true, spots: [{ pos: v(120, 0, 140), heading: 0 }] });
    s.update(0);
    expect(s.buf.flags[s.buf.count - 1] & FLAG.umbrella).toBe(0);
    expect(activity(P.office, 8.5)).toBeGreaterThan(activity(P.office, 15) * 2);
    expect(activity(P.show, 20)).toBeGreaterThan(activity(P.show, 16));
    expect(jogShare(7, 0)).toBeGreaterThan(jogShare(13, 0) * 5);
  });
});

describe('races', () => {
  const def: TrackDef = {
    id: 'future-track', name: 'T', layout: 'circuit', laps: 2, inCity: true,
    main: { id: 'main', points: [[40, 128], [220, 128], [220, 60], [40, 60]].map(([x, z]) => ({ x, y: 0, z, width: 12 })) },
    shortcuts: [{ id: 'cut', sStart: 90, sEnd: 330, points: [{ x: 130, y: 0, z: 128, width: 8 }, { x: 130, y: 20, z: 300, width: 8 }] }],
    masks: [{ ring: rect(0, 140, 30, 160), appliesTo: ['crowds'] }],
  };
  it('clears route, shortcuts and masks', async () => {
    expect(clearsFor('race', def)).toBe(true); expect(clearsFor('freeroam', def)).toBe(false); expect(clearsFor('race', { layout: 'open' })).toBe(false);
    const c = corridorFor(createTrackRuntime(def));
    expect(c.has(100, 0, 141)).toBe(true);       // half width 6 + 8
    expect(c.has(100, 0, 144)).toBe(false);
    expect(c.has(100, -5, 128)).toBe(false); expect(c.has(100, 13, 128)).toBe(false); expect(c.has(100, 11, 128)).toBe(true);
    expect(c.has(135, 10, 214)).toBe(true);
    expect(c.has(25, 0, 155)).toBe(true);
    const s = await makeCity();
    const inside = s.service.place({ id: 'i', owner: 't', count: 3, indoor: true, spots: spots(3).map((q) => ({ ...q, pos: v(q.pos.x + 60, 0, 200) })) });
    const out = s.service.place({ id: 'o', owner: 't', count: 2, fixedCount: true, spots: [{ pos: v(60, 0, 130), heading: 0 }, { pos: v(60, 0, 200), heading: 0 }] });
    s.setRace(true, c); run(s, 3);
    expect(inside.active).toBe(0); expect(out.active).toBe(1);
    expect(s.n).toBeGreaterThan(1);
    for (let i = 0; i < s.buf.count; i++) expect(c.has(s.buf.x[i], s.buf.y[i], s.buf.z[i])).toBe(false);
    s.setRace(false, null); s.update(0);
    expect(inside.active).toBe(3);
  });
  it('uses the live clearance of built tracks', () => {
    const d = getTrackDef('marina-night');
    if (!d || d.id !== 'marina-night') return;
    const rt = createTrackRuntime(d), c = corridorFor(rt);
    expect(c.track).not.toBe(null);
    for (let s = 100; s < 1000; s += 150) {
      const m = rt.sampleAt(s), p = m.center;
      expect(c.has(p.x, p.y, p.z)).toBe(true); expect(c.onSurface(p.x, p.y, p.z)).toBe(true);
      expect(c.has(p.x, p.y + 60, p.z)).toBe(false);
    }
  });
  it('keeps inRaces spectators just off the surface', () => {
    const ev: string[] = [], s = sim0({ emit: (t: string) => ev.push(t) });
    s.setFocus(100, 0, 128, -1, 0);
    const sp: CrowdSpot[] = [...Array.from({ length: 10 }, (_, i) => ({ pos: v(90 + i * 2, 0, 137), heading: 0 })), { pos: v(20, 0, 150), heading: 0 }, { pos: v(100, 0, 130), heading: 0 }];
    const h = s.service.place({ id: 'tracks:a', owner: 'tracks', count: 12, style: 'spectator', inRaces: true, radius: 300, spots: sp });
    s.setRace(true, corridorFor(createTrackRuntime(def))); run(s, 3);
    expect(h.active).toBe(11);
    expect(s.buf.count).toBe(11);
    expect(ev).toContain('crowds:cheer');
  });
  it('prefers near spectators when capped', () => {
    const s = sim0({ tier: 0 });
    const sp = Array.from({ length: 2000 }, (_, i) => ({ pos: v(i - 1000, 0, -30), heading: 0 }));
    s.service.place({ id: 'big', owner: 'tracks', style: 'spectator', count: 2000, inRaces: true, radius: 300, spots: sp });
    s.setRace(true, null); s.update(0);
    expect(s.buf.count).toBeGreaterThan(50); expect(s.buf.count).toBeLessThanOrEqual(800);
    expect(Math.max(...Array.from(s.buf.x.subarray(0, s.buf.count), Math.abs))).toBeLessThan(300);
  });
  it('fills the stretch ahead and reacts to karts and race events', () => {
    const s = sim0();
    s.setFocus(0, 0, 0, 1, 0);
    const sp: CrowdSpot[] = [];
    for (let i = 0; i < 1600; i++) sp.push({ pos: v(-400 + (i % 800), (i / 800 | 0) * 0.5, 15 + (i / 800 | 0)), heading: Math.PI, pose: i % 2 ? 'sit' : 'cheer' });
    const h = s.service.place({ id: 'tracks:line', owner: 'tracks', style: 'spectator', count: sp.length, inRaces: true, radius: 180, spots: sp });
    s.setRace(true, null); run(s, 4);
    const xs = Array.from(s.buf.x.subarray(0, s.buf.count));
    expect(Math.max(...xs)).toBeGreaterThan(150); expect(Math.min(...xs)).toBeGreaterThan(-70);
    expect(xs.length).toBeLessThan(700);
    const hot = () => { let n = 0; for (let i = 0; i < s.buf.count; i++) if (s.buf.x[i] > 10 && s.buf.x[i] < 50 && (s.buf.clip[i] === CLIP.cheer || s.buf.clip[i] === CLIP.clap || (CLIPS[s.buf.clip[i]] as string) === 'sitCheer')) n++; return n; };
    const calm = hot();
    expect(new Set(s.buf.clip.subarray(0, s.buf.count)).size).toBeGreaterThan(3);
    for (let t = 0; t < 40; t++) { s.fans.clearKarts(); s.fans.kart(t * 0.8, 0, 0, 24, 0); s.update(1 / 30); }
    expect(hot()).toBeGreaterThan(calm + 3);
    expect(Array.from(s.buf.lookYaw.subarray(0, s.buf.count)).some((l) => Math.abs(l) > 0.5)).toBe(true);
    s.fans.clearKarts(); run(s, 15);
    const after = hot();
    s.fans.excite(30, 0, 1.3, 150, 5); run(s, 2);
    expect(hot()).toBeGreaterThan(after + 3);
    h.setVisible!(false); s.update(0); expect(s.buf.count).toBe(0);
    h.setVisible!(true); run(s, 1); expect(h.active).toBeGreaterThan(0);
    h.release(); s.update(0); expect(s.buf.count).toBe(0);
  });
  it('derives onlookers behind barriers on clear ground', async () => {
    const s = await makeCity(), rt = createTrackRuntime(def), cor = corridorFor(rt), city = s.city!;
    const occ = new Occupancy();
    occ.addTriangles([20, 0, 110, 240, 0, 110, 20, 1.5, 124], null, () => 0);
    const o = onlookers({ rt, cor, city, taken: () => false, blocked: (x, _y, z) => occ.has(x, z) }, [...city.tiles.values()][0]);
    expect(o.length).toBeGreaterThan(5);
    for (const { pos } of o) { expect(cor.nearBarrier(pos.x, pos.y, pos.z, 0.3)).toBe(false); expect(city.free(pos.x, pos.z)).toBe(true); expect(occ.has(pos.x, pos.z)).toBe(false); }
    expect(onlookers({ rt, cor, city, taken: () => true, blocked: () => false }, [...city.tiles.values()][0]).length).toBe(0);
  });
  it('keeps onlookers out of planting', async () => {
    const s = await makeCity(), rt = createTrackRuntime(def), cor = corridorFor(rt), city = s.city!, t = [...city.tiles.values()][0];
    const site = { rt, cor, city, taken: () => false, blocked: () => false };
    const o = onlookers(site, t), p = o[0].pos;
    city.src.plants = (_a, _b, _c, _d, f) => f({ x: p.x, y: p.y, z: p.z, r: 3, tall: true, trunk: false, shade: 0 });
    for (const { pos } of onlookers(site, t)) expect(Math.hypot(pos.x - p.x, pos.z - p.z)).toBeGreaterThan(3);
  });
  it('reads drawn floors and walls from scene geometry', () => {
    const root = new THREE.Group(), roads = new THREE.Group(), cell = new THREE.Group();
    roads.name = 'roads'; root.add(roads); roads.add(cell);
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2).translate(10, 0.3, 10)); slab.name = 'roads:ground:flat';
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 10).translate(14, 1.5, 10)); wall.name = 'roads:solid';
    cell.add(slab, wall);
    const D = new SceneFloor(root, []).measure([v(10, 0, 10)], 6)!;
    expect(D.floor(10, 0, 10)).toBeCloseTo(0.3);
    expect(D.blocked(10, 10)).toBe(false);
    expect(D.blocked(14, 10)).toBe(true);
  });
  it('fits onlookers to drawn geometry and fills them out on high tiers', async () => {
    const s = await makeCity(), rt = createTrackRuntime(def), cor = corridorFor(rt), city = s.city!, t = [...city.tiles.values()][0];
    const site = { rt, cor, city, taken: () => false, blocked: () => false };
    const base = onlookers(site, t);
    const measure = function* (spots: { x: number; y: number; z: number }[]) {
      const D = new DrawnFloor();
      for (const p of spots) D.want(p.x, p.y, p.z, 2);
      D.add([0, 0.2, 0, 0, 0.2, 256, 256, 0.2, 0, 256, 0.2, 0, 0, 0.2, 256, 256, 0.2, 256], null);
      for (let x = 0; x < 120; x += 0.5) D.add([x, 0, 0, x, 3, 0, x, 0, 256], null);
      return D;
    };
    const o = onlookers({ ...site, measure }, t);
    expect(o.length).toBeGreaterThan(5);
    for (const { pos } of o) { expect(pos.x).toBeGreaterThan(119); expect(pos.y).toBeCloseTo(0.2); }
    expect(onlookers({ ...site, rich: 1.5 }, t).length).toBeGreaterThan(base.length * 1.2);
  });
  it('lines spectators up along a barrier with gaps and no overlaps', () => {
    const l = barrierLine(new Rng(5), { len: 20, busy: 1.2, rear: 0, rich: 0 });
    const front = l.filter((p) => p.row === 0).map((p) => p.u).sort((a, b) => a - b);
    expect(front.length).toBeGreaterThan(12);
    expect(l.every((p) => p.row < 2 || p.row >= 6)).toBe(true);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) expect(Math.hypot(l[i].u - l[j].u, l[i].d - l[j].d)).toBeGreaterThan(0.5);
    expect(barrierLine(new Rng(5), { len: 20, busy: 2, rear: 3, rich: 0 }).some((p) => p.row === 2)).toBe(true);
  });
  it('moves derived spectators aside for suppression zones and authored race groups', () => {
    const s = sim0();
    s.setFocus(0, 0, 0, 1, 0); s.setRace(true, null);
    const sp = Array.from({ length: 60 }, (_, i) => ({ pos: v(20 + i, 0, 10), heading: 0 }));
    s.fans.add({ id: 'crowds:onlookers:1', owner: 'crowds', count: 60, style: 'spectator', inRaces: true, spots: sp });
    run(s, 1);
    const all = s.fans.shown;
    const off = s.service.suppress('z', { ring: [[15, 0], [40, 0], [40, 20], [15, 20]] });
    const g = s.service.place({ id: 'lookdev:a', owner: 'lookdev', count: 3, style: 'mixed', inRaces: true, fixedCount: true, spots: [0, 1, 2].map((k) => ({ pos: v(60 + k, 0, 10), heading: 0 })) });
    const big = Array.from({ length: 45 }, (_, i) => ({ pos: v(30 + i, 0, -30), heading: 0 }));
    const h = s.service.place({ id: 'lookdev:b', owner: 'lookdev', count: 45, style: 'spectator', inRaces: true, spots: big });
    run(s, 1);
    expect(g.active).toBe(3); expect(h.active).toBe(45);
    s.fans.each((set, i) => { if (set.id.startsWith('crowds:')) { expect(set.x[i]).toBeGreaterThanOrEqual(40); expect(Math.abs(set.x[i] - 61)).toBeGreaterThan(4); } });
    off(); g.release(); h.release(); run(s, 1);
    expect(s.fans.shown).toBe(all);
  });
  it('keeps spectators out from behind corner boards', () => {
    const S = new SignShadow();
    S.addQuads([0, 1.5, 0, 4, 1.5, 0, 4, 2.5, 0, 0, 2.5, 0], [0, 1, 2, 0, 2, 3]);
    expect(S.count).toBe(1);
    expect(S.hides(2, 0, 3, 0, 1)).toBe(true);
    expect(S.hides(9, 0, 3, 0, 1)).toBe(false);
  });
  it('refills the view when the camera turns on a frozen clock', () => {
    const s = sim0();
    s.setFocus(0, 0, 0, 1, 0); s.setRace(true, null);
    const sp = Array.from({ length: 200 }, (_, i) => ({ pos: v(i < 100 ? 100 + (i % 10) : -100 - (i % 10), 0, (i % 100) / 10 | 0), heading: 0 }));
    s.service.place({ id: 'tracks:a', owner: 'tracks', style: 'spectator', count: 200, inRaces: true, spots: sp });
    run(s, 3);
    s.setFocus(0, 0, 0, -1, 0); s.update(0);
    expect(s.buf.count).toBeGreaterThan(10);
    expect(Math.max(...s.buf.x.subarray(0, s.buf.count))).toBeLessThan(0);
    expect(Math.min(...s.buf.fade.subarray(0, s.buf.count))).toBe(1);
  });
  it('fades spectators that leave while in view', () => {
    const s = sim0();
    s.setFocus(0, 0, 0, 1, 0); s.setRace(true, null);
    const sp = Array.from({ length: 300 }, (_, i) => ({ pos: v(40 + (i % 100), 0, 10 + Math.floor(i / 100) * 2), heading: 0 }));
    s.service.place({ id: 'tracks:a', owner: 'tracks', style: 'spectator', count: 300, inRaces: true, spots: sp });
    run(s, 3);
    const n = s.fans.shown;
    s.fans.setLimit(20, 200); run(s, 0.3);
    expect(s.fans.shown).toBeGreaterThan(n * 0.8);
    run(s, 2);
    expect(s.fans.shown).toBeLessThan(n);
    s.setTier(3);
    expect(s.fans.limit).toBeGreaterThan(1500); expect(s.fans.far).toBeGreaterThan(250);
  });
  it('releases unused edges with their tile and honours the shared budget', async () => {
    const s = await makeCity(), city = s.city!, key = [...city.tiles.keys()][0], e = city.edges[0]!;
    city.walked = () => new Set([e]);
    city.drop(key);
    expect(city.edges[0]).toBe(e); expect(city.edges[1]).toBeUndefined();
    const st = new CityStream(city, 10); let spent = 0;
    st.lease = { remainingMs: () => 0, take: (ms) => { spent += ms + 1e-6; return true; } };
    st.reach = 0; st.update(128, 128);
    await new Promise((r) => setTimeout(r, 5));
    expect(city.tiles.size).toBe(0);
    st.reach = 1; st.update(128, 128);
    await new Promise((r) => setTimeout(r, 5));
    st.update(128, 128);
    expect(spent).toBeGreaterThan(0);
    for (let i = 0; i < 2000 && st.busy(key); i++) st.update(128, 128);
    expect(city.edges[1]).toBeTruthy();
  });
  it('shows spectators at once after a cut', () => {
    const s = sim0();
    const sp = Array.from({ length: 600 }, (_, i) => ({ pos: v(i, 0, -20), heading: 0 }));
    s.setRace(true, null); s.update(0);
    s.service.place({ id: 'tracks:a', owner: 'tracks', style: 'spectator', count: 600, inRaces: true, spots: sp });
    run(s, 3); s.setFocus(400, 0, 0); s.update(0);
    s.service.place({ id: 'tracks:b', owner: 'tracks', style: 'spectator', count: 600, inRaces: true, spots: sp.map((q) => ({ ...q, pos: v(q.pos.x, 0, 20) })) });
    run(s, 0.1);
    expect(s.buf.count).toBeGreaterThan(20);
    expect(Math.min(...s.buf.fade.subarray(0, s.buf.count))).toBe(1);
  });
  it('equips everyone when rain is switched on and keeps the camera clear', async () => {
    const s = await makeCity({ haunt: true });
    s.setEye(128, 1.7, 140); s.setEnv(12.5, 0.6, 0); s.update(0);
    const c = s.census();
    expect(c.umbrellas).toBe(c.people);
    for (let i = 0; i < s.buf.count; i++) expect(Math.hypot(s.buf.x[i] - 128, s.buf.z[i] - 140)).toBeGreaterThan(4);
  });
  it('brings lingering people in and out on foot', async () => {
    const s = await makeCity({ haunt: true });
    const start = new Set(Array.from(s.buf.uid.subarray(0, s.buf.count)));
    let arriving = 0, leaving = 0;
    for (let k = 0; k < 100; k++) {
      run(s, 1, 1 / 10);
      for (let i = 0; i < s.buf.count; i++) { const a = s.out[i]; if (s.mode[a] === 1 && s.spd[a] > 0.5) { if (start.has(s.uid[a])) leaving++; else arriving++; } }
    }
    expect(leaving).toBeGreaterThan(0); expect(arriving).toBeGreaterThan(0);
  });
  it('untangles parties that meet head on', async () => {
    const s = await makeCity(); s.ambientScale = 0; s.rewarm(); s.update(0);
    s.spawnParty(new Edge([80, 0, 128, 180, 0, 128], 1.5), true, 1e9, 0.5, 1, 3, 3);
    s.spawnParty(new Edge([100, 0, 128.6, 0, 0, 128.6], 1.5), true, 1e9, 0.5, 1, 3, 3);
    s.spawnParty(new Edge([90, 0, 118, 90, 0, 158], 1.5), true, 1e9, 0.5, 1, 2, 3);
    run(s, 22);
    expect(s.x[0]).toBeGreaterThan(98); expect(s.x[3]).toBeLessThan(82); expect(s.z[6]).toBeGreaterThan(134);
  });
});

describe('sources', () => {
  it('tolerates missing data and excludes tunnels', async () => {
    expect(await loadCitySource(null, () => undefined)).toBe(null);
    expect(geoWalkExcluded({ tunnel: true, layer: -1 })).toBe(true);
    expect(geoWalkExcluded({ class: 'footway', level: '2', layer: 0 })).toBe(true);
    expect(geoWalkExcluded({ class: 'footway', layer: 0, level: null })).toBe(false);
  });
  it('adapts roads, landmarks and signals', async () => {
    const svc: any = {
      roads: { data: { walks: [{ id: 1, geo: 'w1:0', kind: 'crossing', pts: [0, 4, 0, 20, 4, 0], width: 3, grade: 'ground' }], edges: [{ pts: [10, 4, -50, 10, 4, 50], cum: [0, 100], width: 8 }], crossings: [{ at: { edge: 0, s: 100 }, signal: 0, group: 0 }] } },
      signals: { crossingAt: () => ({ signal: 3, group: 1 }), state: (c: number) => (c === 3 ? 'walk' : 'red') },
      landmarks: { list: () => [{ id: 'lm', origin: [0, 4, 0], surfaces: [{ ring: rect(0, 0, 10, 10), y: 9, material: 'wood' }] }], paths: () => [{ id: 'p', landmark: 'lm', points: [[20, 4, 0], [40, 6, 0]], width: 4 }], anchors: (k: string) => (k === 'crowd' ? [{ landmark: 'lm', kind: 'crowd', pos: [30, 6, 20], radius: 8, amount: 20 }] : []), replaced: () => new Set() },
    };
    const src = (await loadCitySource(null, (n) => svc[n]))!;
    expect(src.origin).toBe('roads'); expect(src.graph.edges.length).toBe(2); expect(src.anchors[0].n).toBe(20);
    const c: any = { a: v(0, 4, 0), b: v(20, 4, 0) }; src.bindSignal!(c);
    expect(src.signal!(c, 0)).toBe(1);
    expect(await loadCitySource(null, () => ({ walks: 5, list() { throw 1; }, paths() { throw 1; } }))).toBe(null);
  });
});
