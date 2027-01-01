import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES } from '../../core/catalog';
import { modelPath } from '../../core/model';
import { readModel } from '../../runtime/heroPack';
import { pickDefs } from '../../runtime/species';
import { ATLASES, IDS, species, TIERS, TREES, VARIANTS } from './index';

describe('hero-d corridor trees', () => {
  for (const id of IDS) {
    it(`${id} loads from medium upward`, () => {
      expect(SPECIES[id].variants).toBe(VARIANTS);
      expect(pickDefs(species, false, 0).get(id)).toBeUndefined();
      for (const t of TIERS) expect(pickDefs(species, false, t.minLevel).get(id)?.modelDir).toBe(t.dir);
    });

    for (const t of TIERS) {
      const file = (v: number) => `public/__cursor/assets/vegetation/${modelPath(id, v, t.dir)}`;
      // Baked assets live outside git.
      it.runIf(existsSync(file(0)))(`${id} ${t.name} models fit size, clearance and budget`, async () => {
        for (let v = 0; v < VARIANTS; v++) {
          const b = readFileSync(file(v));
          const m = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
          expect(Math.abs(m.height / SPECIES[id].height - 1)).toBeLessThan(0.1);
          expect(Math.abs(m.crown / SPECIES[id].crown - 1)).toBeLessThan(0.1);
          expect(Math.hypot((m.min[0] + m.max[0]) / 2, (m.min[2] + m.max[2]) / 2)).toBeLessThan(1);
          expect(m.min[1]).toBeLessThan(-0.2);
          expect(m.lods.length).toBe(4);
          m.lods.forEach((l, i) => {
            expect(triCount(l)).toBeLessThanOrEqual(TREES[id].cap[t.name][i]);
            for (const p of l.parts) {
              expect(ATLASES).toContain(p.atlas);
              if (!p.atlas.endsWith('leaves')) continue;
              let low = Infinity;
              for (let k = 1; k < p.geometry.position.length; k += 3) low = Math.min(low, p.geometry.position[k]);
              expect(low).toBeGreaterThan(TREES[id].clear - 0.3);
            }
          });
        }
      });
    }
  }
});
