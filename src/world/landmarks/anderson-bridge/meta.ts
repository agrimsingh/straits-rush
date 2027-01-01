import { defineMeta, ringRect, stripDeck, toLocal2, toWorld, type Anchor, type Collider, type LandmarkPath, type Vec3 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import { ownDeck, r3, v3 } from '../_river-bridges/deck';
import { ABUT, apronEnd, apronX, ARCH_C, ARCH_D, ARCH_TOP, ARCH_W, BED, BED_H, BEDS, CAMBER_HALF, CHANNEL, CHANNEL_DEPTH, deckY, DEPTH, underDepth, EDGE, END, FRAME, GIRDERS, HALF, LANE, OPEN, PIER_D, PIER_TOP, PIER_W, PZ, RX } from './layout';

const line = (x: number): Vec3[] => [v3(x, 0, END), ...Array.from({ length: 21 }, (_, i) => { const z = CAMBER_HALF * (1 - i / 10); return v3(x, deckY(z), z); }), v3(x, 0, -END)];
const W = (x: number, y: number, z: number) => v3(...toWorld(FRAME, [x, y, z]));
const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, tag: string): Collider => ({ shape: 'box', x: r3(x), z, w, d, y0, y1, roof: false, tag });

const pier = (ARCH_W - OPEN) / 2;
/** Underside of the colliders over the boat channel, and over the haunches either side. */
const clear = r3(deckY(CHANNEL) - CHANNEL_DEPTH), haunch = r3(deckY(21) - underDepth(21));
const spans = (x: number, w: number, end: number, top: number, tag: string): Collider[] => [
  box(x, 0, w, 2 * CHANNEL, clear, top, tag),
  ...[-1, 1].flatMap((e) => [box(x, e * (CHANNEL + 21) / 2, w, 21 - CHANNEL, haunch, top, tag), box(x, r3(e * (21 + end) / 2), w, r3(end - 21), -DEPTH, top, tag)]),
];
const colliders: Collider[] = GIRDERS.flatMap((x) => spans(x, 1.2, HALF, 5.5, 'girder'));
for (const s of [-1, 1]) {
  colliders.push(...spans(s * RX, 0.6, HALF + 1, 3.2, 'railing'));
  colliders.push(box(0, s * PZ, PIER_W + 0.2, PIER_D + 0.2, -1, PIER_TOP, 'pier'));
  colliders.push(box(0, s * (ABUT + 2.7), 2 * EDGE + 4.4, 5.4, BED, -0.6, 'abutment'));
  for (const e of [-1, 1]) {
    for (const k of [-1, 1]) colliders.push(box(s * (ARCH_C + (k * (OPEN + pier)) / 2), e * PZ, r3(pier), ARCH_D, -1, ARCH_TOP, 'portal'));
  }
}
for (const [x0, z0, x1, z1] of BEDS) colliders.push(box((x0 + x1) / 2, r3((z0 + z1) / 2), r3(x1 - x0), r3(z1 - z0), -1, BED_H, 'planter'));

const paths: LandmarkPath[] = [1, -1].map((s) => ({
  id: s > 0 ? 'anderson-east' : 'anderson-west', kind: 'drive', points: s > 0 ? line(LANE) : line(-LANE).reverse(), width: 6.5, clearance: 5.2, bidirectional: true,
  note: `One of two carriageways split by the central girder. ${s > 0 ? 'Runs from the Fullerton side to Empress Place; starts beside road node n237054799 (w1121759129).' : 'Runs from Empress Place back to the Fullerton side, ending on road edge w1208744551.'} Both ends at y 4, camber 1.2 m, maximum grade 7.5%. Headroom is over 6 m at mid-lane and 5.2 m at the edges of the corridor.`,
}));

const anchors: Anchor[] = [
  { id: 'poi', kind: 'poi', pos: [LANE, deckY(0), 0], radius: 40, note: 'Anderson Bridge' },
  { id: 'entrance-south', kind: 'entrance', pos: [LANE, 0, END - 1], heading: Math.PI, radius: 5 },
  { id: 'entrance-north', kind: 'entrance', pos: [LANE, 0, -END + 1], heading: 0, radius: 5 },
  { id: 'spawn-south', kind: 'spawn', pos: [LANE, r3(deckY(HALF)), HALF], heading: 0 },
  ...[-12, 0, 12].map((z, i): Anchor => ({ id: `crowd-${i}`, kind: 'crowd', pos: [-LANE, r3(deckY(z)), z], heading: Math.PI / 2, radius: 3, amount: 8 })),
  { id: 'view-bay', kind: 'viewpoint', pos: [RX - 0.8, r3(deckY(2) + 1.6), 2], heading: -Math.PI / 2 },
  ...[1, -1].map((s): Anchor => ({ id: `lamp-${s > 0 ? 'south' : 'north'}`, kind: 'light', light: 'street', pos: [0, PIER_TOP + 1, s * (PZ + 2)], color: 0xffc890, radius: 16 })),
  ...[1, -1].map((s): Anchor => ({ id: `wash-${s > 0 ? 'east' : 'west'}`, kind: 'light', light: 'neon', pos: [s * (RX + 1.5), 2.5, 0], color: 0xff4f9a, radius: 25 })),
];

export default ownDeck(defineMeta({
  id: 'anderson-bridge', name: 'Anderson Bridge', district: 'singapore-river', tier: 'standard', fidelity: true,
  ...FRAME,
  bounds: { center: [0, 1, 0], radius: 46 }, height: 8.8,
  replaces: ['r9574530', 'vb-205c07751c', ...['w29377119', 'w395859738', 'w448084959'].flatMap((w) => [w, w + ':0'])],
  exclusion: [
    { ring: ringRect(0, 0, 2 * EDGE + 2, 2 * ABUT) },
    ...[-1, 1].map((s) => ({ ring: ringRect(0, (s * (ABUT + apronEnd(s) + 0.5)) / 2, apronX(s)[1] - apronX(s)[0] + 1, apronEnd(s) + 0.5 - ABUT), layers: ['vegetation', 'props'] })),
    ...BEDS.map(([x0, z0, x1, z1]) => ({ ring: ringRect((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 1, z1 - z0 + 1), layers: ['vegetation', 'props'] })),
  ],
  colliders,
  surfaces: [stripDeck('deck', line(0), 2 * RX, 'concrete', CHANNEL_DEPTH)],
  paths, anchors,
  views: {
    main: { pos: [56.1, 5.6, -566.1], target: [-0.8, 13.6, -472.3], fov: 30 },
    portal: { pos: W(2, 2, HALF + 20), target: W(2, 4, HALF), fov: 60 },
    deck: { pos: W(LANE, 2.6, 20), target: W(LANE, 5, -10), fov: 65 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/relation/9574530', license: 'ODbL' },
    { title: 'Wikipedia: Anderson Bridge (Singapore)', url: 'https://en.wikipedia.org/wiki/Anderson_Bridge_(Singapore)', license: 'CC BY-SA' },
    { title: 'NHB Roots: Singapore River Bridges', url: 'https://www.roots.gov.sg/places/places-landing/Places/national-monuments/singapore-river-bridges' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Anderson_Bridge', license: 'various CC' },
    ...scanSources(['metal-painted', 'cast-stone', 'shanghai-plaster', 'concrete', 'granite']),
  ],
  approximations: [
    'Girders rise 6.7 m above the deck, as measured in photographs; the 9.1 m (30 ft) figure in the geo record is closer to the height above water.',
    'Girder spacing, camber, panel layout and masonry dimensions are measured from photographs.',
    'The understructure is shallower over the boat channel to leave room for river boats.',
    'Lamp ironwork and the inscribed stone are simplified, and one fixed rose and violet scheme stands in for the changing colours.',
  ],
}), (x, z) => Math.abs(toLocal2(FRAME, [x, z])[1]) > HALF);
