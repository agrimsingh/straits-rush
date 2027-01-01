// Planting around UOB Plaza, drawn by the vegetation system.
// Clumping palms stand in for the bamboo in the granite planters (kartaview-1880690169-f269).
import { BEDS, CLUMPS, FRAME, TREES } from './plan';
import { turn } from './shared-plan';

type P3 = [number, number, number];
const plants: { species: string; position: P3; height?: number; crown?: number; variant?: number }[] = [];
const lines: { species: string; points: P3[]; opts?: { spacing?: number } }[] = [];
const jit = (i: number) => { const s = Math.sin(i * 91.7) * 4375.85; return s - Math.floor(s); };

CLUMPS.forEach(([x, z, w, , r], i) => {
  const n = Math.max(2, Math.round(w / 1.05));
  for (let k = 0; k < n; k++) {
    const [[px, pz]] = turn([[-w / 2 + ((k + 0.5) / n) * w, 0]], r, x, z);
    plants.push({ species: 'golden-cane-palm', position: [px, 0.75, pz], height: 3.2 + jit(i * 13 + k) * 0.9, crown: 2.0, variant: k % 2 });
  }
});
for (const [x, z, w] of BEDS) lines.push({ species: 'hedge-low', points: [[x - w / 2 + 0.3, 0.45, z], [x + w / 2 - 0.3, 0.45, z]] });
TREES.forEach(([x, z], i) => plants.push({ species: 'tembusu', position: [x, 0.15, z], height: 8.5 + jit(i) * 1.5, crown: 6.5, variant: i % 2 }));
// shrubs in the gravel garden
for (const [x, z, h] of [[28, 13.5, 1.2], [33, 16, 1.0], [27.5, 20, 1.3], [31, 17.5, 0.9]]) plants.push({ species: 'broadleaf-cluster', position: [x, 0.45, z], height: h });
plants.push({ species: 'bucida', position: [30, 0.45, 19], height: 5 });

export default { frame: FRAME, plants, lines };
