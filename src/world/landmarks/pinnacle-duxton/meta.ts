import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, ringRect, stripDeck, type Anchor, type Collider, type DeckSurface, type Vec3 } from '../_kit/meta';
import { BANK, bankBack, bankCrest, bankY, BERM, CANOPY, CHEEKS, COURT_BOX, DECK_PATHS, flightRing, LINK_LANDING, LINK_RAMP, LINK_STAIR, LOWER, p3, pa, RAMP, rampFoot, SHELTER, SOUTH_STAIR, SUNK, TERRACES, terraceY, UPPER, w3, wrect, type Flight } from './grounds';
import { ROOF_WALK } from './skygarden';
import { BASE, BRIDGES, CROWN, DECK_DEPTH, DROPOFF, FLOOR, FOOD, foodAt, FRAME, GALLERY_TOP, ground, MID, PARK, PARK_PATH, PODIUM, REPLACES, SITE, SOUTH, t3, TOP, TOWERS, tRect } from './layout';

const W = (x: number, y: number, z: number): Vec3 => [x + FRAME.origin[0], y + FRAME.origin[1], z + FRAME.origin[2]];
const out = (t: number) => { const a = TOWERS[t].rot; return Math.atan2(-Math.sin(a), -Math.cos(a)); }; // faces local +z

const colliders: Collider[] = [
  { shape: 'prism', ring: UPPER, y0: -3, y1: BASE, tag: 'podium' },
  { shape: 'prism', ring: LOWER, y0: -3, y1: SUNK, tag: 'podium' },
  { shape: 'prism', ring: LINK_LANDING, y0: SUNK, y1: BASE, tag: 'podium' },
  { shape: 'prism', ring: wrect(COURT_BOX.s0, COURT_BOX.s1, BERM.d0, BERM.d1), y0: SUNK, y1: BERM.top, tag: 'planter' },
  ...CHEEKS.map((ring): Collider => ({ shape: 'prism', ring, y0: -3, y1: SUNK, tag: 'podium' })),
  { shape: 'prism', ring: wrect(-RAMP.head, SHELTER.s1, RAMP.depth, RAMP.depth + 0.4), y0: SUNK, y1: CANOPY - 0.6, tag: 'wall' },
  { shape: 'prism', ring: wrect(SHELTER.s0, SHELTER.s1, RAMP.depth - 1.2, COURT_BOX.d0), y0: CANOPY - 0.6, y1: CANOPY, tag: 'canopy' },
  { shape: 'prism', ring: wrect(SHELTER.s0, COURT_BOX.s0, COURT_BOX.d0, SHELTER.d1), y0: CANOPY - 0.6, y1: CANOPY, tag: 'canopy' },
  { shape: 'prism', ring: SOUTH, y0: -3, y1: BASE, tag: 'podium' },
  { shape: 'box', x: FOOD.x, z: FOOD.z, w: FOOD.L, d: FOOD.W, rotY: FOOD.rot, y0: -3, y1: FOOD.H + 0.6, tag: 'food-court' },
  { shape: 'cylinder', x: DROPOFF[0], z: DROPOFF[1], r: 5.5, y0: -1, y1: 1.5, roof: false, tag: 'planter' },
  ...TOWERS.flatMap((t): Collider[] => [
    { shape: 'box', x: t.x, z: t.z, w: t.L, d: t.W, rotY: t.rot, y0: BASE, y1: TOP, tag: `tower-${t.id}` },
    { shape: 'prism', ring: tRect(t, -t.L / 2, t.L / 2, t.c0, t.c1), y0: TOP, y1: TOP + CROWN, tag: 'crown' },
  ]),
  { shape: 'prism', ring: tRect(TOWERS[2], -9.5, TOWERS[2].L / 2 - 1.5, -TOWERS[2].W / 2, TOWERS[2].W / 2), y0: TOP + 6, y1: TOP + 12.6, tag: 'gallery' },
  ...BRIDGES.flatMap((b) => [MID, TOP].map((y): Collider => ({ shape: 'prism', ring: b.ring, y0: y - DECK_DEPTH, y1: y, tag: 'skybridge' }))),
];
const flight = (id: string, f: Flight): DeckSurface => ({ id, ring: flightRing(f), y: f.y0, slope: { from: f.a, to: f.b, y1: f.y1 }, material: 'concrete', thickness: 1 });
const ramp = (k: number): DeckSurface[] => {
  const id = k > 0 ? 'ramp-south' : 'ramp-north', span = (a: number, c: number, d0: number, d1: number) => wrect(Math.min(k * a, k * c), Math.max(k * a, k * c), d0, d1);
  const lane = (n: string, a: number, y0: number, c: number, y1: number, d0: number, d1: number): DeckSurface => {
    const m = (d0 + d1) / 2, p = w3(k * a, 0, m), q = w3(k * c, 0, m);
    return { id: `${id}-${n}`, ring: span(a, c, d0, d1), y: y0, slope: { from: [p[0], p[2]], to: [q[0], q[2]], y1 }, material: 'concrete', thickness: 1 };
  };
  return [lane('low', rampFoot(k), 0.15, RAMP.mid, RAMP.landing, 0, RAMP.lane), lane('high', RAMP.mid, RAMP.landing, RAMP.head, SUNK, RAMP.lane, RAMP.depth),
    { id: `${id}-head`, ring: span(RAMP.head, RAMP.head + RAMP.gate, RAMP.lane, RAMP.depth + 0.5), y: SUNK, material: 'concrete', thickness: 1 }];
};
const bankSteps = [BANK.s0, 22, 40, 56, 80, 100, BANK.s1];
const bank: DeckSurface[] = bankSteps.slice(1).flatMap((s1, i): DeckSurface[] => {
  const s0 = bankSteps[i], m = (s0 + s1) / 2, c0 = bankCrest(s0), c1 = bankCrest(s1);
  const top: DeckSurface = { id: `bank-top-${i}`, ring: [pa(s0, c0), pa(s1, c1), pa(s1, bankBack(s1)), pa(s0, bankBack(s0))], y: terraceY(s0), slope: { from: pa(s0, 0), to: pa(s1, 0), y1: terraceY(s1) }, material: 'grass', thickness: 3 };
  const c = bankCrest(m);
  return [top, { id: `bank-slope-${i}`, ring: [pa(s0, BANK.toe), pa(s1, BANK.toe), pa(s1, c1), pa(s0, c0)], y: bankY(m, BANK.toe), slope: { from: pa(m, BANK.toe), to: pa(m, c), y1: bankY(m, c) }, material: 'grass', thickness: 3 }];
});
const surfaces: DeckSurface[] = [
  { id: 'deck', ring: UPPER, y: BASE, material: 'grass', thickness: 2 },
  { id: 'court-deck', ring: LOWER, y: SUNK, material: 'concrete', thickness: 2 },
  { id: 'ramp-landing', ring: wrect(-RAMP.mid, RAMP.mid, 0, RAMP.depth), y: RAMP.landing, material: 'concrete', thickness: 0.6 },
  ...ramp(1), ...ramp(-1),
  flight('south-stair', SOUTH_STAIR), flight('link-ramp', LINK_RAMP), flight('link-stair', LINK_STAIR),
  { id: 'link-landing', ring: LINK_LANDING, y: BASE, material: 'concrete', thickness: 1 },
  ...TERRACES.map((t, i): DeckSurface => ({ id: `terrace-${i}`, ring: t.ring, y: BASE + t.h0, slope: { from: t.from, to: t.to, y1: BASE + t.h1 }, material: 'grass', thickness: 1.5 })),
  ...bank,
  ...BRIDGES.filter((b) => b.span > 20).flatMap((b) => [MID, TOP].map((y): DeckSurface => ({ id: `bridge-${b.id}-${y === TOP ? 50 : 26}`, ring: b.ring, y, material: 'wood', thickness: DECK_DEPTH }))),
];
const anchors: Anchor[] = [
  { id: 'estate', kind: 'poi', pos: [0, 80, 0], radius: 170 },
  { id: 'dropoff', kind: 'entrance', pos: [-17, 0, 44], heading: 2.2, radius: 5 },
  { id: 'shops', kind: 'entrance', pos: t3(TOWERS[6], -4, 0, TOWERS[6].W / 2 + 7), heading: out(6), radius: 6 },
  { id: 'food-court', kind: 'entrance', pos: [foodAt(0, 13)[0], 0, foodAt(0, 13)[1]], heading: FOOD.rot + Math.PI, radius: 5 },
  { id: 'sky-garden-view', kind: 'viewpoint', pos: [48, TOP, -40], heading: -1.9, radius: 6 },
  { id: 'crowd-shops', kind: 'crowd', pos: t3(TOWERS[6], -8, 0, TOWERS[6].W / 2 + 8), radius: 5, amount: 10 },
  { id: 'crowd-food', kind: 'crowd', pos: [foodAt(4, 13)[0], 0, foodAt(4, 13)[1]], radius: 5, amount: 14 },
  { id: 'crowd-park', kind: 'crowd', pos: [96, 0, -24], radius: 5, amount: 8 },
  { id: 'crowd-deck', kind: 'crowd', pos: w3(12, SUNK, 17), radius: 8, amount: 10 },
  { id: 'crowd-roof', kind: 'crowd', pos: [44, TOP, -42], radius: 6, amount: 8 },
  { id: 'light-dropoff', kind: 'light', light: 'arcade', pos: [-24, 5, 48], radius: 18, amount: 12, color: 0xffd2a0 },
  { id: 'light-shops', kind: 'light', light: 'shop', pos: t3(TOWERS[6], -2, 3.2, TOWERS[6].W / 2 + 5), radius: 16, amount: 12, color: 0xffd8b0 },
  { id: 'light-food', kind: 'light', light: 'shop', pos: [foodAt(0, 12)[0], 3.5, foodAt(0, 12)[1]], radius: 16, amount: 12, color: 0xffd2a0 },
];

export default defineMeta({
  id: 'pinnacle-duxton',
  name: 'The Pinnacle@Duxton',
  district: 'tanjong-pagar',
  tier: 'hero',
  fidelity: true,
  origin: FRAME.origin,
  rotationY: 0,
  bounds: { center: [15, 75, -10], radius: 215 },
  height: GALLERY_TOP,
  replaces: REPLACES,
  exclusion: [
    { ring: SITE },
    { ring: offsetRing(PODIUM, 1) },
    { ring: PARK },
    { ring: ringRect(FOOD.x, FOOD.z, FOOD.L + 4, FOOD.W + 4, FOOD.rot) },
  ],
  colliders,
  surfaces,
  paths: [
    { id: 'skybridge-gate', kind: 'glide', width: 18, clearance: 20, bidirectional: true, points: [[-180, 120, 80], [-90, 114, 62], [-23, 110, 52], [60, 106, 40], [160, 100, 30]], note: 'Through the opening between blocks 1E and 1F, between the two skybridge levels.' },
    { id: 'courtyard-gate', kind: 'glide', width: 12, clearance: 16, bidirectional: true, points: [[-160, 118, -90], [-60, 114, -70], [44, 110, -42], [140, 106, -10]], note: 'Across the garden deck and out between blocks 1C and 1D.' },
    { id: 'dropoff-loop', kind: 'drive', width: 6, clearance: 6, points: [[-46, 0, 39.5], [-36, 0, 40], [-28, 0, 39], [-22, 0, 42.5], [-19.8, 0, 48], [-21.5, 0, 54], [-27, 0, 58], [-36, 0, 58], [-47, 0, 62.5]], note: 'Drop-off loop under the 1E–1F skybridge.' },
    { id: 'park-walk', kind: 'walk', width: 4, clearance: 4, bidirectional: true, points: PARK_PATH.map((p): Vec3 => [p[0], ground(p[0], p[1]), p[1]]) },
    { id: 'deck-walk', kind: 'walk', width: 3, clearance: 3, bidirectional: true, points: DECK_PATHS[0].map((p): Vec3 => [p[0], BASE, p[1]]) },
    { id: 'sky-garden-walk', kind: 'walk', width: 4, clearance: FLOOR, bidirectional: true, points: ROOF_WALK.map((p): Vec3 => [p[0], TOP, p[1]]) },
  ],
  anchors,
  views: {
    main: { pos: W(330, 60, -330), target: W(0, 80, -10), fov: 40 },
    west: { pos: W(-480, 30, -70), target: W(0, 80, 0), fov: 40 },
    aerial: { pos: W(-230, 260, -200), target: W(-5, 70, -10), fov: 40 },
    street: { pos: W(-60, 2, 20), target: W(-20, 30, 60), fov: 65 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Wikipedia: The Pinnacle@Duxton', url: 'https://en.wikipedia.org/wiki/The_Pinnacle@Duxton' },
    { title: 'CTBUH Skyscraper Center', url: 'https://www.skyscrapercenter.com/building/id/3584' },
    { title: 'CIB W099: The Pinnacle@Duxton', url: 'https://www.irbnet.de/daten/iconda/CIB11446.pdf' },
    { title: 'Lighting Planners Associates: The Pinnacle@Duxton', url: 'https://www.lighting.co.jp/en/projects/the-pinnacle-duxton/' },
    { title: 'Smartec: Duxton link bridge', url: 'https://smartec.ch/duxton-link-bridge' },
    { title: 'ARC Studio: Pinnacle@Duxton', url: 'https://arcstudio.com.sg/projects/pinnacle-duxton/' },
    { title: 'Stacked Homes: Pinnacle@Duxton review', url: 'https://stackedhomes.com/pinnacle-duxton-review/' },
    { title: 'Little Day Out: rooftop skybridge', url: 'https://www.littledayout.com/pinnacle-at-duxton-rooftop-skybridge-singapores-highest-playground-views-city-sea/' },
    { title: 'Little Day Out: Duxton Plain Park', url: 'https://www.littledayout.com/duxton-plain-park-connecting-yan-kit-to-new-bridge-road/' },
    { title: 'Archigardener: roof deck', url: 'https://www.archigardener.com/2012/03/roof-deck-at-pinnacleduxton.html' },
    { title: 'NParks: Duxton Plain Park', url: 'https://www.nparks.gov.sg/visit/parks/park-detail/duxton-plain-park' },
    { title: 'The Pinnacle@Duxton (I), photograph by Supanut Arunoprayote', url: 'https://commons.wikimedia.org/wiki/File:The_Pinnacle@Duxton_(I).jpg', license: 'CC BY 4.0', note: 'Daytime window textures, cropped, rectified and colour adjusted. Licence: https://creativecommons.org/licenses/by/4.0.' },
    { title: 'Blue Hour at Chinatown Singapore, photograph by Zexsen Xie', url: 'https://commons.wikimedia.org/wiki/File:Blue_Hour_at_Chinatown_Singapore.jpg', license: 'CC BY 2.0', note: 'Night window textures and pattern of lit windows, cropped, rectified and colour adjusted. Licence: https://creativecommons.org/licenses/by/2.0.' },
    { title: 'The Pinnacle at Duxton (8456583422), photograph by Erwin Soo', url: 'https://commons.wikimedia.org/wiki/File:The_Pinnacle_at_Duxton_(8456583422).jpg', license: 'CC BY 2.0', note: 'Pattern of lit windows. Licence: https://creativecommons.org/licenses/by/2.0.' },
    ...scanSources(['render', 'concrete', 'granite', 'paving', 'metal-painted', 'timber', 'membrane', 'cast-stone', 'metal-brushed']),
  ],
  approximations: [
    'Deck heights and floor spacing fitted to photographs.',
    'The seven floor types and their stacking are read from photographs; some openings, the longer runs of fittings, the gable variants and the mirroring on hidden faces are inferred.',
    'Podium outline at blocks 1F and 1G, individual trees and the placement of sky garden furniture are approximated.',
    'The curvature of the bridges and the grouping of crown fins are approximated.',
    'The pattern of lit windows is sampled from four photographed faces and reused, shifted, across the other faces.',
    'Shop signs use generic wording.',
  ],
});
