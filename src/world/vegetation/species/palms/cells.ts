/** Atlas layout shared by the runtime generators and the offline baker. Pure data. */
import type { AtlasCell, AtlasManifest } from '../../core/model';

export const LEAVES = 'palms/leaves';
export const BARK = 'palms/bark';
export const ATLAS_PX = 2048;
export const BARK_PX = 1024;
export const PAD = 8;

/**
 * Half-frond cells are authored unsheared: s = 0 on the rachis, +s along the leaflets, +t along the rachis.
 * Leaflets stay inside their band, so any run of bands cuts out cleanly as its own card.
 */
export const BANDS = 3;

export interface FrondCell { name: string; lenM: number; spanM: number; taper: number }
const fc = (name: string, lenM: number, spanM: number, taper = 0.06): FrondCell => ({ name, lenM, spanM, taper });

export const FROND_CELLS: FrondCell[] = [
  fc('royal0', 2.6, 0.8), fc('royal1', 2.6, 0.8),
  fc('fox0', 2.2, 0.6), fc('fox1', 2.2, 0.6),
  fc('alex', 2.3, 0.68), fc('silver', 2.3, 0.68),
  fc('coco0', 3.0, 0.9), fc('coco1', 3.0, 0.9),
  fc('cane', 1.8, 0.46), fc('mac', 1.8, 0.44),
  fc('old', 2.4, 0.7),
];
export const FROND: Record<string, FrondCell> = Object.fromEntries(FROND_CELLS.map((c) => [c.name, c]));
/** Leaflet reach envelope inside a section. */
export const reach = (c: FrondCell, t: number) => 0.98 * (1 - c.taper * Math.abs(2 * t - 1) ** 2);

export type Px = [number, number, number, number];
export interface Slot { name: string; px: Px; sizeM: [number, number]; pivot: [number, number] }
const slot = (name: string, x: number, y: number, w: number, h: number, sizeM: [number, number], pivot: [number, number] = [0.5, 0.04]): Slot =>
  ({ name, px: [x + PAD, y + PAD, w - 2 * PAD, h - 2 * PAD], sizeM, pivot });

const N = FROND_CELLS.length, FH = 1024;
export const SLOTS: Slot[] = [
  // Narrow across s on purpose: nearly all frond detail runs across the leaflets.
  ...FROND_CELLS.map((c, i) => {
    const x0 = Math.round((i * ATLAS_PX) / N), x1 = Math.round(((i + 1) * ATLAS_PX) / N);
    return slot(c.name, x0, ATLAS_PX - FH, x1 - x0, FH, [c.spanM, c.lenM], [0, 0]);
  }),
  // Ravenala paddles, midrib at s = 0.5.
  slot('paddle0', 0, 0, 288, 1024, [0.8, 2.9], [0.5, 0]),
  slot('paddle1', 288, 0, 288, 1024, [0.8, 2.9], [0.5, 0]),
  slot('paddle2', 576, 0, 288, 1024, [0.8, 2.9], [0.5, 0]),
  // Frangipani.
  slot('ros0', 864, 640, 384, 384, [0.85, 0.85], [0.5, 0.5]),
  slot('ros1', 1248, 640, 384, 384, [0.85, 0.85], [0.5, 0.5]),
  slot('side0', 1632, 704, 416, 320, [0.98, 0.75], [0.5, 0.1]),
  slot('leaf0', 1632, 352, 128, 352, [0.13, 0.4], [0.5, 0]),
  // Fan palm.
  slot('fan0', 864, 192, 448, 448, [1.7, 1.7], [0.5, 0.46]),
  // Flowers and fruit.
  slot('bloom0', 1312, 416, 224, 224, [0.32, 0.32], [0.5, 0.5]),
  slot('bloom1', 1312, 192, 224, 224, [0.32, 0.32], [0.5, 0.06]),
  slot('leaf1', 1536, 352, 96, 288, [0.11, 0.37], [0.5, 0]),
  slot('bract', 1760, 544, 288, 160, [0.6, 0.32], [0.02, 0.25]),
  slot('nuts', 1760, 352, 288, 192, [0.9, 0.59], [0.5, 0.96]),
  slot('spike', 1536, 0, 256, 352, [0.75, 1.05], [0.5, 0.98]),
  // Bucida.
  slot('buc0', 1792, 96, 256, 256, [1.0, 1.0], [0.5, 0.45]),
  slot('buc1', 864, 0, 224, 192, [1.15, 1.0], [0.5, 0.1]),
  // Dense low-LOD clumps.
  slot('lod-cluster0', 1088, 0, 224, 192, [1.9, 1.62], [0.5, 0.35]),
  slot('lod-cluster1', 1312, 0, 224, 192, [1.9, 1.62], [0.5, 0.45]),
  slot('dead', 1792, 0, 256, 96, [1.6, 0.56], [0, 0.5]),
];

/** Bark strips run the full height and tile in v; each tiles in u within its own strip. */
export interface Strip { name: string; x: number; w: number; sizeM: [number, number] }
export const STRIP_PAD = 6;
const STRIPS: [string, number, number, number][] = [
  ['royal', 192, 1.8, 4.5], ['ringed', 144, 0.85, 3.0], ['coco', 176, 1.05, 3.2], ['culm', 80, 0.25, 1.6],
  ['grey', 160, 0.75, 2.6], ['fibre', 80, 0.6, 1.2], ['sheath', 64, 0.6, 1.6], ['red', 64, 0.3, 1.2], ['skin', 64, 0.4, 1.0],
];
export const BARK_STRIPS: Strip[] = (() => {
  let x = 0;
  return STRIPS.map(([name, w, mw, mh]) => { const s: Strip = { name, x: x + STRIP_PAD, w: w - 2 * STRIP_PAD, sizeM: [mw, mh] }; x += w; return s; });
})();

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
export function leafCell(s: Slot): AtlasCell {
  const [x, y, w, h] = s.px, k = 1 / ATLAS_PX;
  return { rect: [r6(x * k), r6(y * k), r6((x + w) * k), r6((y + h) * k)], pivot: s.pivot, sizeM: s.sizeM };
}
export function barkCell(s: Strip): AtlasCell {
  return { rect: [r6(s.x / BARK_PX), 0, r6((s.x + s.w) / BARK_PX), 1], pivot: [0.5, 0], sizeM: s.sizeM };
}
/** Layout-derived manifests; used for tests and if a manifest lacks a cell. */
export const FALLBACK: Record<string, AtlasManifest> = {
  [LEAVES]: { id: LEAVES, kind: 'foliage', size: [ATLAS_PX, ATLAS_PX], roughness: 0.55, meanAlbedo: [0.06, 0.1, 0.03], cells: Object.fromEntries(SLOTS.map((s) => [s.name, leafCell(s)])) },
  [BARK]: { id: BARK, kind: 'bark', size: [BARK_PX, BARK_PX], roughness: 0.85, tiling: true, tileM: [1, 3], meanAlbedo: [0.16, 0.15, 0.13], cells: Object.fromEntries(BARK_STRIPS.map((s) => [s.name, barkCell(s)])) },
};

/** Typical opaque fraction of each leaf cell, used to match leaf area across LODs when the manifest has no stats. */
export const COVER: Record<string, number> = { 'royal0': 0.45, 'royal1': 0.39, 'fox0': 0.45, 'fox1': 0.47, 'alex': 0.50, 'silver': 0.43, 'coco0': 0.51, 'coco1': 0.40, 'cane': 0.47, 'mac': 0.49, 'old': 0.40, 'paddle0': 0.92, 'paddle1': 0.91, 'paddle2': 0.89, 'ros0': 0.39, 'ros1': 0.35, 'side0': 0.31, 'leaf0': 0.63, 'fan0': 0.35, 'bloom0': 0.26, 'bloom1': 0.22, 'leaf1': 0.63, 'bract': 0.29, 'nuts': 0.55, 'spike': 0.34, 'buc0': 0.36, 'buc1': 0.29, 'lod-cluster0': 0.38, 'lod-cluster1': 0.43, 'dead': 0.27 };
