import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { env as sharedEnv } from '../../lighting/shared';
import { COMPOSITE } from '../../post/shaders';
import { injectSsgi } from '../../post/ssgi';
import { CityMap, HM } from './city';
import type { Geo } from './city';
import { foldDayBounce } from './glsl';
import { dayBounceWeight } from './index';

const light = (y: number, overcast = 0) => ({ ...sharedEnv, sunDir: new Vector3(0.5, y, 0), overcast, rain: 0, indoor: 0 });

describe('day-bounce', () => {
  it('folds into the composite after exposure', () => {
    for (const src of [COMPOSITE, injectSsgi(COMPOSITE)!]) expect(foldDayBounce(src)).toContain('c *= e; c = dbApply( c );');
    expect(foldDayBounce('void main() {}')).toBeNull();
  });

  it('is on by day and off at night and under overcast', () => {
    expect(dayBounceWeight(light(0.6))).toBe(1);
    expect(dayBounceWeight(light(-0.2))).toBe(0);
    expect(dayBounceWeight(light(0.6, 1))).toBe(0);
  });

  it('draws the same city map at once or in slices', () => {
    const tile = { id: 't', green: [], refs: [], buildings: [{ id: 'b', height: 100, footprint: [[0, 0], [300, 0], [300, 300], [0, 300]] as [number, number][] }] };
    const geo: Geo = { heightAt: () => 4, tilesIn: () => ['t'], peekTile: () => tile, loadTiles: async () => [tile] };
    const a = new CityMap(geo), b = new CityMap(geo);
    for (const m of [a, b]) m.follow(0, 0);
    expect((a.colour.image.data as Uint8Array)[(HM / 2 * HM + HM / 2 + 2) * 4 + 3]).toBe(255);
    a.follow(240, 0);
    for (let i = 0; i < 1000 && b.version < 2; i++) b.follow(240, 0, true);
    expect(b.version).toBe(2);
    expect(b.x0).toBe(a.x0);
    expect((b.height.image.data as Uint16Array).every((v, i) => v === (a.height.image.data as Uint16Array)[i])).toBe(true);
  });
});
