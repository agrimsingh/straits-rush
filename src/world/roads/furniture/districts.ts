import type { City } from '../kit/city';
import { bbox, hash, hashStr, segDist } from '../kit/geom';
import type { RoadEdge } from '../kit/types';
import { inDensity } from './density';
import type { RailStyle } from './kit-rails';
import { isHeritage, type Item, type Placer } from './plan';
import { frame, inBay, isFast, kitOf, RANK, usable, Zones } from './space';
import type { ItemKind, LineKind, SmallKind } from './specs';

// Character of each part of the city: which models stand there and how its footways are dressed.

export type Style = 'downtown' | 'civic' | 'heritage' | 'retail' | 'garden' | 'estate';

const BY_DISTRICT: Record<string, Style> = {
  'marina-bay': 'downtown', cbd: 'downtown', 'tanjong-pagar': 'downtown', 'civic-district': 'civic', chinatown: 'heritage',
  'singapore-river': 'heritage', orchard: 'retail', bugis: 'retail', 'gardens-by-the-bay': 'garden', outram: 'estate', kallang: 'estate',
};
export const styleOf = (district: string): Style => BY_DISTRICT[district] ?? 'estate';

/** Style at a point. Shophouse streets override their district within about 20 m. */
export function styleAt(c: City, x: number, z: number): Style {
  const g = c.memo('furniture.styles', () => {
    const m = new Map<number, Style>(), old = new Set<number>();
    for (const e of c.data.edges) {
      const st = styleOf(e.district), h = isHeritage(e);
      for (let s = 0; s <= e.length + 10; s += 12) {
        const f = frame(e, Math.min(s, e.length));
        m.set(cell(f.x, f.z, 100), st);
        if (h) for (const [a, b] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) old.add(cell(f.x + a, f.z + b, 20));
      }
    }
    return { m, old };
  });
  if (g.old.has(cell(x, z, 20))) return 'heritage';
  const k = cell(x, z, 100);
  return g.m.get(k) ?? g.m.get(k + 1000) ?? g.m.get(k - 1000) ?? g.m.get(k + 1) ?? g.m.get(k - 1) ?? 'estate';
}
const cell = (x: number, z: number, n: number) => (Math.floor(x / n) + 400) * 1000 + Math.floor(z / n) + 400;

/** Road stretches of the race routes, from the studio's centreline list. */
const ROUTES: number[][] = [
  // marina-night
  [700, -745, 430, -753, 301, -878, 274, -890, 260, -886, 221, -824, 161, -782, 104, -412, 84, -324, 39, -213],
  // marina-night
  [730, 32, 764, -35, 813, -67, 818, -111, 858, -207, 871, -356],
  // marina-night
  [881, -576, 883, -651],
  // marina-night
  [881, -891, 886, -905, 911, -920, 1031, -916, 1101, -896, 1107, -868, 1059, -727, 1031, -718, 941, -718, 702, -745],
  // river-run
  [-478, -326, -573, -370, -598, -355, -621, -317],
  // river-run
  [-660, -253, -682, -234, -697, -234, -867, -329, -874, -357, -807, -456, -798, -484, -812, -510, -884, -563, -891, -592, -883, -620],
  // river-run
  [-308, -320, -370, -278, -465, -320],
  // chinatown-sprint
  [-378, 157, -754, -59, -781, -48, -880, 120, -908, 120, -1001, 72, -1026, 86, -1036, 114],
  // chinatown-sprint
  [-990, 280, -965, 297, -716, 596, -689, 608, -652, 588, -559, 433, -531, 428, -491, 450, -463, 446, -372, 309],
  // chinatown-sprint
  [-267, 231, -279, 205, -373, 159],
  // skyline-glide
  [-537, 775, -400, 542, -375, 528, -154, 653, -126, 644, -44, 518, -18, 506, 123, 589, 142, 612],
  // skyline-glide
  [443, 458, 469, 444, 534, 343],
  // skyline-glide
  [137, 233, 19, 406, -10, 403, -206, 268, -234, 278, -329, 431],
];
const BOXES = ROUTES.map((r) => bbox(r));
/** Distance to the nearest race route on public roads, capped at 80 m. */
export function routeDist(x: number, z: number) {
  let d = 80;
  ROUTES.forEach((r, j) => {
    const b = BOXES[j];
    if (x < b.minX - d || x > b.maxX + d || z < b.minZ - d || z > b.maxZ + d) return;
    for (let i = 0; i + 3 < r.length; i += 2) d = Math.min(d, segDist(x, z, r[i], r[i + 1], r[i + 2], r[i + 3]));
  });
  return d;
}
export const onRoute = (e: RoadEdge) => { const i = (e.cum.length >> 1) * 3; return routeDist(e.pts[i], e.pts[i + 2]) < 35; };

interface Look { bollard: string; bin: string[]; recycle: string; bench: string[]; cab: string; cabS: string; foot: string; trough: string; pot: string; rail: RailStyle; dark: RailStyle; plants: string[] }
export const LOOKS: Record<Style, Look> = {
  downtown: { bollard: 'steelBollard', bin: ['bin', 'greyBin'], recycle: 'recycle', bench: ['plinthBench', 'bayBench'], cab: 'greyCab', cabS: 'greyCabS', foot: 'foot', trough: 'darkTrough', pot: 'roundPot', rail: 'tube', dark: 'bars', plants: ['ixora', 'ti-plant', 'heliconia'] },
  civic: { bollard: 'granite', bin: ['woodBin', 'greenBin'], recycle: 'recycle', bench: ['bench', 'plinthBench'], cab: 'greenCab', cabS: 'greenCabS', foot: 'postTop', trough: 'trough', pot: 'clayPot', rail: 'kRail', dark: 'kRail', plants: ['ixora', 'ti-plant'] },
  heritage: { bollard: 'bollard', bin: ['blackBin', 'greenBin'], recycle: 'blueBin', bench: ['bench'], cab: 'greenCab', cabS: 'greenCabS', foot: 'postTop', trough: 'woodTrough', pot: 'clayPot', rail: 'heritage', dark: 'heritage', plants: ['ixora', 'ti-plant', 'heliconia'] },
  retail: { bollard: 'steelBollard', bin: ['greyBin', 'bin'], recycle: 'recycle', bench: ['plinthBench', 'bayBench'], cab: 'greyCab', cabS: 'greyCabS', foot: 'foot', trough: 'trough', pot: 'roundPot', rail: 'tube', dark: 'bars', plants: ['heliconia', 'ixora'] },
  garden: { bollard: 'bollard', bin: ['woodBin'], recycle: 'recycle', bench: ['bayBench', 'bench'], cab: 'greenCab', cabS: 'greenCabS', foot: 'foot', trough: 'woodTrough', pot: 'roundPot', rail: 'kRail', dark: 'bars', plants: ['heliconia', 'ti-plant', 'ixora'] },
  estate: { bollard: 'plainBollard', bin: ['greenBin'], recycle: 'blueBin', bench: ['bench'], cab: 'beigeCab', cabS: 'beigeCabS', foot: 'postTop', trough: 'trough', pot: 'roundPot', rail: 'tube', dark: 'kRail', plants: ['ixora', 'ti-plant'] },
};
const SAME: Partial<Record<ItemKind, string>> = {
  bollardSteel: 'steelBollard', bollardStone: 'granite', chevron: 'chevron', hydrant: 'hydrant', postBox: 'postBox', bikeRack: 'rack', bikeBox: 'bikeBox',
  cones: 'cones', roadwork: 'roadwork', mirror: 'mirror', fountain: 'fountain', lifeRing: 'lifeRing', totem: 'totem', glowPost: 'deckLight', pots: 'pots', busPole: 'busPole', taxi: 'taxi',
};

/** Citywide model drawn for a planned item. One choice holds along a block so rows stay consistent. */
export function modelFor(k: ItemKind, st: Style, x: number, z: number, shore = false): string {
  const L = LOOKS[st], v = hash(Math.floor(x / 90) * 977 + Math.floor(z / 90), 7), pick = (a: string[]) => a[Math.floor(v * a.length)];
  switch (k) {
    case 'bollard': return L.bollard;
    case 'bin': return pick(L.bin);
    case 'recycle': return L.recycle;
    case 'bench': return pick(L.bench);
    case 'benchBay': return shore ? 'bayBench' : pick(L.bench);
    case 'cabinet': return L.cab;
    case 'cabinetSmall': return L.cabS;
    case 'foot': return L.foot;
    case 'planter': return L.trough;
    case 'planterRound': return L.pot;
    default: return SAME[k] ?? k;
  }
}
export function railFor(k: LineKind, st: Style): RailStyle | null {
  return k === 'beam' ? 'kGuard' : k === 'rail' ? LOOKS[st].rail : k === 'railDark' ? LOOKS[st].dark : null;
}

type Group = [SmallKind, number, number][];
/** Small groups of objects: [kind, offset along the street, extra setback]. */
const GROUPS: Record<Style, Group[]> = {
  downtown: [[['benchBay', 0, 0.6], ['bin', 2, 0.4]], [['planter', 0, 0.8], ['planter', 3, 0.8]], [['bin', 0, 0], ['recycle', 1.6, 0.2]], [['bollard', 0, -0.8], ['bollard', 1.8, -0.8], ['bollard', 3.6, -0.8], ['bollard', 5.4, -0.8]]],
  civic: [[['bench', 0, 0.6], ['bin', 1.8, 0.4]], [['planterRound', 0, 0.8]], [['bollardStone', 0, -0.8], ['bollardStone', 2, -0.8], ['bollardStone', 4, -0.8]], [['bin', 0, 0]]],
  heritage: [[['planterRound', 0, 0.3]], [['bin', 0, 0], ['postBox', 1.4, 0.1]], [['bench', 0, 0.5], ['planterRound', 2.2, 0.6]], [['bollard', 0, -0.8], ['bollard', 1.6, -0.8], ['bollard', 3.2, -0.8]]],
  retail: [[['benchBay', 0, 0.6], ['planter', 3, 0.8]], [['bin', 0, 0], ['recycle', 1.6, 0.2]], [['totem', 0, 0.3]], [['planterRound', 0, 0.8], ['planterRound', 3, 0.8]]],
  garden: [[['benchBay', 0, 0.6], ['bin', 2, 0.4]], [['planter', 0, 0.8]], [['bin', 0, 0]]],
  estate: [[['bin', 0, 0], ['recycle', 1.3, 0.2]], [['bench', 0, 0.6]], [['bin', 0, 0]], [['cabinetSmall', 0, 1.2]]],
};

/** Busy free-roam streets dressed ahead of the rest. */
const BUSY = /^(Orchard Road|Bras Basah Road|Beach Road|Victoria Street|North Bridge Road|South Bridge Road|New Bridge Road|Eu Tong Sen Street|Hill Street|Stamford Road|Coleman Street|River Valley Road|Havelock Road|Neil Road|Tanjong Pagar Road|Anson Road|Robinson Road|Cecil Street|Shenton Way|Raffles Quay|Marina Boulevard|Central Boulevard|Temasek Boulevard|Temasek Avenue|Rochor Road|Ophir Road|Jalan Besar|Serangoon Road|Arab Street|North Canal Road|Upper Cross Street|Cross Street)$/;

/** Fill bare stretches of footway with groups that suit the district, closest spacing on race routes. */
export function dressDistricts(P: Placer) {
  const c = P.c, sp = P.sp, near = new Zones(), rare = new Zones();
  for (const i of P.items) if (i.k !== 'glowPost' && !/^(lta|bay|curved|crank|mast|civic)/.test(i.k)) near.add(i.x, i.z, 0.5);
  for (const e of c.data.edges) {
    if (!usable(c, e) || isFast(e) || e.link || e.roundabout || !e.name) continue;
    const mid = frame(e, e.length / 2);
    if (inDensity(mid.x, mid.z)) continue;
    const route = onRoute(e), busy = BUSY.test(e.name) || (RANK[e.kind] >= 3 && RANK[e.kind] <= 4);
    // streets around the bay were fitted to photographs one by one
    if (kitOf(e) && inBay(mid.x, mid.z)) continue;
    const step = route ? 16 : busy ? 28 : RANK[e.kind] >= 2 ? 70 : 0;
    if (!step) continue;
    const st = isHeritage(e) ? 'heritage' : styleOf(e.district), G = GROUPS[st], key = hashStr(e.name);
    for (const side of [1, -1] as const) {
      const walk = side > 0 ? e.walkL : e.walkR;
      if (walk < 1.5 || (side < 0 && e.twin >= 0)) continue;
      for (let s = e.trimA + 10 + hash(e.id, side + 40) * step * 0.5; s < e.length - e.trimB - 12; s += step * (0.8 + hash(e.id, s | 0) * 0.4)) {
        let g = G[Math.floor(hash(key + e.id, (s | 0) + side) * G.length)];
        const base = Math.max(1.5, walk - 0.4), at = P.spot(e, s, side, base);
        // post boxes and wayfinding totems are occasional
        const seldom = g.some(([k]) => k === 'postBox' || k === 'totem');
        if (seldom && rare.hits(at.x, at.z, 250)) g = G[0];
        // seats belong on paving
        if (g[0][0].startsWith('bench') && walk < 2.2) g = [['bin', 0, 0]];
        if (near.hits(at.x, at.z, route ? 5 : 7) || inDensity(at.x, at.z)) continue;
        let first: Item | null = null;
        for (const [k, d, o] of g) {
          const out = Math.max(0.7, k.startsWith('bench') ? Math.min(base + o, walk - 0.3) : base + o), q = P.spot(e, s + d, side, out);
          if (out > walk && sp.walkAt(q.x, q.z, 0.3)) continue;
          const it = P.try(k, q.x, q.z, q.h + (k === 'totem' ? Math.PI / 2 : 0), { dressed: true });
          first ??= it;
          if (!first && k !== 'bollard' && k !== 'bollardStone') break;
        }
        if (first) near.add(first.x, first.z, 4);
        if (first && seldom && !rare.hits(at.x, at.z, 250)) rare.add(at.x, at.z, 0.1);
      }
    }
  }
}
