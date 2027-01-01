import { scanSources } from '../_kit/bake/scans';
import { defineMeta, toWorld, type Collider, type Vec2, type Vec3 } from '../_kit/meta';
import { COL_R, CORES, CORE_REAR, COURTS, DECK, DROP, FRAME, GROUND, LINK_ROOF, LOW_COLS, LZ0, LZ1, ORIGIN, REAR_X, ROOF, ROT, SITE, SOFFIT, TOP, UNDER, WATERWALL, WINGS, ZB, ZF } from './plan';

const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Collider => ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1 });
const ring = (x0: number, x1: number, z0: number, z1: number): Vec2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const W = (x: number, y: number, z: number): Vec3 => toWorld(FRAME, [x, y, z]).map((v) => Math.round(v * 10) / 10) as unknown as Vec3;
const podiumRing: Vec2[] = [[SITE.x0, SITE.z0], [75, SITE.z0], [SITE.x1, -12.5], [SITE.x1, 12.5], [REAR_X, SITE.z1], [SITE.x0, SITE.z1]];

export default defineMeta({
  id: 'parkroyal-pickering', name: 'PARKROYAL COLLECTION Pickering', district: 'chinatown', tier: 'standard', fidelity: true,
  origin: ORIGIN, rotationY: ROT,
  bounds: { center: [0, 44, 0], radius: 95 }, height: TOP,
  replaces: ['w172271707', 'w393410561', 'w393410562', 'w393410563', 'w393410564', 'w393410565', 'r16780063', 'r16780064', 'r16780065', 'r16780066', 'w1228460446', 'w1228460447'],
  exclusion: [{ ring: [[SITE.x0 + 0.5, SITE.z0 - 0.8], [SITE.x1 + 0.8, SITE.z0 - 0.8], [SITE.x1 + 0.8, SITE.z1 + 0.8], [SITE.x0 + 0.5, SITE.z1 + 0.8]] }],
  colliders: [
    box(GROUND.x0, GROUND.x1, GROUND.z0, GROUND.z1, -2, UNDER),
    box(GROUND.x1, REAR_X, 9.0, GROUND.z1, -2, UNDER),
    box(WATERWALL.x - WATERWALL.w / 2, WATERWALL.x + WATERWALL.w / 2, WATERWALL.z, GROUND.z0, -2, UNDER),
    box(...CORE_REAR, DECK, SOFFIT),
    { shape: 'prism', ring: podiumRing, y0: UNDER, y1: DECK },
    ...WINGS.map(([a, c]) => box(a, c, ZF, ZB, SOFFIT, TOP)),
    ...COURTS.map(([a, c]) => box(a, c, LZ0, LZ1, SOFFIT, LINK_ROOF)),
    ...CORES.map(([a, c, d, e]) => box(a, c, d, e, DECK, SOFFIT)),
    ...LOW_COLS.map(([x, z]): Collider => ({ shape: 'cylinder', x, z, r: COL_R, y0: -2, y1: UNDER })),
  ],
  surfaces: [{ id: 'garden-deck', ring: ring(SITE.x0 + 1, 74, -12, 15), y: DECK, material: 'stone' }],
  paths: [
    { id: 'porte-cochere', kind: 'shortcut', width: 8, clearance: 12, points: [[DROP[0], 0, -20], [DROP[0], 0, -8], [DROP[0] + 8, 0, -3], [DROP[0] + 8, 0, 8], [DROP[0] + 6, 0, 20]], note: 'Through the open drop-off from Upper Pickering Street to Upper Hokien Street, joining river-run near its 430 m mark. Not used by the current layout.' },
    { id: 'deck-glide', kind: 'glide', width: 12, clearance: 8, points: [[-10, DECK + 4, -40], [-10, DECK + 4, -6]], note: 'Approach to the level 5 garden deck between the wings.' },
  ],
  anchors: [
    { id: 'entrance', kind: 'entrance', pos: [GROUND.x0 - 0.5, 0, 1], heading: Math.PI / 2 },
    { id: 'loading-bay', kind: 'entrance', pos: [-5.4, 0, SITE.z1 + 0.5], heading: Math.PI },
    { id: 'poi', kind: 'poi', pos: [15, 60, 0] },
    { id: 'crowd-dropoff', kind: 'crowd', pos: [GROUND.x0 - 2, 0, -5], radius: 2.5, amount: 6 },
    { id: 'crowd-deck', kind: 'crowd', pos: [40, DECK, -1], radius: 4, amount: 10 },
    { id: 'viewpoint', kind: 'viewpoint', pos: [42, DECK + 1.7, -10.5], heading: 0 },
    { id: 'launch', kind: 'launch', pos: [15.6, ROOF, ZF + 2], heading: 0 },
    { id: 'light-dropoff', kind: 'light', light: 'arcade', pos: [DROP[0] + 6, 8, DROP[1]], radius: 16, color: 0xffc890 },
  ],
  shelters: [{ ring: podiumRing, top: UNDER }, ...WINGS.map(([a, c]) => ({ ring: ring(a, c, ZF, ZB), top: SOFFIT }))],
  views: {
    main: { pos: W(30, 25, -165), target: W(15, 45, 0), fov: 45 },
    approach: { pos: W(102, 2.6, -38), target: W(60, 30, -8), fov: 65 },
    rear: { pos: W(60, 3, 30), target: W(10, 25, 12), fov: 60 },
    aerial: { pos: W(90, 160, -170), target: W(5, 35, 0), fov: 40 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', note: 'Footprint, wings, sky terrace outlines and columns.' },
    { title: 'Wikipedia: Parkroyal Collection Pickering', url: 'https://en.wikipedia.org/wiki/Parkroyal_Collection_Pickering', license: 'CC BY-SA 4.0' },
    { title: 'CityGreen #7: PARKROYAL on Pickering', url: 'https://tierradesign.com.sg/tierra/wp-content/uploads/2020/01/201312-City-Green-7-Stepping-up-with-Green-Parkroyal-on-Pickering.pdf', note: 'Levels scaled from the elevation.' },
    { title: 'ArchitectureAu: Parkroyal on Pickering', url: 'https://architectureau.com/articles/parkroyal-on-pickering-1/' },
    { title: 'KartaView street imagery', url: 'https://kartaview.org/', license: 'CC BY-SA 4.0', note: 'Visual reference only.' },
    { title: 'Mapillary street imagery', url: 'https://www.mapillary.com/', license: 'CC BY-SA 4.0', note: 'Visual reference only.' },
    { title: 'Wikimedia Commons reference photographs', url: 'https://commons.wikimedia.org/wiki/Category:Parkroyal_on_Pickering', note: 'Visual reference only.' },
    ...scanSources(['concrete', 'render', 'cast-stone', 'granite', 'membrane', 'metal-painted', 'metal-brushed', 'timber', 'fabric']),
  ],
  approximations: [
    'Overall height 89 m is published; floor levels are scaled from an elevation and sit about 3 m above the OSM part heights.',
    'Sky terrace outlines follow OSM; the undulation of the lowest terrace edge is approximated from photographs.',
    'Cabana positions follow recent photographs. Pool, water gardens and the ground floor follow published plans; individual podium contours are approximated from photographs.',
    'Rear service openings are placed from street imagery to within a few metres; upper car park slots and small end windows are approximate.',
    'The adjoining One Upper Pickering office block is left to the procedural buildings.',
  ],
});
