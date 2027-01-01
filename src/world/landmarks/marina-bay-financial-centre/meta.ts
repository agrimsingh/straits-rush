import { defineMeta, offsetRing, type Anchor, type Collider, type Vec2 } from '../_kit/meta';
import { ARCADE, CANOPIES, CLUB, CLUB_EAST, CLUB_UP, CLUB_WEST, DROPOFF3, F1, F2, F3, FP, ORIGIN, PAVILION, POOL, T1, T2, T3, rect, type Roof, type TowerFrame } from './layout';

const mean = (r: readonly Vec2[], h: Roof) => r.reduce((a, p) => a + h(p[0], p[1]), 0) / r.length;
const prism = (tag: string, F: TowerFrame, r: readonly Vec2[], y0: number, h: number | Roof): Collider =>
  ({ shape: 'prism', tag, ring: F.ring(r), y0, y1: typeof h === 'number' ? h : mean(r, h) });

/** Expand a stepped taper into two stacked prisms. */
const tapered = (tag: string, F: TowerFrame, plan: (k: number) => Vec2[], h: Roof): Collider[] => {
  const top = mean(plan(1), h);
  return [prism(tag, F, plan(0.25), -3, top / 2), prism(tag, F, plan(1), top / 2, top)];
};

/** Heading for a direction (ds, dt) in a tower frame. */
const face = (F: TowerFrame, ds: number, dt: number) => Math.atan2(-ds, -dt) + F.rot;
const anchor = (id: string, kind: Anchor['kind'], F: TowerFrame, s: number, y: number, t: number, h?: number, extra: Partial<Anchor> = {}): Anchor =>
  ({ id, kind, pos: F.at3(s, y, t), heading: h, ...extra });

/** Cut a crown into bands across its slope so the flat collider tops step down with the roof. */
function stepped(tag: string, F: TowerFrame, r: readonly Vec2[], y0: number, h: Roof, dir: Vec2, n: number): Collider[] {
  const u = (p: Vec2) => p[0] * dir[0] + p[1] * dir[1];
  const clip = (ring: readonly Vec2[], at: number, sg: number): Vec2[] => ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length], a = (u(p) - at) * sg, c = (u(q) - at) * sg, k = a / (a - c);
    const x: Vec2[] = a * c < 0 ? [[p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]] : [];
    return a >= 0 ? [p, ...x] : x;
  });
  const us = r.map(u), lo = Math.min(...us), w = (Math.max(...us) - lo) / n;
  return Array.from({ length: n }, (_, i) => prism(tag, F, clip(clip(r, lo + i * w, 1), lo + (i + 1) * w, -1), y0, h));
}

const DECK = rect(42, 2.2, 58, 15.5);
const launchDir = face(F3, 1, 0);
/** The wide glide corridor opens clear of the tower's colliders and passes south of Marina Bay Residences. */
const GLIDE0 = F3.at3(88, 210, 8);

export default defineMeta({
  id: 'marina-bay-financial-centre',
  name: 'Marina Bay Financial Centre',
  district: 'cbd',
  tier: 'major',
  origin: ORIGIN,
  rotationY: 0,
  bounds: { center: [-10, 120, 0], radius: 185 },
  height: 245,
  fidelity: true,
  lodDistances: [200, 1100],
  replaces: ['w728243729', 'w116905047', 'w116905040', 'w116905041', 'w116905042', 'w509003525', 'w509003526', 'w509003527', 'w509003528', 'w509003529'],
  exclusion: [
    ...[F1.ring(rect(0, 0, 50.3, 50.5)), F2.ring(rect(-9, -3, 52.8, 43.8)), F3.ring(rect(0, 0, 60.2, 60.2)), F2.ring(CLUB.ring), FP.ring(POOL.ring), FP.ring(PAVILION.ring)]
      .map((r) => ({ ring: offsetRing(r, 1.5) })),
    ...[F3.ring(DROPOFF3.ring), FP.ring(ARCADE.ring), FP.ring(rect(35, -56, 52, -20)), ...CANOPIES.map((c) => c.F.ring(c.ring))].map((ring) => ({ ring, layers: ['buildings', 'vegetation'] })),
  ],
  colliders: [
    prism('tower-1', F1, T1.core, -3, T1.deck),
    prism('tower-1-bar', F1, T1.terraceBack, T1.deck, T1.soffit),
    ...stepped('tower-1-crown', F1, T1.crownFloor, T1.soffit, T1.roof, [0.79, 0.61], 5),
    prism('tower-1-annex', F1, T1.annex(0.5), -3, T1.annexRoof),
    prism('tower-2', F2, T2.core, -3, T2.roof),
    prism('tower-2-upper', F2, T2.upper(0.5), -3, T2.upperRoof),
    prism('tower-2-lower', F2, T2.lower(0.5), -3, T2.lowerRoof),
    ...tapered('tower-3-nw', F3, T3.wingA, T3.roofA),
    ...tapered('tower-3-se', F3, T3.wingB, T3.roofB),
    prism('tower-3-ne', F3, T3.infillNE, -3, T3.launchY),
    prism('tower-3-sw', F3, T3.infillSW, -3, T3.infillSWRoof),
    prism('clubhouse', F2, CLUB_WEST, -3, CLUB.clear),
    prism('clubhouse', F2, CLUB_EAST, -3, CLUB.clear),
    prism('clubhouse-deck', F2, CLUB.ring, CLUB.clear, CLUB.y),
    prism('clubhouse-upper', F2, CLUB_UP.ring, CLUB.y, CLUB_UP.roof),
    prism('pool-deck', FP, POOL.ring, -3, POOL.y),
    prism('pavilion', FP, PAVILION.ring, -3, PAVILION.roof),
    prism('arcade', FP, ARCADE.ring, ARCADE.y - 0.9, ARCADE.y),
    prism('drop-off-3', F3, DROPOFF3.ring, 9, DROPOFF3.roof),
    ...CANOPIES.map((c) => prism('canopy', c.F, c.ring, c.y - c.th, c.y)),
  ],
  surfaces: [
    { id: 'tower-3-launch-deck', ring: F3.ring(DECK), y: T3.launchY, material: 'concrete' },
    { id: 'tower-1-terrace', ring: F1.ring(T1.terrace), y: T1.deck, material: 'stone' },
    { id: 'pool-deck', ring: FP.ring(POOL.ring), y: POOL.y, material: 'stone' },
    { id: 'clubhouse-roof', ring: F2.ring(rect(8, 46, 80, 66)), y: CLUB.y, material: 'concrete' },
  ],
  paths: [
    { id: 'tower-3-launch', kind: 'launch', points: [F3.at3(46, T3.launchY, 8), F3.at3(52, T3.launchY, 8), F3.at3(58, T3.launchY, 8)], width: 8, clearance: 12, note: 'Rooftop launch east from the north-east terrace of Tower 3.' },
    { id: 'tower-3-glide', kind: 'glide', points: [GLIDE0, F3.at3(170, 200, 0), F3.at3(330, 175, -20)], width: 30, clearance: 10, note: 'Initial glide east from Tower 3, south of Marina Bay Residences, opening 30 m beyond the launch anchor.' },
  ],
  anchors: [
    anchor('tower-3-launch', 'launch', F3, 58, T3.launchY, 8, launchDir, { radius: 6, note: 'Rooftop launch point on Tower 3.' }),
    anchor('tower-3-roof-spawn', 'spawn', F3, 46.5, T3.launchY, 8, launchDir),
    { id: 'mbfc-poi', kind: 'poi', pos: [0, 0, 0], radius: 130, note: 'Marina Bay Financial Centre' },
    anchor('tower-1-entrance', 'entrance', F1, 22, 0, 52, face(F1, 0, 1)),
    anchor('tower-2-entrance', 'entrance', F2, 19, 0, -4.5, face(F2, 0, -1)),
    anchor('tower-3-entrance', 'entrance', F3, 61.5, 0, 40, face(F3, 1, 0)),
    anchor('link-mall-entrance', 'entrance', FP, 29.5, 0, -22.5, face(FP, 1, 0.26)),
    anchor('ground-plaza', 'crowd', FP, 42, 0, -40, face(FP, 1, 0), { radius: 12, amount: 20 }),
    anchor('level-33-view', 'viewpoint', F1, 40, T1.deck, 6.5, face(F1, 1, -1)),
    anchor('light-tower-2-lobby', 'light', F2, 19, 8, -8, undefined, { light: 'arcade', color: 0xffd29a, radius: 25 }),
    anchor('light-tower-3-lobby', 'light', F3, 68, 6, 40, undefined, { light: 'arcade', color: 0xffd29a, radius: 25 }),
    anchor('light-plaza', 'light', FP, 42, 6, -38, undefined, { light: 'shop', color: 0xffc890, radius: 25 }),
  ],
  shelters: [{ ring: F3.ring(DROPOFF3.ring), top: 10 }, { ring: FP.ring(ARCADE.ring), top: ARCADE.y }, { ring: F2.ring(rect(40, 44, 60, 67)), top: CLUB.clear }],
  views: {
    northeast: { pos: [700, 200, 60], target: [140, 125, 390], fov: 30 },
    north: { pos: [210, 6, -300], target: [130, 120, 390], fov: 28 },
    south: { pos: [330, 20, 1000], target: [140, 120, 400], fov: 32 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/728243729', license: 'ODbL' },
    { title: 'Wikipedia: Marina Bay Financial Centre', url: 'https://en.wikipedia.org/wiki/Marina_Bay_Financial_Centre', license: 'CC BY-SA' },
    { title: 'CTBUH Skyscraper Center: Marina Bay Financial Centre', url: 'https://www.skyscrapercenter.com/complex/163', note: 'published heights' },
    { title: 'Marina Bay Financial Centre leasing floor plans', url: 'https://www.mbfc.com.sg/office/tower-1/', note: 'plan dimensions measured for reference only' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Marina_Bay_Financial_Centre', license: 'various CC' },
    { title: 'Marina Bay Financial Center (8187073149) by Erwin Soo', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Financial_Center_(8187073149).jpg', license: 'CC BY 2.0', note: 'adapted into the night window pattern' },
    { title: 'Marina Bay Financial District (8185724817) by Erwin Soo', url: 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Financial_District_(8185724817).jpg', license: 'CC BY 2.0', note: 'adapted into the night window pattern' },
    { title: 'Generated Marina Bay Financial Centre frontage textures', license: 'Generated', note: 'Lobby interiors, office windows and the mirrored street made with an image generator.' },
  ],
  approximations: [
    'Crown heights follow the CTBUH figures of 186.1, 245 and 239.7 m.',
    'Roof slopes, setback heights and the taper of the leaning edges are estimated from photographs.',
    'The arrangement of the two Tower 3 crowns inside the square is approximate, and its north-east terrace is levelled for the launch deck.',
    'Podium blocks are simple masses placed from oblique photographs.',
    'Lobby interiors and the placement of forecourt planters, bollards and signs are representative of the complex.',
    'Tenant logos on the crowns are omitted.',
  ],
});
