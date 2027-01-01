import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, pointInRing, toWorld, type Anchor, type Collider, type Vec3 } from '../_kit/meta';
import { PHOTO_SOURCES } from './credits';
import { A, ANNEXES, APRON_RING, BLOCKS, CEIL, CLEAR, COLLINE, COLUMNS, DECK, E, FLOOR, GATES, KIOSK, KIOSK_X, LANE, ORIGIN, PAVILION, PAVILION_R, ROT, ROUTE, TOP, annexRect, corners, edgeDist, faceRot, isRoute, octRing, r2, rr, toPlan, type P2 } from './plan';
import { FRAME_POSTS } from './support';

const frame = { origin: ORIGIN, rotationY: ROT };
const colliders: Collider[] = [];
for (const g of BLOCKS) colliders.push({ shape: 'prism', ring: rr(g.ring), y0: -2, y1: g.kind === 'stall' ? 3.6 : g.kind === 'bed' ? 0.8 : 1.0, tag: g.kind === 'stall' ? 'stall' : g.kind === 'bed' ? 'planter' : 'furniture', roof: false });
colliders.push({ shape: 'cylinder', x: KIOSK_X, z: 0, r: KIOSK * 1.08 + 0.1, y0: -2, y1: 4.4, tag: 'kiosk', roof: false });

const padded = BLOCKS.map((g) => offsetRing(g.ring, 1));
const covered = (x: number, z: number) => padded.some((r) => pointInRing(x, z, r));
// Columns reachable from the lane; the rest stand beside stalls or are left out.
for (const [x, z] of [...FRAME_POSTS, ...COLUMNS.filter((c) => !c.hung && edgeDist(c.x, c.z) < 6).map((c): P2 => [c.x, c.z])]) if (!covered(x, z)) colliders.push({ shape: 'cylinder', x: r2(x), z: r2(z), r: 0.4, y0: -2, y1: 6, tag: 'pillar', roof: false });

colliders.push({ shape: 'prism', ring: rr(octRing(A - 1)), y0: CEIL, y1: 9, tag: 'ceiling' });
colliders.push({ shape: 'prism', ring: rr(octRing(8)), y0: 9, y1: DECK, tag: 'building' });
colliders.push({ shape: 'box', x: 0, z: 0, w: 4.6, d: 4.6, y0: DECK, y1: 26, tag: 'tower' });
for (const a of ANNEXES) colliders.push({ shape: 'prism', ring: rr(corners(annexRect(a))), y0: -2, y1: a.eave + 1.5, tag: 'building' });
colliders.push({ shape: 'cylinder', x: r2(PAVILION[0]), z: r2(PAVILION[1]), r: PAVILION_R, y0: -2, y1: 5, tag: 'building' });

const FACES = ['boon-tat', 'south', 'raffles-quay', 'east', 'cross-street', 'north', 'robinson', 'west'];
const at = (k: number, u: number, d: number, y = FLOOR): Vec3 => { const [x, z] = toPlan(k, u, d); return [r2(x), y, r2(z)]; };
const out = (k: number) => { const h = faceRot(k) + Math.PI; return Math.atan2(Math.sin(h), Math.cos(h)); };
const MID = ROUTE[ROUTE.length >> 1];
const anchors: Anchor[] = FACES.map((n, k) => ({ id: `gate-${n}`, kind: 'entrance', pos: at(k, isRoute(k) ? (GATES[k][0] + GATES[k][1]) / 2 : 0, COLLINE), heading: out(k), radius: isRoute(k) ? LANE / 2 : 3 }));
anchors.push(
  { id: 'lau-pa-sat', kind: 'poi', pos: [0, 24, 0], radius: 38 },
  { id: 'bazaar', kind: 'audio', pos: [0, 3, 0], radius: 34, note: 'Hawker hall chatter and hourly carillon.' },
  { id: 'item-kiosk', kind: 'collectible', pos: [r2(MID[0]), 1.2, r2(MID[1])] },
  { id: 'central-view', kind: 'viewpoint', pos: at(5, 1, 24, 1.7), heading: faceRot(5), note: 'Looking down an aisle to the centre.' },
);
[2, 5, 6, 7].forEach((k) => anchors.push({ id: `crowd-${FACES[k]}`, kind: 'crowd', pos: at(k, 0, k % 2 ? 13.5 : 29), radius: 3, amount: 12, note: 'Diners in the aisles.' }));
anchors.push({ id: 'light-centre', kind: 'light', light: 'arcade', pos: [4, 8, 0], radius: 20, color: 0xffe2c0 });
for (const k of [0, 2, 4, 6]) anchors.push({ id: `light-${FACES[k]}`, kind: 'light', light: 'arcade', pos: at(k, 0, 31, 7.2), radius: 14, color: 0xffe0bc });

const world = (p: Vec3): Vec3 => { const w = toWorld(frame, p); return [r2(w[0]), r2(w[1]), r2(w[2])]; };
const annexPad = ANNEXES.map((a) => rr(offsetRing(corners(annexRect(a)), 2.2)));
const kioskPad: P2[] = octRing(PAVILION_R + 2).map(([x, z]) => [r2(x + PAVILION[0]), r2(z + PAVILION[1])]);

export default defineMeta({
  id: 'lau-pa-sat', name: 'Lau Pa Sat', district: 'cbd', tier: 'major', fidelity: true,
  origin: ORIGIN, rotationY: ROT,
  bounds: { center: [0, 10, 0], radius: 56 }, height: TOP,
  replaces: ['w45098520', 'r14101414', 'w463863828', 'w463863829', 'w463863830', 'w463863831', 'w463863832', 'w463863833', 'w463863834', 'w463863835', 'w679027931', 'w679027932', 'w679027933'],
  exclusion: [rr(octRing(A + 1.5)), ...annexPad, kioskPad, rr(APRON_RING)].map((ring) => ({ ring })),
  colliders,
  surfaces: [{ id: 'lau-pa-sat-floor', ring: rr(octRing(A + 0.4)), y: FLOOR, material: 'tile', thickness: 1 }],
  paths: [{
    id: 'lau-pa-sat-passage', kind: 'interior', width: LANE, clearance: CLEAR,
    points: ROUTE.map(([x, z]): Vec3 => [r2(x), 0, r2(z)]),
    note: 'chinatown-sprint: fitted to the compiled centreline of wip/tracks-chinatown-sprint (1fc11e9). Enters obliquely through the Boon Tat gate (south-west), passes 11.6 m east of the central kiosk and leaves through the Cross Street gate (north-east). The full track width (12.1-12.7 m) plus 0.6 m is clear to 6 m; keep banking off.',
  }],
  anchors,
  shelters: [{ ring: rr(octRing(A)), top: E + 4 }, ...ANNEXES.map((a) => ({ ring: rr(corners(annexRect(a))), top: a.eave }))],
  interiors: [{ id: 'main', ring: rr(octRing(COLLINE)), floorY: FLOOR, topY: E, entrances: FACES.map((n) => `gate-${n}`), note: 'Open-sided hawker hall built by landmarks, shared with a race route.' }],
  views: {
    main: { pos: [-373.1, 5.6, 295.5], target: [-305.8, 8.4, 276.6], fov: 43 },
    approach: { pos: world([-14, 2.6, 51.5]), target: world([4, 4.5, 28]), fov: 60 },
    inside: { pos: world([6.8, 2.6, 21.6]), target: world([10.3, 3.5, -10]), fov: 65 },
    aerial: { pos: world([70, 90, 90]), target: world([0, 5, 0]), fov: 45 },
  },
  sources: [
    { title: 'URA monuments (data.gov.sg)', url: 'https://data.gov.sg/', license: 'Singapore Open Data Licence', note: 'Site position and outlines, about 9 m west-south-west of the OSM footprint.' },
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Wikipedia: Lau Pa Sat', url: 'https://en.wikipedia.org/wiki/Lau_Pa_Sat', license: 'CC BY-SA 4.0' },
    { title: 'Roots: Former Telok Ayer Market', url: 'https://www.roots.gov.sg/en/places/places-landing/Places/national-monuments/former-telok-ayer-market-now-known-as-lau-pa-sat' },
    { title: 'Wikimedia Commons reference photographs', url: 'https://commons.wikimedia.org/wiki/Category:Telok_Ayer_Market', note: 'Visual reference only.' },
    { title: 'Cosentino: Lau Pa Sat renovation', url: 'https://www.cosentino.com/en-my/blog/lau-pa-sat/', note: 'Countertop materials.' },
    { title: 'Raffles Quay: Lau Pa Sat stall directory', url: 'https://rafflesquay.sg/eighteen/', note: 'Dishes and stall numbers.' },
    ...PHOTO_SOURCES,
    ...scanSources(['clay-tile', 'render', 'concrete', 'granite', 'cast-stone', 'paving', 'metal-painted', 'metal-brushed', 'timber', 'fabric']),
  ],
  approximations: [
    'Heights are estimated from photographs; no published height was found.',
    'Sited on the URA monument outline rather than the shifted OSM footprint.',
    'Plan regularised to eight-fold symmetry; gables widened by about 1 m.',
    'Floor lowered to street level; the raised plinth is reduced to a low kerb with steps and ramps at the pedestrian gates.',
    'Eaves raised about 0.75 m and the pitch eased so the race corridor has 6 m of headroom.',
    'Columns along the race corridor are removed, the two route gates are widened with raised fanlights, adjoining skylights are raised and transfer beams on iron frames over the corridor carry the trusses.',
    'Stall layout is rearranged around the corridor and boards name dishes sold in the hall rather than individual businesses. The central kiosk is reduced to clear the corridor.',
    'Menu dishes are generic photographs of other places, and the kitchens inside the hall are dressed with generated imagery.',
    'The iron railing along the corridor is race dressing and is hidden outside that course.',
  ],
});
