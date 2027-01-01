// Contents of the foliage atlases: large angsana sprays for the hero spreading tree, small
// clusters for the city angsana and yellow flame (tufts.ts), and the mixed grove sprays of sprays2.ts.
import { SPRAYS, buildCluster, buildSpray, type Cell } from './sprays';
import { GROVE } from './sprays2';
import { FINE_TUFTS, LEAF_TUFTS } from './tufts';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export const ATLASES: Record<string, { scan: string; cells: Cell[] }> = {
  spreading: {
    scan: 'LeafSet004',
    cells: range(16).map((k) => {
      const near = k < SPRAYS, c = k - SPRAYS;
      return { id: near ? `cluster${k}` : `lod-cluster${c}`, set: 'angsana', lod: near ? 0 : c < 4 ? 1 : 2, hang: near ? k >= 6 : c === 3, make: (a) => (near ? buildSpray(k, a) : buildCluster(c, a)) };
    }),
  },
  fine: { scan: 'LeafSet022', cells: FINE_TUFTS },
  tufts: { scan: 'LeafSet004', cells: LEAF_TUFTS },
  grove: { scan: 'LeafSet022', cells: GROVE },
};
