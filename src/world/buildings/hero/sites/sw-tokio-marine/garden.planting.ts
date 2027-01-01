// Garden in the open concourse under Tokio Marine Centre, drawn by the vegetation system.
import { BEDS, GY, P } from './layout';

type V3 = [number, number, number];
const at = (u: number, v: number, h: number): V3 => { const [x, z] = P(u, v); return [x, GY + h, z]; };
const plants: { species: string; position: V3; height: number; crown: number; indoor: number; variant?: number }[] = [];
const LOW = ['broadleaf-cluster', 'fern-clump', 'heliconia', 'ti-plant', 'broadleaf-cluster'];
let n = 0;

BEDS.forEach(([u0, u1, v0, v1], b) => {
  const along = u1 - u0 > v1 - v0, L = along ? u1 - u0 : v1 - v0;
  const pt = (t: number, o: number): V3 => (along ? at(u0 + t, (v0 + v1) / 2 + o, 0.55) : at((u0 + u1) / 2 + o, v0 + t, 0.55));
  for (let t = 0.6; t < L - 0.4; t += 1.0) for (const o of [-0.6, 0.6]) {
    n++;
    plants.push({ species: LOW[(n * 3 + b) % LOW.length], position: pt(t + o * 0.4, o), height: 0.9 + ((n * 0.37) % 0.6), crown: 1.5, indoor: 0.45 });
  }
  plants.push({ species: 'bucida', position: pt(L * 0.35, 0), height: 4.8, crown: 3.4, indoor: 0.45 });
  plants.push({ species: 'golden-cane-palm', position: pt(L * 0.75, 0), height: 3.4, crown: 2.4, indoor: 0.45 });
});

export default {
  plants,
  clearances: [{ polygon: [P(1, -1), P(44.5, -1), P(44.5, -27), P(37.5, -35.5), P(6, -35.5), P(1, -30.5)], affects: 'all', margin: 0 }],
};
