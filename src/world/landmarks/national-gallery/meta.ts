import { defineMeta, offsetRing, type Collider, type Vec2 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import { APRON, ATRIUM, BEDS, CAN, CH, CH_L, CH_R, COLEMAN_DOOR, FLOOR, FRONT, INTERIOR, ORIGIN, R, REAR, ROT, SC, SC_L, SC_R, STAIR, W } from './plan';

const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, tag: string, more: { gate?: string; roof?: boolean } = {}): Collider =>
  ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1, tag, ...more });
const prism = (ring: Vec2[], y0: number, y1: number, tag: string): Collider => ({ shape: 'prism', ring, y0, y1, tag });

const outline: Vec2[] = [[SC_L, FRONT], [SC.x - 13, FRONT], [SC.x - 13, SC.porchZ - 1.5], [SC.x + 13, SC.porchZ - 1.5], [SC.x + 13, FRONT],
  [CH_R, FRONT], [CH_R, REAR + 0.8], [SC.s1[0], REAR + 0.8], SC.s0];
const { x: ax, backZ, doorW, doorH } = ATRIUM;
const z0 = STAIR.z0, sw = STAIR.hw;
const OUT_FRONT = Math.PI, OUT_RIGHT = -Math.PI / 2;

export default defineMeta({
  id: 'national-gallery', name: 'National Gallery Singapore', district: 'civic-district', tier: 'major', fidelity: true,
  origin: ORIGIN, rotationY: ROT,
  bounds: { center: [0, 28, 2], radius: 118 }, height: 62.9,
  replaces: ['w170960936', 'w46595597', 'w334127038', 'w334127039', 'w334127040', 'w334127041', 'w334127042',
    'w334127044', 'w334127045', 'w334127046', 'w334127047', 'w334127048', 'w699182605'],
  exclusion: [
    { ring: offsetRing(outline, 1.8) },
    // The mapped covered walkway across the forecourt does not exist on site.
    { ring: offsetRing(APRON, 1.5), layers: ['buildings', 'vegetation', 'props'] },
    { ring: R(CH_R, CH_R + 5.6, REAR - 1, FRONT), layers: ['vegetation', 'props'] },
  ],
  colliders: [
    box(SC_L, SC_R, SC.back, FRONT, -3, SC.cornice + 1, 'supreme-court'),
    box(SC.x - 12.6, SC.x + 12.6, FRONT, SC.porticoZ, 8.2, SC.cornice + 1, 'portico'),
    box(SC.x - 12.6, SC.x + 12.6, FRONT, SC.porchZ, -3, 8.2, 'porch', { gate: 'main' }),
    prism([SC.s0, [SC.nInset, SC.back], [SC.nInset, SC.nRear], [SC_R, SC.nRear], [SC_R, REAR], SC.s1], -3, SC.wingTop, 'supreme-court-rear'),
    box(SC.x - 10.5, SC.x + 10.5, REAR - 1.5, REAR, -3, 24, 'supreme-court-rear-porch'),
    { shape: 'cylinder', x: SC.x, z: SC.domeZ, r: 9.2, y0: SC.cornice, y1: 45, tag: 'drum' },
    { shape: 'cylinder', x: SC.x, z: SC.domeZ, r: 6.6, y0: 45, y1: 52, roof: false, tag: 'dome' },
    { shape: 'cylinder', x: SC.x, z: SC.domeZ, r: 3.6, y0: 52, y1: 55, roof: false, tag: 'dome' },
    { shape: 'cylinder', x: SC.x, z: SC.domeZ, r: 1.5, y0: 55, y1: 62, roof: false, tag: 'lantern' },
    box(CH_L, CH_R, REAR, CH.colZ + 0.7, -3, CH.deck, 'city-hall'),
    box(CH_L, CH.x - CH.inner, CH.colZ, FRONT, -3, CH.attic, 'pavilion'),
    box(CH.x + CH.inner, CH_R, CH.colZ, FRONT, -3, CH.attic, 'pavilion'),
    box(CH.x + sw, CH.x + STAIR.cheek, z0, z0 + STAIR.cheekOut, -1, CH.base + 0.8, 'stair-cheek'),
    box(CH.x - STAIR.cheek, CH.x - sw, z0, z0 + STAIR.cheekOut, -1, CH.base + 0.8, 'stair-cheek'),
    ...BEDS.slice(2, 4).map(([x0, x1, a, c, h]) => box(x0, x1, a, c + 0.7, -1, FLOOR + h + 0.2, 'planter')),
    // Atrium screens with door plugs.
    ...[CAN.doorZ, backZ].flatMap((z) => [
      box(SC_R, ax - doorW, z - 0.3, z + 0.3, -3, CAN.loY, 'atrium-glass'),
      box(ax + doorW, CH_L, z - 0.3, z + 0.3, -3, CAN.loY, 'atrium-glass'),
      box(ax - doorW, ax + doorW, z - 0.3, z + 0.3, doorH, CAN.loY, 'atrium-glass'),
      box(ax - doorW, ax + doorW, z - 0.3, z + 0.3, -3, doorH, 'atrium-door', { gate: 'main' }),
    ]),
    box(CAN.hiX0, CAN.hiX1, CAN.hiZ0, CAN.hiZ1, CAN.hiY - CAN.hiDrop - 0.5, CAN.hiY - 0.4, 'canopy'),
    box(CAN.veilX0, CAN.loX1, CAN.frontZ0, CAN.frontZ1, CAN.loY - 0.55, CAN.loY, 'canopy'),
    box(CAN.hiX0 - 1.5, CAN.loX1, CAN.rearZ0, CAN.hiZ0, CAN.loY - 1, CAN.loY - 0.2, 'canopy'),
    box(CAN.veilX0, CAN.wellX0, CAN.hiZ0, CAN.frontZ0, CAN.loY - 0.55, CAN.loY, 'canopy'),
    box(CAN.wellX1, CAN.loX1, CAN.hiZ0, CAN.frontZ0, CAN.loY - 0.55, CAN.loY, 'canopy'),
    box(CAN.veilX0, CAN.veilX1, CAN.veilZ, CAN.veilZ + 2.5, 10, CAN.veilTop, 'veil', { roof: false }),
    box(CAN.veilX0, CAN.veilX1, CAN.veilZ + 2.5, CAN.veilOut, CAN.veilBot, 8, 'veil', { roof: false }),
  ],
  surfaces: [
    { id: 'atrium-floor', ring: R(SC_R, CH_L, REAR, FRONT), y: FLOOR, material: 'wood', thickness: 0.1 },
    { id: 'forecourt', ring: APRON, y: FLOOR, material: 'stone', thickness: 0.2 },
    { id: 'steps-lower', ring: R(CH.x - STAIR.low, CH.x + STAIR.low, z0 + STAIR.cheekOut, z0 + STAIR.out), y: 0, slope: { from: [CH.x, z0 + STAIR.out], to: [CH.x, z0 + STAIR.cheekOut], y1: STAIR.mid }, material: 'stone' },
    { id: 'steps-upper', ring: R(CH.x - sw, CH.x + sw, z0 + 1, z0 + STAIR.cheekOut), y: STAIR.mid, slope: { from: [CH.x, z0 + STAIR.cheekOut], to: [CH.x, z0 + 1], y1: CH.base }, material: 'stone' },
    { id: 'steps-landing', ring: R(CH.x - sw, CH.x + sw, z0, z0 + 1), y: CH.base, material: 'stone' },
    { id: 'roof-garden', ring: R(CAN.wellX0, CAN.wellX1, CAN.hiZ0, CAN.frontZ0), y: CH.deck + 0.03, material: 'wood' },
  ],
  interiors: [{
    id: 'main', ring: INTERIOR, floorY: FLOOR, topY: 25.5,
    entrances: ['padang-entrance', 'court-entrance', 'lane-entrance'],
    note: 'One outline joining the Padang Atrium (ground floor at floorY, 16-21 m wide between the wings) by a corridor to the two rotundas of the Supreme Court wing. ' +
      `The rotunda floors in the real building are about 9.3 m above floorY: the library hall under the great dome (radius about 7 m, centre ${W(SC.x, SC.rotY, SC.domeZ).join(', ')}) and the smaller rotunda under the white cupola (radius ${SC.rotR} m, centre ${W(SC.x, SC.rotY, SC.rotZ).join(', ')}), both in world coordinates. ` +
      'Atrium doorways are 5.2 m wide and 3.2 m high; plugs share gate "main". Stair and desks seen through the glass are in group contents:main; tree columns and two link bridges stay in the shell.',
  }],
  paths: [
    { id: 'roof-glide', kind: 'glide', width: 14, clearance: 20, points: [[120, 50, -4], [40, 52, -4], [-20, 55, -16], [-63.7, 56, -18], [-140, 54, -18]],
      note: 'Glide line over the roof garden and behind the dome, from the Coleman Street end toward Parliament Place; more than 20 m above the canopy and 20 m behind the drum.' },
    { id: 'atrium-walk', kind: 'walk', width: 4, clearance: 3, bidirectional: true, points: [[ax, FLOOR, 38], [ax, FLOOR, CAN.doorZ], [ax, FLOOR, -12], [ax - 3, FLOOR, -24], [ax, FLOOR, backZ]],
      note: 'Walking route from St Andrew\'s Road into the Padang Atrium.' },
  ],
  shelters: [
    { ring: R(SC_R, CH_L, REAR, CAN.veilOut), top: CAN.veilBot },
    { ring: R(CH_L, CAN.loX1, CAN.frontZ0, CH.colZ), top: CAN.loY - 0.6 },
    { ring: R(CH.x - CH.inner, CH.x + CH.inner, CH.wallZ, CH.colZ), top: CH.colTop },
  ],
  anchors: [
    { id: 'padang-entrance', kind: 'entrance', pos: [ax, FLOOR, CAN.doorZ + 0.5], heading: OUT_FRONT, radius: 3, note: 'Main entrance under the veil, facing St Andrew\'s Road.' },
    { id: 'court-entrance', kind: 'entrance', pos: [SC.x, FLOOR, FRONT + 0.5], heading: OUT_FRONT, radius: 3, note: 'Door behind the Supreme Court porch.' },
    { id: 'lane-entrance', kind: 'entrance', pos: [ax, FLOOR, backZ - 0.5], heading: 0, radius: 3, note: 'Rear door of the atrium on Supreme Court Lane.' },
    { id: 'coleman-entrance', kind: 'entrance', pos: [CH_R + 0.5, 0, COLEMAN_DOOR], heading: OUT_RIGHT, radius: 4, note: 'Coleman Street drop-off (exterior only).' },
    { id: 'steps-entrance', kind: 'entrance', pos: [CH.x, CH.base, z0], heading: OUT_FRONT, radius: 4, note: 'Top of the City Hall steps (exterior only).' },
    { id: 'city-hall-steps', kind: 'crowd', pos: [CH.x, 0, 38.5], heading: OUT_FRONT, radius: 10, amount: 30 },
    { id: 'forecourt', kind: 'crowd', pos: [ax, 0, 35], heading: 0, radius: 8, amount: 25 },
    { id: 'roof-terrace', kind: 'crowd', pos: [CH.x + 8, CH.deck, 23.2], heading: OUT_FRONT, radius: 20, amount: 20 },
    { id: 'dome', kind: 'poi', pos: [SC.x, 50, SC.domeZ], radius: 30 },
    { id: 'roof-view', kind: 'viewpoint', pos: [CH.x, CH.deck + 1.6, 25.5], heading: OUT_FRONT },
    // Facade lighting lives in the bake; these only spill onto the forecourt.
    { id: 'light-portico', kind: 'light', light: 'window', pos: [SC.x, 4, SC.porchZ + 1.5], color: 0xffd8b0 },
    { id: 'light-veil', kind: 'light', light: 'arcade', pos: [ax, 3.5, 28], color: 0xffc684 },
    { id: 'light-steps', kind: 'light', light: 'window', pos: [CH.x, 5, z0 + STAIR.out], color: 0xffc27e },
  ],
  views: {
    main: { pos: [27.6, 12.0, -787.8], target: [-170.5, 27.2, -810.4], fov: 40 },
    near: { pos: W(-125, 3, 75), target: W(-60, 22, 25), fov: 50 },
    aerial: { pos: W(-230, 170, 170), target: W(0, 15, 0), fov: 40 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/170960936', license: 'ODbL' },
    { title: 'studioMilou architecture: National Gallery Singapore monograph', url: 'https://www.studiomilou.fr', note: 'Measured proportions, column heights and veil materials; no drawings reproduced.' },
    { title: 'Singapore Infopedia: Former City Hall', url: 'https://www.nlb.gov.sg/main/article-detail?cmsuuid=a310ec1d-fd39-4fd2-bdc9-e530178f00a6' },
    { title: 'National Gallery Singapore: Our Architecture and History', url: 'https://www.nationalgallery.sg/sg/en/architecture-and-history.html' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:National_Gallery_Singapore', license: 'various CC' },
    ...scanSources(['shanghai-plaster', 'cast-stone', 'render', 'clay-tile', 'granite', 'paving', 'membrane', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    'Dome top at about 55 m and lantern tip at 63 m, scaled from published drawings; the 42 m OSM and geo figure is too low.',
    'Plan regularised from OSM and architects\' drawings; building depth follows OSM within 1-2 m.',
    'Rear and side elevations of the Supreme Court wing, the roof-canopy zoning and the atrium fit-out are simplified.',
    'Tympanum and frieze sculpture is reduced to abstract masses; freestanding artworks are omitted and banners carry only the gallery name.',
  ],
});
