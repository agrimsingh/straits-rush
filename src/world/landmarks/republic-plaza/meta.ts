import { defineMeta } from '../_kit/meta';
import { headingOf, rooftopLaunch } from '../uob-plaza/shared-plan';
import { A, CROWN, DECK, FRAME, H, H2, HLINK, HPOD, LINK, octa, PODIUM, SITE, T0, T1, T2, T_II } from './plan';

const launch = rooftopLaunch({ id: 'tower-roof', deck: DECK, y: H, from: [-7, -7], to: [8.8, 8.8], width: 8, glide: 300, drop: 60, note: 'Top of the Republic Plaza crown, launching south-east toward Marina Bay.' });
export default defineMeta({
  id: 'republic-plaza',
  name: 'Republic Plaza',
  district: 'cbd',
  tier: 'standard',
  ...FRAME,
  bounds: { center: [-10, 138, -15], radius: 165 },
  height: H,
  lodDistances: [350, 1100],
  replaces: ['w171999304', 'w739513983'],
  exclusion: [{ ring: SITE }],
  colliders: [
    { shape: 'prism', ring: T0, y0: -3, y1: 96 },
    { shape: 'prism', ring: T1, y0: 96, y1: 184 },
    { shape: 'prism', ring: T2, y0: 184, y1: 266 },
    { shape: 'prism', ring: octa(CROWN[1][0], CROWN[1][1]), y0: 266, y1: 274 },
    { shape: 'prism', ring: DECK, y0: 274, y1: H },
    { shape: 'prism', ring: PODIUM, y0: -3, y1: HPOD },
    { shape: 'prism', ring: LINK, y0: -3, y1: HLINK },
    { shape: 'prism', ring: T_II, y0: HPOD, y1: H2 },
  ],
  surfaces: [launch.surface],
  paths: launch.paths,
  anchors: [
    ...launch.anchors,
    { id: 'entrance-east', kind: 'entrance', pos: [A + 1.5, 0, 0], heading: headingOf(1, 0), note: 'Drop-off on D\'Almeida Street' },
    { id: 'entrance-south', kind: 'entrance', pos: [0, 0, A + 1.5], heading: headingOf(0, 1) },
    { id: 'entrance-north', kind: 'entrance', pos: [-2, 0, -68], heading: headingOf(0.1, -1), note: 'Podium entrance on Malacca Street' },
    { id: 'crowd-east', kind: 'crowd', pos: [28, 0, -4], radius: 3, amount: 12 },
    { id: 'light-east', kind: 'light', light: 'window', pos: [A + 2, 8, 0], amount: 1, radius: 20 },
    { id: 'light-south', kind: 'light', light: 'window', pos: [0, 6, A + 2], amount: 1, radius: 16 },
    { id: 'light-north', kind: 'light', light: 'shop', pos: [-2, 4, -67], amount: 1, radius: 18 },
    { id: 'poi-tower', kind: 'poi', pos: [0, 140, 0], note: 'Republic Plaza' },
  ],
  views: {
    southeast: { pos: [64, 6, 200], target: [-232, 130, 0], fov: 55 },
  },
  sources: [
    { title: 'OpenStreetMap: Republic Plaza', url: 'https://www.openstreetmap.org/way/171999304', license: 'ODbL' },
    { title: 'Wikipedia: Republic Plaza (Singapore)', url: 'https://en.wikipedia.org/wiki/Republic_Plaza_(Singapore)' },
    { title: 'Republic Plaza 20250903 by DvTor8303', url: 'https://commons.wikimedia.org/wiki/File:Republic_Plaza_20250903.jpg', license: 'CC0', note: 'Adapted for the glass and granite facade textures.' },
    { title: 'Generated reflection texture', license: 'Generated', note: 'A skyline reflection made with an image generator.' },
  ],
  approximations: [
    'Height 280 m (Wikipedia); CTBUH lists 276.3 m.',
    'Setback heights, notch positions and crown steps are measured from photographs.',
    'The west face has no clear reference and repeats the other three faces.',
    'The crown lights are a neutral white; the real crown changes colour.',
    'The extent of the podium and the orientation of Tower II are estimates.',
  ],
});
