import { scanSources } from '../_kit/bake/scans';
import { defineMeta, type Collider, type Vec3 } from '../_kit/meta';
import { CUBE, FOUNTAIN, FRAME, GX, GZ, HX, HZ, OUTLINE, SOFFIT, SVC, TOP, TOWERS, X0, X1, Z0, Z1, cellX, cellZ, rect, toWorld } from './plan';

const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): Collider => ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1 });
const E = -Math.PI / 2;
const PARTS = [...Array.from({ length: 14 }, (_, i) => 407941832 + i), 407941847, 407941848, 679388852, 1566584724].map((i) => `w${i}`);
const deck = TOP - 0.6;
const run: Vec3[] = [[-30, deck, 0], [10, deck, 0], [X1, deck, 0]];

export default defineMeta({
  id: 'asia-square',
  name: 'Asia Square',
  district: 'cbd',
  tier: 'standard',
  fidelity: true,
  ...FRAME,
  bounds: { center: [-5, 110, 0], radius: 160 },
  height: 229,
  replaces: ['w407941850', 'w407941851', 'r21584413', ...PARTS],
  exclusion: [
    { ring: rect(X0 - 2, Z0 + 0.5, X1 + 3, Z1 + 3) },
    { ring: rect(X0 - 2, Z0 - 1.5, X1 + 3, Z0 + 0.5), layers: ['vegetation', 'props'] },
    { ring: rect(X1 + 3, -84, 56.5, 92), layers: ['vegetation'] },
    { ring: rect(-53, Z1 + 3, 41, 99.5), layers: ['vegetation', 'props'] },
    { ring: rect(-41, -96.5, 37, Z0 - 1.5), layers: ['vegetation'] },
  ],
  colliders: [
    box(-58.5, -GZ, GX, -CUBE.half, -3, TOP),
    box(-58.5, CUBE.half, GX, GZ, -3, TOP),
    box(-58.5, -CUBE.half, CUBE.back, CUBE.half, -3, TOP),
    box(CUBE.back, -CUBE.half, X1, CUBE.half, CUBE.y, TOP),
    box(GX, Z0 + 2, X1 - 1, -CUBE.half, SOFFIT, TOP),
    box(GX, CUBE.half, X1 - 1, Z1 - 2, SOFFIT, TOP),
    box(X0 + 4, GZ, GX, Z1, SOFFIT, TOP),
    box(X0 + 4, Z0, GX, -GZ, SOFFIT, TOP),
    box(X0, SVC.z0, SVC.x, SVC.z1, SOFFIT, SVC.h),
    { shape: 'cylinder', x: CUBE.col[0], z: CUBE.col[1], r: 0.9, y0: -3, y1: CUBE.y },
    box(FOUNTAIN.x - FOUNTAIN.w / 2, -FOUNTAIN.d / 2, FOUNTAIN.x + FOUNTAIN.w / 2, FOUNTAIN.d / 2, -3, 0.5),
    ...TOWERS.flatMap((t) => [
      box(-HX, t.cz - HZ, HX, t.cz + HZ, TOP, Math.min(...t.h.flat())),
      ...t.h.flatMap((row, j) => row.map((h, i) => box(cellX(i), cellZ(t, j), cellX(i + 1), cellZ(t, j + 1), TOP, h))),
    ]),
  ],
  surfaces: [{ id: 'base-roof', ring: rect(-40, -26, X1, 26), y: deck, material: 'concrete' }],
  paths: [
    { id: 'drop-off', kind: 'shortcut', points: [[58, 0.1, 66], [47.5, 0.1, 58], [47.5, 0.1, -52], [58, 0.1, -60]], width: 6, clearance: 6.5, note: 'Drop-off lane under the east overhang, south to north along Marina View, leaving skyline-glide at Park Street.' },
    { id: 'roof-run', kind: 'launch', points: run, width: 10, clearance: 8, note: 'Run east across the roof of the base between the towers.' },
    { id: 'roof-glide', kind: 'glide', points: [run[2], [80, deck - 2, 0], [120, 10, 0], [155, 2, 0]], width: 12, clearance: 8, note: 'Glide east over Marina View toward skyline-glide.' },
  ],
  shelters: [{ ring: OUTLINE, top: SOFFIT }],
  anchors: [
    { id: 'poi-asia-square', kind: 'poi', pos: [0, 110, 0], note: 'Asia Square' },
    { id: 'entrance-tower-1', kind: 'entrance', pos: [GX + 1, 0.1, -56.25], heading: E },
    { id: 'entrance-tower-2', kind: 'entrance', pos: [GX + 1, 0.1, 53.25], heading: E },
    { id: 'entrance-cube', kind: 'entrance', pos: [X1, 0.1, 0], heading: E },
    { id: 'crowd-cube-north', kind: 'crowd', pos: [10, 0.1, -18], radius: 6, amount: 12 },
    { id: 'crowd-cube-south', kind: 'crowd', pos: [10, 0.1, 19], radius: 6, amount: 12 },
    { id: 'crowd-bus-stop', kind: 'crowd', pos: [-10, 0.1, 95.5], radius: 5, amount: 8 },
    { id: 'crowd-park-street', kind: 'crowd', pos: [20, 0.1, 90], radius: 4, amount: 6 },
    { id: 'roof-start', kind: 'spawn', pos: run[0], heading: E, radius: 3 },
    { id: 'roof-launch', kind: 'launch', pos: run[2], heading: E, radius: 5 },
    { id: 'light-cube', kind: 'light', light: 'arcade', pos: [20, 8, 0], radius: 24 },
    { id: 'light-tower-1', kind: 'light', light: 'window', pos: [GX + 4, 4, -56], radius: 14 },
    { id: 'light-tower-2', kind: 'light', light: 'window', pos: [GX + 4, 4, 53], radius: 14 },
    { id: 'light-park-street', kind: 'light', light: 'arcade', pos: [0, 4, GZ + 4], radius: 16 },
  ],
  views: {
    southeast: { pos: toWorld(330, 120, 380), target: toWorld(0, 110, 0), fov: 50 },
    kart: { pos: toWorld(-90, 2.6, 111), target: toWorld(0, 14, 90), fov: 70 },
  },
  sources: [
    { title: 'OpenStreetMap: Asia Square', url: 'https://www.openstreetmap.org/relation/21584413', license: 'ODbL' },
    { title: 'OpenStreetMap: Asia Square Tower 1', url: 'https://www.openstreetmap.org/way/407941850', license: 'ODbL' },
    { title: 'OpenStreetMap: Asia Square Tower 2', url: 'https://www.openstreetmap.org/way/407941851', license: 'ODbL' },
    { title: 'Wikipedia: Asia Square', url: 'https://en.wikipedia.org/wiki/Asia_Square' },
    { title: 'Generated Asia Square glazing textures', license: 'Generated', note: 'Lobby interiors, office windows and mirrored surroundings made with an image generator from text prompts only.' },
    { title: 'Skyline of the Central Business District, Singapore, featuring Asia Square - 20131121 by ProjectManhattan', url: 'https://commons.wikimedia.org/wiki/File:Skyline_of_the_Central_Business_District,_Singapore,_featuring_Asia_Square_-_20131121.jpg', license: 'CC0', note: 'Rectified, cropped and softened for the tone of the daytime tower glass.' },
    ...scanSources(['granite', 'concrete', 'paving', 'membrane', 'metal-brushed', 'metal-painted', 'timber']),
  ],
  approximations: [
    'Overall heights follow published values (Tower 1 229 m, Tower 2 221.5 m); the older OSM parts had them reversed. Individual column heights are estimated from photographs (±5 m).',
    'The staggered spandrel bars follow the rhythm and density of each tower, not the exact placement of every bar.',
    'Tenant signs are plain lettering without logos.',
    'The depth of The Cube, the west service podium and the roof layout are simplified.',
  ],
});
