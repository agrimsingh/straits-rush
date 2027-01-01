import { describe, expect, it } from 'vitest';
import { addClearance, inPolygon, plant, type ResolvedPlant, type XZ } from '../core/api';
import { isSpecies, SPECIES } from '../core/catalog';
import { INFO, toSource, VegField } from '../runtime/field';
import { decode, HandFit, STRIDE, type HandPlan } from './index';

const plans = import.meta.glob<HandPlan>('./plans/*.json', { eager: true, import: 'default' });
const tree = (x: number, z: number, y = 4): ResolvedPlant => ({ species: 'angsana', x, y, z, heading: 0, scale: 1, spread: 1, variant: 0 });
const shown = (f: VegField) => Array.from({ length: f.d.n }, (_, i) => i).filter((i) => f.d.on[i]).map((i) => `${INFO[f.d.sp[i]].id}@${f.d.x[i]}`).sort();
const size = () => ({ height: 8, crown: 5, variants: 2 });
const zone: XZ[] = [[-420, 580], [-370, 580], [-370, 620], [-420, 620]];

describe('handfit', () => {
  it('replaces ground planting inside the outline and restores it', () => {
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource([tree(-400, 600), tree(-380, 600, 40), tree(-360, 600)])], null);
    const all = shown(f), cleared: string[] = [];
    const h = new HandFit(f, { species: ['hopea'], zone, top: 12, plants: [0, 0, -390, 4, 600, 8, 4.5, 0], clear: [zone] }, size, () => {}, (id) => {
      cleared.push(id);
      return () => { cleared.pop(); };
    });
    expect(h.shown).toBe(1);
    expect(shown(f)).toEqual(['angsana@-360', 'angsana@-380', 'hopea@-390']);
    expect(cleared).toHaveLength(1);
    h.dispose();
    expect(shown(f)).toEqual(all);
    expect(cleared).toHaveLength(0);
  });
  it('leaves ground built on by roadside structures alone', () => {
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource([tree(-400, 600)])], null);
    const strip = addClearance({ corridor: [[-410, 590], [-390, 590]], halfWidth: 1, affects: 'understory', clearGrass: true, margin: 0 });
    const theirs = plant({ species: 'hedge-low', position: [-400, 5, 590] });
    const h = new HandFit(f, { species: ['hopea', 'hedge-tall'], zone, top: 12, plants: [0, 0, -395, 4, 590, 8, 4.5, 0, 1, 0, -388.8, 4, 590, 8, 3.6, 0, 0, 0, -380, 4, 610, 8, 4.5, 0, 0, 0, -411, 4, 590, 8, 4.5, 0] }, size);
    // The last tree stands in the gap just past the strip's square end.
    expect(h.shown).toBe(2);
    expect(shown(f)).toEqual(['hedge-low@-400', 'hopea@-380', 'hopea@-411']);
    h.dispose(); theirs.remove(); strip.remove();
  });
  it('keeps proportions within bounds and hedge pieces at their length', () => {
    const [t, s] = decode({ species: ['hopea', 'hedge-tall'], zone, top: 12, plants: [0, 0, 0, 4, 0, 40, 2, 0, 1, 0, 0, 4, 0, 8, 3.6, 0] }, size);
    expect([t.scale, t.spread]).toEqual([1.7, 0.65]);
    expect(SPECIES['hedge-tall'].length * s.scale * s.spread).toBeCloseTo(3.6);
  });
  it('ships well-formed plans inside their outline', () => {
    expect(Object.keys(plans).length).toBeGreaterThan(0);
    for (const p of Object.values(plans)) {
      expect(p.species.every(isSpecies)).toBe(true);
      expect(p.plants.length % STRIDE).toBe(0);
      expect(p.zone.length).toBeGreaterThan(2);
      const list = decode(p, (id) => ({ height: SPECIES[id].height, crown: SPECIES[id].crown, variants: 1 }));
      expect(list.length).toBe(p.plants.length / STRIDE);
      expect(list.filter((t) => !inPolygon(t.x, t.z, p.zone))).toEqual([]);
    }
  });
});
