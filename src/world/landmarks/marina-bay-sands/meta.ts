import { scanSources } from '../_kit/bake/scans';
import { defineMeta, ribbonRing, type Anchor, type Collider, type ShowFixture, type Vec2, type Vec3 } from '../_kit/meta';
import { arcRing, CORES, CORE_H, DECK, edgeE, edgeW, eIn, eOut, GARDEN_E, GARDEN_W, LOBBY_PAV, PAV_SW, PAVILIONS, POOL_IN, wIn, wOut, HALF, LEN, LINKS, PAV_H, ORIGIN, P, P2d, POOL0, POOL1, rotAt, section, S_LAND, S_LAUNCH, S_LAUNCH0, STRIP_W, stripD, TOP, TOWERS } from './layout';
import { podiumMeta } from './podium-meta';
import * as S from './site';

const along = (s0: number, s1: number, n: number, y = DECK): Vec3[] =>
  Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return P(s, stripD(s), y); });
const flat = (pts: Vec3[]): Vec2[] => pts.map((p) => [p[0], p[2]]);
const deckRing = (s0: number, s1: number, n: number, inset = 0): Vec2[] => {
  const a: Vec2[] = [], c: Vec2[] = [];
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; a.push(P2d(s, edgeW(s) + inset)); c.unshift(P2d(s, edgeE(s) - inset)); }
  return [...a, ...c];
};
const box = (s: number, d: number, ld: number, ls: number, y0: number, y1: number, tag: string): Collider => {
  const p = P2d(s, d);
  return { shape: 'box', x: p[0], z: p[1], w: ld, d: ls, rotY: rotAt(s), y0, y1, tag };
};

const colliders: Collider[] = [];
const bands = [-3, 30, 60, 95, 135, DECK - 8];
for (const t of TOWERS) {
  for (let i = 0; i < bands.length - 1; i++) {
    const c = section(t, Math.min(TOP, (bands[i] + bands[i + 1]) / 2));
    const s0 = t.s - HALF + Math.min(0, t.shift), s1 = t.s + HALF + Math.max(0, t.shift);
    colliders.push(box((s0 + s1) / 2, (c[0] + c[3]) / 2, c[3] - c[0], s1 - s0, bands[i], bands[i + 1], `tower-${t.id}`));
  }
}
LINKS.forEach(([h0], i) => {
  const a = TOWERS[i], c = TOWERS[i + 1];
  const ca = section(a, 10), cc = section(c, 10);
  colliders.push({ shape: 'prism', ring: [P2d(a.s + HALF - 2, ca[1] + 0.5), P2d(c.s - HALF + 2, cc[1] + 0.5), P2d(c.s - HALF + 2, cc[2] + 2), P2d(a.s + HALF - 2, ca[2] + 2)], y0: -3, y1: h0 - 4, tag: 'atrium' });
});
{
  const t = TOWERS[0], c = section(t, 20);
  }
colliders.push({ shape: 'cylinder', x: LOBBY_PAV[0], z: LOBBY_PAV[1], r: 5.5, y0: -3, y1: 10.8, tag: 'lobby-pavilion' });
// SkyPark hull in chords
for (let i = 0; i < 8; i++) {
  const s0 = (LEN * i) / 8, s1 = (LEN * (i + 1)) / 8;
  colliders.push({ shape: 'prism', ring: deckRing(s0, s1, 2, 1), y0: DECK - 10, y1: DECK, roof: false, tag: 'skypark' });
}
for (const c of CORES) colliders.push(box(c.s, c.d, 9, 20, DECK, DECK + CORE_H, 'skypark-core'));
const deckMass = (s0: number, s1: number, d0: (s: number) => number, d1: (s: number) => number, h: number, tag: string, inset = 0) => {
  const n = Math.ceil((s1 - s0) / 40), a: Vec2[] = [], c: Vec2[] = [];
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; a.push(P2d(s, d0(s) + inset)); c.unshift(P2d(s, d1(s) - inset)); }
  colliders.push({ shape: 'prism', ring: [...a, ...c], y0: DECK, y1: DECK + h, tag });
};
for (const [a, c] of PAVILIONS) deckMass(a, c, eIn, eOut, PAV_H, 'skypark-roof', 0.3);
deckMass(PAV_SW[0], PAV_SW[1], (s) => wOut(s) - 0.3, wIn, PAV_H, 'skypark-roof', 0.3);
deckMass(GARDEN_E[0], GARDEN_E[1], eIn, (s) => eOut(s) + 0.3, 1.6, 'skypark-hedge', 0.3);
deckMass(POOL1 + 1.5, CORES[1].s - 10, wOut, wIn, 1.2, 'skypark-hedge', 0.3);
deckMass(GARDEN_W[0], GARDEN_W[1], wOut, wIn, 1.2, 'skypark-hedge', 0.3);
deckMass(58, POOL0 - 1, () => -17.8, wIn, 1.2, 'skypark-hedge', 0.3);
colliders.push(...podiumMeta.colliders);

const deckDrive = along(S_LAND, S_LAUNCH0, 16);
const launch = along(S_LAUNCH0, S_LAUNCH, 3);
const anchorAt = (id: string, kind: Anchor['kind'], s: number, d: number, y: number, extra: Partial<Anchor> = {}): Anchor => ({ id, kind, pos: P(s, d, y), heading: rotAt(s), ...extra });
const west = (s: number) => rotAt(s) + Math.PI / 2;
const t1 = TOWERS[0], t1c = section(t1, 20), hotelDoor = P(t1.s - HALF - 30, 12, 0);
const sky = 'skyline-glide';
// Hold deck height until clear of the tip.
const glide: Vec3[] = [launch[launch.length - 1], [S.GLIDE[0][0], DECK, S.GLIDE[0][2]], ...S.GLIDE.slice(1)];
// Fans of beams from the west rim over each tower.
const beams: ShowFixture[] = TOWERS.flatMap((t) => [-1, 0, 1].map((k): ShowFixture => {
  const s = t.s + k * 18;
  return { show: 'bay', kind: 'beam', pos: P(s, edgeW(s) + 0.8, DECK + 1.5), heading: west(s) - k * 0.35, pitch: 0.55 + 0.15 * Math.abs(k) };
}));

export default defineMeta({
  id: 'marina-bay-sands', name: 'Marina Bay Sands', district: 'marina-bay', tier: 'hero', fidelity: true,
  origin: ORIGIN, rotationY: 0,
  bounds: { center: [5, 90, 5], radius: 380 }, height: DECK + CORE_H + 5,
  replaces: [...podiumMeta.replaces, 'w116800998', 'w116801004', 'w172307472', 'w172307471', 'w827847308', 'w827847309', 'w251802411',
    'r2298319', 'w172307481', 'w172014440', 'w172014442', 'w172014438', 'w1056849313', 'w1056849314', 'w1056849315',
    ...Array.from({ length: 44 }, (_, i) => `w${827847264 + i}`),
    'w679034073', 'w679034074', 'w172482919', 'w172013197', 'w1173004261', 'w821764692', 'w1173004262', 'w172015629', 'w175957736'],
  exclusion: [
    ...podiumMeta.exclusion,
    ...TOWERS.map((t) => { const c = section(t, 0); return { ring: arcRing(t.s - HALF - 4, t.s + HALF + 7, c[0] - 4, c[3] + 2, 2) }; }),
    { ring: arcRing(60, 230, -30, 40, 6) },
    { ring: deckRing(0, LEN, 12), y0: DECK - 14 },
  ],
  colliders,
  surfaces: [
    ...podiumMeta.surfaces,
    { id: 'skypark-deck', ring: deckRing(0, LEN, 40), y: DECK, material: 'stone', thickness: 8 },
    { id: 'skypark-strip', ring: ribbonRing(flat(along(1, S_LAUNCH + 3, 40)), STRIP_W), y: DECK, material: 'wood', thickness: 2 },
    { id: 'skypark-pool', ring: arcRing(POOL0, POOL1, -18.4, POOL_IN, 8), y: DECK + 0.08, material: 'water' },
  ],
  paths: [
    ...podiumMeta.paths,
    { id: 'skypark-strip', kind: 'drive', points: deckDrive, width: STRIP_W, clearance: 7, note: `${sky}: run south to north along the SkyPark deck after the guided landing.` },
    { id: 'skypark-launch', kind: 'launch', points: launch, width: 10, clearance: 8, note: `${sky}: launch off the northern cantilever tip.` },
    { id: 'skypark-glide', kind: 'glide', points: glide, width: 30, clearance: 10, note: `${sky}: initial glide north then west over the bay.` },
    { id: 'bayfront-canyon', kind: 'drive', points: S.TRACK_MN.map((p) => [p[0], 0, p[1]] as Vec3), width: 20, clearance: 10, bidirectional: true, note: 'marina-night: Bayfront Avenue between podium and towers; 10 m clear under the link bridge.' },
  ],
  show: [...podiumMeta.show, ...beams],
  anchors: [
    ...podiumMeta.anchors,
    anchorAt('skypark-landing', 'landing', 22, stripD(22), DECK, { radius: 10, note: `${sky}: touchdown from the guided launch.` }),
    anchorAt('skypark-spawn', 'spawn', 40, stripD(40), DECK),
    anchorAt('skypark-launch', 'launch', S_LAUNCH, stripD(S_LAUNCH), DECK, { radius: 8, note: `${sky}: launch point.` }),
    anchorAt('observation-deck', 'viewpoint', 300, -4, DECK, { heading: west(300) }),
    anchorAt('infinity-pool', 'poi', (POOL0 + POOL1) / 2, -7.5, DECK, { heading: west(150) }),
    anchorAt('pool-crowd', 'crowd', 150, -8, DECK, { radius: 12, amount: 20 }),
    { id: 'hotel-lobby', kind: 'entrance', pos: hotelDoor, heading: rotAt(12) + Math.PI, note: 'Main hotel entrance at the south end of tower 1.' },
    { id: 'hotel-lobby-light', kind: 'light', light: 'shop', pos: P(t1.s - HALF - 6, 12, 6), radius: 24, color: 0xffc27a },
    ...[87, 115, 153, 174, 206, 232, 278].map((s, i): Anchor => ({ id: `deck-light-${i}`, kind: 'light', light: 'window', pos: P(s, s < 220 ? POOL_IN + 4 : wIn(s) - 1, DECK + 3), radius: 10, color: 0xffc080 })),
    { id: 'canyon-light', kind: 'light', light: 'arcade', pos: P(200, -28, 8), radius: 18, color: 0xffc890 },
  ],
  interiors: [
    ...podiumMeta.interiors,
    { id: 'hotel-atrium', ring: [P2d(t1.s - HALF + 3, t1c[1] + 2), P2d(t1.s + HALF, t1c[1] + 2), P2d(t1.s + HALF, t1c[2] - 3), P2d(t1.s - HALF + 3, t1c[2] - 3)], floorY: 0, topY: 40, entrances: ['hotel-lobby'], note: 'Tower 1 atrium; reserved for a later landmarks pass.' },
  ],
  shelters: [...podiumMeta.shelters, { ring: deckRing(2, LEN - 2, 20), top: DECK - 10 }],
  views: {
    bay: { pos: [150, 14, -152], target: [850, 100, -65], fov: 35 },
    northwest: { pos: [199, 6, -428], target: [850, 95, -70], fov: 28 },
    gardens: { pos: [1250, 30, 120], target: [850, 95, -70], fov: 45 },
    canyon: { pos: [714, 6.5, 56], target: [800, 25, -95], fov: 60 },
    deck: { pos: [785, 200, 62], target: [880, 197, -110], fov: 60 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'The Arup Journal 1/2012: Marina Bay Sands', url: 'https://www.arup.com/globalassets/downloads/arup-journal/the-arup-journal-2012-issue-1.pdf' },
    { title: 'Illumination Physics: Marina Bay Sands Artwall', url: 'https://www.illuminationphysics.com/projects/exterior/marina-bay-sands-artwall/' },
    { title: 'Safdie, Case Study: Marina Bay Sands, CTBUH Journal 2011/I' },
    { title: 'Marina Bay Sands, Wikipedia', url: 'https://en.wikipedia.org/wiki/Marina_Bay_Sands', license: 'CC BY-SA' },
    { title: 'Wikimedia Commons photographs (see refs index landmarks-marina-bay-sands)' },
    { title: 'Generated SkyPark textures', license: 'Generated', note: 'Deck boards, pool water, cafe glazing, restaurant and lobby interiors, cladding and stone walls made with an image generator from text prompts only.' },
    { title: 'Generated Bayfront frontage textures', license: 'Generated', note: 'Interior plates made with an image generator from text prompts only; theatre posters, shop graphics and signs drawn in code.' },
    { title: 'Poly Haven wood_chips', url: 'https://polyhaven.com/a/wood_chips', license: 'CC0' },
    { title: 'Marina Bay by night, Singapore (39289050722) by dronepicr', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_by_night,_Singapore_(39289050722).jpg', license: 'CC BY 2.0', note: 'Reference for generated night facade textures.' },
    { title: 'Marina Bay Sands Hotel, Singapore in 2023 01 by Renek78', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_Hotel,_Singapore_in_2023_01.jpg', license: 'CC0', note: 'Reference for a generated lobby texture.' },
    { title: 'Marina Bay Sands Hotel, Singapore in 2023 02 by Renek78', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_Hotel,_Singapore_in_2023_02.jpg', license: 'CC0', note: 'Reference for a generated atrium texture.' },
    { title: 'Singapour après le soleil, 26 by ArnoBOUJIKA', url: 'https://commons.wikimedia.org/wiki/File:Singapour_apr%C3%A8s_le_soleil,_26.jpg', license: 'CC0', note: 'Modified for the night paving texture.' },
    { title: 'Marina Bay Sands at night 20250904 (3) by DvTor8303', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_at_night_20250904_(3).jpg', license: 'CC0', note: 'Reference for the floor layout and generated night occupancy of the hotel windows.' },
    { title: 'Marina Bay Sands at night 20250904 (1) by DvTor8303', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_at_night_20250904_(1).jpg', license: 'CC0', note: 'Reference for the floor layout and generated night occupancy of the hotel windows.' },
    { title: 'Marina Bay Sands at night, Singapore, 20240205 1932 5995 by Jakub Hałun', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_at_night,_Singapore,_20240205_1932_5995.jpg', license: 'CC BY 4.0', note: 'Reference for the floor layout and generated night occupancy of the hotel windows. Licence: https://creativecommons.org/licenses/by/4.0.' },
    { title: 'Marina Bay Sands at night, Singapore, 20240205 2003 6086 by Jakub Hałun', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_at_night,_Singapore,_20240205_2003_6086.jpg', license: 'CC BY 4.0', note: 'Reference for the floor layout and generated night occupancy of the hotel windows. Licence: https://creativecommons.org/licenses/by/4.0.' },
    { title: 'Sands SkyPark at night from Garden by the Bay 02 by Qhairy', url: 'https://commons.wikimedia.org/wiki/File:Sands_SkyPark_at_night_from_Garden_by_the_Bay_02.jpg', license: 'CC0', note: 'Reference for the floor layout and generated night occupancy of the hotel windows.' },
    { title: 'Singapore 8 - panoramio by ---=XEON=---', url: 'https://commons.wikimedia.org/wiki/File:Singapore_8_-_panoramio.jpg', license: 'CC BY 3.0', note: 'Reference for the floor layout of the hotel windows. Licence: https://creativecommons.org/licenses/by/3.0.' },
    ...scanSources(['cast-stone', 'render', 'concrete', 'granite', 'paving', 'membrane', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    ...podiumMeta.approximations,
    'Tower cross-sections and positions are fitted from photographs; each slab follows the arc without its slight twist, and tower 3\'s stagger is a compromise between the north and south-east views.',
    'The SkyPark deck is cleared along a 12 m drive strip; deck pavilions and lift cores are shifted aside, the pool is narrowed and garden planting stands in for the central deck buildings.',
    'Lobby entrances and interiors at the foot of the west faces and links are representative of the hotel lobbies.',
    'The Crystal Pavilion and the ArtScience-side frontage are simplified; one fixed night scheme is used, after a June 2026 photograph.',
  ],
});
