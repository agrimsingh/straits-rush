// Planting in the beds and terrace planters of One Fullerton, drawn by the vegetation system.
import { ORIGIN, oneF, type V } from '../plan';
import { BEDS, KERB, KERB_O, L, P3, SOUTH_WALL, SOUTH_WALL_H, TENANCIES, TERRACE_O, hash, offsetLine } from './layout';

const line = (pts: V[], y: number) => pts.map((p) => P3(p[0], y, p[1]));
const inner = offsetLine(SOUTH_WALL, -0.9), deep = offsetLine(SOUTH_WALL, -2.0);
const mix = ['ixora', 'broadleaf-cluster', 'ornamental-grass', 'ti-plant', 'heliconia'];

export default {
  frame: { origin: ORIGIN, rotationY: 0 },
  plants: [
    ...deep.filter((_, i) => i > 6 && i % 2 === 0).map((p, i) => ({ species: mix[i % mix.length], position: P3(p[0], SOUTH_WALL_H - 0.15, p[1]), height: 0.9 + 0.6 * hash(i) })),
    ...[14, 24, 33].map((i) => ({ species: 'golden-cane-palm', position: P3(deep[i][0], SOUTH_WALL_H - 0.15, deep[i][1]), height: 2.4 })),
    ...BEDS.flatMap(([a, b, o]) => [0.25, 0.75].map((t, i) => ({ species: i ? 'broadleaf-cluster' : 'red-sealing-wax-palm', position: P3(a + (b - a) * t, 0.55, o), height: i ? 1.1 : 2.6 }))),
  ],
  lines: [
    { species: 'hedge-low', points: line(inner.slice(5), SOUTH_WALL_H - 0.15), opts: { scale: [0.7, 0.9] as [number, number] } },
    ...KERB.map(([a, b]) => ({ species: 'ornamental-grass', points: line([[a + 0.4, (KERB_O + L.clad) / 2 + 0.1], [b - 0.4, (KERB_O + L.clad) / 2 + 0.1]], 0.42), opts: { spacing: 0.7, scale: [0.5, 0.7] as [number, number] } })),
    // Lit at night by the shared fittings over each planter in ground.ts.
    ...TENANCIES.flatMap((t, i) => {
      const mid = (t.s0 + t.s1) / 2;
      return [[t.s0 + 0.3, mid - 1.6], [mid + 1.6, t.s1 - 0.3]].map(([a, b]) => ({
        species: i % 3 === 1 ? 'ixora' : 'hedge-low', points: line([[a, TERRACE_O - 0.3], [b, TERRACE_O - 0.3]], 0.55),
        opts: i % 3 === 1 ? { spacing: 0.8, scale: [0.5, 0.6] as [number, number] } : { scale: [0.6, 0.7] as [number, number] },
      }));
    }),
  ],
  fills: [{ species: 'groundcover', polygon: [...inner.slice(6), ...offsetLine(SOUTH_WALL, -2.8).slice(6).reverse()].map((p) => oneF.at(p[0], p[1])), y: SOUTH_WALL_H - 0.15 }],
};
