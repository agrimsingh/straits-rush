/** Roof terrace garden and frontage planting, drawn by the vegetation system. */
import { LANE_PLANTERS, lanePlanter, BEDS, BED_H, OX, OY, OZ, TERRACE, WING, type P2, type V3, bed, hash, resample, smoothLine, swt } from './layout';

const L = ([x, z]: P2): P2 => [x - OX, z - OZ];
const V = ([x, z]: P2, y: number): V3 => [x - OX, y, z - OZ];
const Y = TERRACE + BED_H;

const SPECIES: [string, number, number][] = [['frangipani', 4.5, 4.5], ['bucida', 6.5, 4.5], ['foxtail-palm', 7, 4], ['young-street-tree', 7.5, 4], ['red-sealing-wax-palm', 4.5, 3]];
const trees = BEDS.flatMap((b, i) => {
  if (b.w < 2) return [];
  const S = resample(smoothLine(b.spine, 3), 8);
  return (b.w > 3 ? [2, 4, 6] : [4]).map((k, j) => {
    const [species, h, c] = SPECIES[(i * 2 + j) % SPECIES.length];
    return { species, position: V(S[k], Y), height: h * (0.9 + 0.2 * hash(i, j)), crown: c };
  });
});

export default {
  frame: { origin: [OX, OY, OZ], rotationY: 0 },
  plants: trees,
  lawns: BEDS.map((b) => ({ polygon: bed(b.spine, b.w - 0.2, 12).map(L), y: Y, cover: 'lawn' })),
  fills: [
    ...BEDS.map((b, i) => ({ species: i % 2 ? 'mix-ground' : 'mix-shrub', polygon: bed(b.spine.slice(0, 2), b.w * 0.6, 8).map(L), y: Y, opts: { spacing: 1.8, max: 30 } })),
    ...LANE_PLANTERS.map((t) => ({ species: 'mix-shrub', polygon: lanePlanter(t, -0.2).map(L), y: 0.4, opts: { spacing: 1, max: 10, scale: [0.7, 1] as [number, number] } })),
  ],
  lines: [
    { species: 'hedge-low', points: [V(swt(15, -2.4), 0.5), V(swt(59, -2.4), 0.5)] },
    // deep hedge bed wrapping the service wing: tall at the wall, low in front
    { species: 'hedge-tall', points: [V(WING.P(1, 1.1), 0.35), V(WING.P(19.1, 1.1), 0.35), V(WING.P(19.1, -11.5), 0.35)], opts: { scale: [1.1, 1.3] } },
    { species: 'bed-layered', points: [V(WING.P(1, 2.4), 0.35), V(WING.P(20.4, 2.4), 0.35), V(WING.P(20.4, -11.5), 0.35)] },
  ],
};
