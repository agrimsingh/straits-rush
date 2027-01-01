import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { Clearance } from '../kit/clearance';
import { footwayAt, surfaceY } from '../kit/footway';
import { FORECOURT_RING, forecourtRise } from '../kit/fullerton';
import { Composer } from '../runtime/compose';
import { loadCity } from '../sim/data';
import { stairsOf } from './city-shore';
import layer from './gen';
import { bedsOf, type HeroTile } from './hero';
import { layoutOf } from './layout';
import { PAVING_NAMES } from './precincts';
import { DISTRICTS, districtAt, routeDist } from './routes';
import { M, walkCode } from './surf';

const read = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('citywide ground', () => {
  it('maps districts and routes', () => {
    for (const { box: b } of DISTRICTS) { expect(b[0]).toBeLessThan(b[2]); expect(b[1]).toBeLessThan(b[3]); }
    expect(districtAt(1580, 270).name).toBe('gardens');
    expect(routeDist(700, -745)).toBeLessThan(1);
    expect(PAVING_NAMES.length).toBeLessThanOrEqual(32);
    expect(walkCode(3, 2) % 32).toBe(M.walk);
  });

  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('builds the river landings and the raised forecourt', async () => {
    setAssetReader(async (f) => read('public/__cursor/assets/' + f));
    const city = await loadCity(), L = layoutOf(city);
    const stairs = [...stairsOf(city, L)].flatMap(([r, l]) => l.map((f) => r.st[f.i]));
    expect(stairs.some((o) => o.front === 'boatquay' && o.kind === 'lowwalk')).toBe(true);

    const b = new Composer(city, new Clearance(), [layer], 'medium').build(-2, -2, 0);
    const t = b.emitted.map((e) => e.data as HeroTile).find((d) => d.hero && d.chunks.length)!;
    for (const c of t.chunks) expect(c.far.index.length).toBeLessThanOrEqual(c.near.index.length);

    expect(forecourtRise(city.data, 10, -270)).toBeGreaterThan(0);
    expect(surfaceY(city, 10, -270)).toBeGreaterThan(4.15);
    for (let i = 0; i < FORECOURT_RING.length; i += 2) expect(footwayAt(city, FORECOURT_RING[i], FORECOURT_RING[i + 1])?.kind).not.toBe('road');

    expect(bedsOf(city, new Clearance(), L).standInTrees.length).toBeGreaterThan(4);
    const race = new Clearance({ zones: [{ id: 'r', source: 'track', kinds: ['props', 'edges'], ring: [-130, -480, 180, -480, 180, -160, -130, -160] }] });
    expect(bedsOf(city, race, L).standInTrees).toHaveLength(0);
  }, 30000);
});
