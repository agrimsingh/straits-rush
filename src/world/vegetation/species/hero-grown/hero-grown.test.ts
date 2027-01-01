import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES } from '../../core/catalog';
import { modelPath } from '../../core/model';
import { readModel } from '../../runtime/heroPack';
import { overridesOn, reserved } from '../../runtime/reserved';
import { fallbackOf, pickDefs } from '../../runtime/species';
import { species as older } from '../hero-d';
import { DIR, species } from './index';

describe('hero-grown trees', () => {
  it('take over from medium upward', () => {
    const all = [...species, ...older];
    expect(species).not.toContain(pickDefs(all, false, 0).get('rain-tree'));
    for (const level of [1, 2, 4]) {
      const d = pickDefs(all, false, level).get('rain-tree')!;
      expect(d.modelDir).toBe(DIR);
      expect(older).toContain(fallbackOf(d));
    }
  });

  it('leave the reserved stretches alone', () => {
    expect(reserved(-131, 330)).toBe(true);
    expect(reserved(-946, 322)).toBe(false);
    // Trees under the Upper Hokien Street canopy mask.
    for (const [x, z] of [[-758.27, -248.9], [-852.93, -329.8], [-702.81, -227.77]]) expect(reserved(x, z)).toBe(true);
  });

  it('stay on the tracks they cover', () => {
    expect(overridesOn({ id: 'skyline-glide', layout: 'circuit' })).toBe(true);
    expect(overridesOn({ id: 'supertree-loop', layout: 'circuit' })).toBe(false);
  });

  const file = (id: (typeof species)[0]['id'], v: number) => `public/__cursor/assets/vegetation/${modelPath(id, v, DIR)}`;
  // Baked assets live outside git.
  it.runIf(existsSync(file('angsana', 0)))('models fit size and budget', async () => {
    for (const d of species) for (let v = 0; v < d.variantCount; v++) {
      const b = readFileSync(file(d.id, v));
      const m = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
      const s = SPECIES[d.id], tag = `${d.id}-${v} ${m.height.toFixed(1)}x${m.crown.toFixed(1)}`;
      expect(Math.abs(m.height / s.height - 1), tag).toBeLessThan(0.15);
      expect(Math.abs(m.crown / s.crown - 1), tag).toBeLessThan(0.2);
      expect(m.min[1]).toBeLessThan(-0.2);
      expect(m.lods.length).toBe(4);
      m.lods.forEach((l, i) => {
        expect(triCount(l)).toBeLessThanOrEqual([10500, 2500, 1200, 500][i]);
        for (const p of l.parts) expect(d.atlases).toContain(p.atlas);
      });
    }
  });
});
