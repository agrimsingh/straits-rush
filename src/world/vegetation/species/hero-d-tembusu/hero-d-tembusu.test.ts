import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES } from '../../core/catalog';
import { modelPath } from '../../core/model';
import { readModel } from '../../runtime/heroPack';
import { pickDefs } from '../../runtime/species';
import { species as older } from '../hero-b';
import { ID, species, TIERS } from './index';

describe('hero-d tembusu', () => {
  it('takes over from medium upward', () => {
    const all = [...older, ...species];
    expect(species).not.toContain(pickDefs(all, false, 0).get(ID));
    TIERS.forEach((t, i) => expect(pickDefs(all, false, t.minLevel).get(ID)).toBe(species[i]));
    expect(pickDefs(all, false, 3).get(ID)).toBe(species[species.length - 1]);
  });

  for (const t of TIERS) {
    const file = (v: number) => `public/__cursor/assets/vegetation/${modelPath(ID, v, t.dir)}`;
    // Baked assets live outside git.
    it.runIf(existsSync(file(0)))(`${t.name} models fit size and budget`, async () => {
      for (let v = 0; v < species[0].variantCount; v++) {
        const b = readFileSync(file(v));
        const m = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
        expect(Math.abs(m.height / SPECIES[ID].height - 1)).toBeLessThan(0.1);
        expect(Math.abs(m.crown / SPECIES[ID].crown - 1)).toBeLessThan(0.1);
        expect(Math.hypot((m.min[0] + m.max[0]) / 2, (m.min[2] + m.max[2]) / 2)).toBeLessThan(1.5);
        expect(m.min[1]).toBeLessThan(-0.2);
        expect(m.lods.length).toBe(4);
        m.lods.forEach((l, i) => {
          expect(triCount(l)).toBeLessThanOrEqual(t.cap[i]);
          for (const p of l.parts) {
            expect(species[0].atlases).toContain(p.atlas);
            if (!p.atlas.endsWith('leaves')) continue;
            let low = Infinity;
            for (let k = 1; k < p.geometry.position.length; k += 3) low = Math.min(low, p.geometry.position[k]);
            expect(low).toBeGreaterThan(5);
          }
        });
      }
    });
  }
});
