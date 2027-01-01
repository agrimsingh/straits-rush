import { scanSources } from '../_kit/bake/scans';
import { defineMeta, type Collider, type Vec2 } from '../_kit/meta';
import { circle, octo, rooftopLaunch } from './shared-plan';
import { A2, at2, D3, D4, DECK2, FRAME, GROUND, H1, H2, HALL, L, M, PASS, PIERS, POD, POD2, RINGS1, RINGS2, S1, S2, S3, T2 } from './plan';

const rect = (a: number, c: number, d: number, e: number): Vec2[] => [[a, c], [a, e], [d, e], [d, c]];
const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): Collider => ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1 });
const dia = (tip: number, cx: number, cz: number, y0: number, y1: number): Collider => ({ shape: 'box', x: cx, z: cz, w: tip * Math.SQRT2, d: tip * Math.SQRT2, rotY: Math.PI / 4, y0, y1 });
const { x0, x1, z0, z1 } = POD;
// Take-off from the roof of Plaza Two, heading north over the river.
const launch = rooftopLaunch({ id: 'plaza-two-roof', deck: circle(DECK2.r, 16, T2[0], T2[1]), y: H2, from: [T2[0], T2[1] + DECK2.from], to: [T2[0], T2[1] + DECK2.to], width: 8, clear: 14, glide: 220, drop: 50, note: 'Roof of UOB Plaza Two, launching north over the Singapore River.' });

export default defineMeta({
  id: 'uob-plaza',
  name: 'UOB Plaza',
  district: 'cbd',
  tier: 'standard',
  fidelity: true,
  ...FRAME,
  bounds: { center: [51, 135, 6], radius: 170 },
  height: H1,
  lodDistances: [200, 1100],
  replaces: ['w335167827', 'w171999282', 'w106193385', 'w335574380', 'w743564832', 'r14314582', 'r14314584'],
  exclusion: [
    { ring: octo(25.3, 37.4) },
    { ring: GROUND },
    { ring: rect(15, -23, 100, 32.5) },
    { ring: at2([[-9, -20], [-9, 36], [-7, 42], [14, 42], [19, 38], [20, 6], [20, -9], [9, -20]]) },
  ],
  colliders: [
    { shape: 'prism', ring: RINGS1.bay, y0: -3, y1: L.bay },
    box(-S1, -S1, S1, S1, L.bay, L.s1),
    box(-S2, -S2, S2, S2, L.s1, L.deck),
    dia(22, 0, 0, L.bay, L.d1),
    dia(D3, 0, 0, L.d1, L.deck + 1),
    { shape: 'cylinder', x: 0, z: 0, r: 15.5, y0: L.deck, y1: H1 - 0.4 },
    { shape: 'cylinder', x: T2[0], z: T2[1], r: A2 + 1, y0: -3, y1: M.oct },
    { shape: 'prism', ring: at2(RINGS2.d), y0: M.oct, y1: M.d },
    box(T2[0] - S3, T2[1] - S3, T2[0] + S3, T2[1] + S3, M.d, M.s),
    { shape: 'cylinder', x: T2[0], z: T2[1], r: D4 - 2.5, y0: M.s, y1: H2 - 0.2 },
    box(x0, z0, x1, z1, POD.soffit, POD.top),
    box(x0 + 0.5, z0 + 1.2, x1 - 0.5, z1 - 1.2, POD.top, POD.upper),
    { shape: 'prism', ring: HALL, y0: -3, y1: POD.soffit },
    ...[PIERS.zn, PIERS.zs].map((z) => box(PIERS.xw - PIERS.hw, z - PIERS.hd, PIERS.xw + PIERS.hw, z + PIERS.hd, -3, POD.soffit)),
    box(S1, -8.5, x0, 8.5, POD.soffit, POD.top - 0.6),
    box(x1, -15, T2[0] - 10, 12, POD.soffit, POD.top - 0.6),
    { shape: 'prism', ring: POD2, y0: -3, y1: 20 },
  ],
  surfaces: [launch.surface, { id: 'passage-floor', ring: rect(x0, z0 - 2.5, x1, z1 + 2), y: 0.15, material: 'stone' }],
  paths: [
    ...launch.paths,
    { id: 'podium-passage', kind: 'shortcut', points: [[PASS.mid, 0.15, z1 + 6], [PASS.mid, 0.15, 5], [PASS.mid, 0.15, z0 - 6]], width: 12, clearance: 10, bidirectional: true, note: 'Open city room under the UOB Plaza podium, from Chulia Street through to Boat Quay.' },
  ],
  anchors: [
    ...launch.anchors,
    { id: 'entrance-plaza-one', kind: 'entrance', pos: [25, 0.15, 0], heading: Math.PI / 2 },
    { id: 'entrance-passage', kind: 'entrance', pos: [PASS.mid, 0.15, z0 - 3], heading: 0 },
    { id: 'crowd-passage', kind: 'crowd', pos: [66, 0.15, -27.5], radius: 4, amount: 12 },
    { id: 'crowd-forecourt', kind: 'crowd', pos: [-22, 0, 14], radius: 4, amount: 8 },
    { id: 'light-passage-n', kind: 'light', light: 'arcade', pos: [PASS.mid, 10, -10], radius: 18 },
    { id: 'light-passage-s', kind: 'light', light: 'arcade', pos: [PASS.mid, 10, 20], radius: 18 },
    { id: 'light-lobby', kind: 'light', light: 'window', pos: [-24, 5, 0], radius: 14 },
    { id: 'poi-plaza-one', kind: 'poi', pos: [0, 100, 0], note: 'UOB Plaza One' },
  ],
  shelters: [{ ring: rect(x0, z0, x1, z1), top: POD.soffit }],
  views: {
    river: { pos: [-380, 6, -630], target: [-300, 150, -280], fov: 50 },
    kart: { pos: [-313, 6, -325], target: [-290, 14, -280], fov: 65 },
  },
  sources: [
    { title: 'OpenStreetMap building parts, UOB Plaza', url: 'https://www.openstreetmap.org/relation/14314582', license: 'ODbL' },
    { title: 'Wikipedia: UOB Plaza', url: 'https://en.wikipedia.org/wiki/UOB_Plaza' },
    { title: 'CTBUH Skyscraper Center: United Overseas Bank Plaza One', url: 'https://www.skyscrapercenter.com/building/united-overseas-bank-plaza-one/636' },
    { title: 'Cladding Interface Management: UOB Plaza, Singapore (CIB W89, 1996)', url: 'https://www.irbnet.de/daten/iconda/CIB9440.pdf' },
    { title: 'Twists and turns of UOB Plaza (The Straits Times, 2007)', url: 'http://reallyarchitecture.blogspot.com/2007/10/uob-plaza-straits-times-article-part-1.html' },
    { title: 'Generated facade and glazing textures', license: 'Generated', note: 'Granite facade, cladding panels, office windows, lobby and hall interiors, frosted glass and a riverside reflection made with an image generator from text prompts only.' },
    ...scanSources(['granite', 'cast-stone', 'concrete', 'metal-brushed', 'metal-painted', 'membrane']),
  ],
  approximations: [
    'Setback heights are measured from photographs (±4 m) and are lower than the OSM part heights.',
    'Podium height (21–26 m) follows photographs rather than the 33 m in the geo data.',
    'Plaza Two upper setbacks, the south wing of the podium and the depth of the banking hall are simplified.',
    'Company emblems are reduced to plain red bars and plain lettering; plaza sculptures are omitted.',
    'Lobby and banking hall interiors are simplified from views through the glass; clumping palms stand in for bamboo. By day the clear glazing shows generated interiors.',
  ],
});
