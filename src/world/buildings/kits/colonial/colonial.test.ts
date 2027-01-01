import { describe, expect, it } from 'vitest';
import { buildErrors, buildTile, emitBuilding, makeLayout } from '../../core/build';
import { area, orient } from '../../core/geom';
import { resolveBuilding } from '../../core/resolve';
import { Sink } from '../../core/sink';
import type { Lod, Override, SrcBuilding, Vec2 } from '../../core/types';
import { KITS, REGISTRY } from '../../registry';
import { isFitted } from './halls';
import { clubOf, layoutOf } from './layout';

const box = (x0: number, z0: number, x1: number, z1: number): Vec2[] => orient([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
const source = (id: string, name: string, poly: Vec2[], h: number): SrcBuilding => ({
  id, poly, holes: [], c: [0, 0], tile: '0_0', area: area(poly), h, hSrc: 0, name, type: 'yes', district: 'civic', ground: 4,
  places: [0, 1, 2, 3, 4].map((i) => ({ x: i * 5, z: 0, name: `Cafe ${i}`, cat: 'restaurant', src: 'osm' as const, food: true })),
  parts: [{ id, poly, holes: [], y0: 0, y1: h, edges: poly.map(() => ({ abut: 0, road: 12, roadClass: 4, street: null })) }],
});
const build = (src: SrcBuilding, o: Override, lod: Lod = 0) => {
  const b = resolveBuilding(src, KITS, { kit: 'colonial', ...o }), layout = makeLayout(b, REGISTRY), g = new Sink(0, 0);
  emitBuilding(g, b, layout, lod, REGISTRY);
  return { b, layout, d: g.build() };
};

describe('colonial kit', () => {
  it('keeps shopfronts off civic landmarks', () => {
    const poly = box(0, 0, 50, 30);
    expect(build(source('t1', 'Riverside Row', poly, 15), { style: 'interwar' }).layout.frontages.some((f) => f.kind === 'food')).toBe(true);
    const civic = build(source('t2', 'Old Supreme Court', poly, 15), { style: 'interwar' });
    expect(civic.layout.frontages.every((f) => f.kind === 'lobby')).toBe(true);
    expect(civic.d.texts).toEqual([]);
  });

  it('splits a clubhouse into a core and low wings', () => {
    const poly = orient([[-15, 0], [-3, 0], [-3, -6], [3, -6], [3, 0], [15, 0], [15, 13], [40, 13], [40, 30], [-40, 30], [-40, 13], [-15, 13]]);
    const src = source('t3', 'Club', poly, 15), o: Override = { style: 'bungalow', floors: 2, front: 0, roofline: 'hip', roofH: 5, x: { hall: 'club', portico: 'porch' } };
    const { b } = build(src, o), club = clubOf(b, b.parts[0])!;
    expect(club.wings.length).toBe(3);
    for (const w of club.wings) expect(w.top).toBeLessThan(club.core.top / 2);
    for (const lod of [1, 2] as Lod[]) expect(build(src, o, lod).d.tris).toBeGreaterThan(10);
    expect(buildErrors).toEqual([]);
  });

  it('builds every civic and hall treatment at each LOD', () => {
    const src = source('t4', 'Hall', box(0, 0, 60, 20), 14);
    const kinds = ['floodlit', 'rusticated', 'temple', 'rotunda', 'clocktower', 'link'];
    const o: Override = { style: 'palladian', glowMode: 'wash', mass: kinds.map((_, i) => ({ poly: box(i * 20, 0, i * 20 + 16, 12), y0: 0, y1: i === 4 ? 50 : i === 3 ? 40 : 20 })),
      parts: Object.fromEntries(kinds.map((k, i) => [`t4/m${i}`, { x: { civic: k } }])) };
    for (const lod of [0, 1, 2] as Lod[]) {
      expect(build(src, o, lod).d.pos.every(Number.isFinite)).toBe(true);
      for (const hall of ['pier', 'streamline']) expect(build(src, { x: { hall }, label: 'A B' }, lod).d.tris).toBeGreaterThan(10);
    }
    expect(buildErrors).toEqual([]);
  });

  it('builds the fitted halls on their own footprints at each LOD', () => {
    const shift = (pts: number[][]): Vec2[] => orient(pts.map(([x, z]) => [x, z] as Vec2));
    const tri = shift([[-993, 348.3], [-992.7, 351.1], [-991.4, 353.9], [-986.6, 357.2], [-952.3, 359.2], [-948.1, 355.7], [-946.7, 350.8], [-949.3, 345.5], [-969.8, 316.2], [-973.5, 313.8], [-978, 313.4], [-982, 315.1], [-985.2, 319.2]]);
    const wedge = shift([[-1032.1, 300.6], [-1020.1, 319.7], [-1021.2, 328.1], [-1013.5, 329.1], [-1003.9, 288.5], [-1005, 286.5], [-1006.8, 285.8], [-1008.9, 286.6]]);
    const cases: [string, string, Vec2[], number, string][] = [
      ['t5', 'Fairfield Methodist Church', tri, 30, 'cinema'], ['t6', 'Jinrikisha Station', wedge, 10, 'station'], ['t7', 'Telok Ayer Chinese Methodist Church', box(0, 0, 16, 29), 6, 'mission'],
      ['t13', 'Maxwell Chambers', box(0, 0, 30, 60), 14.4, 'chambers'], ['t14', 'Maxwell Chambers Suites', box(0, 0, 24, 90), 14.4, 'suites'],
      ['t15', 'Old Thong Chai Medical Institution', box(0, 0, 60, 18), 14, 'clan'], ['t16', 'Masjid Jamae (Chulia)', box(0, 0, 30, 24), 10, 'gatehouse'],
    ];
    for (const [id, name, poly, h, hall] of cases) {
      const src = source(id, name, poly, h);
      for (const lod of [0, 1, 2] as Lod[]) {
        const { b, d, layout } = build(src, {}, lod);
        expect(b.p.x.hall).toBe(hall);
        expect(isFitted(b, b.parts[0])).toBe(true);
        expect(KITS.colonial!.curated!(b)).toBe(true);
        expect(layout.frontages).toEqual([]);
        expect(d.tris).toBeGreaterThan(10);
        expect(d.pos.every(Number.isFinite)).toBe(true);
      }
      expect(build(src, { h: 25 }).b.parts[0].top).toBe(25);
      expect(isFitted(build(src, { x: { hall: 'none' } }).b, build(src, { x: { hall: 'none' } }).b.parts[0])).toBe(false);
    }
    expect(buildErrors).toEqual([]);
  });

  it('assembles a cathedral from its mapped parts', () => {
    const src = source('t8', "Saint Andrew's Cathedral", box(-30, -30, 30, 30), 63);
    const part = (id: string, poly: Vec2[], y0: number, y1: number) => ({ id, poly, holes: [], y0, y1, edges: poly.map(() => ({ abut: 0, road: 12, roadClass: 4, street: null })) });
    src.parts = [part('a', src.poly, 0, 10), part('b', box(-5, 20, 5, 30), 0, 14), part('c', box(-5, 20, 5, 30), 34, 63), part('d', box(-5.5, -30, 5.5, 20), 0, 13), part('e', box(-30, -10, 30, -1), 0, 13)];
    for (const lod of [0, 1, 2] as Lod[]) {
      const { b, d } = build(src, {}, lod);
      expect(b.parts.every((q) => isFitted(b, q))).toBe(true);
      let top = 0; for (let i = 1; i < d.pos.length; i += 3) top = Math.max(top, d.pos[i]);
      expect(top).toBeGreaterThan(60);
    }
    expect(buildErrors).toEqual([]);
  });

  it('picks forms from use and date, and keeps them under colour-only overrides', () => {
    const mosque = { ...source('t9', 'Masjid Example', box(0, 0, 12, 22), 8.5), places: [], typology: 'worship', street: 'High Street' } as SrcBuilding;
    mosque.parts[0].edges[1].street = 'High Street';
    const m = build(mosque, {});
    expect(m.b.p.x.form).toBe('mosque');
    expect(layoutOf(m.b, m.b.parts[0]).front.ctx.street).toBe('High Street');
    const church = { ...source('t10', 'Example Church', box(0, 0, 30, 30), 24), places: [], type: 'church', year: 1955, levels: 4 } as SrcBuilding;
    expect(build(church, {}).b.p.x.form).toBe('modern');
    expect(build(church, { wall: '#aa9988' }).b.p.x.form).toBe('modern');
    expect(build(church, { bay: 5 }).b.p.x.form).toBe('none');
    const office = source('t11', 'Maxwell Chambers', box(0, 0, 50, 25), 15);
    for (const lod of [0, 1, 2] as Lod[]) for (const s of [mosque, church, office]) expect(build(s, {}, lod).d.pos.every(Number.isFinite)).toBe(true);
    expect(build(office, { x: { hall: 'none' } }).b.p.x.form).toBe('stripped');
    expect(buildErrors).toEqual([]);
  });

  it('adds close relief without changing the base mesh', () => {
    const cases: [string, Override][] = [['Hall', { style: 'palladian' }], ['Row', { style: 'arcade' }], ['Block', { style: 'interwar' }], ['Maxwell Chambers', { x: { hall: 'none' } }], ['Maxwell Chambers', {}], ['Maxwell Chambers Suites', {}], ['Masjid Example', { x: { form: 'mosque' } }], ['Telok Ayer Chinese Methodist Church', {}]];
    for (const [name, o] of cases) {
      const src = { ...source('t12', name, box(0, 0, 30, 16), 14), places: [] } as SrcBuilding;
      const b = resolveBuilding(src, KITS, { kit: 'colonial', ...o }), items = [{ b, layout: makeLayout(b, REGISTRY) }];
      const base = buildTile(items, 0, 0, 0, REGISTRY, 0.8), near = buildTile(items, 0, 0, 0, REGISTRY, 0.8, true);
      expect(near.idx.length).toBe(base.idx.length);
      expect(near.close?.idx.length ?? 0).toBeGreaterThan(300);
    }
    expect(buildErrors).toEqual([]);
  });
});
