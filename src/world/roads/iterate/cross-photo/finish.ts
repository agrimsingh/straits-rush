// Photographic finish over the fitted Cross Street streetscape: lower weathered kerbs, coated metal walkways,
// uneven planting and varied young trees. Layout, masks, collision and crowds stay as fitted.
import type * as THREE from 'three';
import type { Buf, G } from '../../../lookdev/stretch/dress/geo';
import { SPECIES, type SpeciesId } from '../../../vegetation/core/catalog';
import type { Finish, Fit } from '../cross-fit/site';
import type { Bed, Strip, Walk } from '../cross-fit/structures';
import { loadSheet, photoSurfaces, tune } from './material';
import { photoVariant } from './plan';
import { Path, Planting } from './planting';
import * as W from './works';

const TONES: W.Tone[] = [
  { kerb: 0.2, lift: 0.07, white: 0xa9a69e, black: 0x3a3a3a, frame: 0.5, soffit: 0.3, light: 1.0 },
  { kerb: 0.18, lift: 0.05, white: 0x9c998f, black: 0x3e3d3b, frame: 0.65, soffit: 0.45, light: 0.95 },
];

// Species, variant, height and crown of each young tree on the verge toward South Bridge Road.
const TREES: [SpeciesId, number, number, number][] = [
  ['young-street-tree', 1, 6.8, 3.6],
  ['sterculia', 1, 7.6, 4.6],
  ['hopea', 0, 8.2, 4.2],
  ['sterculia', 0, 6.2, 3.2],
];

export async function finish(variant = photoVariant): Promise<Finish> {
  const sheet = await loadSheet();
  const tone = TONES[variant - 1] ?? TONES[0], plants = new Planting(variant === 2);
  return {
    walkway(f: Fit, g: G, o: Walk, draw: () => void) { const from = g.b.n; draw(); W.walkway(f, g, o, from, tone); },
    plinth: (f: Fit, g: G, st: Strip) => W.plinth(f, g, st, tone),
    bed: (f: Fit, g: G, st: Strip, o: Bed) => W.bed(f, g, st, o, tone, plants),
    pave: (g: G, st: Strip, mat: number, h: number, line?: number) => W.pave(g, st, mat, h, line),
    mass(st: Strip, h: number) { plants.scatter(new Path(st), 0, [h * 0.6, h]); },
    laid(f: Fit) {
      let k = 0;
      f.veg = f.veg.filter((p) => {
        if (p.species !== 'young-street-tree') return true;
        const [sp, v, h, c] = TREES[k++ % TREES.length], I = SPECIES[sp], s = h / I.height;
        // Roots sit in the lowered bed.
        plants.put(sp, [p.position[0], p.position[1] - 0.12, p.position[2]], s, c / (I.crown * s), v, k * 2.1);
        return false;
      });
      for (const b of f.bufs()) W.furniture(b);
    },
    lit: (b: Buf, f: Fit) => W.relight(b, f.roofs, tone),
    material: (m: THREE.Material) => photoSurfaces(m, sheet),
    plants: plants.list,
    dispose: () => sheet.tex.dispose(),
  };
}

if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__crossPhoto = { tune: tune.value };
