import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRuntime, defineTrack, trackOf } from '../../../sim/track';
import minimal from '../../../sim/track/fixtures/minimal.json';
import type { City } from '../kit/city';
import { SURFACE_ID } from '../kit/surfaces';
import { buildRace } from './build';
import { coverRibbons, raceRibbons, routeSections } from './derive';
import { RaceField } from './field';
import { R_S, ROW, type RaceRibbon } from './spec';
import { spillRibbons } from './spill';

const def = defineTrack(minimal), rt = createRuntime(def);
const routes = routeSections(rt);
type Sec = (typeof routes)[number]['secs'][number];

/** A strip of kit geometry over the sections of a route between s0 and s1. */
function strip(path: number, s0: number, s1: number, surf = 0) {
  const S = routes[path].secs.filter((q) => q.s >= s0 && q.s <= s1), pos: number[] = [], uv: number[] = [], col: number[] = [], mat: number[] = [], ix: number[] = [];
  S.forEach((q, i) => {
    for (const d of [q.hw, -q.hw]) {
      pos.push(q.x - Math.cos(q.h) * d, q.y + q.slope * d + 0.03, q.z + Math.sin(q.h) * d);
      uv.push(d, q.s); col.push(0.1, 0.1, 0.11); mat.push(q.hw, surf, 0, 0);
    }
    if (i) { const a = i * 2 - 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 4));
  g.setIndex(ix);
  return new THREE.Mesh(g);
}
const span = (r: RaceRibbon) => [r.rows[R_S], r.rows[r.rows.length - 1]];
const near = (path: number, s: number): Sec => routes[path].secs.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));
const mouth = trackOf(def)!.data.paths[1].samples[4].mainS;

/** A city with one carriageway through (x, z), turned `turn` radians off the route's heading there. */
function cityWith(q: Sec, turn: number): City {
  const h = q.h + turn, dx = -Math.sin(h), dz = -Math.cos(h), edge = { id: 0, kind: 'secondary', grade: 'ground', width: 10 };
  return {
    ground: () => q.y,
    at: () => ({ dx, dz }),
    nearEdges: (x: number, z: number) => [{ edge, s: 0, y: q.y, dist: Math.abs((x - q.x) * dz - (z - q.z) * dx) }],
  } as unknown as City;
}

describe('race surface joins', () => {
  it('carries the surface through a junction mouth and takes the tone of the tarmac it meets', () => {
    const kit = { layers: { overlay: [strip(0, mouth - 20, mouth - 5), strip(0, mouth + 8, mouth + 25)], road: [strip(0, mouth + 22, mouth + 60), strip(1, 0, 40, 5)] } };
    const fill = raceRibbons(rt, kit);
    expect(fill.length).toBe(1);
    const [a, b] = span(fill[0]);
    expect(a).toBeLessThan(mouth - 15); expect(b).toBeGreaterThan(mouth + 20);
    expect(fill[0].join).toEqual([0.1, 0.1, 0.11, 0.1, 0.1, 0.11]);
    const g = buildRace(new RaceField(fill), { data: { land: [] }, ground: () => 0 } as unknown as City, { minX: -1e4, maxX: 1e4, minZ: -1e4, maxZ: 1e4 }, 2)!;
    expect(g.surf[0]).toBe(SURFACE_ID.asphalt);
  });

  it('leaves a gap alone away from other routes or under trackside surface', () => {
    const away = raceRibbons(rt, { layers: { overlay: [strip(0, 250, 270), strip(0, 285, 305)], road: [] } });
    expect(away.length).toBe(2);
    expect(away[0].join).toBeUndefined();
    const drawn = raceRibbons(rt, { layers: { overlay: [strip(0, mouth - 20, mouth - 5), strip(0, mouth + 8, mouth + 25)], road: [strip(0, mouth - 10, mouth + 12, 5)] } });
    expect(drawn.length).toBe(2);
  });

  it('clears on under tarmac that crosses a carriageway past a cleared stretch', () => {
    const rows = routes[0].secs.filter((q) => q.s >= 300 && q.s <= 400).flatMap((q) => [q.x, q.y + 0.03, q.z, -Math.cos(q.h), Math.sin(q.h), q.slope, q.hw, q.hw, q.hw, q.s]);
    const cover: RaceRibbon[] = [{ rows, cover: true }];
    const group = new THREE.Group();
    const kit = { group, layers: { road: [strip(0, 300, 500)] } };
    const city = cityWith(near(0, 410), Math.PI / 2);
    expect(spillRibbons(rt, kit, cover, city)).toEqual([]);
    group.userData.street = {};
    const out = spillRibbons(rt, kit, cover, city);
    expect(out.length).toBe(1);
    expect(out[0].cover).toBe(true);
    const [a, b] = span(out[0]);
    expect(a).toBeCloseTo(cover[0].rows[cover[0].rows.length - 1], 0);
    expect(b).toBeGreaterThan(420); expect(b).toBeLessThan(445);
    expect(spillRibbons(rt, kit, cover, cityWith(near(0, 410), 0))).toEqual([]);
    expect(spillRibbons(rt, { group, layers: { road: [strip(0, 300, 500, 5)] } }, cover, city)).toEqual([]);
  });

  it('does not clear a branch that only borrows the tarmac and mask of another route', () => {
    const S = routes[1].secs.filter((q) => q.s >= 40 && q.s <= 80);
    const side = (k: number) => S.map((q): [number, number] => [q.x - Math.cos(q.h) * q.hw * k, q.z + Math.sin(q.h) * q.hw * k]);
    const masks = [{ ring: [...side(1), ...side(-1).reverse()] }];
    // The left half of the branch, laid for the other route.
    const other = strip(1, 30, 90), pos = other.geometry.getAttribute('position'), uv = other.geometry.getAttribute('aUv');
    for (let i = 0; i < pos.count; i += 2) {
      pos.setXYZ(i + 1, (pos.getX(i) + pos.getX(i + 1)) / 2, (pos.getY(i) + pos.getY(i + 1)) / 2, (pos.getZ(i) + pos.getZ(i + 1)) / 2);
      for (const v of [i, i + 1]) uv.setY(v, uv.getY(v) + 500);
    }
    const branch = (road: THREE.Mesh[]) => coverRibbons(rt, masks, { layers: { road } }).filter((r) => r.rows[R_S] < 100);
    expect(branch([other])).toEqual([]);
    expect(branch([other, strip(1, 30, 90)]).length).toBe(1);
  });
});
