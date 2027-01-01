// Trees and hedges around OCBC Centre, drawn by the vegetation system.
import { BED_TOP, BEDS, FRAME, HALL, ISLANDS, LINK, TREES, east } from './plan';

type P3 = [number, number, number];
const plants: { species: string; position: P3; height?: number; crown?: number; variant?: number; scale?: number }[] = [];
const lines: { species: string; points: P3[]; opts?: { spacing?: number } }[] = [];

for (const [x, z, w, d] of BEDS) {
  const rows = Math.max(1, Math.floor(Math.min(w, d) / 2));
  for (let i = 0; i < rows; i++) {
    const o = ((i + 0.5) / rows - 0.5) * Math.min(w, d), y = BED_TOP;
    lines.push({ species: d < 2.5 ? 'hedge-low' : i % 2 ? 'mix-shrub' : 'hedge-low', points: w > d ? [[x - w / 2 + 0.4, y, z + o], [x + w / 2 - 0.4, y, z + o]] : [[x + o, y, z - d / 2 + 0.4], [x + o, y, z + d / 2 - 0.4]] });
  }
}
// species, height and crown for each entry of TREES
const KIND: [string, number, number][] = [['angsana', 15, 12], ['tembusu', 15, 12], ['angsana', 17, 14], ['tembusu', 16, 12], ['tembusu', 12, 9], ['angsana', 17, 13], ['angsana', 14, 11]];
TREES.forEach(([x, z], i) => { const [species, height, crown] = KIND[i]; plants.push({ species, position: [x, BED_TOP, z], height, crown, variant: i % 2 }); });
// spreading trees, palms and clipped shrubs in front of the link (kartaview-1877593977-f226)
const y = HALL.floor + 0.1;
for (const o of [-2.8, 2.6]) plants.push({ species: 'golden-cane-palm', position: [LINK.door + o, HALL.floor, LINK.z - 1.6], height: 4.4, variant: o > 0 ? 1 : 0 });
ISLANDS.forEach(([x, z, r], i) => {
  plants.push(i ? { species: 'sea-almond', position: [x, y, z + 0.4], height: 7, crown: 8, variant: 1 } : { species: 'bucida', position: [x, y, z + 0.4], height: 6.4, crown: 6.5, variant: 0 });
  plants.push({ species: 'golden-cane-palm', position: [x + (i ? -1.2 : 1.2), y, z + 1.1], height: 3.6, variant: i });
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; plants.push({ species: 'hero-shrub', position: [x + Math.cos(a) * (r - 0.7), y, z + Math.sin(a) * (r - 0.7)], scale: 1.25, variant: k % 3 }); }
});
for (const [x, z] of east([[14.5, -24], [14.5, 14], [14.5, 28], [-4, 38]])) plants.push({ species: 'alexandra-palm', position: [x, 0, z], height: 8 });
for (const x of [-40, -28, -16, -4]) plants.push({ species: 'sea-almond', position: [x, 0.5, 85.6], height: 8, crown: 6 });

export default { frame: FRAME, plants, lines };
