import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { Clearance } from '../kit/clearance';
import { loadCity } from '../sim/data';
import { offAsphalt } from './asphalt';
import { outsideCorridor } from './outside';
import { planOf } from './plan';
import { SEEN_LAMPS } from './seen-lamps';
import { toWorld } from './specs';

const read = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('lamps read from photographs', () => {
  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('stand off the asphalt and step back from a race corridor', async () => {
    setAssetReader(async (f) => read('public/__cursor/assets/' + f));
    const plan = planOf(await loadCity()), seen = plan.items.filter((i) => i.seen);
    expect(seen).toHaveLength(SEEN_LAMPS.length);
    for (const i of seen) expect(offAsphalt(plan, i)).toBe(i);
    const i = seen[0], path = [...toWorld(i.x, i.z, i.h, -40, -6), ...toWorld(i.x, i.z, i.h, 40, -6)];
    const m = outsideCorridor(new Clearance({ zones: [{ id: 'r', source: 'track', kinds: ['props'], path, halfWidth: 8 }] }), plan);
    const moved = m.items.find((q) => q.seed === i.seed);
    expect(moved?.h).toBe(i.h);
  }, 60000);
});
