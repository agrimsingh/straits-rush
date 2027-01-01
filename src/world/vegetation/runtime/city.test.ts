import { describe, expect, it } from 'vitest';
import type { Clearance, ResolvedPlant } from '../core/api';
import { SPECIES, SPECIES_IDS, type SpeciesId } from '../core/catalog';
import type { SpeciesDef } from '../core/model';
import { lod0PoolK, subsystemBudget, tierBudget } from '../../../perf/budgets';
import { cinematicSettings } from '../../../perf/cinematic';
import { LIMITS } from './budget';
import { levelOf } from './driver';
import { toSource, VegField } from './field';
import { fitHero, HERO_BUDGET, heroRanges, pickHeroLods, shareBudget, TIER_SCALE, type HeroCandidate } from './hero';
import { atlasSizes, splitTextures } from './library';
import { safeDecl } from './service';
import { fallbackOf, pickDefs } from './species';
import { inStretch, standInFit, standInVariant, stretchStandIn } from './stretch';

const HEROES = SPECIES_IDS.filter((id) => SPECIES[id].family === 'hero');
const def = (o: Partial<SpeciesDef>): SpeciesDef => ({ id: 'mahogany', variantCount: 2, atlases: [], build: () => { throw new Error('x'); }, ...o });
const at = (species: SpeciesId, x: number, y: number, z: number): ResolvedPlant => ({ species, x, y, z, heading: 0, scale: 1, spread: 1, variant: 0 });

describe('citywide hero vegetation', () => {
  it('shares the medium pool', () => {
    expect(HERO_BUDGET[1].lod0).toBe(450e3);
    expect(HERO_BUDGET[1].total).toBe(750e3);
    expect(LIMITS[1].draws).toBe(60);
    expect(shareBudget(700e3, 100e3, 300e3, 240e3)).toBe(100e3);
    expect(shareBudget(700e3, 500e3, 2000e3, 240e3)).toBe(175e3);
  });

  it('thins a dense grove evenly and stays inside the pool and draw limit', () => {
    const c: HeroCandidate[] = Array.from({ length: 1500 }, (_, i) => {
      const low = i % 2 === 0;
      return { dist: (i / 1500) * 200, tris: low ? [3000, 800, 256] : [16000, 6000, 2560, 1024], ranges: heroRanges(low ? 'shrub' : 'tree', low ? 3 : 4, 1), tall: !low, low, cur: -1, key: i };
    });
    const b = { ...HERO_BUDGET[1], draws: 20 };
    const fit = fitHero(c, b);
    expect(fit[1]).toBeLessThan(1);
    const l = pickHeroLods(c, b, [], fit) as number[];
    const used = l.reduce((a, v, i) => a + (c[i].tris[v] ?? 0), 0);
    expect(used).toBeLessThanOrEqual(b.total * 1.05);
    expect(l.filter((v) => v === 0).length).toBeLessThanOrEqual(20);
    expect(fitHero(c.slice(0, 5), b)).toEqual([1, 1, 1, 1]);
  });

  it('remembers the definition a rebuild replaced', () => {
    const old = def({}), hero = def({ hero: true, baked: true });
    for (const list of [[old, hero], [hero, old]]) {
      expect(pickDefs(list).get('mahogany')).toBe(hero);
      expect(fallbackOf(hero)).toBe(old);
      expect(pickDefs(list, true).get('mahogany')).toBe(old);
    }
  });

  it('follows the published budgets on the upper tiers', () => {
    (['medium', 'high', 'ultra', 'cinematic'] as const).forEach((t, i) => {
      const b = subsystemBudget('vegetation', t)!, L = i + 1;
      expect(Math.abs(HERO_BUDGET[L].total - b.trisK * 1000)).toBeLessThan(1000);
      expect(Math.abs(HERO_BUDGET[L].lod0 - lod0PoolK('vegetation', t) * 1000)).toBeLessThan(1000);
      expect(LIMITS[L].draws).toBe(b.draws);
      expect(LIMITS[L].texMB).toBeLessThanOrEqual(b.texMB);
      expect(TIER_SCALE[L]).toBe(tierBudget(t).lodReach);
    });
    expect(levelOf(cinematicSettings())).toBe(4);
    const rich = def({ hero: true, minLevel: 3 }), cine = def({ hero: true, minLevel: 4 });
    expect(pickDefs([cine, rich], false, 3).get('mahogany')).toBe(rich);
    expect(pickDefs([cine, rich], false, 4).get('mahogany')).toBe(cine);
  });

  it('picks the richest definition a tier allows', () => {
    const old = def({}), hero = def({ hero: true, baked: true }), rich = def({ hero: true, baked: true, minLevel: 2 });
    const list = [rich, old, hero];
    expect(pickDefs(list, false, 1).get('mahogany')).toBe(hero);
    expect(pickDefs(list, false, 3).get('mahogany')).toBe(rich);
    expect(fallbackOf(rich)).toBe(hero);
  });

  it('keeps many hero atlases inside the texture budget', () => {
    const [bark, hero, old] = splitTextures(1, [8, 80, 20]);
    const [a, s] = atlasSizes(2048, 12, 1, { compressed: true, budget: hero, cap: 4096 });
    expect(((a * a + s * s) * 1.34 * 12) / 1048576).toBeLessThanOrEqual(hero);
    expect(bark + hero + old).toBeLessThanOrEqual(LIMITS[1].texMB);
  });

  it('maps ordinary stretch planting to hero models', () => {
    expect(inStretch(40, -150)).toBe(true);
    expect(inStretch(100, -150)).toBe(false);
    expect(stretchStandIn('hedge-low', HEROES)).toBe('hero-hedge');
    expect(stretchStandIn('heliconia', HEROES)).toBe('hero-shrub');
    expect(stretchStandIn('royal-palm', HEROES)).toBeNull();
    expect(stretchStandIn('hedge-low', [])).toBeNull();
    const [k, w] = standInFit('bed-layered', 'hero-bed', 1, 1);
    expect(k).toBeLessThanOrEqual(1.3);
    expect(k * w).toBeCloseTo(1);
    expect(standInVariant('hedge-low', 'hero-hedge', 0, 2, 7)).toBe(standInVariant('hedge-low', 'hero-hedge', 1, 2, 7));
  });

  it('lets authored plants win on open verges but not inside kerbed beds', () => {
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource([at('hero-hedge', 40, 4, -200), at('hero-bed', 60, 4, -200)])], null);
    const strip = (x: number): Clearance => ({ corridor: [[x - 5, -200], [x + 5, -200]], halfWidth: 1, affects: 'understory' });
    const h = safeDecl({
      plants: [{ species: 'hedge-low', position: [40.5, 4, -200] }, { species: 'bed-layered', position: [60.5, 4.3, -200] }],
      clearances: [strip(40), strip(60)],
    });
    f.sync();
    const on = (x: number) => { for (let i = 0; i < f.d.n; i++) if (f.d.x[i] === x) return f.d.on[i]; return -1; };
    expect([on(40), on(40.5), on(60), on(60.5)]).toEqual([1, 0, 0, 1]);
    h.remove();
    f.sync();
    expect(on(60)).toBe(1);
  });

  it('keeps authored plants in the padding around street furniture', () => {
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource([at('hero-small-tree', 40, 4, -300), at('hero-small-tree', 41.5, 4, -300), at('mahogany', 38.5, 4, -300)])], null);
    const h = safeDecl({ clearances: [{ corridor: [[39.5, -300], [40.5, -300]], halfWidth: 1.8, affects: 'trees' }] });
    f.sync();
    const on = (x: number) => { for (let i = 0; i < f.d.n; i++) if (f.d.x[i] === x) return f.d.on[i]; return -1; };
    expect([on(40), on(41.5), on(38.5)]).toEqual([0, 1, 0]);
    h.remove();
  });
});
