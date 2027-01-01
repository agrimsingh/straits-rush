import { describe, expect, it } from 'vitest';
import { CITY_DIRECT } from '../../../../render/lighting/city/glsl';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { buildTrackside } from '../../../trackside';
import { chaseProps, chaseRoad, chaseRoadAfter, chaseRoadHead } from '../../../trackside/chase';
import { SCAN_PROP, SCAN_ROAD, SCAN_ROAD_AFTER, SCAN_ROAD_HEAD } from '../../../trackside/scan';
import type { DressingMeta } from '../../../trackside/types';
import type { Built } from './dress';
import { dressRaffles } from './dress';
import { clearFor } from './plan';
import { RICH_NL, patchProps, patchRoad } from './road';

describe('raffles stretch', () => {
  it('finds every anchor in the kit shaders', () => {
    const src = `${SCAN_ROAD_HEAD}\n${SCAN_ROAD}\n${CITY_DIRECT}\n#include <lights_fragment_end>\n${SCAN_ROAD_AFTER}`;
    const r = patchRoad(src, { karts: 6, casts: 2, rich: true }, RICH_NL);
    expect(r.missed).toEqual([]);
    expect(r.src).not.toContain('pid == 3');
    expect(r.src).toContain('tmPool(-d, C.xyz)');
    expect(r.src).toContain('tmPool(srWorld - A.xyz');
    expect(patchProps(SCAN_PROP)).toContain('pid == 26');
    const c = patchRoad(`${chaseRoadHead(SCAN_ROAD_HEAD)}\n${chaseRoad(SCAN_ROAD)}\n${CITY_DIRECT}\n#include <lights_fragment_end>\n${chaseRoadAfter(SCAN_ROAD_AFTER)}`, { karts: 4, casts: 2, rich: false }, RICH_NL);
    expect(c.missed).toEqual([]);
    expect(patchProps(chaseProps(SCAN_PROP))).toContain('pid == 26');
  });
  it('replaces the kit dressing on this stretch only', () => {
    const t = trackOf(def)!, base = t.data.meta?.dressing as DressingMeta;
    let b: Built | null = null;
    const kit = buildTrackside(t, { theme: 'night-circuit', quality: 'medium', groundHeight: () => 4, scanned: true, dressing: clearFor(base, {}), dress: (c) => { b = dressRaffles(c, { rich: false }); } });
    const here = kit.spectators.filter((a) => a.s0 < 290 && a.s0 >= 0);
    expect(here.length).toBeGreaterThan(0);
    expect(here.every((a) => a.kind === 'stand' && !a.covered && a.s0 > 80)).toBe(true);
    expect(kit.spectators.some((a) => a.kind === 'stand')).toBe(true);
    expect(b!.fixtures.length).toBe(20);
    expect(b!.people.length + b!.seats).toBeGreaterThan(700);
    kit.dispose();
  });
});
