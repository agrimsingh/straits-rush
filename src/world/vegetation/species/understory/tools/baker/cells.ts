// Packing plan for the single 2048² understory foliage atlas.
// `size` is the nominal extent in metres; `single` cells hold one leaf and skip margin fit jitter.
export interface CellPlan {
  name: string; kind: string; v: number;
  rect: [number, number, number, number];
  size: [number, number];
  /** 0 = root at origin, 1 = centre. */
  anchor?: number;
  lod?: boolean;
  strip?: boolean;
}
type Row = [name: string, kind: string, v: number, w: number, h: number, m: number, o?: Partial<CellPlan>];

const spray = (name: string, kind: string, v: number, m = 0.55, px = 288): Row => [name, kind, v, px, px, m];
const lod = (name: string, kind: string, v: number, m = 1.0, px = 192): Row => [`lod-cluster.${name}`, kind, v, px, px, m, { lod: true }];

const ROWS: Row[] = [
  spray('murraya0', 'murraya', 0, 0.5, 320), spray('murraya1', 'murraya', 1, 0.5, 320),
  spray('syzygium0', 'syzygium', 0, 0.55), spray('syzygium1', 'syzygium', 1, 0.55, 256),
  spray('boug0', 'boug', 0, 0.65, 320), spray('boug1', 'boug', 1, 0.65), spray('boug2', 'boug', 2, 0.65, 256), spray('bougleaf', 'boug', 3, 0.6, 256),
  spray('ixora0', 'ixora', 0, 0.5, 320), spray('ixora1', 'ixora', 1, 0.5, 256), spray('ixora2', 'ixora', 2, 0.5, 256),
  spray('duranta', 'duranta', 0, 0.5, 256), spray('purple', 'purple', 0, 0.55, 256),
  spray('hibiscus', 'hibiscus', 0, 0.6, 256), spray('hibiscus1', 'hibiscus', 1, 0.6, 256),
  spray('bloom0', 'bloom', 0, 0.4, 256), spray('bloom1', 'bloom', 1, 0.4, 256), spray('bloom2', 'bloom', 2, 0.4, 256),
  ['split', 'split', 0, 320, 368, 0.75, { strip: true }],
  ['alocasia', 'alocasia', 0, 288, 368, 0.7, { strip: true }],
  ['heart', 'heart', 0, 240, 288, 0.42, { strip: true }],
  ['heartlime', 'heart', 1, 192, 224, 0.36, { strip: true }],
  ['ti0', 'ti', 0, 112, 320, 0.17, { strip: true }], ['ti1', 'ti', 1, 112, 320, 0.17, { strip: true }], ['ti2', 'ti', 2, 112, 320, 0.17, { strip: true }],
  ['heli', 'heli', 0, 128, 352, 0.2, { strip: true }],
  ['helif0', 'helif', 0, 112, 224, 0.16, { strip: true }], ['helif1', 'helif', 1, 112, 224, 0.16, { strip: true }],
  ['fern0', 'fern', 0, 128, 448, 0.2, { strip: true }], 
  ['turf0', 'turf', 0, 320, 192, 0.6], ['turf1', 'turf', 1, 288, 176, 0.6], ['turf2', 'turf', 2, 256, 160, 0.6],
  ['plumes0', 'plumes', 0, 288, 352, 0.8], ['plumes1', 'plumes', 1, 256, 288, 0.7],
  ['creeper', 'creeper', 0, 288, 288, 0.8], ['scrub', 'scrub', 0, 288, 288, 0.9],
  ['stem', 'stem', 0, 64, 128, 0.05, { strip: true }],
  // Full foliage masses for inner fill and distant levels.
  ['mass.green', 'mass', 0, 320, 192, 1.4, { lod: true }], ['mass.green1', 'mass', 1, 320, 192, 1.4, { lod: true }],
  ['mass.bed0', 'mass', 2, 288, 176, 1.6, { lod: true }], ['mass.bed1', 'mass', 3, 288, 176, 1.6, { lod: true }],
  ['mass.bed2', 'mass', 4, 288, 176, 1.6, { lod: true }], ['mass.bed3', 'mass', 5, 288, 176, 1.6, { lod: true }],
  ['mass.bed4', 'mass', 6, 288, 176, 1.6, { lod: true }], ['mass.bed5', 'mass', 7, 288, 176, 1.6, { lod: true }],
  // Denser composites for distant levels.
  lod('murraya', 'murraya', 0, 0.9), lod('syzygium', 'syzygium', 1, 1.0),
  lod('boug0', 'boug', 0, 1.1), lod('boug1', 'boug', 1, 1.1, 192), lod('boug2', 'boug', 2, 1.1, 192),
  lod('ixora0', 'ixora', 0, 0.85), lod('ixora1', 'ixora', 1, 0.85, 192), lod('ixora2', 'ixora', 2, 0.85, 192),
  lod('duranta', 'duranta', 0, 0.85, 128), lod('purple', 'purple', 0, 0.9, 128),
  lod('hibiscus', 'hibiscus', 0, 1.0, 160), lod('hibiscus1', 'hibiscus', 1, 1.0, 128),
  lod('bloom0', 'bloom', 0, 0.7, 160), lod('bloom1', 'bloom', 1, 0.7, 160), lod('bloom2', 'bloom', 2, 0.7, 160),
  
  lod('split', 'clump', 0, 1.2), lod('alocasia', 'clump', 1, 1.2), lod('heart', 'clump', 2, 0.9, 192), lod('heartlime', 'clump', 3, 0.8, 128),
  ['lod-cluster.ti0', 'tihead', 0, 160, 224, 0.7, { lod: true }], ['lod-cluster.ti1', 'tihead', 1, 160, 224, 0.7, { lod: true }], ['lod-cluster.ti2', 'tihead', 2, 160, 224, 0.7, { lod: true }],
  ['lod-cluster.heli0', 'helistand', 0, 192, 288, 0.8, { lod: true }], ['lod-cluster.heli1', 'helistand', 1, 192, 288, 0.8, { lod: true }],
  ['lod-cluster.fern', 'fernstand', 0, 256, 160, 1.1, { lod: true }],
];

/** Bottom-left skyline packer, tallest first. */
function pack(rows: Row[]): CellPlan[] {
  const N = 2048, step = 16, sky = new Array(N / step).fill(0);
  const order = rows.slice().sort((a, b) => Math.max(b[3], b[4]) - Math.max(a[3], a[4]) || b[3] * b[4] - a[3] * a[4]);
  return order.map(([name, kind, v, w, h, m, o]) => {
    const k = w / step; let best = -1, by = 1e9;
    for (let x = 0; x + k <= sky.length; x++) {
      let y = 0; for (let i = 0; i < k; i++) y = Math.max(y, sky[x + i]);
      if (y < by) { by = y; best = x; }
    }
    if (by + h > N) throw new Error('atlas full at ' + name);
    for (let i = 0; i < k; i++) sky[best + i] = by + h;
    return { name, kind, v, rect: [best * step, by, w, h], size: [m, (m * h) / w], ...o };
  });
}
export const atlasArea = ROWS.reduce((s, r) => s + r[3] * r[4], 0) / (2048 * 2048);
export const ATLASES = { leaves: { roughness: 0.5, cells: pack(ROWS) } };
