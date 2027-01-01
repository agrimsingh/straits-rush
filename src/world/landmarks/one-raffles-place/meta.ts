import { defineMeta, offsetRing } from '../_kit/meta';
import { headingOf, rooftopLaunch } from '../uob-plaza/shared-plan';
import { FRAME, H1, HBASE, HLOW, HPOD, POD, SQ, T1, T1FOOT, T1PIER, T1LOW, T2A, T2SQ } from './plan';

const launch = rooftopLaunch({ id: 'tower-one-roof', deck: T1, y: H1 - 1.2, from: [6, 26], to: [6, -1], width: 7, glide: 300, drop: 60, note: 'Roof garden of One Raffles Place Tower 1, launching north toward the Singapore River.' });
export default defineMeta({
  id: 'one-raffles-place',
  name: 'One Raffles Place',
  district: 'cbd',
  tier: 'standard',
  ...FRAME,
  bounds: { center: [0, 138, 55], radius: 170 },
  height: H1,
  lodDistances: [350, 1100],
  replaces: ['w171999293', 'w407705559', 'w407705505', 'w852006883', 'w325793737', 'w325793773', 'w407705492'],
  exclusion: [
    { ring: offsetRing(T2SQ, 1) },
    { ring: [[0, -1], [0, 86], [13, 86], [13, 118.4], [43, 118.4], [43, 35], [34, 24], [32, 11], [43, -1]] },
  ],
  colliders: [
    { shape: 'prism', ring: T1FOOT, y0: -3, y1: HBASE },
    { shape: 'prism', ring: T1PIER, y0: -3, y1: HBASE },
    { shape: 'prism', ring: T1, y0: HBASE, y1: H1 - 1.2 },
    { shape: 'prism', ring: T1LOW, y0: HBASE, y1: HLOW },
    { shape: 'box', x: (SQ.x0 + SQ.x1) / 2, z: (SQ.z0 + SQ.z1) / 2, w: 46, d: 43, y0: -3, y1: 158 },
    { shape: 'prism', ring: T2A, y0: 158, y1: 180 },
    { shape: 'prism', ring: [[0, -6], [-18, 10.8], [0, 15]], y0: 180, y1: 200 },
    { shape: 'prism', ring: POD, y0: -3, y1: HPOD },
  ],
  surfaces: [launch.surface],
  paths: launch.paths,
  anchors: [
    ...launch.anchors,
    { id: 'entrance-east', kind: 'entrance', pos: [26, 0, 27], heading: headingOf(1, 0) },
    { id: 'entrance-podium', kind: 'entrance', pos: [44, 0, 40], heading: -Math.PI / 2 },
    { id: 'entrance-north', kind: 'entrance', pos: [-23, 0, -8], heading: 0 },
    { id: 'crowd-east', kind: 'crowd', pos: [37, 0, 17], radius: 4, amount: 15 },
    { id: 'light-podium', kind: 'light', light: 'shop', pos: [41, 5, 50], amount: 1, radius: 20 },
    { id: 'light-lobby', kind: 'light', light: 'window', pos: [26, 8, 27], amount: 1, radius: 18 },
    { id: 'entrance-battery-road', kind: 'entrance', pos: [23, 0, 3], heading: 0 },
    { id: 'light-portal', kind: 'light', light: 'window', pos: [23, 8, 3], amount: 1, radius: 16 },
    { id: 'light-north', kind: 'light', light: 'window', pos: [-23, 6, -6], amount: 1, radius: 16 },
    { id: 'poi-tower-one', kind: 'poi', pos: [14, 100, 14], note: 'One Raffles Place Tower 1' },
  ],
  views: {
    hero: { pos: [-143, 44, -767], target: [-235, 150, -200], fov: 40 },
    southeast: { pos: [-110, 8, -110], target: [-212, 120, -185], fov: 75 },
  },
  sources: [
    { title: 'OpenStreetMap: One Raffles Place', url: 'https://www.openstreetmap.org/way/171999293', license: 'ODbL' },
    { title: 'Wikipedia: One Raffles Place', url: 'https://en.wikipedia.org/wiki/One_Raffles_Place' },
    { title: 'One Raffles Place 20250903 (2) by DvTor8303', url: 'https://commons.wikimedia.org/wiki/File:One_Raffles_Place_20250903_(2).jpg', license: 'CC0', note: 'Adapted for the window and cladding textures of Tower 1; reference for the generated Tower 2 glazing.' },
    { title: 'Generated glazing and reflection textures', license: 'Generated', note: 'Tower 2 curtain wall and a skyline reflection made with an image generator.' },
  ],
  approximations: [
    'Height 280 m (Wikipedia); CTBUH lists 277.8 m.',
    'Window counts and placement on the diagonal and southern faces are estimated.',
    'Roof slopes of Tower 2 and the zigzag bracing are simplified from photographs.',
    'The podium and the undercut base of Tower 1 are simplified.',
  ],
});
