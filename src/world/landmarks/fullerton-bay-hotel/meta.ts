import { scanSources } from '../_kit/bake/scans';
import { defineMeta, toWorld, type Collider, type DeckSurface, type Vec3 } from '../_kit/meta';
import { APRON, CANOPY, CORE, CORE_TOP, CUTS, DECK, DECKR, FILL, FORECOURT, FOUNTAIN, FRAME, ISLE, H, HOTEL, JETTY, LANDING, LANDING_Y, LINK, LINK_N, LINK_REAR, LINK_S, LINK_Y, P, PIER, PODIUM, TAIL, PORCH, PORTAL, PORTAL_Y, PZ, R, ring, TERRACE, WATER, WINGS, type Rect } from './plan';

const box = (r: Rect, y0: number, y1: number, tag: string): Collider => ({ shape: 'box', x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, y0, y1, tag });
const deck = (id: string, r: Rect, y: number, material: DeckSurface['material']): DeckSurface => ({ id, ring: ring(r), y, material, thickness: 1 });
const W = (x: number, y: number, z: number): Vec3 => { const [a, b, c] = toWorld(FRAME, [x, y, z]).map((v) => Math.round(v * 10) / 10); return [a, b, c]; };
const commons = (file: string, license: string) => ({ title: `Wikimedia Commons: ${file.replace(/_/g, ' ')}`, url: `https://commons.wikimedia.org/wiki/File:${file}`, license });

export default defineMeta({
  id: 'fullerton-bay-hotel', name: 'The Fullerton Bay Hotel', district: 'cbd', tier: 'standard', fidelity: true,
  ...FRAME,
  bounds: { center: [-2, 10, 2], radius: 92 }, height: 32,
  replaces: ['w184297025', 'w406900561', 'w986973997', 'w99348745', 'w407926383', 'w986973999'],
  exclusion: [
    { ring: ring(R(-37, 44, -65, -8)) },
    { ring: ring(R(FOUNTAIN[0] - ISLE.x, FOUNTAIN[0] + ISLE.x, FOUNTAIN[1] - ISLE.z, FOUNTAIN[1] + ISLE.z), 0.5), layers: ['vegetation', 'props'] },
    { ring: ring(R(-29, 42, -14, 68)) },
    { ring: ring(CANOPY, 0.5) },
    // Open the ground under the decks so the bay shows beneath them.
    ...CUTS.map((r) => ({ ring: ring(r), layers: ['ground', 'vegetation', 'props'] })),
    { ring: ring(R(-20, 44, -74, -62)), layers: ['vegetation'] },
  ],
  colliders: [
    box(HOTEL, WATER, H.roof, 'hotel'), box(CORE, WATER, CORE_TOP, 'core'),
    ...PODIUM.map((r, i) => box(r, WATER, PORCH.floor, `podium-${i}`)),
    box(LINK, WATER, LINK_Y, 'link'), box(LINK_N, WATER, 5.2, 'link-north'), box(LINK_S, WATER, 5.4, 'link-south'), box(LINK_REAR, WATER, 6.2, 'link-rear'),
    box(PIER, WATER, P.eave, 'pier'), box(TAIL, -1, P.eave, 'pier-tail'),
    box(R(PORTAL.x0, PORTAL.x1, PORTAL.z0, PZ - PORTAL_Y.open), -1, PORTAL_Y.top, 'portal-north'),
    box(R(PORTAL.x0, PORTAL.x1, PZ + PORTAL_Y.open, PORTAL.z1), -1, PORTAL_Y.top, 'portal-south'),
    box(R(PORTAL.x0, PORTAL.x1, PZ - PORTAL_Y.open, PZ + PORTAL_Y.open), PORTAL_Y.canopy, PORTAL_Y.top, 'portal-arch'),
    ...WINGS.map((r, i) => box(r, -1, 8.6, `wing-${i}`)),
    box(CANOPY, PORTAL_Y.canopy, PORTAL_Y.canopy + 0.7, 'canopy'),
    box(R(FOUNTAIN[0] - ISLE.x, FOUNTAIN[0] + ISLE.x, FOUNTAIN[1] - ISLE.z, FOUNTAIN[1] + ISLE.z), -0.5, 1, 'fountain'),
  ],
  surfaces: [
    deck('pier-deck', DECKR, DECK, 'wood'), deck('jetty-link', JETTY, DECK, 'wood'), deck('terrace', TERRACE, DECK, 'wood'),
    deck('apron', APRON, DECK, 'wood'), deck('landing', LANDING, LANDING_Y, 'concrete'), deck('forecourt', FORECOURT, DECK, 'stone'),
    ...FILL.map((r, i) => deck(`fill-${i}`, r, DECK, 'stone')),
  ],
  shelters: [{ ring: ring(CANOPY), top: PORTAL_Y.canopy }, { ring: ring(PIER), top: P.wall }],
  paths: [{
    id: 'clifford-pier-deck', kind: 'walk', points: [[-12, DECK, -58], [38, DECK, -58], [38, DECK, -19.5], [-3, DECK, -19.5]],
    width: 2.5, clearance: 4, bidirectional: true, note: 'Timber deck around Clifford Pier, facing the marina-night causeway.',
  }],
  anchors: [
    { id: 'poi', kind: 'poi', pos: [0, 0, 0], radius: 80, note: 'The Fullerton Bay Hotel and Clifford Pier' },
    { id: 'entrance', kind: 'entrance', pos: [-38, DECK, PZ], heading: Math.PI / 2, radius: 6, note: 'Main entrance through Clifford Pier' },
    { id: 'crowd-entrance', kind: 'crowd', pos: [-39, 0, PZ], heading: -Math.PI / 2, radius: 6, amount: 5 },
    { id: 'crowd-deck', kind: 'crowd', pos: [37, DECK, PZ], heading: -Math.PI / 2, radius: 8, amount: 6 },
    { id: 'view-deck', kind: 'viewpoint', pos: [40, DECK, PZ], heading: -Math.PI / 2 },
  ],
  views: {
    main: { pos: W(130, 10, -62), target: W(5, 10, 0), fov: 45 },
    hotel: { pos: W(75, 2, -25), target: W(10, 13, 40), fov: 45 },
    pier: { pos: W(0, 2, -95), target: W(5, 4, -50), fov: 50 },
  },
  sources: [
    { title: 'OpenStreetMap: The Fullerton Bay Hotel', url: 'https://www.openstreetmap.org/way/184297025', license: 'ODbL' },
    { title: 'OpenStreetMap: Clifford Pier', url: 'https://www.openstreetmap.org/way/99348745', license: 'ODbL' },
    { title: 'Wikipedia: Clifford Pier', url: 'https://en.wikipedia.org/wiki/Clifford_Pier', license: 'CC BY-SA' },
    { title: 'KartaView frame at the Clifford Pier drop-off', url: 'https://kartaview.org/details/8339385/2566', license: 'CC BY-SA 4.0' },
    commons('The_Fullerton_Bay_Hotel,_Singapore_09-11-2023(2).jpg', 'CC BY-SA 4.0'),
    commons('The_Fullerton_Bay_Hotel_12-05-2024(5).jpg', 'CC BY-SA 4.0'),
    commons('Singapore_(SG),_Marina_Bay_--_2019_--_4734.jpg', 'CC BY-SA 4.0'),
    commons('The_Fullerton_Bay_Hotel_entrance_20210409_135716.jpg', 'CC BY-SA 4.0'),
    commons('Singapore_High-rises-at-Marina-Bay-02.jpg', 'CC BY-SA 3.0'),
    commons('The_Clifford_Pier,_The_Fullerton_Bay_Hotel,_Singapore_-_20160514.jpg', 'CC BY-SA 4.0'),
    commons('Fullerton_Bay_Hotel_rooftop_swimming_pool_20170306.jpg', 'CC BY 3.0'),
    commons('One_Marina_Boulevard,_OUE_Bayfront,_Customs_House_and_The_Fullerton_Bay_Hotel,_Singapore_-_20121028.jpg', 'CC BY-SA 2.0'),
    commons('Singapore_-_Clifford_Pier_0001.jpg', 'CC BY-SA 3.0'),
    commons('Clifford_Square_09-11-2023.jpg', 'CC BY-SA 4.0'),
    commons('Singapore_(2026)_-_296.jpg', 'CC BY-SA 4.0'),
    commons('Singapore_Buildings_21_(31811455730).jpg', 'CC BY 2.0'),
    commons('Singapore_Buildings_20_(32068437721).jpg', 'CC BY 2.0'),
    commons('Marina_Bay_-_panoramio_(6).jpg', 'CC BY 3.0'),
    commons('Interior_of_the_lobby_coffee_and_drinks_at_The_Fullerton_Bay_Hotel_Singapore.jpg', 'CC BY-SA 4.0'),
    ...scanSources(['render', 'cast-stone', 'shanghai-plaster', 'membrane', 'granite', 'paving', 'concrete', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    'Plan squared off from the OSM outline; storey, arcade and roof heights are measured from photographs.',
    'The porch follows the 2019-2023 exterior with a raised platform; earlier photographs show open water beneath it.',
    'The drop-off fountain is smaller and closer to the canopy to fit the mapped road loop.',
    'Roof furniture, the rear of the link, interiors and planting are simplified.',
  ],
});
