// Packing plan for the single 2048² canopy foliage atlas.
// Rects are pixels from the top-left; `size` is the real extent in metres.
export interface CellPlan {
  name: string;
  kind: string; // spray recipe or epiphyte generator
  rect: [number, number, number, number];
  size: [number, number];
  lod?: boolean;
  hang?: boolean;
  fill?: number;
  flowers?: number;
}

type O = Partial<CellPlan>;
const c = (name: string, kind: string, x: number, y: number, w: number, h: number, m: number, o: O = {}): CellPlan =>
  ({ name, kind, rect: [x, y, w, h], size: [m, +((m * h) / w).toFixed(3)], ...o });
const near = (s: string, i: number, x: number, y: number, w: number, m: number, o: O = {}) => c(`${s}.cluster${i}`, s, x, y, w, w, m, o);
const far = (s: string, x: number, y: number, w: number, m: number, o: O = {}) => c(`${s}.lod-cluster0`, s, x, y, w, w, m, { lod: true, ...o });

// Top 672 px hold the hero tree; below are three rows of 384 px cells and a 224 px epiphyte strip.
const G = 384;
const grid: ((x: number, y: number) => CellPlan)[] = [
  (x, y) => near('angsana', 1, x, y, G, 1.3, { hang: true }),
  (x, y) => near('yellow-flame', 2, x, y, G, 1.2, { fill: 1 }),
  (x, y) => far('angsana', x, y, G, 3.0, { hang: true }),
  (x, y) => near('tembusu', 0, x, y, G, 1.25),
  (x, y) => near('tembusu', 1, x, y, G, 1.15, { fill: 1 }),
  (x, y) => far('tembusu', x, y, G, 2.7),
  (x, y) => near('yellow-flame', 0, x, y, G, 1.3, { flowers: 0.1 }),
  (x, y) => near('yellow-flame', 1, x, y, G, 1.3, { flowers: 0.9 }),
  (x, y) => far('yellow-flame', x, y, G, 2.9, { flowers: 0.3 }),
  (x, y) => near('sea-almond', 0, x, y, G, 1.4),
  (x, y) => c('epi.staghorn', 'staghorn', x, y, G, G, 1.6),
  (x, y) => far('sea-almond', x, y, G, 2.9),
  (x, y) => near('mahogany', 0, x, y, G, 1.3, { fill: 1.15 }),
  (x, y) => near('mahogany', 1, x, y, G, 1.3, { fill: 1.1 }),
  (x, y) => far('mahogany', x, y, G, 2.9, { fill: 1.1 }),
];

export const ATLASES: Record<string, { roughness: number; cells: CellPlan[] }> = {
  leaves: { roughness: 0.6, cells: [
    near('rain-tree', 0, 0, 0, 672, 1.7),
    near('rain-tree', 1, 672, 0, 672, 1.65),
    far('rain-tree', 1344, 0, 448, 3.6),
    c('angsana.cluster0', 'angsana', 1792, 0, 256, 448, 0.95, { hang: true }),
    c('epi.mat', 'mat', 1344, 448, 704, 224, 1.8),
    ...grid.map((f, i) => f((i % 5) * G, 672 + Math.floor(i / 5) * G)),
    c('epi.frond', 'frond', 1920, 672, 128, 512, 0.22),
    c('epi.frond1', 'frond', 1920, 1184, 128, 640, 0.2),
    c('sea-almond.cluster1', 'sea-almond', 0, 1824, 320, 224, 1.5),
    c('epi.nest', 'nest', 320, 1824, 320, 224, 1.5),
    c('epi.orchid', 'orchid', 640, 1824, 256, 224, 0.95),
    c('angsana.cluster2', 'angsana', 896, 1824, 288, 224, 1.3, {}),
    c('tembusu.cluster2', 'tembusu', 1184, 1824, 288, 224, 1.25),
    c('mahogany.cluster2', 'mahogany', 1472, 1824, 288, 224, 1.3, { fill: 1.1 }),
    c('rain-tree.lod-cluster1', 'rain-tree', 1760, 1824, 288, 224, 3.8, { lod: true }),
  ] },
};
