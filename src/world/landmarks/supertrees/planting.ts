// Undergrowth in the planter rings and islands, drawn by the vegetation system.
import { apronR, BED_Y, BEDS, doorAngle, plazaDist, RING_Y } from './beds';
import { circle, SHAPES } from './shape';
import { ORIGIN, SITES } from './sites';

const RING = {
  grove: ['fern-clump', 'ornamental-grass', 'ti-plant', 'broadleaf-cluster', 'fern-clump'],
  golden: ['ornamental-grass', 'ti-plant', 'broadleaf-cluster'],
  silver: ['ornamental-grass', 'ti-plant', 'groundcover'],
};

const plants: { species: string; position: number[]; height: number }[] = [];
SITES.forEach((t, i) => {
  const r = SHAPES[t.h].foot + (t.cluster === 'grove' ? 0.8 : 0.6), n = Math.round(r * 5), list = RING[t.cluster];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + i;
    if (t.h >= 42 && Math.cos(a - doorAngle(t)) > (t.h === 50 ? 0.6 : 0.9)) continue;
    plants.push({ species: list[(k * 7 + i) % list.length], position: [t.x + Math.cos(a) * r, RING_Y, t.z - Math.sin(a) * r], height: 0.7 + ((k * 0.37) % 0.5) });
  }
});
BEDS.forEach(([x, z, r, i], k) => {
  const n = SITES[i].cluster === 'grove' ? 3 : 1;
  for (let j = 0; j < n; j++) {
    const a = j * 2.1 + k, d = n > 1 ? r * 0.45 : 0;
    plants.push({ species: ['fan-palm', 'fan-palm', 'golden-cane-palm'][(j + k) % 3], position: [x + Math.cos(a) * d, BED_Y, z + Math.sin(a) * d], height: 3.5 + ((j + k) % 3) * 0.8 });
  }
});

// Clear the asphalt between the rings.
const lanes: { corridor: number[][]; halfWidth: number }[] = [];
for (let i = 1; i < 12; i++) {
  const a = SITES[0], b = SITES[i];
  if (plazaDist((a.x + b.x) / 2, (a.z + b.z) / 2) < -8) lanes.push({ corridor: [[a.x, a.z], [b.x, b.z]], halfWidth: 9 });
}

export default {
  frame: { origin: [...ORIGIN], rotationY: 0 },
  clearances: [
    ...SITES.filter((t) => t.cluster !== 'golden').map((t) => ({ polygon: circle(t.x, t.z, apronR(t) + 2, 12) })),
    ...lanes,
    ...BEDS.map(([x, z, r]) => ({ polygon: circle(x, z, r, 10) })),
  ],
  fills: BEDS.map(([x, z, r, i], k) => ({
    species: SITES[i].cluster === 'grove' || k % 2 === 0 ? 'mix-tropical' : 'mix-ground',
    polygon: circle(x, z, r - 0.5, 10), y: BED_Y, opts: { spacing: 1.3, max: 48 },
  })),
  plants,
};
