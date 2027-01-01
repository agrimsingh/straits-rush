import { scanSources } from '../_kit/bake/scans';
import { defineMeta, ringRect, toWorld, type Collider, type Vec3 } from '../_kit/meta';
import { BED_H, BEDS, CENTRE_Z, CORNICE, COURT_Z, FRAME, FRONT, OUTER, OUTLINE, TH, TOP, TZ } from './layout';

const r2 = (v: number) => Math.round(v * 100) / 100;
const W = (x: number, y: number, z: number) => toWorld(FRAME, [x, y, z]).map(r2) as unknown as Vec3;
const beds = BEDS.map(([x0, z0, x1, z1]) => ({ x: r2((x0 + x1) / 2), z: r2((z0 + z1) / 2), w: r2(x1 - x0), d: r2(z1 - z0) }));

const colliders: Collider[] = [
  { shape: 'prism', ring: OUTLINE, y0: -1, y1: CORNICE },
  { shape: 'box', x: 0, z: TZ, w: 2 * TH, d: 2 * TH, y0: CORNICE, y1: TOP },
  ...beds.map((r): Collider => ({ shape: 'box', ...r, y0: -1, y1: BED_H, roof: false })),
];

export default defineMeta({
  id: 'victoria-theatre', name: 'Victoria Theatre and Concert Hall', district: 'civic-district', tier: 'standard', fidelity: true,
  ...FRAME,
  bounds: { center: [0, 22, 0], radius: 55 }, height: TOP,
  replaces: ['r3899820'],
  exclusion: [
    { ring: OUTLINE },
    { ring: ringRect(0, (COURT_Z + FRONT) / 2, 2 * OUTER + 2, FRONT - COURT_Z), layers: ['vegetation', 'props'] },
    ...beds.map((r) => ({ ring: ringRect(r.x, r.z, r.w + 1, r.d + 1), layers: ['vegetation', 'props'] })),
  ],
  colliders,
  anchors: [
    { id: 'poi', kind: 'poi', pos: [0, 0, COURT_Z], radius: 50, note: 'Victoria Theatre and Concert Hall' },
    { id: 'entrance-front', kind: 'entrance', pos: [0, 0, CENTRE_Z - 1], heading: 0, radius: 4 },
    { id: 'entrance-rear', kind: 'entrance', pos: [0, 0, 24], heading: Math.PI, radius: 4 },
    { id: 'crowd-court', kind: 'crowd', pos: [-8, 0, -30], heading: 0, radius: 3, amount: 8 },
    { id: 'crowd-court-2', kind: 'crowd', pos: [8, 0, -30], heading: 0, radius: 3, amount: 8 },
    { id: 'light-entrance', kind: 'light', light: 'arcade', pos: [0, 4, CENTRE_Z - 1.5], color: 0xffc488, radius: 12 },
  ],
  views: {
    main: { pos: W(0, 3, -115), target: W(0, 26, -20), fov: 60 },
    tower: { pos: W(30, 30, -80), target: W(0, 44, TZ), fov: 30 },
    aerial: { pos: W(-70, 70, -100), target: W(0, 15, 0), fov: 55 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/relation/3899820', license: 'ODbL' },
    { title: 'Wikipedia: Victoria Theatre and Concert Hall', url: 'https://en.wikipedia.org/wiki/Victoria_Theatre_and_Concert_Hall', license: 'CC BY-SA' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Victoria_Theatre_and_Concert_Hall', license: 'various CC' },
    ...scanSources(['render', 'cast-stone', 'clay-tile', 'paving', 'granite', 'membrane', 'metal-painted', 'concrete']),
  ],
  approximations: [
    'The cornice is 20.3 m above ground, measured from photographs against the 54 m tower; the 15 m in the geo record is a value shared by neighbouring buildings.',
    'The footprint is squared off and the rear projections stop 1.6 m short of the mapped line to stay clear of Old Parliament Lane.',
    'Roof plan, side and rear bays and carved ornament are simplified.',
  ],
});
