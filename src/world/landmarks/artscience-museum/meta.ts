import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, toWorld, type Collider } from '../_kit/meta';
import { BELLY_Y, CROTCH, DISH_Y, joint, PETALS, shell } from './lotus';
import { BENCH, COL_FOOT_R, CORE_R, DECK_Y, frame, HALL_RING, LIFT, pav, PAV_AXIS, PLANTERS, PONDS, shore, SITE, STAIR_BED, STAIR_C, STAIRS, VERGE, WING } from './site';
import { D2R, polar, polar2, type P2, type V3 } from './vec';

const ORIGIN: V3 = [687, 4, -339];
const r1 = (v: number) => Math.round(v * 10) / 10;
const hd = (deg: number) => -deg * D2R;
const W = (p: V3): V3 => toWorld({ origin: ORIGIN }, p).map(r1) as V3;
const P = (deg: number, r: number, y = DECK_Y): V3 => polar(deg * D2R, r, y).map(r1) as V3;
const xz = (p: readonly number[]): P2 => [r1(p[0]), r1(p[2])];

const parts = Array.from({ length: 77 }, (_, i) => 827855854 + i).filter((i) => (i < 827855871 || i > 827855882) && i !== 827855902).map((i) => `w${i}`);

const colliders: Collider[] = [
  { shape: 'cylinder', x: 0, z: 0, r: CORE_R + 0.3, y0: -2, y1: BELLY_Y, tag: 'core' },
  { shape: 'cylinder', x: 0, z: 0, r: 19, y0: BELLY_Y + 0.3, y1: DISH_Y, tag: 'bowl' },
  { shape: 'prism', ring: HALL_RING, y0: -2, y1: 8.5, tag: 'entrance' },
  { shape: 'prism', ring: WING, y0: -2, y1: 5.5, tag: 'entrance' },
  ...PONDS.map((ring): Collider => ({ shape: 'prism', ring, y0: -2, y1: 2.4, roof: false, tag: 'pond' })),
];
for (const [deg, r] of STAIRS) {
  const [x, z] = frame(deg, r, STAIR_C - 0.2);
  colliders.push({ shape: 'box', x: r1(x), z: r1(z), w: 8.8, d: 3.2, rotY: hd(deg), y0: -2, y1: 18, tag: 'stair' });
}
{
  const [a, c, hd2, hw] = LIFT, [x, z] = pav(a, c);
  colliders.push({ shape: 'box', x: r1(x), z: r1(z), w: hw * 2, d: hd2 * 2, rotY: hd(PAV_AXIS), y0: 8, y1: 22, tag: 'lift' });
}
for (const [x, z, r] of PLANTERS) colliders.push({ shape: 'cylinder', x, z, r, y0: -2, y1: DECK_Y + 0.6, tag: 'planter' });
const strip = (A: P2, B: P2, d: number, h: number, tag: string) => colliders.push({
  shape: 'box', x: r1((A[0] + B[0]) / 2), z: r1((A[1] + B[1]) / 2), w: r1(Math.hypot(B[0] - A[0], B[1] - A[1])), d, rotY: Math.atan2(A[1] - B[1], B[0] - A[0]), y0: -2, y1: DECK_Y + h, tag,
});
strip(VERGE[0], VERGE[1], 2.2, 0.6, 'planter');
strip(STAIR_BED[0], STAIR_BED[1], 1.4, 0.6, 'planter');
for (let i = 0; i < 4; i++) {
  const t = (k: number) => shore(BENCH[0] + ((BENCH[1] - BENCH[0]) * k) / 4, BENCH[2]);
  strip(t(i), t(i + 1), 0.9, 0.5, 'bench');
}

/** Outline of the roof, used for the overhead exclusion. */
const canopy: P2[] = [];
for (const p of PETALS) {
  const c = polar2(p.B, COL_FOOT_R + 0.4);
  colliders.push({ shape: 'box', x: r1(c[0]), z: r1(c[1]), w: 1.0, d: 2.4, rotY: -p.B, y0: -2, y1: 17, tag: 'column' });
  const S = shell(p, 6, 12, 1);
  const boxFor = (a: number, b: number, inset: number) => {
    let m0 = 1e9, m1 = -1e9, c0 = 1e9, c1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = a; i <= b; i++) for (const v of [...S.top[i], ...S.bot[i]]) {
      const m = p.toA(v[0], v[2]), l = p.toC(v[0], v[2]);
      m0 = Math.min(m0, m); m1 = Math.max(m1, m); c0 = Math.min(c0, l); c1 = Math.max(c1, l); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]);
    }
    const o = xz(p.world((m0 + m1) / 2, (c0 + c1) / 2, 0));
    colliders.push({ shape: 'box', x: o[0], z: o[1], w: r1(c1 - c0 - inset), d: r1(m1 - m0 - inset), rotY: -p.B, y0: r1(y0 + inset / 2), y1: r1(y1 - 0.3), tag: 'petal' });
  };
  // body between the central bowl and the crotch
  const inner = Math.max(CROTCH[p.i], CROTCH[(p.i + 1) % 10]) * 0.93, o = xz(p.world((17 + inner) / 2, 0, 0)), mid = p.world((17 + inner) / 2, 0, 0);
  colliders.push({ shape: 'box', x: o[0], z: o[1], w: r1(inner * 0.62), d: r1(inner - 17), rotY: -p.B, y0: r1(p.yAt(false, mid[0], mid[2])), y1: r1(p.yAt(true, mid[0], mid[2])), tag: 'bowl' });
  if (p.i < 3) { boxFor(6, 11, 3); boxFor(11, 18, 2); } else boxFor(6, 18, p.i < 5 ? 3 : 1);
  canopy.push(xz(joint(p.i, 1, true)), xz(p.world(p.s.r + 2, -p.s.hw, 0)), xz(p.world(p.s.r + 2, p.s.hw, 0)));
}

const flat = (pts: P2[], y: number): V3[] => pts.map(([x, z]) => [x, y, z]);
/** Through the middle of the column gaps at 145° and 74°, midway between core and columns. */
const underBowl = flat([[19.6,27.8],[13.9,19.6],[9.2,13.1],[8.5,12.4],[7.5,12.2],[6.2,12.2],[4.6,12.6],[2.7,13.3],[-0.2,13.6],[-3.0,13.3],[-5.7,12.4],[-8.1,10.9],[-10.2,9.0],[-11.9,6.6],[-13.0,4.0],[-13.5,1.2],[-13.5,-1.6],[-12.9,-4.4],[-11.7,-7.0],[-10.0,-9.2],[-7.8,-11.1],[-5.4,-12.5],[-2.7,-13.3],[0.2,-13.6],[3.0,-13.3],[5.7,-12.4],[8.1,-10.9],[10.4,-8.7],[11.5,-7.0],[12.5,-5.7],[13.5,-4.8],[14.4,-4.4],[15.4,-4.4],[23.1,-6.6],[44.2,-12.7]], DECK_Y);

const top = PETALS[0], tip = polar(top.B, top.s.r - 1, top.s.h + 0.2).map(r1) as V3;
const [ex, ez] = pav(51, 0.5), [cx, cz] = pav(58, 0.5);

export default defineMeta({
  id: 'artscience-museum', name: 'ArtScience Museum', district: 'marina-bay', tier: 'major', fidelity: true,
  origin: ORIGIN, rotationY: 0,
  bounds: { center: [9, 26, -2], radius: 70 }, height: 60.5,
  replaces: ['w261191086', 'r14314416', 'w687668442', ...parts],
  exclusion: [
    { ring: offsetRing(SITE, 1), layers: ['buildings', 'vegetation', 'props', 'water'] },
    { ring: offsetRing(canopy, 1.5), layers: ['vegetation'], y0: 12 },
  ],
  colliders,
  surfaces: [
    { id: 'plinth', ring: SITE, y: DECK_Y, material: 'stone' },
    { id: 'dish', ring: Array.from({ length: 20 }, (_, i) => polar2((i / 20) * Math.PI * 2, 16)), y: DISH_Y, material: 'concrete' },
  ],
  shelters: [{ ring: Array.from({ length: 20 }, (_, i) => polar2((i / 20) * Math.PI * 2, 26)), top: BELLY_Y }],
  paths: [
    { id: 'under-the-lotus', kind: 'shortcut', points: underBowl, width: 7, clearance: 10, bidirectional: true, note: 'Slow detour under the bowl between the diagrid and the mega-columns.' },
    { id: 'over-the-fingertips', kind: 'glide', points: [P(120, 230, 190), P(118, 120, 140), P(110, 45, 100), P(60, 6, 86), P(285, 40, 74), P(280, 140, 55)], width: 24, clearance: 16, note: 'Lower glide line from the SkyPark tip (skyline-glide) over the museum toward the bay.' },
    { id: 'pondside', kind: 'walk', points: [P(165, 45), [-1.5, DECK_Y, 52], [-6, DECK_Y, 56.5], P(200, 53), P(222, 46), P(235, 40), P(270, 38.5), P(300, 38.5), P(330, 48)], width: 3, clearance: 3, bidirectional: true, note: 'Promenade edge along the pond.' },
  ],
  anchors: [
    { id: 'entrance', kind: 'entrance', pos: [r1(ex), DECK_Y, r1(ez)], heading: hd(PAV_AXIS) },
    { id: 'forecourt-crowd', kind: 'crowd', pos: [r1(cx), 0, r1(cz)], heading: hd(PAV_AXIS + 180), radius: 8, amount: 30 },
    { id: 'pondside-crowd', kind: 'crowd', pos: P(250, 39, 0), heading: hd(70), radius: 8, amount: 20 },
    { id: 'fingertip-viewpoint', kind: 'viewpoint', pos: tip, heading: hd(290), note: 'On the tallest fingertip, facing the bay.' },
    { id: 'dish-landing', kind: 'landing', pos: P(270, 12, DISH_Y), heading: hd(90) },
    { id: 'dish-collectible', kind: 'collectible', pos: [0, DISH_Y + 4, 0] },
    { id: 'poi', kind: 'poi', pos: [0, 30, 0], radius: 50 },
    { id: 'entrance-light', kind: 'light', light: 'shop', pos: [r1(pav(52, 0)[0]), 3, r1(pav(52, 0)[1])], color: 0xffdcc0, radius: 14, amount: 5 },
    { id: 'core-light-w', kind: 'light', light: 'shop', pos: P(270, 13, 5), color: 0xffd2a8, radius: 14, amount: 5 },
    { id: 'core-light-s', kind: 'light', light: 'shop', pos: P(170, 13, 5), color: 0xffd2a8, radius: 14, amount: 5 },
    { id: 'core-light-n', kind: 'light', light: 'shop', pos: P(20, 13, 5), color: 0xffd2a8, radius: 14, amount: 5 },
    { id: 'core-light-e', kind: 'light', light: 'shop', pos: P(95, 13, 5), color: 0xffd2a8, radius: 14, amount: 5 },
  ],
  views: {
    main: { pos: W([-240, 6, -50]), target: W([5, 30, 0]), fov: 20 },
    aerial: { pos: W([130, 130, 110]), target: W([5, 25, 0]), fov: 35 },
    entrance: { pos: W([110, 6, -100]), target: W([10, 26, -5]), fov: 35 },
    base: { pos: W([-40, 2, 12]), target: W([0, 14, 0]), fov: 65 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', note: '© OpenStreetMap contributors. Footprints of the museum, entry pavilion and ponds.' },
    { title: 'The Arup Journal 1/2012', url: 'https://www.arup.com/globalassets/downloads/arup-journal/the-arup-journal-2012-issue-1.pdf', note: 'Height, 80 m span, ten fingers at 36°, structure and cladding.' },
    { title: 'Institution of Civil Engineers: ArtScience Museum', url: 'https://www.ice.org.uk/what-is-civil-engineering/infrastructure-projects/artscience-museum', note: 'Overall height 60 m.' },
    { title: 'Wikimedia Commons photographs, category ArtScience Museum, Marina Bay Sands', url: 'https://commons.wikimedia.org/wiki/Category:ArtScience_Museum,_Marina_Bay_Sands', note: 'Reference for proportions and night lighting; no imagery is included.' },
    { title: 'Jost typeface (lettering outlines)', url: 'https://github.com/google/fonts/tree/main/ofl/jost', license: 'SIL OFL 1.1' },
    ...scanSources(['render', 'metal-brushed', 'metal-painted', 'cast-stone', 'granite', 'timber', 'concrete']),
  ],
  approximations: [
    'Pond corners are rounded and the two rooflights in the pond are placed approximately. The lobby interior follows the real circulation, but its exact layout and the exhibits are representative.',
    'Fingers are swept curves approximating the real spheroid-derived surfaces; individual tip heights come from photogrammetry.',
    'Column positions, escape stairs and the entry pavilion are simplified; the plinth is widened slightly for a drive line.',
    'The freestanding letters are placed approximately, and the light level of each finger is estimated.',
  ],
});
