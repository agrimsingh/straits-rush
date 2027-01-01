import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIMITS, raisedShadowBudget, raisedShadowReach } from './budget';
import { effectLights } from './compact';
import { HERO_BUDGET, heroRanges, WORK_BUDGET, workRanges } from './hero';

describe('effect lights in compact lighting', () => {
  it('reads the shared hook', () => {
    const src = readFileSync('src/render/fx/rich/lights.ts', 'utf8');
    const grab = (name: string) => new RegExp(`const ${name} = /\\* glsl \\*/ \`([\\s\\S]*?)\`;`).exec(src)![1].replace('${2 + MAX_RICH_LIGHTS * 3}', '38').replace('${MAX_RICH_LIGHTS}', '12');
    const g = effectLights(`#ifdef STANDARD\n#ifndef SR_NO_INDIRECT\n${grab('RICH_LIGHT_GLSL')}\n#endif\n#endif\n`, `{ // fx-rich-lights\n${grab('BODY')}\n}\n#endif\n`);
    expect(g).toContain('i < 12;');
    expect(g).toContain('vec3 vegFxLight');
    expect(effectLights('', '')).toBeNull();
  });
});

describe('upper tier working budget', () => {
  it('stays between medium and the authored reach', () => {
    expect(WORK_BUDGET[1]).toBe(HERO_BUDGET[1]);
    expect(workRanges('tree', 4, 1)).toEqual(heroRanges('tree', 4, 1));
    expect(workRanges('tree', 4, 4)).toEqual(heroRanges('tree', 4, 4));
    for (const kind of ['tree', 'palm', 'shrub', 'groundcover'] as const) for (const n of [3, 4]) for (const t of [2, 3]) {
      const w = workRanges(kind, n, t), lo = workRanges(kind, n, t - 1), hi = heroRanges(kind, n, t);
      w.forEach((d, i) => { expect(d).toBeGreaterThanOrEqual(lo[i]); expect(d).toBeLessThanOrEqual(hi[i]); if (i) expect(d).toBeGreaterThan(w[i - 1]); });
    }
    for (const t of [2, 3]) { expect(WORK_BUDGET[t].total).toBeGreaterThan(WORK_BUDGET[t - 1].total); expect(WORK_BUDGET[t].lod0).toBeGreaterThan(WORK_BUDGET[t - 1].lod0); }
  });
});

describe('raised shadow reach', () => {
  it('grows only for elevated cameras', () => {
    expect(raisedShadowReach(75, 3, 1)).toBe(75);
    expect(raisedShadowReach(75, NaN, 1)).toBe(75);
    expect(raisedShadowReach(0, 50, 0)).toBe(0);
    expect(raisedShadowReach(75, 24, 1)).toBeGreaterThan(250);
    expect(raisedShadowReach(75, 16, 1)).toBeGreaterThan(75);
    expect(raisedShadowReach(75, 500, 1)).toBeLessThanOrEqual(450);
    expect(raisedShadowBudget(0, 2)).toBe(1);
    for (const t of [2, 3, 4]) for (const h of [12, 24, 90, 300]) expect(raisedShadowReach(LIMITS[t].shadowDist, h, t)).toBeGreaterThanOrEqual(raisedShadowReach(LIMITS[t - 1].shadowDist, h, t - 1));
  });
});
