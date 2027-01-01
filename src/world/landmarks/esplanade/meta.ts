import { type Anchor, type Collider, type Vec2, type Vec3, defineMeta, headingFromBearing, offsetRing } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import {
  LANE_EDGE,
  ANNEXE, ANNEXE_ARM, ANNEXE_H, ANNEXE_LEN, ANNEXE_U, ANNEXE_W, CANOPY_APEX, CANOPY_EDGE, COURT, DRUM, HALL, NE_LANE, OX, OY, OZ, PROMENADE,
  LINK, LINK_H, FIN, FIN_H, EAST, EAST_H, ANNEXE_CORE, ANNEXE_WALK, PAVILION_H, MALL, MALL_H, MASTS, SERVICE, SERVICE_H, STAGE, SWT_D, SWT_L, TERRACE, type P2, arc, ellipse, mix2, podiumRing, swt, swtR,
} from './layout';
import { CONCERT, Shape, THEATRE } from './shape';

const r2 = (v: number) => Math.round(v * 100) / 100;
const L2 = (p: P2): Vec2 => [r2(p[0] - OX), r2(p[1] - OZ)];
const R = (ring: readonly (readonly [number, number])[]): Vec2[] => ring.map((p) => L2([p[0], p[1]]));
const V = (x: number, y: number, z: number): Vec3 => [r2(x - OX), y, r2(z - OZ)];
const face = (deg: number) => Math.round(headingFromBearing(deg) * 1000) / 1000;
const prism = (ring: P2[], y0: number, y1: number, tag: string, roof = true): Collider => ({ shape: 'prism', ring: R(ring), y0, y1, tag, roof });
const cyl = (x: number, z: number, r: number, y0: number, y1: number, tag: string, roof = true): Collider => ({ shape: 'cylinder', x: r2(x - OX), z: r2(z - OZ), r, y0, y1, tag, roof });

const concert = new Shape(CONCERT), theatre = new Shape(THEATRE);

/** Stacked slices approximating a dome for gliders, over a solid base. */
function domeColliders(sh: Shape): Collider[] {
  const out = [prism(sh.rimWorld(28, -1), -3, 16, sh.s.name, false)];
  const rim = sh.rim(24);
  for (const [y0, y1, k] of [[sh.s.y1, 30, 1], [30, 38, 0.9], [38, 42.5, 0.7]]) {
    const core = sh.s.A * 0.5;
    out.push(prism(rim.map((p) => {
      const cu = Math.max(-core, Math.min(core, p[0]));
      const w = sh.world([cu + (p[0] - cu) * k, 0, p[2] * k]);
      return [w[0], w[2]] as P2;
    }), y0, y1, sh.s.name, y1 > 40));
  }
  return out;
}

const podium = podiumRing(0.5);
const U = ANNEXE_U;
const horseshoe = arc(U.x, U.z, U.r1, -5, 190, 10);
const annexe = ANNEXE.R(0, ANNEXE_LEN, 0.4, ANNEXE_W), annexeCore = ANNEXE.R(...ANNEXE_CORE);
const canopy: P2[] = [...CANOPY_EDGE, CANOPY_APEX];
const laneEdge = LANE_EDGE;
const stageDeck = ellipse(STAGE.x, STAGE.z - 3, STAGE.rx + 3, STAGE.rz + 5, 20);
const stageArea: P2[] = [[309, -660], [318, -667], [335, -669.5], [352, -666], [361, -659], [353, -641], [345, -631], [326, -631], [317, -641]];

const ex = (ring: P2[], d = 2) => ({ ring: R(offsetRing(ring, d)) });
const door = swt(2, 11);

const anchors: Anchor[] = [
  { id: 'esplanade', kind: 'poi', pos: V(262, 0, -750), radius: 120, note: 'Esplanade – Theatres on the Bay' },
  { id: 'roof-terrace', kind: 'poi', pos: V(310, TERRACE, -724), radius: 18, heading: face(160), note: 'Roof Terrace garden between the domes' },
  { id: 'roof-terrace-view', kind: 'viewpoint', pos: V(316, TERRACE, -697), heading: face(150), radius: 5, note: 'Overlooks the outdoor theatre and Marina Bay' },
  { id: 'main-entrance', kind: 'entrance', pos: V(221, 0, -768), heading: face(295) },
  { id: 'courtyard-entrance', kind: 'entrance', pos: V(COURT.x, 0, COURT.z + 14), heading: face(180) },
  { id: 'forecourt-crowd', kind: 'crowd', pos: V(212, 0, -760), radius: 10, amount: 25 },
  { id: 'courtyard-crowd', kind: 'crowd', pos: V(COURT.x, 0, COURT.z), radius: 6, amount: 30 },
  { id: 'outdoor-theatre-crowd', kind: 'crowd', pos: V(STAGE.x, 1.2, STAGE.z - 17), radius: 14, amount: 80, heading: face(180) },
  { id: 'outdoor-theatre-audio', kind: 'audio', pos: V(STAGE.x, 5, STAGE.z), radius: 60 },
  { id: 'terrace-crowd', kind: 'crowd', pos: V(308, TERRACE, -722), radius: 10, amount: 15 },
  { id: 'terrace-spawn', kind: 'spawn', pos: V(320, TERRACE, -704), heading: face(330) },
  { id: 'promenade-spawn', kind: 'spawn', pos: V(190, 0, -660), heading: face(90) },
  { id: 'waterfront-theatre-entrance', kind: 'entrance', pos: V(door[0], 0, door[1]), heading: face(266) },
  { id: 'waterfront-theatre-crowd', kind: 'crowd', pos: V(423, 0, -672), radius: 5, amount: 20 },
  { id: 'glide-viewpoint', kind: 'viewpoint', pos: V(480, 110, -540), radius: 40, heading: face(315), note: 'On the skyline-glide high line past the Esplanade' },
  { id: 'glide-landing', kind: 'landing', pos: V(318, TERRACE, -702), radius: 6 },
  { id: 'light-forecourt', kind: 'light', pos: V(222, 5, -765), light: 'interior', color: 0xffc890 },
  { id: 'light-concert-foyer', kind: 'light', pos: V(240, 6, -672), light: 'window', color: 0xffc890 },
  { id: 'light-theatre-foyer', kind: 'light', pos: V(265, 6, -851), light: 'window', color: 0xffc890 },
  { id: 'light-stage', kind: 'light', pos: V(STAGE.x, 10, STAGE.z - 4), light: 'flood', color: 0xffe0c0 },
  { id: 'light-courtyard', kind: 'light', pos: V(COURT.x, 5, COURT.z), light: 'shop', color: 0xffc27e },
  { id: 'light-waterfront-theatre', kind: 'light', pos: V(swt(35, -3)[0], 5, swt(35, -3)[1]), light: 'window', color: 0xffc88a },
];

export default defineMeta({
  id: 'esplanade', name: 'Esplanade – Theatres on the Bay', district: 'civic-district', tier: 'hero', fidelity: true, lodDistances: [350, 1300],
  origin: [OX, OY, OZ], rotationY: 0,
  bounds: { center: [48, 20, -1], radius: 185 }, height: 44.5,
  replaces: ['w256163011', 'w256163012', 'w97582570', 'w164881347', 'w325895782', 'w692103122'],
  exclusion: [
    ex(concert.rimWorld(32), 2.5), ex(theatre.rimWorld(32), 2.5), ex(canopy), ex([[278, -750], [320, -786], [336, -786], ...[...laneEdge].reverse(), [375.2, -688.2], [349, -690], [337, -700], [311, -694], [300, -670], [282, -665.5], [260, -672], [270, -730]]),
    ex(SERVICE), ex(LINK), ex(FIN), ex(annexe), ex(horseshoe), ex(ANNEXE_ARM), ex(stageArea, 1), ex(swtR(-0.5, SWT_L, -3, SWT_D), 1.5),
    { ring: R(swtR(-12.5, 0, 17.5, 21.5)), layers: ['vegetation', 'props'] },
  ],
  colliders: [
    ...domeColliders(concert), ...domeColliders(theatre),
    prism(canopy.map((p) => mix2(p, CANOPY_APEX, 0.07)), -3, 10, 'forecourt'),
    prism([[262, -748], [282, -752], [284, -734], [264, -734]], -3, TERRACE, 'podium'),
    prism(podium, -3, TERRACE, 'podium'),
    cyl(HALL.x, HALL.z, 22, TERRACE, TERRACE + 5, 'recital-hall'),
    cyl(DRUM.x, DRUM.z, DRUM.r, TERRACE, TERRACE + 4.5, 'drum'),
    prism(SERVICE, -3, SERVICE_H, 'service'), prism(LINK, -3, LINK_H, 'service'), prism(FIN, -3, FIN_H, 'service'), prism(EAST, TERRACE, EAST_H, 'podium'), prism(MALL, TERRACE, MALL_H, 'podium'),
    prism([...laneEdge, ...[...NE_LANE].reverse()], 5.6, 10, 'lane-canopy', false),
    prism(annexe, -3, ANNEXE_WALK, 'annexe'), prism(annexeCore, ANNEXE_WALK, ANNEXE_H, 'annexe'), prism(horseshoe, -3, PAVILION_H, 'annexe'), prism(ANNEXE_ARM, -3, PAVILION_H, 'annexe'),
    prism(ellipse(STAGE.x, STAGE.z + 1, STAGE.rx - 3, STAGE.rz - 2.5, 14), -3, 1.2, 'stage'),
    ...MASTS.map((m, i) => cyl(STAGE.x + m.at[0], STAGE.z + m.at[1], i ? 0.6 : 1.3, 0, m.h, 'mast', false)),
    ...[[24, -13.5], [-16, -1], [15, -3], [-13, 5], [13, 3.5]].map(([dx, dz]) => cyl(STAGE.x + dx, STAGE.z + dz, 1, 0, 5, 'arch', false)),
    prism(swtR(9.5, SWT_L, 0.2, SWT_D), -3, 12, 'waterfront-theatre'),
    prism(swtR(1, 9.5, 19.5, SWT_D), -3, 12, 'waterfront-theatre'),
    prism(swtR(0, 9.5, 0.2, 2.8), -3, 12, 'waterfront-theatre'),
    prism(swtR(-2, 9.5, 2.8, 19.5), 11.6, 12.2, 'waterfront-theatre'),
    prism(swtR(27, 61, 4.5, SWT_D - 5), 12, 18, 'fly-tower'),
    prism(swtR(-12.5, 1, 17.5, 21.5), 4.5, 4.9, 'linkway', false),
  ],
  surfaces: [
    { id: 'roof-terrace', ring: R(podium), y: TERRACE, material: 'stone' },
    { id: 'annexe-roof', ring: R(annexeCore), y: ANNEXE_H, material: 'concrete' },
    { id: 'stage-deck', ring: R(stageDeck), y: 0.35, material: 'stone', thickness: 3 },
    { id: 'outdoor-stage', ring: R(ellipse(STAGE.x, STAGE.z + 1, STAGE.rx - 3, STAGE.rz - 2.5, 14)), y: 1.2, material: 'wood' },
  ],
  paths: [
    { id: 'waterfront-promenade', kind: 'drive', points: PROMENADE.map(([x, z]) => V(x, 0, z)), width: 10, clearance: 8, bidirectional: true,
      note: 'West to east from the Jubilee Bridge landing, around the outdoor theatre, past the Waterfront Theatre' },
    { id: 'service-lane', kind: 'shortcut', points: [V(400, 0, -747), V(380, 0, -748), V(374, 0, -760), V(367, 0, -771), V(358, 0, -780.5), V(348, 0, -788), V(343, 0, -798)],
      width: 6, clearance: 5.5, note: 'Covered service lane on the north-east side, beneath the arc canopy' },
    { id: 'roof-terrace-walk', kind: 'walk', points: [V(317, TERRACE, -698), V(318, TERRACE, -714), V(320, TERRACE, -728), V(336, TERRACE, -731), V(355, TERRACE, -720), V(364, TERRACE, -699)], width: 3, clearance: 4, bidirectional: true },
    { id: 'dome-glide', kind: 'glide', points: [V(480, 110, -540), V(400, 90, -610), V(320, 75, -680), V(270, 70, -740), V(190, 58, -790), V(130, 42, -760), V(130, 28, -700), V(165, 20, -650), V(205, 14, -644)], width: 40, clearance: 12,
      note: 'Branches off the skyline-glide high line, crosses between the two domes and curves down to the promenade' },
  ],
  anchors,
  shelters: [{ ring: R(canopy), top: 10 }, { ring: R(stageArea), top: 14 }, { ring: R([...laneEdge, ...[...NE_LANE].reverse()]), top: 6 }],
  views: {
    main: { pos: [160, 20, -450], target: [260, 22, -730], fov: 40 },
    aerial: { pos: [470, 190, -560], target: [310, 10, -735], fov: 40 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Sánchez-Alvarez, The Geometrical Processing of the Free-formed Envelopes for The Esplanade Theatres in Singapore (2002)', url: 'https://www.academia.edu/71540578/The_Geometrical_Processing_of_the_Free_formed_Envelopes_for_The_Esplanade_Theatres_in_Singapore' },
    { title: 'architects61, Singtel Waterfront Theatre' },
    { title: 'Lianhe Zaobao, 19 June 2019 (18 m height)', url: 'https://www.zaobao.com.sg/znews/singapore/story20190619-965570' },
    { title: 'Esplanade – Theatres on the Bay', url: 'https://en.wikipedia.org/wiki/Esplanade_%E2%80%93_Theatres_on_the_Bay', license: 'CC BY-SA' },
    { title: 'Wikimedia Commons, Mapillary and KartaView reference photos', note: 'See refs index landmarks-esplanade' },
    { title: 'Esplanade, Annexe Studio and Courtyard venue pages', url: 'https://www.esplanade.com/visit/venues-and-spaces/venues/annexe-studio' },
    ...scanSources(['render', 'concrete', 'granite', 'cast-stone', 'paving', 'membrane', 'metal-painted', 'metal-brushed', 'timber', 'fabric']),
  ],
  approximations: [
    'Dome surfaces are parametric lofts fitted to the OSM outline and photos; total height 43–44 m is measured from photos.',
    'Sunshade orientation zones are fitted per flank from photos; LOD0 uses a 1.4 m lattice.',
    'Podium massing, the modelled and ray-traced interiors, tensile sails and roof planting are simplified. The Annexe and the pavilion beside it are massed from street and aerial photos.',
    'The artwork on the Waterfront Theatre entrance is omitted.',
  ],
});
