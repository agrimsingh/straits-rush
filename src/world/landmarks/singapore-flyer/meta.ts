import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, ringRect, toWorld, type Collider, type Vec3 } from '../_kit/meta';
import { apronRing, BOARD_Y, COLUMN_R, COLUMN_Z, DECK_HALF, DECK_IN, DECK_OUT, deckSpan, FORECOURT, FORECOURT_BED, LEVELS, radial, sectors, SIGN_BED } from './layout';
import { COURTYARD, REPLACES, TIERS } from './plan';
import { CAPSULE_FLOOR, CAPSULE_R, FRAME, HUB_Y, RIDE_YAW } from './wheel';

export { boardingCapsule, capsuleTransform, CAPSULE_COUNT, PERIOD_S, type CapsuleTransform } from './wheel';

const W = (x: number, y: number, z: number): Vec3 => toWorld(FRAME, [x, y, z]);
const r1 = (v: number) => Math.round(v * 10) / 10;

const tiers: Collider[] = [8, 5, 5].flatMap((n, i) =>
  sectors(offsetRing(TIERS[i], -1.5), COURTYARD, n).map((ring): Collider => ({ shape: 'prism', ring, y0: -3, y1: LEVELS[i], tag: 'terminal' })));

// Slices inscribed in the rim. Every corner stays inside the spoke disc, so the cabins travel outside them.
const DISC_R = 68;
const SLICES = [0, 14, 26, 36, 44, 51, 57, 62, 66];
const disc: Collider[] = SLICES.slice(1).flatMap((hi, k) => [-1, 1].map((s): Collider => {
  const lo = SLICES[k], half = Math.floor(Math.sqrt(DISC_R * DISC_R - hi * hi) * 10) / 10;
  return { shape: 'box', x: 0, z: 0, w: half * 2, d: 6, y0: HUB_Y + (s > 0 ? lo : -hi), y1: HUB_Y + (s > 0 ? hi : -lo), roof: false, tag: 'wheel', gate: 'wheel' };
}));

export default defineMeta({
  id: 'singapore-flyer',
  name: 'Singapore Flyer',
  district: 'marina-bay',
  tier: 'major',
  fidelity: true,
  origin: FRAME.origin,
  rotationY: FRAME.rotationY,
  bounds: { center: [0, 80, 8], radius: 110 },
  height: 165,
  replaces: REPLACES,
  exclusion: [
    { ring: offsetRing(apronRing(radial(TIERS[0], 48, 1)), 0.5).map(([x, z]) => [r1(x), r1(z)] as const) },
    { ring: FORECOURT },
    { ring: ringRect(0, 0, 152, 10), layers: ['buildings'], y0: 14, y1: 166 },
  ],
  colliders: [
    ...tiers,
    ...[-1, 1].map((s): Collider => ({ shape: 'cylinder', x: 0, z: s * COLUMN_Z, r: COLUMN_R + 0.2, y0: -3, y1: HUB_Y + 2, roof: false, tag: 'column' })),
    { shape: 'box', x: 0, z: 0, w: 4, d: COLUMN_Z * 2 + 4, y0: HUB_Y - 2.5, y1: HUB_Y + 2.5, roof: false, tag: 'spindle' },
    ...disc,
    ...[-1, 1].map((s): Collider => ({ shape: 'box', x: (deckSpan(s)[0] + deckSpan(s)[1]) / 2, z: s * (DECK_IN + DECK_OUT) / 2, w: deckSpan(s)[1] - deckSpan(s)[0], d: DECK_OUT - DECK_IN, y0: 12.5, y1: BOARD_Y, tag: 'boarding-deck' })),
    { shape: 'box', x: SIGN_BED.x, z: SIGN_BED.z, w: SIGN_BED.len + 2, d: 2.4, rotY: SIGN_BED.yaw, y0: -3, y1: 1.5, roof: false, tag: 'planter' },
    { shape: 'cylinder', x: FORECOURT_BED[0], z: FORECOURT_BED[1], r: FORECOURT_BED[2], y0: -3, y1: 1.5, roof: false, tag: 'planter' },
  ],
  surfaces: [{ id: 'courtyard', ring: radial(COURTYARD, 24).map(([x, z]) => [r1(x), r1(z)] as const), y: 0.1, material: 'concrete', thickness: 1 }, { id: 'forecourt', ring: FORECOURT, y: 0.12, material: 'stone', thickness: 1 }],
  paths: [
    {
      id: 'wheel-flyby', kind: 'glide', width: 24, clearance: 12,
      points: [[-40, 150, 260], [-75, 130, 150], [-96, 110, 50], [-98, 95, -40], [-90, 80, -150], [-70, 65, -260]],
      note: 'Descent across the wheel plane just outside the south-west edge of the rim. The spokes fill the disc, so the line passes beside it.',
    },
    {
      id: 'promenade-loop', kind: 'drive', width: 10, clearance: 8, bidirectional: true,
      points: [[-70, 0, -28], [-88, 0, -4], [-76, 0, 24], [-52, 0, 46], [-24, 0, 66], [8, 0, 80], [40, 0, 80], [66, 0, 70], [84, 0, 40], [90, 0, 12]],
      note: 'Free-roam sweep past the entrance and along the waterfront side, clear of the terminal and stay anchors.',
    },
  ],
  anchors: [
    { id: 'capsule-ride', kind: 'ride', pos: [0, HUB_Y - CAPSULE_R + CAPSULE_FLOOR, 0], heading: RIDE_YAW, radius: 3,
      note: "Boarding point on the cabin floor. Follow mover('singapore-flyer', 'capsule', t, i) and hide 'capsule:<i>'; the turning rings stay on the rim. Colliders stop inside the rim, clear of the cabin path; setInteriorOpen('singapore-flyer', 'wheel', true) disables them for chase cameras. capsuleTransform() and boardingCapsule() in wheel.ts need no loaded landmark." },
    { id: 'main-entrance', kind: 'entrance', pos: [-64, 0, 3.7], heading: Math.PI / 2, radius: 6 },
    { id: 'crowd-entrance', kind: 'crowd', pos: [-71, 0, 4], heading: -Math.PI / 2, radius: 7, amount: 40 },
    { id: 'crowd-waterfront', kind: 'crowd', pos: [-20, 0, 55], heading: 0, radius: 9, amount: 30 },
    { id: 'crowd-south', kind: 'crowd', pos: [30, 0, 71], heading: 0, radius: 8, amount: 25 },
    { id: 'crowd-boarding', kind: 'crowd', pos: [-6, BOARD_Y, 7], heading: 0, radius: 4, amount: 28 },
    { id: 'crowd-terrace', kind: 'crowd', pos: [20, LEVELS[0], 60.5], heading: Math.PI, radius: 2, amount: 10 },
    { id: 'apex-view', kind: 'viewpoint', pos: [0, HUB_Y + CAPSULE_R + 0.4, 0], heading: Math.PI / 2, radius: 2 },
    { id: 'hub', kind: 'poi', pos: [0, HUB_Y, 0], radius: 75 },
    { id: 'light-entrance', kind: 'light', light: 'shop', pos: [-66, 4, 0], radius: 18, amount: 14, color: 0xffd2a0 },
    { id: 'light-sign', kind: 'light', light: 'window', pos: [-60, 2, 25], radius: 10, amount: 6, color: 0xd0e0ff },
    { id: 'light-boarding', kind: 'light', light: 'flood', pos: [0, BOARD_Y + 6, 0], radius: DECK_HALF * 1.5, amount: 40, color: 0x6070ff },
  ],
  views: {
    main: { pos: [1130, 60, -430], target: W(0, 82, 0), fov: 42 },
    bayfront: { pos: [761, 8, -29], target: W(0, 80, 0), fov: 40 },
    aerial: { pos: W(190, 150, 150), target: W(0, 60, 5), fov: 50 },
    entrance: { pos: W(-92, 1.6, 22), target: W(-40, 14, 2), fov: 65 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'The Arup Journal 2/2008', url: 'https://www.arup.com/globalassets/downloads/arup-journal/the-arup-journal-2008-issue-2.pdf' },
    { title: 'Wikipedia: Singapore Flyer', url: 'https://en.wikipedia.org/wiki/Singapore_Flyer' },
    { title: 'Singapore Flyer fun facts', url: 'https://www.singaporeflyer.com/en/fun-facts' },
    { title: 'Cranes Today: Singapore Flyer', url: 'https://www.cranestodaymagazine.com/analysis/singapore-flyer/' },
    { title: 'Generated night frontage textures', license: 'Generated', note: 'Murals, cafe, shop, lounge and restaurant interiors and wall cladding made with an image generator from text prompts only.' },
    ...scanSources(['render', 'cast-stone', 'concrete', 'granite', 'paving', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    'Stay anchor positions, column spacing and rim width estimated from photographs.',
    'Terminal tier heights and boarding deck layout approximated.',
    'Facade bays, rooms behind the glazing, roof furniture and planting are representative rather than surveyed. At night the hoardings and rooms show generated artwork and interiors without lettering.',
    'Fixed blue night scheme; cabin interiors are simplified, and shaded stand-ins beyond LOD0.',
  ],
});
