import { scanSources } from '../_kit/bake/scans';
import { defineMeta, type Collider } from '../_kit/meta';
import { ANNEX as A, CAFE, CANOPY as C, COURT as K, HOTEL as H, hw, LAUNCH as L, ORIGIN, PAV_N, PAV_S, PODIUM as P, rect, ROT, RUN, TOP, TREES, Y, ZS, zn, zo } from './plan';

const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, tag: string, roof = true): Collider =>
  ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1, tag, roof });
const E = -Math.PI / 2, Wst = Math.PI / 2, Sth = Math.PI;
const w = hw(230), r = hw(TOP);

export default defineMeta({
  id: 'guoco-tower', name: 'Guoco Tower', district: 'tanjong-pagar', tier: 'standard', fidelity: true,
  origin: ORIGIN, rotationY: ROT,
  bounds: { center: [-20, 140, 20], radius: 165 }, height: TOP,
  replaces: ['w393100849', 'w393100845', 'w393100848', 'w393100850', 'w172263091'],
  exclusion: [
    { ring: rect(P.x0 - 4, P.z0 - 4, P.x1 + 1, P.z1 + 1) },
    { ring: rect(P.x0 - 4, P.z1, P.x1, 38) },
    { ring: rect(P.x1, -21, P.x1 + 10.5, 15) },
    { ring: rect(C.x0 - 1, C.z0 - 1, C.x1 + 1, C.z1 + 1) },
    { ring: rect(C.x1, PAV_N.z0 - 1, K.x1 + 2, PAV_S.z1 + 2) },
    { ring: rect(PAV_S.x0 - 1, PAV_S.z0, C.x1, PAV_S.z1 + 2) },
  ],
  colliders: [
    box(P.x0, P.z0, P.x1, P.z1, -3, P.low, 'podium'),
    box(-44, P.z0, P.x1, P.z1, P.low, P.top, 'podium'),
    box(P.x0, P.z0, -44, 8, P.low, P.top, 'podium'),
    box(P.x0 + 4, 8, -44, P.z1 - 6, P.low, P.top, 'podium'),
    box(P.x1, -19.5, P.x1 + 10, 13.5, 11.6, 12.8, 'entrance-canopy', false),
    box(H.x0, H.z0 - 1, H.x1, H.z1 + 1.5, P.top, H.top, 'hotel'),
    box(-hw(60), zn(60), hw(60), zo(60), P.top, 100, 'offices'),
    box(-hw(140), zn(140), hw(140), zo(140), 100, Y.office, 'offices'),
    box(-w, zn(230) - 2, w, ZS + 2.5, Y.office, Y.roof, 'residences'),
    box(-r, zn(TOP), r, L.z - L.half - 0.3, Y.roof, TOP, 'crown'),
    box(-r, L.z + L.half + 0.3, r, ZS + 0.5, Y.roof, TOP, 'crown'),
    box(-r, L.z - L.half, -r + 1, L.z + L.half, Y.roof, TOP, 'crown'),
    box(C.x0, C.z0, C.x1, C.z1, C.clear, C.top, 'canopy', false),
    ...TREES.map(([x, z]): Collider => ({ shape: 'cylinder', x, z, r: 1.8, y0: -3, y1: C.clear, roof: false, tag: 'canopy-column' })),
    box(CAFE.x0, CAFE.z0, CAFE.x1, CAFE.z1, -3, CAFE.h + 0.7, 'cafe-pavilion'),
    box(A.x0, P.z1, A.x1, A.z1, -3, A.h, 'annex'),
    box(-42.5, P.z1, -27.5, P.z1 + 6.5, 7.4, 8, 'entrance-canopy', false),
    box(PAV_N.x0 + 1, PAV_N.z0 + 0.5, K.stair, PAV_N.z1, -3, PAV_N.h, 'pavilion'),
    box(PAV_S.x0 + 2, PAV_S.z0, K.stair, PAV_S.z1 - 1, -3, PAV_S.h, 'pavilion'),
    box(K.stair, K.z0 - 3, K.x1 + 1, K.z1 + 3, -3, K.h, 'court-stair'),
    box(K.bridge - 1.6, K.z0, K.bridge + 1.6, K.z1, K.h + 0.4, K.h + 0.9, 'footbridge'),
  ],
  surfaces: [
    { id: 'plaza', ring: rect(C.x0, C.z0 - 1, C.x1, C.z1), y: 0.08, material: 'tile' },
    { id: 'roof-launch', ring: rect(L.x0, L.z - L.half, L.x1, L.z + L.half), y: Y.roof + 0.05, slope: { from: [L.x0, L.z], to: [L.x1, L.z], y1: L.y1 }, thickness: 1, material: 'concrete' },
    { id: 'pool-deck', ring: rect(-72, 1, -46, 18), y: P.top + 0.05, material: 'wood' },
  ],
  paths: [
    {
      id: 'crown-launch', kind: 'launch', width: 8, clearance: 8,
      points: [[L.x0, Y.roof + 0.05, L.z], [L.x1, L.y1, L.z]],
      note: 'Rooftop run inside the crown, rising gently east to clear the parapet.',
    },
    {
      id: 'crown-glide', kind: 'glide', width: 14, clearance: 10,
      points: [[L.x1, L.y1, L.z], [L.x1 + 40, L.y1, L.z], [300, L.y1 - 25, L.z - 120], [600, L.y1 - 60, L.z - 330]],
      note: 'Glide off the crown heading east, bending north toward chinatown-sprint.',
    },
    {
      id: 'city-room-run', kind: 'shortcut', width: 10, clearance: 8, bidirectional: true,
      points: RUN,
      note: 'Between the canopy columns of the City Room, the open covered plaza south of the tower, leaving past the north pavilion.',
    },
  ],
  shelters: [{ ring: rect(C.x0, C.z0, C.x1, C.z1), top: C.clear }, { ring: rect(P.x1, -19.5, P.x1 + 10, 13.5), top: 11.6 }],
  anchors: [
    { id: 'rooftop-launch', kind: 'launch', pos: [L.x1, L.y1, L.z], heading: E, note: 'Take-off at the east edge of the crown.' },
    { id: 'rooftop-start', kind: 'spawn', pos: [L.x0 + 3, Y.roof + 0.25, L.z], heading: E },
    { id: 'crown-view', kind: 'viewpoint', pos: [0, Y.roof + 4, ZS], heading: Sth, note: 'Over Tanjong Pagar Park.' },
    { id: 'office-entrance', kind: 'entrance', pos: [P.x1 + 0.5, 0, -3], heading: E, note: 'Main lobby on Wallich Street.' },
    { id: 'hotel-entrance', kind: 'entrance', pos: [P.x0 - 0.5, 0, -2], heading: Wst, note: 'Drop-off on Peck Seah Street.' },
    { id: 'city-room', kind: 'crowd', pos: [-28, 0.08, 48], heading: Sth, radius: 16, amount: 60 },
    { id: 'lobby-crowd', kind: 'crowd', pos: [P.x1 + 6, 0, -3], heading: E, radius: 8, amount: 25 },
    { id: 'guoco-tower', kind: 'poi', pos: [0, 0, 0], radius: 90, note: 'Guoco Tower' },
    { id: 'light-city-room-w', kind: 'light', light: 'neon', pos: [-36, 12, 48], color: 0xb08cf0, radius: 28 },
    { id: 'light-city-room-e', kind: 'light', light: 'arcade', pos: [-6, 12, 48], color: 0xffd2a0, radius: 28 },
    { id: 'light-lobby', kind: 'light', light: 'window', pos: [P.x1 + 4, 6, -3], color: 0xffd7a4, radius: 20 },
    { id: 'light-north', kind: 'light', light: 'shop', pos: [-40, 6, P.z0 - 4], color: 0xffe0b4, radius: 22 },
  ],
  views: {
    main: { pos: [-640, 260, 330], target: [-825, 140, 655], fov: 50 },
    park: { pos: [-900, 8, 755], target: [-830, 110, 660], fov: 70 },
    north: { pos: [-990, 160, 220], target: [-820, 150, 650], fov: 45 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/393100849', license: 'ODbL' },
    { title: 'CTBUH Skyscraper Center: Guoco Tower', url: 'https://www.skyscrapercenter.com/building/guoco-tower/15186' },
    { title: 'CTBUH Skyscraper Center: Sofitel Singapore City Centre', url: 'https://www.skyscrapercenter.com/building/sofitel-singapore-city-centre/34753' },
    { title: 'Wikipedia: Guoco Tower', url: 'https://en.wikipedia.org/wiki/Guoco_Tower', license: 'CC BY-SA' },
    { title: 'Lighting Planners Associates: Tanjong Pagar Centre', url: 'https://www.lighting.co.jp/en/projects/tanjong-pagar-centre/' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Guoco_Tower', license: 'various CC' },
    { title: 'KartaView street imagery', url: 'https://kartaview.org', license: 'CC BY-SA 4.0' },
    { title: 'Mapillary night imagery by zicheng (NUS Nighttime-SVI)', url: 'https://www.mapillary.com/app/?pKey=563791559371783', license: 'CC BY-SA 4.0' },
    { title: 'SOM: Guoco Tower', url: 'https://www.som.com/projects/guoco-tower/' },
    { title: 'TOKI: Guoco Tower Singapore', url: 'https://toki.co.jp/tokistar/gallery/guoco-tower-singapore/' },
    { title: 'Guoco Tower: at a glance and directory', url: 'https://www.guocotower.com/directory/' },
    { title: 'SG Mall Map: Guoco Tower', url: 'https://sgmallmap.com/malls/guoco-tower' },
    ...scanSources(['cast-stone', 'render', 'concrete', 'granite', 'paving', 'membrane', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    'Height 283.7 m (CTBUH architectural height, as in geo buildings); 290 m is the commonly quoted figure.',
    'Floor levels, taper and the split between the two slabs are estimated from photographs within the OSM footprint.',
    'The City Room canopy is sized to the 3,000 m² SOM publishes (78 × 38.5 m); its extent, beam grid and column layout are estimated from photographs.',
    'The court east of the canopy keeps its floor at plaza level, with the stair and footbridge raised around it; pavilion outlines are approximate.',
    'Eateries follow OSM positions and the mall directory. Bay widths, the mall entrance and the frontage under the canopy are estimated, and interiors are invented.',
    'Positions of the Wallich Street openings are estimated from street imagery; the crown emblem is a plain red disc.',
    'Office light after dusk comes from generated interiors arranged in the floor groups and bay rhythm measured from photographs.',
    'A sloped launch strip across the crown roof is a gameplay addition.',
  ],
});
