import { defineMeta, offsetRing, ribbonRing, toWorld, type Collider, type DeckSurface, type Vec2, type Vec3 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import * as L from './layout';
import { BINS, BOLLARD_H, BOLLARDS, EDGE_BED_H, EDGE_BEDS, GRID, MASTS, TOTEM, PLANTERS, PLANTER_H, TREES, padRing } from './site';

const frame = { origin: L.ORIGIN, rotationY: 0 };
const W = (x: number, y: number, z: number) => toWorld(frame, [x, y, z]);
const EAST = -Math.PI / 2, WEST = Math.PI / 2;
const toward = (x: number, z: number, t: Vec3 = [0, 0, 0]) => Math.atan2(-(t[0] - x), -(t[2] - z));
const on = (pts: Vec2[]): Vec3[] => pts.map(([x, z]) => [x, L.DECK, z]);
const splash = L.jetAt(1);
const [cx, cy, cz] = L.CUB;

function ramps(id: string, line: Vec2[], ends: [Vec2, Vec2]): DeckSurface[] {
  const o = L.offsetLine(line, L.RUN, ends);
  return line.slice(1).map((q, i) => {
    const p = line[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) / L.RUN;
    return {
      id: `${id}-${i}`, ring: [p, q, o[i + 1], o[i]], y: L.DECK, material: 'stone', thickness: 1.5,
      slope: { from: p, to: [p[0] - (q[1] - p[1]) / l, p[1] + (q[0] - p[0]) / l], y1: L.DECK - L.RISE * L.STEPS },
    };
  });
}
const pierRails: Collider[] = L.PIER_EDGE.slice(1).map((_, i) => {
  const r = L.offsetLine(L.PIER_EDGE, 0.1);
  return { shape: 'prism', ring: ribbonRing([r[i], r[i + 1]], 0.4), y0: -1, y1: 1.3, roof: false, tag: 'railing' };
});

const edgeOut = L.offsetLine(L.LAND_EDGE, L.EDGE_RUN);
const edgeRamps: DeckSurface[] = L.LAND_EDGE.slice(1).map((q, i) => {
  const p = L.LAND_EDGE[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) / L.EDGE_RUN;
  return { id: `edge-${i}`, ring: [p, q, edgeOut[i + 1], edgeOut[i]], y: L.DECK, material: 'stone', slope: { from: p, to: [p[0] - (q[1] - p[1]) / l, p[1] + (q[0] - p[0]) / l], y1: 0 } };
});

const bed: Vec2[] = L.hedge(1.0, 6);
const site: Vec2[] = [...L.PIER, ...L.PLAZA.slice(1)];

export default defineMeta({
  id: 'merlion', name: 'The Merlion', district: 'marina-bay', tier: 'standard',
  origin: L.ORIGIN, rotationY: 0,
  bounds: { center: [-3, 1, -3], radius: 48 }, height: L.STATUE_TOP,
  fidelity: true,
  replaces: ['w182819157', 'n6283080658', 'n1931861591'],
  exclusion: [
    { ring: offsetRing(site, 1) },
  ],
  colliders: [
    { shape: 'prism', ring: L.bastion(L.BAST_W, L.BAST_REAR, L.BAST_NOSE, 10), y0: -8, y1: 1.5, tag: 'bastion' },
    { shape: 'prism', ring: bed, y0: 0, y1: 0.9, roof: false, tag: 'planter' },
    { shape: 'box', x: -0.1, z: 0, w: 3.4, d: 2.4, y0: L.STATUE_Y, y1: L.STATUE_TOP, tag: 'statue' },
    { shape: 'cylinder', x: cx, z: cz, r: L.CUB_R, y0: 0, y1: 1.2, roof: false, tag: 'cub-basin' },
    { shape: 'cylinder', x: cx, z: cz, r: 0.5, y0: 0.5, y1: cy + 2, tag: 'cub' },
    ...pierRails,
    { shape: 'prism', ring: ribbonRing([L.G, L.H], 0.4), y0: -1, y1: 1.2, roof: false, tag: 'railing' },
    { shape: 'prism', ring: ribbonRing(L.RIVER_EDGE, 0.6), y0: -1, y1: 1.2, roof: false, tag: 'railing' },
    { shape: 'prism', ring: ribbonRing(L.RIVER_RAIL.slice(0, 2), 0.3), y0: -1, y1: 1.2, roof: false, tag: 'railing' },
    { shape: 'prism', ring: ribbonRing(L.PIER_RAIL.slice(-2), 0.3), y0: -1, y1: 1.2, roof: false, tag: 'railing' },
    ...EDGE_BEDS.map((p): Collider => ({ shape: 'prism', ring: padRing(p), y0: 0, y1: L.DECK + EDGE_BED_H + 0.3, roof: false, tag: 'planter' })),
    { shape: 'box', x: TOTEM.x, z: TOTEM.z, w: 0.62, d: 0.2, rotY: TOTEM.rot, y0: 0, y1: L.DECK + 2.4, roof: false, tag: 'sign' },
    ...BOLLARDS.map(([x, z]): Collider => ({ shape: 'cylinder', x, z, r: 0.12, y0: 0, y1: L.DECK + BOLLARD_H, roof: false, tag: 'lamp' })),
    ...BINS.map(([x, z]): Collider => ({ shape: 'box', x, z, w: 0.56, d: 0.52, rotY: GRID, y0: 0, y1: L.DECK + 0.92, roof: false, tag: 'bin' })),
    ...PLANTERS.map((p): Collider => ({ shape: 'prism', ring: padRing(p), y0: 0, y1: L.DECK + PLANTER_H + 0.3, roof: false, tag: 'planter' })),
    ...MASTS.map(([x, z]): Collider => ({ shape: 'cylinder', x, z, r: 0.25, y0: 0, y1: 8.5, roof: false, tag: 'lamp' })),
    ...TREES.map((t): Collider => ({ shape: 'cylinder', x: t.x, z: t.z, r: 0.35, y0: 0, y1: 5, roof: false, tag: 'tree' })),
  ],
  surfaces: [
    { id: 'plaza', ring: L.PLAZA, y: L.DECK, material: 'stone' },
    { id: 'viewing-deck', ring: L.PIER, y: L.DECK, material: 'stone', thickness: 0.6 },
    ...edgeRamps,
    ...ramps('steps-south', L.SOUTH_STEPS, L.SOUTH_ENDS),
    ...ramps('steps-north', L.NORTH_STEPS, L.NORTH_ENDS),
  ],
  paths: [
    { id: 'plaza-drive', kind: 'drive', points: on(L.DRIVE), width: 8, clearance: 8, bidirectional: true, note: 'North to south across the Merlion plaza, parallel to marina-night on Esplanade Bridge. Optional off-route detour; arrives from Jubilee Bridge and leaves along the Fullerton Promenade.' },
    { id: 'cub-loop', kind: 'drive', points: on(L.CUB_LOOP), width: 6, clearance: 6, note: 'Loop around the cub fountain off plaza-drive (marina-night detour).' },
    { id: 'pier-walk', kind: 'walk', points: on(L.PIER_WALK), width: 4, clearance: 6, bidirectional: true },
    { id: 'jet-skim', kind: 'glide', points: [[60, 30, -45], [22, 16, -10], [14, 13, 2], [20, 14, 40]], width: 12, clearance: 8, note: 'Low pass over the water jet, west of the skyline-glide line.' },
  ],
  anchors: [
    { id: 'merlion', kind: 'poi', pos: [0, 5, 0], heading: EAST, radius: 40 },
    { id: 'mouth', kind: 'audio', pos: L.MOUTH, heading: EAST, radius: 40, note: 'Water jet source' },
    { id: 'splash', kind: 'audio', pos: splash, radius: 50, note: 'Water jet impact' },
    { id: 'cub', kind: 'poi', pos: [cx, cy + 1, cz], heading: WEST, radius: 6 },
    { id: 'crowd-deck', kind: 'crowd', pos: [28, L.DECK, -18], heading: toward(28, -18, splash), radius: 7, amount: 60 },
    { id: 'crowd-pier', kind: 'crowd', pos: [12, L.DECK, -26.5], heading: toward(12, -26.5), radius: 4, amount: 20 },
    { id: 'crowd-north', kind: 'crowd', pos: [-2, L.DECK, -15], heading: toward(-2, -15), radius: 4.5, amount: 25 },
    { id: 'crowd-south', kind: 'crowd', pos: [1, L.DECK, 10], heading: toward(1, 10), radius: 4.5, amount: 30 },
    { id: 'crowd-steps', kind: 'crowd', pos: [L.shoreX(8) + 2, -1, 8], heading: EAST, radius: 3, amount: 15 },
    { id: 'crowd-rear', kind: 'crowd', pos: [-8, L.DECK, 0], heading: EAST, radius: 3, amount: 10 },
    { id: 'crowd-cub', kind: 'crowd', pos: [cx - 4, L.DECK, cz], heading: EAST, radius: 2.5, amount: 8 },
    { id: 'view-deck', kind: 'viewpoint', pos: [29.7, L.DECK, -17], heading: toward(29.7, -17) },
    { id: 'view-steps', kind: 'viewpoint', pos: [1.5, L.DECK, 12], heading: toward(1.5, 12) },
    { id: 'from-jubilee', kind: 'entrance', pos: [-8.8, L.DECK, -22], heading: Math.PI },
    { id: 'from-promenade', kind: 'entrance', pos: [-9, L.DECK, 21], heading: 0 },
  ],
  views: {
    main: { pos: W(24, 3, 16), target: W(3, 4.5, 0), fov: 40 },
    deck: { pos: W(31, 2.5, -17), target: W(3, 5, 0), fov: 40 },
    cub: { pos: W(cx - 6, 1.8, cz + 2.5), target: W(cx, 1.6, cz), fov: 45 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/687917300', license: 'ODbL' },
    { title: 'Merlion, Wikipedia', url: 'https://en.wikipedia.org/wiki/Merlion', note: '8.6 m, 70 t, faces east; 2 m cub behind' },
    { title: 'Merlion, NLB Singapore Infopedia', url: 'https://www.nlb.gov.sg/main/article-detail?cmsuuid=f9c0fd6c-acfa-4eb0-8585-2aa155c1d74d', note: '8 m statue on a 0.6 m beam' },
    { title: 'Mr Lim Nang Seng sculpting a miniature Merlion, National Archives of Singapore', url: 'https://corporate.nas.gov.sg/discover-archives/media/lim-nan-seng-sculpting-miniature-merlion/', note: '8.6 m high, 3.6 m wide, cement' },
    { title: 'New Merlion Pier/Park, Antara Koh', url: 'https://antarakoh.com.sg/projects-singapore-merlion-marine-bay.php', note: '6 m wide deck, 22.5 x 10.9 m viewing platform, glass waveform base' },
    { title: 'Merlion turns 50, Marina Bay Sands', url: 'https://www.marinabaysands.com/guides/around-mbs/merlion-turns-50.html' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Merlion_statues_(Merlion_Park)', license: 'various CC' },
    ...scanSources(['paving', 'granite', 'concrete', 'render', 'metal-brushed', 'metal-painted', 'timber']),
  ],
  approximations: [
    'Sculpture is sculpted by eye from photographs; scale and lock counts are close but not exact and both flanks mirror each other.',
    'Faces due east; the true heading may differ by several degrees.',
    'The cub has its own head on a reworked body with coursed porcelain tiles, and faces west.',
    'Ground sits 3 m above the water (about 2-2.5 m in reality). The waterfront steps extend about 3.5 m beyond the mapped shoreline and are shorter than the real terraces.',
    'Pier outline follows the OSM shoreline. Mosaic bands on the wave base are approximate.',
    'Plaza extent is approximate. The upper terrace steps are shown as flush paving bands, and trees, planters and lamp masts are arranged around the drive corridors.',
  ],
});
