import { defineMeta, ribbonRing, headingFromBearing, type Anchor, type Collider, type DeckSurface, type Exclusion, type LandmarkPath, type Vec2, type Vec3 } from '../_kit/meta';
import { scanSources } from '../_kit/bake/scans';
import { doorAngle } from './beds';
import { LANES } from './route';
import { ORIGIN, SITES, SKYWAY, SKYWAY_IDS, type TreeSite } from './sites';
import { APPROACH, EXIT, GRIND, GRIND_OUTER } from './ride';
import { circle, DECK_R, DECK_Y, flare, SHAPES, SKYWAY_W, SKYWAY_Y, smoothLine, thin, trunkR } from './shape';

const r1 = (v: number) => Math.round(v * 10) / 10;
const P = (x: number, y: number, z: number): Vec3 => [r1(x), r1(y), r1(z)];
/** World [x, z] to a local point. */
const W = (x: number, y: number, z: number): Vec3 => P(x - ORIGIN[0], y, z - ORIGIN[2]);
const face = (dx: number, dz: number) => Math.round(Math.atan2(-dx, -dz) * 100) / 100;
const site = (id: string) => SITES.find((s) => s.id === id)!;

const colliders: Collider[] = [];
const exclusion: Exclusion[] = [];
for (const t of SITES) {
  const s = SHAPES[t.h];
  const big = t.h >= 42;
  // Trunk: foot and waist.
  const knee = r1(s.y0 * 0.25);
  if (big) {
    colliders.push({ shape: 'cylinder', x: t.x, z: t.z, r: r1(trunkR(s, 1)), y0: -3, y1: knee, roof: false, tag: 'trunk' });
    colliders.push({ shape: 'cylinder', x: t.x, z: t.z, r: r1(trunkR(s, knee + 4)), y0: knee, y1: s.y0 + 2, roof: false, tag: 'trunk' });
  } else {
    colliders.push({ shape: 'cylinder', x: t.x, z: t.z, r: r1(trunkR(s, 1.5)), y0: -3, y1: s.y0 + 2, roof: false, tag: 'trunk' });
  }
  // Core head for gliders; the outer branch tips stay soft.
  colliders.push({ shape: 'cylinder', x: t.x, z: t.z, r: r1(flare(s, 0.25)[0]), y0: s.y0 + 2, y1: r1(flare(s, 0.55)[1]), roof: false, tag: 'head' });
  const topR = t.h === 50 ? 12.6 : r1(s.dishR);
  colliders.push({ shape: 'cylinder', x: t.x, z: t.z, r: topR, y0: r1(Math.min(flare(s, 0.55)[1], s.dishY - 3)), y1: t.h === 50 ? DECK_Y - 0.1 : s.dishY, roof: t.h !== 50, tag: 'head' });
  colliders.push({ shape: 'cylinder', x: t.x, z: t.z, r: r1(s.R * 0.8), y0: r1(flare(s, 0.7)[1]), y1: s.h, kind: 'soft', tag: 'canopy' });
  // Hug the foot so the surrounding garden planting survives.
  exclusion.push({ ring: circle(t.x, t.z, s.foot + (big ? 2 : 1.5), 10) });
}

const span = smoothLine(SKYWAY);
const coarse = thin(span, 12);
exclusion.push({ ring: ribbonRing(coarse, SKYWAY_W + 2), layers: ['buildings', 'vegetation', 'props'], y0: SKYWAY_Y - 2, y1: SKYWAY_Y + 8 });

const north = site('grove-north'), south = site('grove-south'), obs = site('observatory');
const surfaces: DeckSurface[] = [
  { id: 'skyway', ring: ribbonRing(thin(span, 6), SKYWAY_W), y: SKYWAY_Y, material: 'metal', thickness: 0.3 },
  { id: 'skyway-north', ring: circle(north.x, north.z, 7.4, 16), y: SKYWAY_Y, material: 'metal', thickness: 0.3 },
  { id: 'skyway-south', ring: circle(south.x, south.z, 7.4, 16), y: SKYWAY_Y, material: 'metal', thickness: 0.3 },
  { id: 'observatory-deck', ring: circle(obs.x, obs.z, DECK_R, 20), y: DECK_Y, material: 'concrete', thickness: 1 },
];

const lift = (pts: readonly Vec2[], y0: number, y1 = y0): Vec3[] => pts.map((p, i) => P(p[0], y0 + ((y1 - y0) * i) / (pts.length - 1), p[1]));
const lane = (id: string, kind: LandmarkPath['kind'], note: string): LandmarkPath => ({
  id, kind, width: LANES[id].width, clearance: kind === 'drive' ? 8 : 6, points: LANES[id].pts.map((p) => P(...p)), note,
});
const railLine = thin(span, 6);
const tidy = (pts: Vec3[]) => pts.map((p) => P(...p));

// Glide: leave the deck heading south-west through the widest gap between the flanking trees.
const GB = 236, ga = (GB * Math.PI) / 180, gx = Math.sin(ga), gz = -Math.cos(ga);
const G = (d: number, y: number, side = 0): Vec3 => P(obs.x + gx * d - gz * side, y, obs.z + gz * d + gx * side);

const paths: LandmarkPath[] = [
  { id: 'skyway-grind', kind: 'rail', width: 1, clearance: 5, points: tidy(GRIND),
    note: 'supertree-loop: grind along the inner (grove-side) handrail of the skyway, entering at the north-east end and leaving at the south end, 22 m deck.' },
  { id: 'skyway-grind-outer', kind: 'rail', width: 1, clearance: 4.5, points: tidy(GRIND_OUTER),
    note: 'supertree-loop: alternate grind on the outer handrail, same direction; passes close to one canopy shortly after the entry.' },
  { id: 'skyway-approach', kind: 'shortcut', width: 7, clearance: 4.5, points: tidy(APPROACH),
    note: "supertree-loop: line of the race-built approach ramp. Climbs at about 22% past the north 42 m tree and merges tangentially onto skyway-grind 20 m along it." },
  { id: 'skyway-exit', kind: 'shortcut', width: 8, clearance: 4.5, points: tidy(EXIT),
    note: 'supertree-loop: line of the race-built exit ramp. Leaves skyway-grind tangentially about 80 m along, drops at about 23% and passes west of the southern trunks.' },
  lane('grove-east-lane', 'drive', 'supertree-loop: optional bypass east of the grove, leaving and rejoining the built road.'),
  lane('grove-core-lane', 'drive', 'supertree-loop: the built main road through the grove, east of the observatory trunk.'),
  lane('grove-west-cut', 'drive', 'supertree-loop: optional scenic detour west of the observatory trunk, leaving and rejoining the built road under the skyway. Longer than the road.'),
  lane('silver-shore-lane', 'drive', 'supertree-loop: the built main road past Silver Garden.'),
  lane('silver-cut', 'shortcut', 'supertree-loop: optional cut inside the bend past Silver Garden, between the road and the west trunk.'),

  { id: 'observatory-launch', kind: 'launch', width: 3, clearance: 8, points: [G(-3, DECK_Y, 4.5), G(1.5, DECK_Y, 4.5), G(5, DECK_Y + 1.2, 4.5), G(9, DECK_Y + 2.6, 4), G(16, DECK_Y + 3, 2), G(28, DECK_Y + 3.5)],
    note: 'Launch from the observatory roof deck beside the central mound, hopping over the branch tips. A race-built kicker should carry the last 20 m.' },
  { id: 'observatory-glide', kind: 'glide', width: 16, clearance: 10,
    points: [G(28, DECK_Y + 3.5), G(60, 46), G(95, 38, 3), W(1122, 30, 170), W(1104, 21, 160), W(1102, 12, 138), W(1105, 5, 118), W(1108, 0.6, 98)],
    note: 'Assisted glide (about 1:3.5, far steeper than free flight). Glide south-west out of the grove then curving north to land on the lakeside straight of supertree-loop.' },
  { id: 'skyway-walk', kind: 'walk', width: SKYWAY_W, clearance: 3, points: lift(railLine, SKYWAY_Y), bidirectional: true },
];

/** Point `d` metres out from a trunk along its entrance axis, and the heading out of the door. */
const door = (t: TreeSite, d: number, y = 0) => P(t.x + Math.cos(doorAngle(t)) * d, y, t.z - Math.sin(doorAngle(t)) * d);
const out = (t: TreeSite) => face(Math.cos(doorAngle(t)), -Math.sin(doorAngle(t)));

const anchors: Anchor[] = [
  { id: 'grove', kind: 'poi', pos: W(1217, 0, 117), radius: 90, note: 'Supertree Grove' },
  { id: 'golden-garden', kind: 'poi', pos: W(1424, 0, 65), radius: 30 },
  { id: 'silver-garden', kind: 'poi', pos: W(1167, 0, -145), radius: 25 },
  { id: 'show-crowd-north', kind: 'crowd', pos: P(49, 0, -18), radius: 5, amount: 30, heading: face(-49, 18) },
  { id: 'show-crowd-west', kind: 'crowd', pos: P(-7, 0, 16), radius: 4, amount: 30, heading: face(7, -16) },
  { id: 'show-crowd-lawn', kind: 'crowd', pos: P(30, 0, 60), radius: 8, amount: 80, heading: face(-25, -60) },
  { id: 'skyway-crowd-1', kind: 'crowd', pos: P(span[Math.floor(span.length * 0.3)][0], SKYWAY_Y, span[Math.floor(span.length * 0.3)][1]), radius: 1, amount: 8 },
  { id: 'skyway-crowd-2', kind: 'crowd', pos: P(span[Math.floor(span.length * 0.7)][0], SKYWAY_Y, span[Math.floor(span.length * 0.7)][1]), radius: 1, amount: 8 },
  { id: 'deck-crowd', kind: 'crowd', pos: G(0, DECK_Y, -5), radius: 2, amount: 10 },
  { id: 'observatory-view', kind: 'viewpoint', pos: P(obs.x - 5, DECK_Y + 1.6, obs.z - 4), heading: headingFromBearing(300) },
  { id: 'show-view', kind: 'viewpoint', pos: W(1279, 1.6, 165), heading: face(-64, -50) },
  { id: 'observatory-door', kind: 'entrance', pos: door(obs, 8.5), heading: out(obs) },
  { id: 'skyway-door', kind: 'entrance', pos: door(north, 7.5), heading: out(north) },
  { id: 'skyway-exit-door', kind: 'entrance', pos: door(south, 7.5), heading: out(south) },
  { id: 'grove-spawn', kind: 'spawn', pos: P(34, 0, -4), heading: face(-1, 0.4) },
  { id: 'observatory-launch', kind: 'launch', pos: G(6, DECK_Y, 4.5), heading: headingFromBearing(GB) },
  { id: 'glide-landing', kind: 'landing', pos: W(1108, 0.6, 98), radius: 10, heading: face(0.15, -1), note: 'Landing of the assisted observatory-glide.' },
  { id: 'show-audio', kind: 'audio', pos: W(1217, 10, 117), radius: 120 },
  // Fixed warm light at the entrances only; coloured spill would clash with the changing show.
  { id: 'observatory-door-light', kind: 'light', light: 'shop', pos: door(obs, 8.5, 2.9), radius: 10, amount: 8 },
  { id: 'skyway-door-light', kind: 'light', light: 'shop', pos: door(north, 7.5, 3.2), radius: 10, amount: 8 },
];

export default defineMeta({
  id: 'supertrees',
  name: 'Supertree Grove',
  district: 'gardens-by-the-bay',
  tier: 'hero',
  fidelity: true,
  origin: [ORIGIN[0], ORIGIN[1], ORIGIN[2]],
  rotationY: 0,
  bounds: { center: [75, 24, -105], radius: 250 },
  height: 56,
  replaces: [...SITES.flatMap((t) => t.ids), ...SKYWAY_IDS],
  exclusion,
  colliders,
  surfaces,
  paths,
  anchors,
  views: {
    main: { pos: [1075, 45, 60], target: [1217, 28, 117], fov: 45 },
    track: { pos: [1340, 7, -15], target: [1217, 26, 117], fov: 50 },
    skyway: { pos: [1232, 32, 78], target: [1185, 26, 100], fov: 60 },
  },
  sources: [
    ...scanSources(['metal-painted', 'fabric', 'membrane', 'concrete', 'granite', 'timber', 'metal-brushed']),
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', note: 'Tree positions, skyway alignment (w687915906) and skyway doors (n2661565257, n5503237344).' },
    { title: 'Greenroofs.com / Grant Associates: Gardens by the Bay Supertrees', url: 'https://www.greenroofs.com/projects/gardens-by-the-bay-supertrees/', note: 'Height classes, counts and footprint areas.' },
    { title: 'Atelier One: Gardens by the Bay', url: 'https://www.atelierone.com/gardens-by-the-bay', note: 'Structure and skyway.' },
    { title: 'Gardens by the Bay: Supertree Grove', url: 'https://www.gardensbythebay.com.sg/en/things-to-do/attractions/supertree-grove.html' },
    { title: 'Ingenia: Singapore\'s Supertrees', url: 'https://www.ingenia.org.uk/articles/singapores-supertrees/', note: 'Canopy panels and structure.' },
    { title: 'In-project vegetation leaf atlases', note: 'The trunk foliage atlas combines cells of the vegetation system\'s leaf atlases with drawn bromeliads. Signage is drawn for this model.' },
    { title: 'Supertree Grove, Singapore (54147550238) by Mustang Joe', url: 'https://commons.wikimedia.org/wiki/File:Supertree_Grove,_Singapore_(54147550238).jpg', license: 'CC0', note: 'Reference for the generated image of floodlit trunk planting shown at night.' },
  ],
  approximations: [
    'Per-tree height classes were assigned from aerial and elevation photos, since most OSM grove heights are placeholders.',
    'Canopy, trunk and dish radii are measured from photos.',
    'Branch lattice follows the real rhythm but not the exact per-member layout.',
    'Skyway is widened to 2.4 m for play and its collar rings are offset clear of the planting.',
    'One generalised light-show programme stands in for the monthly themed shows.',
    'Planted cladding is drawn fuller than the structural trunk; trunk colliders keep the structural radius.',
    'The plaza outline and planted islands are simplified from an aerial photo.',
    'The observatory entrance faces east-south-east, inferred from visitor photos; its canopy is shallower than the real one to clear the road.',
  ],
});
