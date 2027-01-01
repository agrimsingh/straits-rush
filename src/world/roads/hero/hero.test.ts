import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { lodAllowance } from '../../../perf/budgets';
import { Clearance } from '../kit/clearance';
import { asphaltAt } from '../kit/footway';
import { loadCity } from '../sim/data';
import { parseModels } from './format';
import { layoutOf, placedFor, SHAPES } from './layout';
import { heroReplaces, inHero } from './region';

const MODELS = 'public/__cursor/assets/roads/hero/models.bin';
const read = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('hero props', () => {
  it('replaces only its own kinds inside the stretch', () => {
    expect(heroReplaces({ k: 'shelter', x: 40, z: -290 })).toBe(true);
    expect(heroReplaces({ k: 'shelter', x: 400, z: -290 })).toBe(false);
    expect(heroReplaces({ k: 'curved', x: 40, z: -290 })).toBe(false);
  });

  it.skipIf(!existsSync(MODELS))('ships every model within budget', () => {
    const m = parseModels(read(MODELS));
    const stop = new Set(['shelter', 'seat', 'boards']);
    let whole = 0;
    for (const k of Object.keys(SHAPES)) {
      const [hi, lo] = m[k], [max0, max1] = lodAllowance(stop.has(k) ? 'heroProp' : 'prop')!.tris;
      if (stop.has(k)) whole += hi.idx.length / 3;
      expect(hi.idx.length / 3).toBeLessThanOrEqual(max0);
      expect(lo.idx.length / 3).toBeLessThanOrEqual(max1);
      expect(lo.idx.length).toBeLessThan(hi.idx.length);
      expect(Math.max(...hi.idx)).toBeLessThan(hi.pos.length / 3);
    }
    expect(whole).toBeLessThanOrEqual(lodAllowance('heroProp')!.tris[0]);
  });

  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('stays off the carriageway and yields to race corridors', async () => {
    setAssetReader(async (f) => read('public/__cursor/assets/' + f));
    const city = await loadCity(), all = layoutOf(city);
    const stop = all.find((p) => p.k === 'shelter')!;
    expect(stop).toBeTruthy();
    for (const p of all) {
      expect(inHero(p.x, p.z)).toBe(true);
      if (p.k !== 'attenuator') expect(asphaltAt(city, p.x, p.z, p.y)).toBeNull();
    }
    const clear = new Clearance({ zones: [{ id: 't', source: 'track', kinds: ['props'], path: [stop.x - 10, stop.z + 25, stop.x + 10, stop.z - 25], halfWidth: 2 }] });
    const moved = placedFor(city, clear).filter((p) => p.g === stop.g);
    for (const p of moved) if (!p.part) expect(clear.blocked('props', p.x, p.z)).toBe(false);
  }, 30000);
});
