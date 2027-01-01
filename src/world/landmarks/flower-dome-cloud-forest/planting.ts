// Plants drawn by the vegetation system: the Cloud Forest floor and the beds around both shells.
import { rng, type Vec3 } from '../_kit/meta';
import { BED_Y, CF_FLOOR, VERGE_PLANTS, VERGE_RINGS } from './layout';
import { BRANCH_LIVE, FORECOURT, ORIGIN, PASSAGE } from './shape';

const R = rng('fdcf-planting');
const any = <T,>(l: readonly T[]) => l[Math.floor(R() * l.length)];
const r2 = (v: number) => Math.round(v * 100) / 100;
const plants: { species: string; position: Vec3; height?: number; crown?: number; scale?: number }[] = [];

for (const p of CF_FLOOR) {
  const position: Vec3 = [r2(p.x), 0.02, r2(p.z)];
  if (p.own) continue;
  if (p.kind === 'tree') plants.push({ species: any(['sea-almond', 'tembusu', 'bucida', 'mahogany']), position, height: r2(p.h), crown: r2(p.r * 2.2) });
  else if (p.kind === 'palm') plants.push({ species: any(['alexandra-palm', 'foxtail-palm', 'nikau-palm', 'fan-palm']), position, height: r2(p.h), crown: r2(p.r * 2) });
  else if (p.kind === 'tall') plants.push({ species: any(['macarthur-palm', 'golden-cane-palm', 'wild-scrub']), position, height: r2(Math.min(p.h, 3 + p.v * 2)), crown: r2(p.r * 2) });
  else if (p.v < 0.7) plants.push({ species: any(['broadleaf-cluster', 'broadleaf-cluster', 'fern-clump', 'heliconia', 'ti-plant']), position, height: r2(Math.min(p.h, 0.9 + p.r * 0.5)) });
}
const VERGE_KINDS = {
  grass: ['ornamental-grass', 'fern-clump', 'ornamental-grass', 'ixora'],
  shrub: ['broadleaf-cluster', 'ti-plant', 'fern-clump', 'broadleaf-cluster'],
  flower: ['ixora', 'flower-bed', 'ixora', 'heliconia'],
  small: ['red-sealing-wax-palm', 'frangipani', 'golden-cane-palm'],
};
for (const p of VERGE_PLANTS) {
  const l = VERGE_KINDS[p.kind], species = l[Math.floor(p.v * l.length)], j = (p.v * 7.3) % 1;
  const position: Vec3 = [r2(p.x), BED_Y, r2(p.z)];
  if (p.kind === 'small') plants.push({ species, position, scale: 0.7 });
  else if (species === 'flower-bed') plants.push({ species, position, height: r2(0.5 + j * 0.2), crown: 2.2 });
  else plants.push({ species, position, height: r2(0.7 + j * 0.5), crown: r2(1.5 + j * 0.5) });
}

export default {
  frame: { origin: ORIGIN, rotationY: 0 },
  plants,
  // Clear city growth from the promenade and its beds, from the approach, and from the view of the entrance once the branch is in use.
  clearances: [
    { polygon: FORECOURT, affects: 'all' as const },
    ...VERGE_RINGS.map((polygon) => ({ polygon, affects: 'all' as const })),
    { corridor: PASSAGE.slice(0, PASSAGE.length, 6), halfWidth: 9, affects: 'all' },
    ...(BRANCH_LIVE ? [{ corridor: PASSAGE.slice(0, 60, 6), halfWidth: 18, affects: 'trees' }] : []),
  ],
};
