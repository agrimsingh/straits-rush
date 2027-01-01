import { segDist } from '../kit/geom';
import { onAsphalt } from './asphalt';
import type { Item, Placer } from './plan';
import { proj, towardRoad } from './space';
import { isLamp, LAMPS, type LampKind } from './specs';

// Street lamps that photos show in stretches the survey or the placer left dark. All lie outside the
// owned lookdev stretches. Each column snaps to the kerb nearest the given point.

interface Seen { road: string; x: number; z: number; k: LampKind }

export const SEEN_LAMPS: Seen[] = [
  // Maxwell Road opposite the URA Centre: mapillary-1037687731386777-f154, mapillary-844850427838893-f211
  { road: 'Maxwell Road', x: -899, z: 403, k: 'ltaSingle' },
  // at the Peck Seah junction: mapillary-1606628263255777-f235
  { road: 'Maxwell Road', x: -880, z: 436, k: 'ltaSingle' },
  // below the MND Complex: mapillary-461889913561886-f42
  { road: 'Maxwell Road', x: -798, z: 505, k: 'ltaSingle' },
  // surveyed column at the Wallich Street junction, seen in mapillary-8416395535123261-f298
  { road: 'Maxwell Road', x: -736, z: 573, k: 'ltaSingle' },
  // Park Street by V on Shenton: mapillary-904775302037809
  { road: 'Park Street', x: -354, z: 540, k: 'bayBraced' },
];

const tall = (i: Item) => isLamp(i.k) && LAMPS[i.k].h > 7;

/** Runs last, so the rest of the plan stays as it was. */
export function placeSeenLamps(P: Placer) {
  const c = P.c, sp = P.sp;
  for (const { road, x, z, k } of SEEN_LAMPS) {
    if (P.items.some((i) => tall(i) && Math.hypot(i.x - x, i.z - z) < 12)) continue;
    const lines = P.lines.filter((l) => Math.hypot(l.pts[0] - x, l.pts[2] - z) < 400);
    const onLine = (px: number, pz: number) => lines.some(({ pts: p }) => {
      for (let i = 0; i + 5 < p.length; i += 3) if (segDist(px, pz, p[i], p[i + 2], p[i + 3], p[i + 5]) < 0.6) return true;
      return false;
    });
    const edges = c.nearEdges(x, z, 20, (e) => e.name === road && e.grade === 'ground');
    search: for (const d of [0, 2, -2, 4, -4, 6, -6, 9, -9]) for (const { edge: e } of edges) {
      const q = proj(e, x, z), s = q.s + d, side = q.lat >= 0 ? 1 : -1;
      if (s < 0 || s > e.length) continue;
      for (const out of [1, 1.6, 2.4, 3.2]) {
        const p = sp.beside(e, s, side, out);
        if (Math.hypot(p.x - x, p.z - z) > 14 || !sp.free(p.x, p.z, 0.6, false) || sp.trees.hits(p.x, p.z, 1.2) || onLine(p.x, p.z)) continue;
        const y = sp.y(p.x, p.z);
        if ([[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([a, b]) => onAsphalt(c, p.x + a, p.z + b, y))) continue;
        P.add(k, p.x, p.z, towardRoad(p.f, side), { seen: true }, 0.3);
        break search;
      }
    }
  }
}
