import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PLAY_AREA } from '../../../../core/geo';
import { cleanAssetPath, setAssetReader } from '../../../../core/assets-io';
import { createRace, fallbackRoam } from '../../../registry';
import type { TrackRuntime } from '../../../trackTypes';
import { loadWorld, world } from '../../../world';
import { memoryStore } from '../storage';
import { CITY_CONTENT, CITY_DISTRICTS, cityContent, contentOutside, isCityItem, mergeContent } from './content';
import { cityNetwork } from './citygen';
import { districtSigs } from './generate';
import { cardFooting, cityGround, footingOf, footingSpots, settleContent, settleErrand, type Ground } from './placement';
import { validErrand, type FreeRoam } from './runtime';
import type { ErrandDef, Spot } from './types';

const base = resolve('public/__cursor/assets');
// The road checks need `npm run sync-assets`.
const synced = existsSync(resolve(base, 'roads/roads.bin'));

// A street 20 m wide along z, ending at z = -500, with one obstacle.
const street: Ground = { clear: (x, z) => (Math.abs(x) <= 10 && z > -500 && Math.hypot(x, z + 100) > 3 ? 0 : null) };
const at = (x: number, z: number): Spot => ({ x, y: 0, z });
const def = (objective: ErrandDef['objective'], start = at(0, 0)): ErrandDef => ({ id: 'e', name: 'E', district: 'd', start, time: 30, objective });

describe('city placement', () => {
  it('stays inside the play area', () => {
    expect(contentOutside(CITY_CONTENT)).toEqual([]);
    expect(contentOutside({ collectibles: [{ id: 'out', name: 'Out', district: 'd', x: 0, z: PLAY_AREA.minZ - 100 }] })).toEqual(['out']);
  });

  it('leaves clear content alone', () => {
    const e = def({ type: 'reach', goal: at(0, -300) });
    expect(settleErrand(street, e)).toBe(e);
  });

  it('moves blocked and off-road points to clear ground', () => {
    const e = settleErrand(street, def({ type: 'gates', gates: [at(0, -100), { ...at(14, -200), radius: 9 }] }, at(12, 0)))!;
    for (const s of footingSpots(e)) expect(street.clear(s.x, s.z, s.y, 'road')).not.toBeNull();
    expect(footingSpots(e)[2].radius).toBe(9);
  });

  it('skips a few lost points and drops errands beyond repair', () => {
    const path = [0, 1, 2, 3, 4, 5].map((i) => at(i === 2 ? 200 : 0, -10 - i * 20));
    const e = settleErrand(street, def({ type: 'chase', path, profile: [10, 11, 12, 13, 14, 15] }))!;
    expect(validErrand(e)).toBe(true);
    expect(e.objective).toMatchObject({ profile: [10, 11, 13, 14, 15] });
    const out = settleContent(street, mergeContent({ errands: [def({ type: 'reach', goal: at(300, 0) })], collectibles: [{ id: 'c', name: 'C', district: 'd', ...at(300, 0) }] }));
    expect(out.dropped).toEqual(['e', 'c']);
    expect(out.content.errands).toEqual([]);
  });
});

describe.skipIf(!synced)('city placement on the road data', () => {
  let rt: TrackRuntime, g: Ground;
  beforeAll(async () => {
    setAssetReader(async (p) => { const b = await readFile(resolve(base, cleanAssetPath(p))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
    await loadWorld();
    rt = createRace({ track: fallbackRoam(), config: { mode: 'freeroam', options: { modes: false } } }).track;
    g = cityGround(world.services.get('roads'), rt);
  }, 30000);

  it('puts every live point on clear drivable ground', () => {
    const r = createRace({ track: rt, config: { mode: 'freeroam', skipCountdown: true, options: { roamStore: memoryStore() } } }).services.freeroam as FreeRoam;
    // Content other teams register may sit anywhere.
    const c0 = cityContent().content, ids = new Set([...(c0.errands ?? []), ...(c0.collectibles ?? [])].filter(isCityItem).map((x) => x.id));
    const tracks = new Set((c0.entries ?? []).map((x) => x.trackId));
    const bad = r.errands.filter((e) => ids.has(e.id)).flatMap((e) => footingSpots(e).filter((s) => g.clear(s.x, s.z, s.y, footingOf(e.objective)) === null).map(() => e.id));
    for (const c of r.collectibles) if (ids.has(c.id) && g.clear(c.x, c.z, c.y, cardFooting(c)) === null) bad.push(c.id);
    for (const e of r.entries) for (const s of [e, e.exit]) if (s && tracks.has(e.trackId) && g.clear(s.x, s.z, s.y, 'road') === null) bad.push(e.trackId);
    expect(bad).toEqual([]);
    expect(r.errands.every(validErrand)).toBe(true);
  });

  it('covers the districts of the loaded roads', () => {
    const c = cityContent().content, ids = Object.keys(districtSigs(cityNetwork()!.net));
    expect(contentOutside(c)).toEqual([]);
    const covered = ids.filter((id) => c.errands?.some((e) => e.district === id) && c.collectibles?.some((k) => k.district === id));
    expect(covered.length).toBeGreaterThanOrEqual(Math.ceil(ids.length * 0.75));
    for (const d of CITY_DISTRICTS) expect([...d.errands, ...d.collectibles, ...d.entries].every((x) => x.district === d.id)).toBe(true);
  }, 20000);
});
