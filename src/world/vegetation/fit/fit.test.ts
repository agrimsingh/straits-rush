import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Exclusions } from '../../../core/masks';
import type { ResolvedPlant } from '../core/api';
import { isSpecies } from '../core/catalog';
import type { ClearItem } from '../runtime/clearing';
import { INFO, toSource, VegField } from '../runtime/field';
import { refittedIn } from './placed';
import { joinPlans, KitFit, kitWanted } from './kit';
import { decode, fitSize, fitWanted, Refit, STRIDE, type FitPlan } from './index';

const plans = import.meta.glob<FitPlan>('./plans/*.json', { eager: true, import: 'default' });
const extra = import.meta.glob<FitPlan>('./extra/*.json', { eager: true, import: 'default' });
const tree = (x: number, z: number): ResolvedPlant => ({ species: 'angsana', x, y: 4, z, heading: 0, scale: 1, spread: 1, variant: 0 });
const shown = (f: VegField) => Array.from({ length: f.d.n }, (_, i) => i).filter((i) => f.d.on[i]).map((i) => `${INFO[f.d.sp[i]].id}@${f.d.x[i]}`).sort();
const size = () => ({ height: 8, crown: 5, variants: 2 });

describe('refit', () => {
  it('replaces and removes planned trees, follows clearances and restores them', () => {
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource([tree(-400, 600), tree(-380, 600), tree(-360, 600)])], null);
    const all = shown(f);
    const r = new Refit(f, { species: ['hopea'], drop: [-400, 600, -380, 600], trees: [0, 0, -400, 600, 8, 4.5, 0, 0] }, size);
    expect(r.shown).toBe(1);
    expect(shown(f)).toEqual(['angsana@-360', 'hopea@-400']);
    const cut: ClearItem = { x0: -410, z0: 590, x1: -390, z1: 610, hits: () => true };
    f.setRoute([cut]); r.refresh();
    expect(shown(f)).toEqual(['angsana@-360']);
    f.setRoute([]); r.refresh();
    expect(shown(f)).toEqual(['angsana@-360', 'hopea@-400']);
    r.dispose();
    expect(shown(f)).toEqual(all);
  });
  it('lets a plan add trees in a cleared verge, outside other clearances', () => {
    const masks = new Exclusions();
    masks.add('track:t', [[-420, 580], [-380, 580], [-380, 620], [-420, 620]], ['vegetation']);
    const f = new VegField({ groundY: 4, masks });
    f.setCity([toSource([tree(-410, 600)])], null);
    const plan: FitPlan = { species: ['hopea'], drop: [], trees: [0, 0, -400, 600, 8, 4.5, 0, -1], light: [0.4] };
    const plain = new Refit(f, plan, size);
    expect(plain.shown).toBe(0);
    plain.dispose();
    const r = new Refit(f, { ...plan, verge: true }, size);
    expect(shown(f)).toEqual(['hopea@-400']);
    expect([...refittedIn(f)!.sizes.values()][0].light).toBe(0.4);
    f.setRoute([{ x0: -410, z0: 590, x1: -390, z1: 610, hits: () => true }]); r.refresh();
    expect(r.shown).toBe(0);
    r.dispose();
  });
  it('keeps proportions within bounds and honours the off switch', () => {
    const [k, w] = fitSize(size(), 40, 2);
    expect([k, w]).toEqual([1.6, 0.7]);
    expect(fitWanted(new URLSearchParams(''))).toBe(true);
    expect(fitWanted(new URLSearchParams('vegfit=0'))).toBe(false);
  });
  it('takes over the trees of a stretch only while the stretch stands', () => {
    const host = new Group(), owner = new Group(), root = new Group(), mats = new Float32Array(32).fill(1);
    const g = { model: { tall: true }, items: [{ x: 10, y: 4, z: 10 }, { x: 30, y: 4, z: 10 }], mats };
    owner.name = 'stretch'; root.name = 'nature-plants'; owner.add(root);
    Object.defineProperty(root, 'scatter', { value: { groups: [g], update() {} } });
    const plan = joinPlans({ species: ['angsana'], drop: [-400, 600], trees: [0, 0, -400, 600, 8, 4.5, 0, 0] },
      { species: ['hopea', 'angsana'], drop: [-380, 600], trees: [1, 0, -380, 600, 8, 4.5, 0, 0, 0, 0, 20, 10, 8, 4.5, 0, -2], kit: [10, 10], owner: 'stretch' })!;
    expect(plan.species).toEqual(['angsana', 'hopea']);
    expect(decode(plan).map((t) => [t.species, t.from])).toEqual([['angsana', 0], ['angsana', 1], ['hopea', -2]]);
    const f = new VegField({ groundY: 4 }), r = new Refit(f, plan, size), k = new KitFit(plan.kit!, 'stretch', () => host, () => new PerspectiveCamera());
    const step = () => { if (k.scan()) r.own(k.live); };
    step();
    expect(r.shown).toBe(0);
    host.add(owner); step();
    expect([mats[15], mats[31], r.shown]).toEqual([0, 1, 1]);
    expect(k.scan()).toBe(false);
    host.remove(owner); step();
    expect([mats[15], r.shown]).toEqual([1, 0]);
    host.add(owner); step();
    k.dispose(); r.dispose();
    expect(mats.every((v) => v === 1)).toBe(true);
    expect(shown(f)).toEqual([]);
    expect(kitWanted(new URLSearchParams('vegfit7=0'))).toBe(false);
  });
  it('ships well-formed plans', () => {
    expect(Object.keys(plans).length).toBeGreaterThan(0);
    for (const p of Object.values(plans)) {
      expect(p.species.every(isSpecies)).toBe(true);
      expect(p.drop.length % 2 + (p.trees.length % STRIDE)).toBe(0);
      if (p.light) expect(p.light.length).toBe(p.trees.length / STRIDE);
      for (const t of decode(p)) expect(t.from >= (p.verge ? -1 : 0) && t.from < p.drop.length / 2 && t.height > 2 && t.crown > 1).toBe(true);
    }
    for (const p of Object.values(extra)) {
      expect(p.species.every(isSpecies) && !!p.owner).toBe(true);
      expect(p.drop.length % 2 + (p.trees.length % STRIDE) + ((p.kit?.length ?? 0) % 2)).toBe(0);
      for (const t of decode(p)) expect(t.from >= -2 && t.from !== -1 && t.from < p.drop.length / 2 && t.height > 2 && t.crown > 1).toBe(true);
    }
  });
});
