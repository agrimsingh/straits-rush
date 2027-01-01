import { scanSources } from '../_kit/bake/scans';
import { defineMeta, ribbonRing, toWorld, type Anchor, type Collider, type Ring, type Vec3 } from '../_kit/meta';
import { BRIDGE, DECK, FRAME, GROUND, homeRing, LINK, MID, O, officeRing, PATH, PATH_W, place, pathX, PLAZA, R, rect, RIBBON0, TERRACES, UPLIGHTS } from './layout';

const prism = (ring: Ring, y0: number, y1: number, tag: string): Collider => ({ shape: 'prism', ring, y0, y1, tag });
const W = (x: number, y: number, z: number): Vec3 => toWorld(FRAME, [x, y, z]).map((v) => Math.round(v * 10) / 10) as [number, number, number];

const half = (s: number, office: string, home: string): Collider[] => [
  prism(place(officeRing(6, -2), s), -3, 140, office),
  prism(place(officeRing(6, 4), s), 140, O.roof, office),
  prism(place(rect(O.core[0], O.nz, O.nx, O.core[3]), s), -3, O.crown, office + '-core'),
  prism(place(rect(O.mast[0] - 2.1, O.mast[1] - 4.3, O.mast[0] + 2.1, O.mast[1] + 4.3), s), O.crown, O.tip, office + '-mast'),
  prism(place(rect(O.x1, O.stair[1] - 5.5, O.stair[0] + 2.3, O.stair[1] + 5.5), s), -3, O.stairTop, office + '-stair'),
  prism(place(homeRing(6, 1), s), -3, R.roof, home),
];
const link = rect(LINK.x0, MID - O.z0, LINK.x1, MID + O.z0);
const bridge = rect(BRIDGE.x0, MID - O.z0, BRIDGE.x1, MID + O.z0);
const deck = rect(DECK.x0, MID - R.z0, DECK.x1, MID + R.z0);
const canopy = rect(LINK.x0 - 7, MID - O.z0 + 2, LINK.x0, MID + O.z0 - 2);

const anchors: Anchor[] = [
  { id: 'marina-one', kind: 'poi', pos: [0, 0, 0], radius: 120 },
  { id: 'office-drop-off', kind: 'entrance', pos: [LINK.x0 - 4, 0, MID], heading: Math.PI / 2 },
  { id: 'residences-drop-off', kind: 'entrance', pos: [DECK.x1 + 3, 0, MID], heading: -Math.PI / 2 },
  { id: 'green-heart-north', kind: 'entrance', pos: [PATH[1][0], 0, -86], heading: 0 },
  { id: 'green-heart-south', kind: 'entrance', pos: [17.4, 0, 86], heading: Math.PI },
  { id: 'green-heart', kind: 'crowd', pos: [2, 0, 0], radius: 8, amount: 16 },
  { id: 'drop-off-crowd', kind: 'crowd', pos: [-82, 0, MID], radius: 8, amount: 8 },
  { id: 'drop-off-glow', kind: 'light', light: 'arcade', pos: [-81.5, 5.5, MID], color: 0xffd2a0 },
  { id: 'heart-glow-west', kind: 'light', light: 'shop', pos: [LINK.x1 + 1.5, 4, MID], color: 0xffc890 },
  { id: 'heart-glow-east', kind: 'light', light: 'arcade', pos: [DECK.x0 + 4, 7, MID], color: 0xffc890 },
  ...[-60, -20, 20, 60].map((z, i): Anchor => ({ id: `path-light-${i}`, kind: 'light', light: 'arcade', pos: [pathX(z) + (i % 2 ? 7 : -7), 4.5, z], color: 0xffc890 })),
  ...[1, 13, 21].map((j, i): Anchor => { const [x, y, z] = UPLIGHTS[j]; return { id: `planting-light-${i}`, kind: 'light', light: 'window', pos: [x, y + 3, z], color: 0xffd8a0 }; }),
  { id: 'roof-view', kind: 'viewpoint', pos: [-30, O.roof + 1.7, MID - 60], heading: -Math.PI / 2 },
];

export default defineMeta({
  id: 'marina-one',
  name: 'Marina One',
  district: 'cbd',
  tier: 'standard',
  fidelity: true,
  origin: FRAME.origin,
  rotationY: FRAME.rotationY,
  bounds: { center: [0, 110, 0], radius: 170 },
  height: O.tip,
  replaces: ['w463857949', 'w463857945', 'w463857946', 'w463857947', 'w463857948', 'w941456992', 'w941456993', 'w941456994', 'w941456995', 'w941456996', 'w941456997', 'w463858904', 'w463858905'],
  exclusion: [{ ring: PLAZA }, { ring: ribbonRing(PATH, PATH_W + 2), layers: ['vegetation', 'props'] }],
  colliders: [
    ...half(-1, 'east-tower', 'garden-tower'),
    ...half(1, 'west-tower', 'park-tower'),
    prism(link, -3, LINK.top, 'podium-link'),
    prism(bridge, O.bridge0, O.bridge1, 'sky-bridge'),
    prism(deck, DECK.y0, DECK.top, 'pool-deck'),
    ...TERRACES.map((t, i) => prism(t.ring.filter((_, k) => k % (t.ring.length > 20 ? 3 : 2) === 0), -3, t.y, `terrace-${i}`)),
  ],
  surfaces: [
    { id: 'plaza', ring: PLAZA, y: GROUND, material: 'stone' },
    { id: 'east-roof', ring: place(rect(-40, 50, -20, 64), -1), y: O.roof, material: 'concrete' },
  ],
  paths: [
    { id: 'green-heart', kind: 'drive', points: PATH.map(([x, z]): Vec3 => [x, GROUND + 0.04, z]), width: PATH_W, clearance: RIBBON0 - 2, bidirectional: true,
      note: 'Through the Green Heart courtyard from Commerce Street to Park Street, following the two service entrances.' },
  ],
  anchors,
  shelters: [{ ring: canopy, top: 6.4 }, { ring: deck, top: DECK.y0 }],
  views: {
    main: { pos: W(-191, 2, -192), target: W(-30, 75, -11), fov: 62 },
    east: { pos: W(420, 90, 60), target: W(0, 95, 0), fov: 40 },
    heart: { pos: W(18, 3, -70), target: W(14, 25, 0), fov: 65 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Wikipedia: Marina One', url: 'https://en.wikipedia.org/wiki/Marina_One' },
    { title: 'CTBUH Skyscraper Center', url: 'https://www.skyscrapercenter.com/' },
    { title: 'Generated reflection and interior textures', license: 'Generated', note: 'Reflected skyline, office and residential interiors and lobby rooms made with an image generator from text prompts only.' },
    ...scanSources(['granite', 'cast-stone', 'concrete', 'render', 'paving', 'membrane', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    'Both halves share one mirrored plan; floor levels, sky-garden and bridge heights are estimated from photographs.',
    'Residential balcony frames, roof portals and the courtyard louvre ribbons follow the real rhythm but not exact positions.',
    'The Green Heart is a flat drive path between stepped planted terraces in place of the real multi-level sunken garden.',
    'Lobby interiors and entrance positions are invented.',
  ],
});
