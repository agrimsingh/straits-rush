import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { frameAt } from '../kit/geom';
import { RaceClearance } from '../race/spec';
import { KERB, REC } from '../runtime/chunks';
import { Composer } from '../runtime/compose';
import { decodeRoadDataAsync } from '../sim/data';
import layer from './gen';

const file = resolve('public/__cursor/assets/roads/roads.bin');

describe('race surroundings', () => {
  it.skipIf(!existsSync(file))('lays kerbside detail beside a route', async () => {
    const b = readFileSync(file), c = new City(await decodeRoadDataAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
    const e = c.data.edges.filter((q) => q.name === 'Shenton Way' && q.grade === 'ground').sort((p, q) => q.length - p.length)[0];
    const rows: number[] = [], path: number[] = [];
    for (let s = 0; s < Math.min(e.length, 240); s += 2.5) { const f = frameAt(e.pts, e.cum, s); rows.push(f.x, f.y, f.z, f.dz, -f.dx, 0, 5.7, 5.7, 5, s); path.push(f.x, f.z); }
    const clear = new RaceClearance({ zones: [{ id: 't', source: 'track', kinds: ['edges', 'props', 'walks'], path, halfWidth: 6.5 }], race: [{ rows }] });
    const tiles = new Set<string>();
    for (let i = 0; i < path.length; i += 2) tiles.add(`${Math.floor(path[i] / 256)},${Math.floor(path[i + 1] / 256)}`);
    const count = (cl: RaceClearance) => {
      const comp = new Composer(c, cl, [layer], 'high');
      comp.strict = true;
      comp.chunked = true;
      let n = 0;
      for (const t of tiles) {
        const [tx, tz] = t.split(',').map(Number);
        for (const k of comp.build(tx, tz, 0).chunks ?? []) for (let o = 0; o < k.table.length; o += REC) if (k.table[o + 2] === KERB) n += k.table[o + 4] / 3;
      }
      return n;
    };
    expect(count(clear)).toBeGreaterThan(count(new RaceClearance({ zones: [{ id: 't', source: 'track', kinds: ['edges', 'props', 'walks'], path, halfWidth: 6.5 }] })));
  });
});
