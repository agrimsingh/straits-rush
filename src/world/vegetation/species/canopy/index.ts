// Broadleaf canopy trees. Pure module: safe in workers and Node.
import { SPECIES } from '../../core/catalog';
import type { SpeciesDef } from '../../core/model';
import * as F from './forms';
import { BARK, LEAVES, buildTree, type Form } from './tree';

const ORDINARY = { tris: [8000, 2400, 640] as [number, number, number], wood: [1800, 550] as [number, number] };

const FORMS: Form[] = [
  {
    id: 'rain-tree', tris: [11900, 3400, 880], wood: [3500, 1000], size: [1.08, 0.92],
    trunk: { flare: 0.75, flareH: 0.6, lobes: 6, lobeAmp: 1.2, flute: 0.08, sharp: 1.6, sides: 18 },
    barkTint: [1.35, 1.32, 1.28], clear: 4.6, sway: 0.25, branchSway: 0.12, epi: 1,
    wind: [4, 0.15, 9], ao: [0.8, 0.32],
    leaf: { src: 'rain-tree', cover: 4.2, maxScale: 1.15, core: 0, flat: 0.45, droop: 0.3, shell: 0.55, jitter: 0.45, lodCover: [1.05, 0.7], lodTint: [1.12, 1.05] },
    grow: F.rainTree,
  },
  {
    ...ORDINARY, id: 'angsana',
    trunk: { flare: 1.4, flareH: 0.7, lobes: 6, lobeAmp: 1.3, flute: 0.4, sharp: 5, sides: 30 },
    barkTint: [1.05, 1.0, 0.98], clear: 3.8, sway: 0.3, branchSway: 0.14, epi: 0.35,
    wind: [3, 0.09, 7], ao: [1.0, 0.3],
    leaf: { src: 'angsana', cover: 6.5, maxScale: 1.5, flat: 0.3, droop: 0.55, hang: 0.25, shell: 0.5, jitter: 0.35, lodCover: [1.15, 0.95], lodTint: [1.05, 1.08] },
    grow: F.angsana,
  },
  {
    ...ORDINARY, id: 'tembusu',
    trunk: { flare: 0.5, flareH: 0.4, lobes: 5, lobeAmp: 0.8, flute: 0.05, sharp: 1.5, sides: 14 },
    barkTint: [0.62, 0.6, 0.6], clear: 4.2, sway: 0.25, branchSway: 0.1,
    wind: [3, 0.09, 6], ao: [0.9, 0.32],
    leaf: { src: 'tembusu', cover: 7.5, maxScale: 1.5, lodCover: [1.0, 0.72], lodTint: [1.07, 1.2], flat: 0.6, droop: 0.05, shell: 0.5, jitter: 0.4 },
    grow: F.tembusu,
  },
  {
    ...ORDINARY, id: 'yellow-flame',
    trunk: { flare: 0.45, flareH: 0.4, lobes: 5, lobeAmp: 0.7, flute: 0.04, sharp: 1.5, sides: 12 },
    barkTint: [1.1, 1.08, 1.05], clear: 3.8, sway: 0.28, branchSway: 0.12,
    wind: [2.5, 0.08, 6], ao: [0.9, 0.32],
    leaf: { src: 'yellow-flame', cover: 7, maxScale: 1.5, lodCover: [0.85, 0.78], lodTint: [1.03, 1.16], flat: 0.6, droop: 0.1, altW: 0.5, shell: 0.55, jitter: 0.35 },
    grow: F.yellowFlame,
  },
  {
    ...ORDINARY, id: 'sea-almond',
    trunk: { flare: 0.6, flareH: 0.45, lobes: 5, lobeAmp: 1.1, flute: 0.05, sharp: 2.5, sides: 15 },
    barkTint: [1.05, 1.02, 1.0], clear: 3.5, sway: 0.25, branchSway: 0.1,
    wind: [2.5, 0.09, 6], ao: [1.0, 0.32],
    leaf: { src: 'sea-almond', cover: 6.5, lodCover: [0.9, 0.72], lodTint: [1.05, 1.2], maxScale: 1.45, flat: 0.7, droop: 0.25, shell: 0.5, jitter: 0.3 },
    grow: F.seaAlmond,
  },
  {
    ...ORDINARY, id: 'mahogany',
    trunk: { flare: 0.45, flareH: 0.45, lobes: 5, lobeAmp: 0.8, flute: 0.04, sharp: 1.5, sides: 14 },
    barkTint: [1.25, 1.22, 1.18], clear: 5.5, sway: 0.22, branchSway: 0.08,
    wind: [4, 0.09, 7], ao: [1.1, 0.28],
    leaf: { src: 'mahogany', cover: 9, maxScale: 1.45, core: 0.25, lodTint: [1.15, 1.2], flat: 0.25, droop: 0.2, shell: 0.6, jitter: 0.35 },
    grow: F.mahogany,
  },
];

export const species: SpeciesDef[] = FORMS.map((f) => ({
  id: f.id, variantCount: SPECIES[f.id].variants, atlases: [BARK, LEAVES],
  build: (variant, atlas) => buildTree(f, variant, atlas),
}));
