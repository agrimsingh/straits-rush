import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES } from '../../core/catalog';
import { modelPath } from '../../core/model';
import { readModel } from '../../runtime/heroPack';
import { CITY, HIGH, HIGH_DIR, ID, species } from './index';
import { HABITS, growTree } from './tools/grow';
import { LEAF_CAP, cull } from './tools/cards';
import { growForm } from './tools/forms';
import { GROVE_KINDS } from './tools/grove';
import { growFrame } from './tools/frame';
import { RICH, RICH_HIGH } from './tools/rich';
import { KINDS } from './tools/tree';

const file = (v: number) => `public/__cursor/assets/vegetation/${modelPath(ID, v)}`;

describe('hero-a trees', () => {
  it('matches the catalog', () => {
    expect(species[0].variantCount).toBe(SPECIES[ID].variants);
    expect(species[0].baked).toBe(true);
  });

  it('grows a connected skeleton with several branch orders', () => {
    expect(HABITS.length).toBe(SPECIES[ID].variants);
    const { n } = growTree(0);
    expect(n.every((q, i) => !i || (q.parent < i && q.r > 0 && q.p.every(Number.isFinite)))).toBe(true);
    expect(Math.max(...n.map((q) => q.order))).toBeGreaterThanOrEqual(4);
  });

  // Baked assets live outside git.
  it.runIf(existsSync(file(0)))('has valid baked models', async () => {
    for (let v = 0; v < SPECIES[ID].variants; v++) {
      const b = readFileSync(file(v));
      const m = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
      expect(Math.abs(m.height / SPECIES[ID].height - 1)).toBeLessThan(0.15);
      expect(Math.abs(m.crown / SPECIES[ID].crown - 1)).toBeLessThan(0.15);
      expect(m.min[1]).toBeLessThan(-0.2);
      const cap = [30000, 10000, 3500, 600];
      expect(m.lods.length).toBe(4);
      m.lods.forEach((l, i) => {
        expect(triCount(l)).toBeLessThanOrEqual(cap[i]);
        for (const p of l.parts) {
          expect(species[0].atlases).toContain(p.atlas);
          expect(p.geometry.position.every(Number.isFinite) && p.geometry.normal.every(Number.isFinite)).toBe(true);
        }
      });
    }
  });
});

describe('hero-a city rebuilds', () => {
  it('override catalog species in place', () => {
    for (const [id, atlas] of CITY) {
      const d = species.find((q) => q.id === id)!, K = [...RICH, ...GROVE_KINDS].find((q) => q.id === id)!;
      expect(d.hero && d.baked).toBe(true);
      expect(d.variantCount).toBe(SPECIES[id].variants);
      expect(K.habits.length).toBe(SPECIES[id].variants);
      expect(K.atlas).toBe(atlas);
    }
  });

  it('keeps leaf area within the runtime cost targets', () => {
    for (const K of [...KINDS, ...RICH, ...RICH_HIGH]) K.leaf.forEach((a, i) => expect(a).toBeLessThanOrEqual(LEAF_CAP[i]));
    expect(cull([5, 1, 3, 2, 4], (x) => x, () => 1, 0.2, 3)).toEqual([5, 3, 4]);
  });

  it('grows connected skeletons for the second wave', () => {
    for (const K of GROVE_KINDS) {
      const { n } = growForm(0, K.habits[0]);
      expect(n.every((q, i) => !i || (q.parent < i && q.r > 0 && q.p.every(Number.isFinite)))).toBe(true);
      expect(n.some((q) => q.twig)).toBe(true);
    }
  });

  it('keeps only the low-tier rain tree and forks repeatedly', () => {
    expect(species.filter((q) => q.id === 'rain-tree').map((q) => q.minLevel ?? 0)).toEqual([0]);
    expect(RICH.some((q) => q.id === 'rain-tree')).toBe(false);
    for (const K of RICH) {
      const F = growFrame(K.habits[0]);
      expect(F.limbs.length).toBeGreaterThanOrEqual(5);
      expect(F.sites.length).toBeGreaterThan(100);
      expect(Math.max(...F.T.n.map((q) => q.order))).toBeGreaterThanOrEqual(4);
    }
  });

  it('adds richer versions from the high tier up', () => {
    for (const [id, atlas] of HIGH) {
      const d = species.find((q) => q.id === id && q.minLevel)!, K = RICH_HIGH.find((q) => q.id === id)!;
      expect([d.minLevel, d.modelDir, K.atlas]).toEqual([2, HIGH_DIR, atlas]);
      expect(K.budget[0]).toBeGreaterThan(RICH.find((q) => q.id === id)!.budget[0]);
    }
  });

  for (const [id, , dir] of [...CITY.map(([id, a]) => [id, a, ''] as const), ...HIGH.map(([id, a]) => [id, a, HIGH_DIR] as const)]) {
    const path = (v: number) => `public/__cursor/assets/vegetation/${modelPath(id, v, dir || undefined)}`;
    it.runIf(existsSync(path(0)))(`${dir || 'medium'} ${id} models fit size and budget`, async () => {
      const d = species.find((q) => q.id === id && (q.modelDir ?? '') === dir)!, cap = dir ? [45000, 12000, 4000, 900] : GROVE_KINDS.some((q) => q.id === id) ? [13000, 6000, 2500, 600] : [30000, 8000, 3000, 600];
      for (let v = 0; v < SPECIES[id].variants; v++) {
        const b = readFileSync(path(v));
        const m = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
        expect(Math.abs(m.height / SPECIES[id].height - 1)).toBeLessThan(0.1);
        expect(Math.abs(m.crown / SPECIES[id].crown - 1)).toBeLessThan(0.1);
        expect(Math.hypot((m.min[0] + m.max[0]) / 2, (m.min[2] + m.max[2]) / 2)).toBeLessThan(1.5);
        expect(m.lods.length).toBe(4);
        m.lods.forEach((l, i) => {
          expect(triCount(l)).toBeLessThanOrEqual(cap[i]);
          for (const p of l.parts) expect(d.atlases).toContain(p.atlas);
        });
      }
    });
  }
});
