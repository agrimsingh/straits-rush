import { defineMeta, stripDeck, toLocal2, toWorld, type Anchor, type Collider, type Vec2 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import { ownDeck, r3, v3 } from '../_river-bridges/deck';
import { at, BED, CLEAR, CREST, deckY, EDGE, heading, LEN, LINK, LINK_HALF, linkReach, linkY, MID, ORIGIN, PIER_HALF, PIER_R, PIERS, RAIL, RAIL_H, stationOf } from './layout';

const FRAME = { origin: ORIGIN, rotationY: 0 };
const W = (s: number, o = 0, dy = 0) => v3(...toWorld(FRAME, at(s, o, dy)));
const span = (a: number, b: number, step: number) => { const n = Math.max(1, Math.ceil((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const xz = (p: readonly number[]): Vec2 => [r3(p[0]), r3(p[2])];
const band = (a: number, b: number, o0: number, o1: number, step = 10): Vec2[] => { const ss = span(a, b, step); return [...ss.map((s) => xz(at(s, o0))), ...ss.reverse().map((s) => xz(at(s, o1)))]; };
const line = (a: number, b: number, step = 6) => span(a, b, step).map((s) => v3(...at(s)));

const L0 = LINK - LINK_HALF, L1 = LINK + LINK_HALF;
const onLink = (s: number, o: number) => { const [x, , z] = at(s, o); return v3(x, linkY(s, o), z); };
const reach = linkReach(LINK) - 1.2;

const colliders: Collider[] = [];
const barrier = (a: number, b: number, o0: number, o1: number) => {
  const ss = span(a, b, 14);
  for (let i = 1; i < ss.length; i++) {
    const p = ss[i - 1], q = ss[i];
    colliders.push({ shape: 'prism', ring: band(p, q, o0, o1, 7), y0: r3(Math.min(deckY(p), deckY(q)) - 1), y1: r3(Math.max(deckY(p), deckY(q)) + RAIL_H), roof: false, tag: 'barrier' });
  }
};
barrier(0.5, LEN - 0.5, RAIL, EDGE + 0.6);
barrier(0.5, L0, -EDGE - 0.6, -RAIL);
barrier(L1, LEN - 0.5, -EDGE - 0.6, -RAIL);
for (const [a, b] of [[L0 - 0.6, L0], [L1, L1 + 0.6]]) colliders.push({ shape: 'prism', ring: band(a, b, linkReach(a) - 0.3, -RAIL), y0: 2, y1: 4.4, roof: false, tag: 'barrier' });
// The roads layer keeps its parapet closed here, so the link ends at it.
colliders.push({ shape: 'prism', ring: band(L0, L1, linkReach(LINK) - 0.6, linkReach(LINK) + 0.1), y0: 2, y1: 4.4, roof: false, tag: 'barrier' });
for (const p of PIERS) colliders.push({ shape: 'prism', ring: band(p - PIER_HALF - PIER_R, p + PIER_HALF + PIER_R, -PIER_R, PIER_R), y0: BED, y1: 1, roof: false, tag: 'pier' });

const anchors: Anchor[] = [
  { id: 'poi', kind: 'poi', pos: v3(...at(MID)), radius: 110, note: 'Jubilee Bridge' },
  { id: 'entrance-south', kind: 'entrance', pos: v3(...at(0)), heading: r3(heading(0) + Math.PI), radius: 4 },
  { id: 'entrance-north', kind: 'entrance', pos: v3(...at(LEN)), heading: r3(heading(LEN)), radius: 4 },
  { id: 'spawn-north', kind: 'spawn', pos: v3(...at(LEN - 6)), heading: r3(heading(LEN - 6) + Math.PI) },
  { id: 'view-bay', kind: 'viewpoint', pos: v3(...at(MID, 2.4, 1.7)), heading: r3(heading(MID) - Math.PI / 2) },
];
[40, 62, 85, 110, 135, 158, 180].forEach((s, i) => anchors.push({ id: `crowd-${i}`, kind: 'crowd', pos: v3(...at(s, 0)), heading: r3(heading(s) - Math.PI / 2), radius: 2.5, amount: 8 }));
PIERS.forEach((p, i) => anchors.push({ id: `pier-light-${i}`, kind: 'light', light: 'window', pos: v3(...at(p + 4.5, 0, -3.6)), color: 0xbdefff, radius: 9 }));
anchors.push({ id: 'deck-light', kind: 'light', light: 'arcade', pos: v3(...at(MID, 0, 2.5)), color: 0xffecd8, radius: 12 });

export default ownDeck(defineMeta({
  id: 'jubilee-bridge', name: 'Jubilee Bridge', district: 'singapore-river', tier: 'standard',
  ...FRAME,
  bounds: { center: [16, 0, 5], radius: 118 }, height: CREST + RAIL_H + 0.1,
  lodDistances: [260, 900],
  replaces: ['w1160850805', 'ob-aa9dd469e2', 'w315739150', 'w688879268', 'w688879267', 'w464189934'],
  exclusion: [{ ring: band(1, LEN - 1, -EDGE - 1, EDGE + 1) }],
  colliders,
  surfaces: [
    stripDeck('deck', line(0, LEN), 2 * RAIL + 0.4, 'stone', 1.4),
    stripDeck('link', [onLink(LINK, -1), onLink(LINK, -EDGE), onLink(LINK, linkReach(LINK)), onLink(LINK, reach)], 2 * LINK_HALF + 0.4, 'stone', 0.6),
  ],
  paths: [
    {
      id: 'jubilee-crossing', kind: 'shortcut', points: line(0, LEN, 8).reverse(), width: 2 * CLEAR, clearance: 6, bidirectional: true,
      note: 'North (Esplanade promenade, beside the esplanade waterfront-promenade path) to south (meets the merlion plaza-drive path at y 4.1). Runs parallel to marina-night on the bay side of Esplanade Bridge, 25 m or more east of its centreline. One 223 m radius curve, crest y 7.05, maximum grade 4.4%, open sky. Use style "existing".',
    },
    { id: 'esplanade-link', kind: 'walk', points: [onLink(LINK, 0), onLink(LINK, -EDGE), onLink(LINK, linkReach(LINK) + 1)], width: 4, clearance: 6, bidirectional: true, note: 'Short link from mid-span toward the Esplanade Bridge footway (y 7.16). Closed at the Esplanade parapet until the roads layer opens a gap there.' },
  ],
  anchors,
  views: {
    main: { pos: [232, 7, -640], target: W(MID, 0, -1), fov: 45 },
    deck: { pos: W(LEN - 8, 1, 1.8), target: W(MID + 40, 0, 1), fov: 55 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/1160850805', license: 'ODbL' },
    { title: 'Wikipedia: Jubilee Bridge, Singapore', url: 'https://en.wikipedia.org/wiki/Jubilee_Bridge,_Singapore', license: 'CC BY-SA' },
    { title: 'Cox Architecture: Jubilee Bridge', url: 'https://www.coxarchitecture.com.au/project/jubilee-bridge/' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Jubilee_Bridge', license: 'various CC' },
    ...scanSources(['granite', 'cast-stone', 'concrete', 'metal-brushed', 'metal-painted']),
  ],
  approximations: [
    'The alignment is one circular arc fitted to the mapped axis.',
    'Deck levels follow the in-game Esplanade Bridge, which the mid-span link joins; the cross-section and pier shape are estimated from photographs.',
    'The deck is 6.8 m overall so that 6 m stays clear between the handrails.',
    'Fixed cool cyan-white underlighting and warm-white handrail lighting, matched to night photographs from 2019 to 2026.',
  ],
}), (x, z, s) => {
  if (s.id === 'link') return false;
  const [lx, lz] = toLocal2(FRAME, [x, z]), d = stationOf(lx, lz);
  return d < -2 || d > LEN + 2;
});
