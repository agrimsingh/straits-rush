import { defineMeta, ringRect, stripDeck, toLocal2, toWorld, type Collider, type Vec3 } from '../_kit/meta';
import { ownDeck, v3 } from '../_river-bridges/deck';
import { ANCHOR, BED, CLEAR, deckY, END, EDGE, FRAME, GX, HALF, TOP, TX } from './layout';

const line = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const z = a + ((b - a) * i) / n; return v3(0, deckY(z), z); });
const deck: Vec3[] = [v3(0, 0, END), ...line(HALF, -HALF, 20), v3(0, 0, -END)];
const W = (x: number, y: number, z: number) => v3(...toWorld(FRAME, [x, y, z]));
const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, tag: string): Collider => ({ shape: 'box', x, z, w, d, y0, y1, roof: false, tag });

const colliders: Collider[] = [];
for (const sx of [-1, 1]) {
  colliders.push(box(sx * (GX + 0.45), 0, 1.2, 2 * HALF, -1.2, 3.4, 'barrier'));
  for (const sz of [-1, 1]) {
    colliders.push(box(sx * (TX + 0.15), sz * HALF, 1.6, 2.9, -1, TOP, 'tower'));
    // Lower run of the back stay, where a kart could drive under it.
    colliders.push(box(sx * TX, sz * (ANCHOR - 1.9), 0.9, 4.2, -1, 2.6, 'backstay'));
  }
}
for (const sz of [-1, 1]) colliders.push(box(0, sz * (HALF + 0.6), 11, 4, BED, -0.6, 'abutment'));

export default ownDeck(defineMeta({
  id: 'cavenagh-bridge', name: 'Cavenagh Bridge', district: 'singapore-river', tier: 'standard',
  ...FRAME,
  bounds: { center: [0, 1, 0], radius: 43 }, height: 10.6,
  replaces: ['w479234323', 'w534684103', 'w534684103:0'],
  exclusion: [
    { ring: ringRect(0, 0, 2 * EDGE + 2, 2 * HALF + 4) },
    ...[-1, 1].map((s) => ({ ring: ringRect(0, s * (HALF + 2 + (END - HALF - 2) / 2), 2 * TX + 2.6, END - HALF - 2), layers: ['vegetation', 'props'] })),
  ],
  colliders,
  surfaces: [stripDeck('deck', deck, 2 * GX + 0.4, 'concrete', 1)],
  paths: [{
    id: 'cavenagh-crossing', kind: 'drive', points: deck, width: 2 * CLEAR, clearance: 4.5, bidirectional: true,
    note: 'South (Fullerton) to north (Empress Place). Both ends meet ground y 4 on the geo walk w534684103; the south end opens toward the Fullerton approach. Deck camber 0.8 m, maximum grade 5%. One slim lantern hangs to 4.55 m on the centreline of each portal; elsewhere headroom under the cross girders is 5.6 m. Single-file to three karts abreast. Use style "existing".',
  }],
  anchors: [
    { id: 'poi', kind: 'poi', pos: [0, deckY(0), 0], radius: 40, note: 'Cavenagh Bridge' },
    { id: 'entrance-south', kind: 'entrance', pos: [0, 0, HALF + 2], heading: Math.PI, radius: 4 },
    { id: 'entrance-north', kind: 'entrance', pos: [0, 0, -HALF - 2], heading: 0, radius: 4 },
    { id: 'spawn-south', kind: 'spawn', pos: [0, 0, END - 2], heading: 0 },
    { id: 'crowd-mid', kind: 'crowd', pos: [1.5, deckY(4), 4], heading: -Math.PI / 2, radius: 8, amount: 16 },
    { id: 'view-downstream', kind: 'viewpoint', pos: [2.4, 2.4, 0], heading: -Math.PI / 2 },
    { id: 'lamp-south', kind: 'light', light: 'street', pos: [0, 4.6, HALF], color: 0xffc890, radius: 12, amount: 1 },
    { id: 'lamp-north', kind: 'light', light: 'street', pos: [0, 4.6, -HALF], color: 0xffc890, radius: 12, amount: 1 },
    { id: 'wash-mid', kind: 'light', light: 'neon', pos: [0, 3, 0], color: 0x2f6bff, radius: 30, amount: 1 },
  ],
  views: {
    main: { pos: W(75, 3, -40), target: W(0, 3, 0), fov: 45 },
    portal: { pos: W(0, 2, -HALF - 19), target: W(0, 4, -HALF), fov: 50 },
    deck: { pos: W(1, 2.4, 14), target: W(0, 4, -HALF), fov: 60 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/479234323', license: 'ODbL' },
    { title: 'Wikipedia: Cavenagh Bridge', url: 'https://en.wikipedia.org/wiki/Cavenagh_Bridge', license: 'CC BY-SA' },
    { title: 'Structurae: Cavenagh Bridge', url: 'https://structurae.net/en/structures/cavenagh-bridge' },
    { title: 'NHB Roots: Singapore River Bridges', url: 'https://www.roots.gov.sg/places/places-landing/Places/national-monuments/singapore-river-bridges' },
    { title: "Grace's Guide: Cavenagh Bridge, Singapore", url: 'https://www.gracesguide.co.uk/Cavenagh_Bridge,_Singapore' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Cavenagh_Bridge', license: 'various CC' },
  ],
  approximations: [
    'Tower spacing, height, camber and stay anchorages are measured from photographs.',
    'Chain link counts are reduced; the crest and inscriptions are simplified.',
    'Fixed blue night lighting stands in for the changeable colour scheme.',
    'The police notice boards and bollards that stand mid-entrance in reality are moved beside the southern portal to keep the deck drivable.',
  ],
}), (x, z) => Math.abs(toLocal2(FRAME, [x, z])[1]) > HALF);
