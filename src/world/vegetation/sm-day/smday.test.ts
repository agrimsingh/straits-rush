import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import type { ResolvedPlant } from '../core/api';
import { isSpecies } from '../core/catalog';
import { INFO, toSource, VegField } from '../runtime/field';
import { Fix, STRIDE, type FixPlan } from './index';

const plans = import.meta.glob<FixPlan>('./*/plan.json', { eager: true, import: 'default' });
const tree = (x: number, z: number): ResolvedPlant => ({ species: 'angsana', x, y: 4, z, heading: 0, scale: 1, spread: 1, variant: 0 });
const shown = (f: VegField) => Array.from({ length: f.d.n }, (_, i) => i).filter((i) => f.d.on[i]).map((i) => `${INFO[f.d.sp[i]].id}@${f.d.x[i]}`).sort();
const size = () => ({ height: 8, crown: 5, variants: 2 });

describe('sm-day', () => {
  it('replaces trees, follows other masks and restores everything', () => {
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource([tree(-400, 600), tree(-380, 600), tree(-360, 600)])], null);
    const all = shown(f);
    const x = new Fix(f, { track: 'river-run', species: ['hopea'], drop: [-400, 600, -380, 600], trees: [0, 0, -400, 4, 600, 8, 4.5, 0, 0, 0, 0, 1, -370, 4, 600, 8, 4.5, 0, -1, 0] }, size);
    expect(x.stats).toMatchObject({ trees: 2, dropped: 2 });
    expect(shown(f)).toEqual(['angsana@-360', 'hopea@-370', 'hopea@-400']);
    const off = f.hide({ bounds: [-410, 590, -390, 610], plant: (i) => !f.d.custom[i] });
    x.refresh();
    expect(shown(f)).toEqual(['angsana@-360', 'hopea@-370']);
    off(); x.refresh();
    expect(x.stats.trees).toBe(2);
    x.dispose();
    expect(shown(f)).toEqual(all);
  });
  it('collapses and restores trees a stretch draws', () => {
    const host = new Group(), root = new Group(), mats = new Float32Array(32).fill(1);
    root.name = 'nature-plants'; host.add(root);
    Object.defineProperty(root, 'scatter', { value: { groups: [{ model: { tall: true }, items: [{ x: 10, y: 4, z: 10 }, { x: 30, y: 4, z: 10 }], mats }], update() {} } });
    const x = new Fix(new VegField({ groundY: 4 }), { track: 'skyline-glide', species: [], drop: [], kit: [10, 10], trees: [] }, size, undefined, { root: () => host, cam: () => new PerspectiveCamera() });
    expect([mats[15], mats[31], x.stats.kit]).toEqual([0, 1, 1]);
    x.dispose();
    expect(mats.every((v) => v === 1)).toBe(true);
  });
  it('ships well-formed plans', () => {
    for (const p of Object.values(plans)) {
      expect(['skyline-glide', 'river-run']).toContain(p.track);
      expect(p.species.every(isSpecies)).toBe(true);
      expect(p.drop.length % 2 + ((p.kit?.length ?? 0) % 2) + (p.trees.length % STRIDE)).toBe(0);
      for (let i = 0; i < p.trees.length; i += STRIDE) {
        const t = p.trees.slice(i, i + STRIDE);
        expect(t.every(Number.isFinite) && t[0] < p.species.length && t[5] > 0.3 && t[6] > 0.5 && t[8] >= -1 && t[8] < p.drop.length / 2).toBe(true);
      }
    }
  });
});
