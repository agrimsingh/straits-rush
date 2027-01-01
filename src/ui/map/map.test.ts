import { describe, expect, it } from 'vitest';
import { CITY_CONTENT } from '../../sim/race/modes/roam/content';
import { RoamProgress } from '../../sim/race/modes/roam/progress';
import { memoryStore, setModeStore } from '../../sim/race/modes/storage';
import type { TransitView } from '../api';
import type { Ui } from '../core/types';
import { City } from './city';
import { previewCruise } from './cruise';
import { cumulative, simplify } from './geom';
import { repeats } from './model';
import { lineId, Network } from './mrt';
import { makePalette } from './palette';
import { districtAt } from './places';

const NOON = 12 * 3600;

describe('city sketch', () => {
  const C = new City();
  it('knows land from water', () => {
    expect(C.onLand(-250, -60)).toBe(true);
    expect(C.onLand(400, -250)).toBe(false);
    expect(districtAt(-1000, 180)?.name).toBe('Chinatown');
  });
  it('finds a street arrival and a route', () => {
    const a = C.arrival(-250, 0)!, b = C.arrival(300, -800)!;
    expect(C.streetAt(a.x, a.z)).toBeTruthy();
    const p = C.path(a.x, a.z, b.x, b.z)!;
    expect(p).toBeTruthy();
    expect(cumulative(p).at(-1)).toBeGreaterThan(Math.hypot(a.x - b.x, a.z - b.z));
  });
  it('keeps the corners of a closed loop', () => {
    const l = simplify([0, 0, 50, 0.5, 100, 0, 100, 100, 0, 100, 0, 0], 2);
    expect(Array.from(l)).toEqual([0, 0, 100, 0, 100, 100, 0, 100, 0, 0]);
  });
  it('spots repeated subtitles', () => {
    expect(repeats('Raffles Place', 'raffles place')).toBe(true);
    expect(repeats('Downtown', 'Raffles Place')).toBe(false);
  });
  it('builds a palette', () => { expect(makePalette().tracks.length).toBeGreaterThan(4); });
});

describe('MRT', () => {
  it('maps service line ids', () => { expect(['NSL', 'EWL', 'NEL', 'CCL', 'DTL', 'TEL'].map(lineId)).toEqual(['NS', 'EW', 'NE', 'CC', 'DT', 'TE']); });
  it('runs trains by day and none at night', () => {
    const N = new Network();
    expect(N.trains(NOON).length).toBeGreaterThan(20);
    expect(N.trains(3.5 * 3600)).toHaveLength(0);
    const d = N.departures(N.station('NS26')!, NOON);
    expect(new Set(d.map((x) => x.line))).toEqual(new Set(['NS', 'EW']));
    for (const s of N.stations) expect(Number.isFinite(s.sx + s.sz)).toBe(true);
  });
  it('merges a live service', () => {
    const N = new Network(), s = N.station('bayfront')!, pos = { x: s.x, y: 0, z: s.z };
    const v = {
      stations: () => [{ id: 'bayfront', name: 'Bayfront', codes: ['CC34', 'DT16'], lines: ['CCL', 'DTL'], pos, interior: true, exits: [{ id: 'B', pos, heading: 0 }, { id: 'Z', pos, heading: 0, open: false }] }],
      lines: () => [{ id: 'DTL', name: 'Downtown Line', color: '#0354a6', points: [] }],
      trains: () => [{ id: 't1', line: 'DTL', pos, heading: 0, next: 'promenade', headsign: 'Bukit Panjang' }],
      arrivals: () => [{ train: 't1', line: 'DTL', headsign: 'Bukit Panjang', next: 'promenade', eta: 42 }],
    } as unknown as TransitView;
    N.merge(v);
    expect(s.exits.map((e) => e.id)).toEqual(['B']);
    const t = N.trains(NOON, v).find((q) => q.id === 't1')!;
    expect(t.to).toBe('Bukit Panjang');
    expect(Math.hypot(t.sx - s.sx, t.sz - s.sz)).toBeLessThan(150);
    expect(N.departures(s, NOON, v).filter((d) => d.line === 'DT')).toEqual([{ line: 'DT', to: 'Bukit Panjang', eta: 42 }]);
  });
});

describe('free-roam preview', () => {
  it('reads saved progress without touching the save', () => {
    const store = memoryStore(); setModeStore(store);
    const saved = new RoamProgress(store, 'city'), id = CITY_CONTENT.errands![0].id;
    saved.of(id).found = true; saved.save();
    const before = store.get(store.keys()[0]);
    const ui = { demo: false, svc: () => ({}), ctx: { game: { tracks: [{ id: CITY_CONTENT.entries![0].trackId, layout: 'circuit' }] } } } as unknown as Ui;
    const c = previewCruise(ui)!;
    expect(c.markers!().some((m) => m.ref === id)).toBe(true);
    expect(c.entryFor(CITY_CONTENT.entries![0].trackId)).toBeTruthy();
    c.progress.reset();
    expect(store.get(store.keys()[0])).toBe(before);
    setModeStore(null);
  });
});
