import { scanSources } from '../_kit/bake/scans';
import { defineMeta, type Collider, type Vec3 } from '../_kit/meta';
import { APRON, BAR, BAR_H, LINK, EAST, FRAME, H, HALF, HALL, PARK, PARK_H, PLINTH, R, SOUTH, TD, TERRACE, TIERS, TW, east, eastRing, rect, stadium, tierTop } from './plan';

const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): Collider => ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1 });
const southRing = stadium(6, SOUTH.r, SOUTH.half, SOUTH.cx, SOUTH.cz);
// Take-off from the roof of the car park, heading west over Synagogue Street.
const run: Vec3[] = [[-30, PARK_H, 30], [-46, PARK_H, 30], [-62, PARK_H, 30]];
const note = 'Roof of the OCBC Centre car park, launching west.';

export default defineMeta({
  id: 'ocbc-centre',
  name: 'OCBC Centre',
  district: 'cbd',
  tier: 'standard',
  fidelity: true,
  ...FRAME,
  bounds: { center: [0, 95, 30], radius: 140 },
  height: H,
  lodDistances: [220, 1000],
  replaces: ['w171999325', 'w764327106'],
  exclusion: [
    { ring: rect(-64.5, APRON - 0.5, 60, 18) },
    { ring: [[-66.5, 16], [-66.5, 53], [-61, 60], [-61, 87], [12, 87], [12, 55], [46, 55], [46, 16]] },
    { ring: east(rect(-19.5, -37.5, EAST.hw + 1.5, EAST.hd + 1)) },
  ],
  colliders: [
    box(-HALF, -R, HALF, R, -3, H),
    { shape: 'cylinder', x: HALF, z: 0, r: R, y0: -3, y1: H },
    { shape: 'cylinder', x: -HALF, z: 0, r: R, y0: -3, y1: H },
    ...TIERS.map((y, i) => box(-TW, -TD, TW, TD, y - 0.5, tierTop(i) + 2.6)),
    box(TERRACE.x0, TERRACE.z, TERRACE.x1, 17, -3, HALL.floor),
    box(-14, R, 14, 17, -3, 12),
    { shape: 'prism', ring: PARK, y0: -3, y1: PARK_H },
    { shape: 'prism', ring: southRing, y0: -3, y1: SOUTH.h },
    { shape: 'prism', ring: east(eastRing(4)), y0: -3, y1: EAST.h },
    box(32, 22, 46, 40, -3, 10.8),
    box(LINK.x0, LINK.z, LINK.x1, 17, -3, LINK.h),
    box(PLINTH.x0, PLINTH.z0, PLINTH.x1, PLINTH.z1, -3, PLINTH.h),
    { shape: 'prism', ring: BAR, y0: -3, y1: BAR_H },
  ],
  surfaces: [{ id: 'car-park-roof', ring: rect(-62, 25, -28, 35), y: PARK_H, material: 'concrete' }],
  paths: [
    { id: 'car-park-run', kind: 'launch', points: run, width: 8, clearance: 8, note },
    { id: 'car-park-glide', kind: 'glide', points: [[-62, PARK_H, 30], [-90, PARK_H - 2, 20], [-130, 10, -10], [-160, 2, -36]], width: 12, clearance: 8, note: 'Glide from the car park roof toward South Canal Road (river-run).' },
  ],
  anchors: [
    { id: 'car-park-launch', kind: 'launch', pos: run[2], heading: Math.PI / 2, radius: 4, note },
    { id: 'car-park-start', kind: 'spawn', pos: run[0], heading: Math.PI / 2, radius: 3 },
    { id: 'entrance-main', kind: 'entrance', pos: [0, HALL.floor, -R - 1], heading: 0 },
    { id: 'crowd-terrace', kind: 'crowd', pos: [-8, HALL.floor, -15], radius: 5, amount: 10 },
    { id: 'crowd-steps', kind: 'crowd', pos: [10, 0.12, -22], radius: 4, amount: 6 },
    { id: 'light-hall', kind: 'light', light: 'window', pos: [0, 5, -R - 3], radius: 16 },
    { id: 'poi-ocbc-centre', kind: 'poi', pos: [0, 100, 0], note: 'OCBC Centre' },
  ],
  views: {
    river: { pos: [-250, 30, -560], target: [-409, 110, -250], fov: 50 },
    kart: { pos: [-362, 6.5, -278], target: [-405, 14, -262], fov: 70 },
  },
  sources: [
    { title: 'OpenStreetMap: OCBC Centre', url: 'https://www.openstreetmap.org/way/171999325', license: 'ODbL' },
    { title: 'Wikipedia: OCBC Centre', url: 'https://en.wikipedia.org/wiki/OCBC_Centre' },
    { title: 'PCF Architects: Oversea-Chinese Banking Corporation Centre', url: 'https://pcfarchitects.com/projects/oversea-chinese-banking-corporation-centre/' },
    { title: 'Docomomo Singapore: OCBC Centre', url: 'https://www.docomomo.sg/modernist-100/ocbc-centre' },
    { title: 'Generated glazing and granite textures', license: 'Generated', note: 'Lobby glazing, shopfronts, office windows, street reflection, granite cladding and paving made with an image generator from text prompts only.' },
    { title: 'OCBC Centre.JPG by Terence Ong', url: 'https://commons.wikimedia.org/wiki/File:OCBC_Centre.JPG', license: 'CC BY 2.5', note: 'Rectified, cropped and recoloured for the daytime sun screen and office glazing texture.' },
    { title: 'OCBC Bank.JPG by Terence Ong', url: 'https://commons.wikimedia.org/wiki/File:OCBC_Bank.JPG', license: 'CC BY 2.5', note: 'Cropped and modified for the grain of the daytime granite texture.' },
    { title: 'Generated banking hall textures', license: 'Generated', note: 'Banking hall interior and street reflection made with an image generator from text prompts only.' },
    ...scanSources(['granite', 'cast-stone', 'concrete', 'metal-brushed', 'metal-painted', 'membrane']),
  ],
  approximations: [
    'Tier heights are measured from photographs (±3 m); the plan is regularised from the OSM outline.',
    'The emblem is a plain red disc and the sculpture west of the steps is omitted, leaving its plinth.',
    'Centre East stands 2.5 m closer to the tower than its OSM outline, to match the gap seen in photographs.',
    'The banking hall interior is simplified from published descriptions. By day its glazing shows a generated lobby with reflections.',
    'The car park and the two annexes are simplified; the pavilion at 67 Chulia Street is lowered from the 56 m in the geo data.',
  ],
});
