import { scanSources } from '../_kit/bake/scans';
import { defineMeta, toWorld } from '../_kit/meta';
import { headingOf, rooftopLaunch } from '../uob-plaza/shared-plan';
import { APRON, DINING, EAST, FRAME, GROUND, L, LOW, MAIN, outline, PODIUM, rect, SITE, TOWERS, WEST, WING, WING_GROUND, WING_PIERS, type Rect } from './layout';

const box = (r: Rect, y0: number, y1: number, tag: string) => ({ shape: 'box' as const, x: (r[0] + r[2]) / 2, z: (r[1] + r[3]) / 2, w: r[2] - r[0], d: r[3] - r[1], y0, y1, tag });
const launch = rooftopLaunch({ id: 'east-roof', deck: rect(EAST.x0 + 4, -6, EAST.x1, 6), y: EAST.top, from: [5, 0], to: [EAST.x1, 0], width: 10, glide: 260, drop: 60, note: 'East Tower roof, launching east toward Marina Bay.' });

export default defineMeta({
  id: 'ioi-central-boulevard-towers',
  name: 'IOI Central Boulevard Towers',
  district: 'cbd',
  tier: 'standard',
  fidelity: true,
  ...FRAME,
  bounds: { center: [-5, 118, 0], radius: 155 },
  height: WEST.top,
  lodDistances: [220, 800],
  replaces: ['w1206694672'],
  exclusion: [{ ring: SITE }],
  colliders: [
    box(GROUND, -3, L.shop, 'retail'),
    box(MAIN, L.shop, L.deck, 'podium'),
    box(LOW, -3, L.low, 'podium-south'),
    { shape: 'prism', ring: WING_GROUND, y0: -3, y1: L.wing, tag: 'wing-ground' },
    { shape: 'prism', ring: WING, y0: L.wing, y1: L.deck, tag: 'wing' },
    ...WING_PIERS.map(([x, z]) => box([x - 0.85, z - 0.85, x + 0.85, z + 0.85], -3, L.wing, 'pier')),
    box(DINING, L.deck, L.deck + 5, 'restaurant'),
    ...TOWERS.flatMap((t) => [
      { shape: 'prism' as const, ring: outline(t), y0: t.base, y1: t.top, tag: `${t.id}-tower` },
      box(t.core, L.deck, t.base, `${t.id}-core`),
      ...t.cols.map(([x, z]) => box([x - 0.8, z - 0.8, x + 0.8, z + 0.8], L.deck, t.base, 'column')),
    ]),
  ],
  surfaces: [
    { id: 'plaza', ring: APRON, y: 0.06, material: 'stone' },
    { id: 'central-green', ring: PODIUM, y: L.deck, material: 'stone' },
    launch.surface,
  ],
  paths: [
    ...launch.paths,
    { id: 'colonnade', kind: 'walk', points: [[-65, 0.06, 32], [-65, 0.06, -19.8], [-40, 0.06, -18.6]], width: 2, clearance: 5, bidirectional: true, note: 'Open colonnade under the west wing.' },
  ],
  anchors: [
    ...launch.anchors,
    { id: 'ioi', kind: 'poi', pos: [0, 0, 0], radius: 100, note: 'IOI Central Boulevard Towers' },
    { id: 'boulevard-entrance', kind: 'entrance', pos: [22, 0, GROUND[1] - 0.5], heading: headingOf(0, -1) },
    { id: 'west-entrance', kind: 'entrance', pos: [-62.5, 0, 4], heading: headingOf(-1, 0) },
    { id: 'east-entrance', kind: 'entrance', pos: [GROUND[2] + 0.5, 0, -4], heading: headingOf(1, 0) },
    { id: 'boulevard-crowd', kind: 'crowd', pos: [22, 0.06, -25.5], radius: 4, amount: 10 },
    { id: 'corner-crowd', kind: 'crowd', pos: [-76, 0.06, -28], radius: 3, amount: 8 },
    { id: 'garden-crowd', kind: 'crowd', pos: [64, L.deck, 0], radius: 5, amount: 10 },
    { id: 'arcade-light', kind: 'light', light: 'arcade', pos: [50, 4, -25], color: 0xffc890, radius: 18 },
    { id: 'entrance-light', kind: 'light', light: 'shop', pos: [22, 4, -27], color: 0xffc890, radius: 16 },
    { id: 'colonnade-light', kind: 'light', light: 'arcade', pos: [-70, 4.5, -22], color: 0xffc890, radius: 12 },
    { id: 'garden-view', kind: 'viewpoint', pos: [70, L.deck + 1.7, -1], heading: headingOf(1, 0) },
  ],
  shelters: [{ ring: WING, top: L.wing }, { ring: rect(...MAIN), top: L.shop }, ...TOWERS.map((t) => ({ ring: outline(t), top: t.base }))],
  views: {
    main: { pos: toWorld(FRAME, [260, 110, -60]), target: toWorld(FRAME, [0, 100, 0]), fov: 60 },
    west: { pos: toWorld(FRAME, [-260, 140, -60]), target: toWorld(FRAME, [-50, 120, 0]), fov: 60 },
  },
  sources: [
    { title: 'OpenStreetMap: IOI Central Boulevard Towers', url: 'https://www.openstreetmap.org/way/1206694672', license: 'ODbL' },
    { title: 'CTBUH Skyscraper Center: IOI Central Boulevard Towers', url: 'https://www.skyscrapercenter.com/complex/6598' },
    { title: 'IOI Properties: IOI Central Boulevard Towers', url: 'https://www.ioiproperties.com.sg/portfolio/ioi-central-boulevard-towers' },
    { title: 'IOI Central Boulevard Towers leasing presentation', url: 'https://files.ioiproperties.com.my/dsites/s3fs-public/2025-04/IOI%20Central%20Boulevard%20Towers_Deck.pdf' },
    { title: 'Generated IOI Central Boulevard Towers textures', license: 'Generated', note: 'Office, lobby and shop interiors and the facades of mirrored neighbours made with an image generator from text prompts only.' },
    ...scanSources(['granite', 'paving', 'concrete', 'membrane', 'timber']),
  ],
  approximations: [
    'Heights 238 m (West, CTBUH 237.9 m) and 100.4 m (East); podium and soffit levels are measured from the leasing elevation and photographs.',
    'The East Tower is 69.5 m long, from published core-to-window depths; the OSM part runs to the end of the podium.',
    'The garden layout, colonnade depth and arrival hall interior are simplified.', 'The skyline mirrored in the glass is a composed arrangement of nearby towers; office, lobby and shop interiors are generated.',
    'The south faces have little reference and repeat the north treatment.',
  ],
});
