import { defineMeta, offsetRing, ribbonRing, toWorld, type Collider, type Vec3 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import * as L from './layout';

const frame = { origin: L.ORIGIN, rotationY: L.ROT };
const W = (x: number, y: number, z: number) => toWorld(frame, [x, y, z]);
const OUT = Math.PI;
const wall = (pts: typeof L.NORTH, y1 = L.WALL_H + 0.7): Collider => ({ shape: 'prism', ring: ribbonRing(pts, 0.8), y0: -1, y1, roof: false, tag: 'wall' });
const road = (x: number): Vec3 => [x, 0, 12.6 + x * 0.444];

export default defineMeta({
  id: 'sri-mariamman-temple', name: 'Sri Mariamman Temple', district: 'chinatown', tier: 'standard',
  origin: L.ORIGIN, rotationY: L.ROT, fidelity: true,
  bounds: { center: [0, 5, -32], radius: 50 }, height: L.TOP,
  replaces: ['w300380459', 'w692228306', 'w692228327', 'w692228328', 'w692228329', 'w692228309', 'w692228311'],
  exclusion: [{ ring: offsetRing(L.SITE, 0.8) }],
  colliders: [
    { shape: 'box', x: 0, z: L.GZ, w: L.GW * 2, d: L.GD * 2, y0: -1, y1: L.GH, tag: 'gate' },
    { shape: 'box', x: 0, z: L.GZ, w: 5.2, d: 3.4, y0: L.GH, y1: 9, tag: 'gopuram' },
    { shape: 'box', x: 0, z: L.GZ, w: 4, d: 2.6, y0: 9, y1: 15, tag: 'gopuram' },
    { shape: 'box', x: 0, z: -1.3, w: L.FLANK_X * 2, d: 2.6, y0: -1, y1: L.FLANK_H, tag: 'flank' },
    wall(L.NORTH), wall(L.RETURN), wall(L.SOUTH),
    { shape: 'prism', ring: L.WING, y0: -1, y1: L.GALLERY_TOP + 0.5, tag: 'gallery' },
    { shape: 'prism', ring: L.HALL, y0: -1, y1: 5.2, tag: 'hall' },
    { shape: 'box', x: 0.5, z: -11.35, w: 6.6, d: 14.3, y0: 5.2, y1: 7.8, tag: 'nave' },
    { shape: 'box', x: 1.5, z: -27.8, w: 12, d: 17.6, y0: 5.2, y1: 7.6, tag: 'nave' },
    ...L.DOMES.map(([x, z, r]): Collider => ({ shape: 'box', x, z, w: r * 2.3, d: r * 2.3, y0: -1, y1: 6 + r, tag: 'shrine' })),
    { shape: 'box', x: L.SHRINE.x, z: L.SHRINE.z, w: 4.6, d: 4.6, rotY: L.SHRINE.rot, y0: -1, y1: 7, tag: 'shrine' },
    { shape: 'prism', ring: L.ANNEX, y0: -1, y1: 4.5, tag: 'annex' },
    { shape: 'prism', ring: L.KIOSK, y0: -1, y1: 3.9, tag: 'annex' },
  ],
  paths: [
    { id: 'gopuram-pass', kind: 'drive', points: [road(45), road(15), road(-15), road(-40)], width: 12, clearance: 8, note: 'chinatown-sprint: north-east to south-west along South Bridge Road, passing in front of the gopuram. No route enters the temple.' },
  ],
  anchors: [
    { id: 'gopuram', kind: 'poi', pos: [0, 9, L.GZ], heading: OUT, radius: 40 },
    { id: 'main-gate', kind: 'entrance', pos: [0, 0, L.GF + 0.5], heading: OUT, note: 'Main entrance; the compound is closed to races.' },
    { id: 'crowd-gate', kind: 'crowd', pos: [-4.5, 0, L.GF + 0.8], heading: 0, radius: 1.5, amount: 4 },
    { id: 'crowd-corner', kind: 'crowd', pos: [...onN(6, 2.5)], heading: L.NORTH_YAW, radius: 2.5, amount: 5 },
    { id: 'view-across', kind: 'viewpoint', pos: [6, 0, 21], heading: 0.3 },
  ],
  views: {
    main: { pos: W(22, 3, 22), target: W(0, 7, 0), fov: 50 },
    front: { pos: W(0, 2.5, 17), target: W(0, 7, 0), fov: 60 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/300380459', license: 'ODbL' },
    { title: 'A Time-Honoured Temple, BiblioAsia', url: 'https://biblioasia.nlb.gov.sg/all-sections/vol-12-issue-3-oct-dec-2016-time-honoured-temple/', note: 'Five-tier gopuram of 1936, four vimanam, cows on the boundary wall' },
    { title: 'Sri Mariamman Temple, Singapore, Wikipedia', url: 'https://en.wikipedia.org/wiki/Sri_Mariamman_Temple,_Singapore' },
    { title: 'Sri Mariamman Temple, Roots.gov.sg', url: 'https://www.roots.gov.sg/places/places-landing/places/national-monuments/sri-mariamman-temple' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Sri_Mariamman_Temple,_Singapore', license: 'various CC' },
    ...scanSources(['render', 'cast-stone', 'granite', 'timber', 'paving', 'concrete', 'membrane', 'metal-brushed', 'metal-painted']),
  ],
  approximations: [
    'Gopuram height (about 16 m) and gateway size are estimated from photographs.',
    'The sculpted figures follow the arrangement and palette of the tower but do not reproduce individual statues.',
    'Hall roofs, court canopies and the inner shrines follow photographs in simplified form.',
    'Night floodlighting of the gopuram and the gallery festoons are approximated from night photographs.',
  ],
});

function onN(d: number, off: number): [number, number, number] { const [x, z] = L.onNorth(d, off); return [x, 0, z]; }
