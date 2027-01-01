// Street trees, hedges and court planters, drawn by the vegetation system.
import { BEDS, FRAME, POTS, TREES } from './plan';

type P3 = [number, number, number];
const plants: { species: string; position: P3; height?: number; crown?: number; variant?: number }[] = [];
const lines: { species: string; points: P3[]; opts?: { spacing?: number } }[] = [];

for (const [x0, z0, x1, z1] of BEDS) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongZ = z1 - z0 > x1 - x0;
  const seg = (o: number): P3[] => alongZ ? [[cx + o, 0.3, z0 + 0.5], [cx + o, 0.3, z1 - 0.5]] : [[x0 + 0.5, 0.3, cz + o], [x1 - 0.5, 0.3, cz + o]];
  if (alongZ) { lines.push({ species: 'hedge-low', points: seg(-0.6) }); lines.push({ species: 'mix-shrub', points: seg(0.6) }); }
  else lines.push({ species: cz > 0 ? 'mix-shrub' : 'hedge-low', points: seg(0) });
}
TREES.forEach(([x, z], i) => {
  const east = x > 50;
  plants.push({ species: i % 3 ? 'tembusu' : 'sea-almond', position: [x, 0.3, z], height: east ? 11 + (i % 4) : 6.5 + (i % 3) * 0.6, crown: east ? 7.5 : 4.5, variant: i % 3 });
});
POTS.forEach(([x, z], i) => plants.push({ species: 'frangipani', position: [x, 0.9, z], height: 3.6, crown: 3, variant: i % 3 }));

export default { frame: FRAME, plants, lines };
