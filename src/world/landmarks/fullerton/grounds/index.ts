import type { Part } from '../parts';
import bake from './bake';
import { grounds } from './grounds';

export const part: Part = {
  build: (b, lod) => {
    if (lod < 2) return b.bakePart('grounds', bake, () => grounds(b));
    // The far silhouette stays in the shared mesh; the empty part tells the baker to skip it.
    b.bakePart('grounds', bake, () => {});
    grounds(b);
  },
};
