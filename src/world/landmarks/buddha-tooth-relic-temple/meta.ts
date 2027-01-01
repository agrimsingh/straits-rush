import { defineMeta, type Collider, type Vec2 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import { ABAY, CANOPY, APROJ, AZ, BELL, COURT_X, CZ, DOOR_F, DOOR_R, GATE, GFZ, GRX, GRZ, GX, HALL, HALL_RING, MAIN, ORIGIN, OX, REAR_HALL as RH, ROT, SITE, TX, TZ, W3, Y, rect, sq } from './plan';

const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, tag: string, roof = false): Collider =>
  ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1, tag, roof });
const prism = (ring: readonly Vec2[], y0: number, y1: number, tag: string, roof = false): Collider => ({ shape: 'prism', ring, y0, y1, tag, roof });
const LOW = Y.s0;

// Shell around the hall; only the two doorway plugs open.
const H = HALL;
const colliders: Collider[] = [
  box(-GRX - 0.25, -H.x, GRZ, GFZ, -3, LOW, 'shell-west'),
  box(H.x, GRX + 0.25, GRZ, GFZ, -3, LOW, 'shell-east'),
  box(-H.x, -RH.x, GRZ, H.z0, -3, LOW, 'shell-rear'),
  box(RH.x, H.x, GRZ, H.z0, -3, LOW, 'shell-rear'),
  box(-RH.x, -H.link, GRZ, RH.z0, -3, LOW, 'shell-rear'),
  box(H.link, RH.x, GRZ, RH.z0, -3, LOW, 'shell-rear'),
  box(-H.x, -GX, H.z1, GFZ, -3, LOW, 'shell-front'),
  box(GX, H.x, H.z1, GFZ, -3, LOW, 'shell-front'),
  box(-GX, -H.link, H.z1, DOOR_F.z, -3, LOW, 'shell-front'),
  box(H.link, GX, H.z1, DOOR_F.z, -3, LOW, 'shell-front'),
  box(-H.link, H.link, GRZ, RH.z0, 3.6, LOW, 'passage-ceiling'),
  box(-RH.x, RH.x, RH.z0, H.z0, RH.top + 0.1, LOW, 'rear-hall-ceiling'),
  box(-H.x, H.x, H.z0, H.z1, H.top, H.top + 0.5, 'hall-ceiling'),
  { ...box(-H.link, H.link, DOOR_F.z - 0.5, DOOR_F.z + 0.2, -3, LOW, 'door-front'), gate: 'main' },
  { ...box(-H.link, H.link, GRZ - 0.2, GRZ + 0.5, -3, 3.6, 'door-rear'), gate: 'main' },
  box(-H.x - 0.4, -H.x, H.z0, H.z1, LOW, H.top + 0.5, 'hall-wall'),
  box(H.x, H.x + 0.4, H.z0, H.z1, LOW, H.top + 0.5, 'hall-wall'),
  box(-H.x, H.x, H.z1, H.z1 + 0.4, LOW, H.top + 0.5, 'hall-wall'),
  box(-H.x, H.x, H.z0 - 0.4, H.z0, LOW, H.top + 0.5, 'hall-wall'),
  prism(MAIN, H.top + 0.5, Y.roof + 0.5, 'body'),
  box(-OX, OX, AZ, CZ - TZ, LOW, Y.e0 + Y.e0rise, 'annex', true),
  box(-ABAY, ABAY, AZ - APROJ, AZ, LOW, Y.e0 + Y.e0rise, 'annex'),
  box(-OX + 0.4, OX - 0.4, AZ + 0.8, CZ - TZ - 4.5, Y.e0 + Y.e0rise, Y.e0 + 5.2, 'annex-upper'),
  box(-4.5, 4.5, AZ - 0.3, CZ - TZ - 8.5, Y.e0 + 5.2, Y.e0 + 8.0, 'tea-hall'),
  box(-4, 4, CZ - 4.6, CZ + 3.4, Y.roof, Y.cenTop - 1, 'central-pavilion'),
  { ...box(-GRX - CANOPY, GRX + CANOPY, GRZ - CANOPY, GRZ, Y.canopy - 0.15, 5.2, 'canopy'), kind: 'camera' },
  { ...box(GRX, GRX + CANOPY, GRZ, GFZ, Y.canopy - 0.15, 5.2, 'canopy'), kind: 'camera' },
  { ...box(-GRX - CANOPY, -GRX, GRZ, GFZ, Y.canopy - 0.15, 5.2, 'canopy'), kind: 'camera' },
  box(-GATE.b - 1.5, GATE.b + 1.5, GATE.back - 1.5, GATE.z + 1.5, 4.3, GATE.eave + 1.8, 'gate-roof'),
];
for (const s of [-1, 1]) {
  for (const t of [-1, 1]) colliders.push(prism(sq(s * TX, CZ + t * TZ, 2.6), Y.roof, Y.pavTop, 'corner-pavilion'));
  const m = (a: number, b: number) => (s > 0 ? [a, b] : [-b, -a]) as [number, number];
  colliders.push(box(...m(GATE.b + 0.3, COURT_X), GFZ, BELL.z + BELL.h + 0.6, -3, Y.s0, 'wing'));
  colliders.push(prism(sq(s * BELL.x, BELL.z, BELL.h + 0.9), 4.6, 12.5, 'bell-tower'));
  for (const x of [GATE.a, GATE.b]) for (const z of [GATE.z, GATE.back]) colliders.push({ shape: 'cylinder', x: s * x, z, r: 0.4, y0: -1, y1: 5, roof: false, tag: 'gate-column' });
  colliders.push(box(...m(GATE.b + 0.6, GATE.b + 1.9), GATE.z + 0.4, GATE.z + 1.4, -1, 3, 'guardian'));
}

export default defineMeta({
  id: 'buddha-tooth-relic-temple', name: 'Buddha Tooth Relic Temple', district: 'chinatown', tier: 'major', fidelity: true,
  origin: ORIGIN, rotationY: ROT,
  bounds: { center: [0, 16, 0], radius: 47 }, height: Y.spire,
  replaces: ['w47298635', 'w429674890', 'w429674892', 'w429674893', 'w429674895', 'w429674896', 'w429674905', 'w1229267489', 'cl-78ef71120e'],
  exclusion: [{ ring: SITE }],
  colliders,
  surfaces: [
    { id: 'forecourt', ring: rect(-GATE.b - 0.3, GATE.b + 0.3, DOOR_F.z, GATE.z + 1), y: 0.2, material: 'stone' },
    { id: 'hall-floor', ring: HALL_RING, y: Y.floor, material: 'stone' },
  ],
  interiors: [{
    id: 'main', ring: HALL_RING, floorY: Y.floor, topY: H.top, entrances: ['entrance-main', 'entrance-rear'],
    note: `Place of worship, on foot only. Main hall 18.8 × 37 m and 8.2 m high, plus a 16.8 × 13.7 m rear hall 5 m high (the Universal Wisdom Hall) behind it, open across its full width, and a 4.8 m wide passage to each doorway; keep the 1 m rear passage under 3.2 m. Doorways 3.4 m wide (front ${DOOR_F.h} m, rear ${DOOR_R.h} m high) on the ring edge. Entrance headings face outward. Gate 'main' opens both plugs; group contents:main holds the stand-in. No exterior geometry enters either hall.`,
  }],
  anchors: [
    { id: 'entrance-main', kind: 'entrance', pos: [0, Y.floor, DOOR_F.z], heading: Math.PI, note: 'Front door of the main hall, faces outward to the forecourt and gate.' },
    { id: 'entrance-rear', kind: 'entrance', pos: [0, Y.floor, DOOR_R.z], heading: 0, note: 'Rear door, faces outward.' },
    { id: 'temple-poi', kind: 'poi', pos: [0, 0, 0], radius: 45, note: 'Buddha Tooth Relic Temple and Museum' },
    { id: 'gate-crowd', kind: 'crowd', pos: [0, 0, GATE.z + 5], heading: Math.PI, radius: 8, amount: 20 },
    { id: 'rear-crowd', kind: 'crowd', pos: [6, 0, GRZ - 4], heading: 0, radius: 5, amount: 12 },
  ],
  shelters: [
    { ring: rect(-GRX - CANOPY, GRX + CANOPY, GRZ - CANOPY, GFZ + 1), top: Y.canopy },
    { ring: rect(-GATE.b, GATE.b, GATE.back, GATE.z), top: 4.8 },
  ],
  views: {
    front: { pos: W3(-22, 6, 72), target: W3(0, 15, 10), fov: 50 },
    sago: { pos: W3(95, 22, 55), target: W3(0, 18, 0), fov: 32 },
    rear: { pos: W3(-40, 45, -80), target: W3(0, 12, -5), fov: 50 },
    lane: { pos: W3(-80, 3, -30), target: W3(0, 15, -5), fov: 50 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/47298635', license: 'ODbL' },
    { title: 'Wikipedia: Buddha Tooth Relic Temple and Museum', url: 'https://en.wikipedia.org/wiki/Buddha_Tooth_Relic_Temple_and_Museum', license: 'CC BY-SA' },
    { title: 'Buddha Tooth Relic Temple: architecture and design', url: 'https://www.buddhatoothrelictemple.org.sg/architecture-design' },
    { title: 'Design consultant project sheet', url: 'http://www.bjzhuhe.com/index.php?a=show&c=index&catid=5&id=155&m=content' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Buddha_Tooth_Relic_Temple_and_Museum,_Singapore', license: 'various CC' },
    ...scanSources(['timber', 'render', 'concrete', 'cast-stone', 'paving', 'granite', 'membrane', 'metal-brushed', 'metal-painted', 'fabric']),
  ],
  approximations: [
    'Storey heights measured from photographs; the spire reaches 37.7 m against a published 37.97 m and OSM 30 m.',
    'Plan regularised and made symmetric from the OSM outline and photographs.',
    'Bracket sets, guardian figures and roof ornaments are simplified. Festive lanterns are omitted.',
    'The exact order of ground-floor panels and notices, the rooms behind the glass, rooftop plant and the choice of garden plants are estimated.',
    'The interior volumes are estimates; distant-LOD bracket sets are omitted.',
  ],
});
