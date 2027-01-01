import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, ribbonRing, stripDeck, type Anchor, type Collider, type Vec2, type Vec3 } from '../_kit/meta';
import { GEO_FEET_N, GEO_FEET_S, GEO_ON } from './conservatories-geo-site';
import { APRON_S, BRANCH_LIVE, CANOPY_COLS, CANOPY_RING, CF, CF_DOOR, FD, FD_DOOR, INSIDE, LANE_CLEAR, LANE_HALF, MOUNTAIN, ORIGIN, PASSAGE, RETAIL_A, RETAIL_B, TRACK, TRACK_KEEP, TUBE_H, TUBE_HALF, TUBE_S, W, deckY, floorY, mix, mouthS, side, splitRing, type Dome } from './shape';

const r1 = (v: number) => Math.round(v * 10) / 10;
const rr = (r: readonly Vec2[]): Vec2[] => r.map(([x, z]) => [r1(x), r1(z)]);
const every = (r: readonly Vec2[], k: number) => r.filter((_, i) => i % k === 0);
const p3 = (p: Vec2, y = 0): Vec3 => [r1(p[0]), y, r1(p[1])];
const r2 = (v: number) => Math.round(v * 100) / 100;
const onLane = (s0: number, s1: number, step: number, y: (s: number) => number): Vec3[] => { const n = Math.ceil((s1 - s0) / step); return Array.from({ length: n + 1 }, (_, i) => { const s = mix(s0, s1, i / n), p = PASSAGE.at(s); return [r2(p[0]), r2(y(s)), r2(p[1])]; }); };
const face = (dx: number, dz: number) => Math.round(Math.atan2(-dx, -dz) * 1000) / 1000;

/** Outline of the strip of a shell between two bay stations and chord fractions. */
function patch(D: Dome, b0: number, b1: number, t0: number, t1: number): Vec2[] {
  const A: Vec2[] = [], B: Vec2[] = [];
  for (let i = 0; i <= 8; i++) {
    const c = D.makeChord(mix(b0, b1, i / 8));
    const p = D.on(c, t0 * c.L, 0), q = D.on(c, t1 * c.L, 0);
    A.push([p[0], p[2]]); B.push([q[0], q[2]]);
  }
  return rr([...A, ...B.reverse()]);
}

const colliders: Collider[] = [];
// Flower Dome: stepped solid, opened as a gate when the walk-in interior is active.
const fdRing = rr(every(FD.ring, 4));
colliders.push({ shape: 'prism', ring: fdRing, y0: -3, y1: 7, tag: 'building', gate: 'flower-dome' });
colliders.push({ shape: 'prism', ring: patch(FD, -0.5, FD.bays + 0.3, 0.18, 0.94), y0: 7, y1: 15, tag: 'building' });
colliders.push({ shape: 'prism', ring: patch(FD, 1.5, 12, 0.33, 0.9), y0: 15, y1: 24, tag: 'building' });
colliders.push({ shape: 'prism', ring: patch(FD, 3, 10, 0.48, 0.84), y0: 24, y1: 32, tag: 'building' });
// Perimeter walls that remain while the Flower Dome interior is open, leaving the doorway free.
{
  const ring = every(FD.ring, 4), door = ring.map((p) => Math.hypot(p[0] - FD_DOOR[0], p[1] - FD_DOOR[1]));
  const k = door.indexOf(Math.min(...door)), n = ring.length;
  const open = Array.from({ length: n - 1 }, (_, i) => ring[(k + 1 + i) % n]);
  for (let i = 0; i < open.length - 1; i += 6) colliders.push({ shape: 'prism', ring: rr(ribbonRing(open.slice(i, i + 7), 1.2)), y0: -3, y1: 6, tag: 'wall' });
}
// Cloud Forest: solid on both sides of the passage, deck roof above it.
for (const part of splitRing(CF.ring, TUBE_HALF)) colliders.push({ shape: 'prism', ring: rr(part), y0: -3, y1: 14, tag: 'building' });
colliders.push({ shape: 'prism', ring: patch(CF, 1, 9.5, 0.35, 0.92), y0: 14, y1: 28, tag: 'building', roof: false });
colliders.push({ shape: 'prism', ring: patch(CF, 3, 8, 0.5, 0.86), y0: 28, y1: 42, tag: 'building' });
colliders.push({ shape: 'cylinder', x: MOUNTAIN.c[0], z: MOUNTAIN.c[1], r: 12, y0: 14, y1: 36, tag: 'wall' });
const tubePts = PASSAGE.slice(TUBE_S[0], TUBE_S[1], 6);
colliders.push({ shape: 'prism', ring: rr(ribbonRing(tubePts, TUBE_HALF * 2)), y0: 8, y1: 14, tag: 'ceiling', roof: false });
// Portal cheeks outside the shell.
for (const k of [0, 1]) for (const sg of [-1, 1]) {
  const m = mouthS(k, sg * TUBE_HALF), inner = INSIDE[k] + (k ? -12 : 16);
  const edge = [0, 0.25, 0.5, 0.75, 1].map((f) => side(mix(m, inner, f), sg * (TUBE_HALF + 0.8)));
  colliders.push({ shape: 'prism', ring: rr(ribbonRing(edge, 1.6)), y0: -3, y1: 6, tag: 'wall' });
}
// Grounded arch feet.
for (const D of [FD, CF]) {
  const south: Vec2[] = [];
  if (GEO_ON && D === CF) {
    for (const [x, z] of GEO_FEET_N) colliders.push({ shape: 'cylinder', x, z, r: 1.4, y0: -3, y1: 5, tag: 'pillar', roof: false });
    colliders.push({ shape: 'prism', ring: rr(ribbonRing(GEO_FEET_S, 2.4)), y0: -3, y1: 4, tag: 'wall', roof: false });
    continue;
  }
  for (const a of D.arches) {
    const runs = D.clearRuns(a), first = runs[0]?.[0], lastRun = runs[runs.length - 1], last = lastRun?.[lastRun.length - 1];
    if (last === a.pts[a.pts.length - 1]) {
      const p = D.on(a.c, last.s - 1, 0);
      if (TRACK.locate(p[0], p[2]).d > TRACK_KEEP && PASSAGE.locate(p[0], p[2]).d > 7) colliders.push({ shape: 'cylinder', x: r1(p[0]), z: r1(p[2]), r: 1.4, y0: -3, y1: 5, tag: 'pillar', roof: false });
    }
    if (first === a.pts[0]) { const p = D.on(a.c, first.s, 0); south.push([p[0], p[2]]); }
  }
  if (south.length > 1) colliders.push({ shape: 'prism', ring: rr(ribbonRing(south, 2.4)), y0: -3, y1: 4, tag: 'wall', roof: false });
}
colliders.push({ shape: 'prism', ring: RETAIL_A, y0: -3, y1: 7, tag: 'building' }, { shape: 'prism', ring: RETAIL_B, y0: -3, y1: 7, tag: 'building' });
for (const [x, z] of CANOPY_COLS) colliders.push({ shape: 'cylinder', x, z, r: 0.5, y0: -3, y1: 9, tag: 'pillar', roof: false });

const inP = PASSAGE.at(TUBE_S[0]), inD = PASSAGE.dir(TUBE_S[0]), outP = PASSAGE.at(TUBE_S[1]), outD = PASSAGE.dir(TUBE_S[1]);
const mid = PASSAGE.at((TUBE_S[0] + TUBE_S[1]) / 2);
const anchors: Anchor[] = [
  { id: 'flower-dome-entrance', kind: 'entrance', pos: p3(FD_DOOR), heading: face(0.45, 0.89), radius: 5, note: 'Main entrance from The Canopy.' },
  { id: 'cloud-forest-entrance', kind: 'entrance', pos: p3(CF_DOOR), heading: face(-1, 0), radius: 4, note: 'Visitor entrance facing the waterfall.' },
  { id: 'tunnel-north', kind: 'entrance', pos: p3(inP), heading: face(-inD[0], -inD[1]), radius: LANE_HALF, note: 'Entry of the drive-through glass passage.' },
  { id: 'tunnel-south', kind: 'entrance', pos: p3(outP), heading: face(outD[0], outD[1]), radius: LANE_HALF, note: 'Exit of the drive-through glass passage.' },
  { id: 'flower-dome', kind: 'poi', pos: p3(W(1298, -169)), radius: 90 },
  { id: 'cloud-forest', kind: 'poi', pos: p3(W(1450, -97)), radius: 65 },
  { id: 'canopy-crowd', kind: 'crowd', pos: p3(W(1380, -122)), radius: 9, amount: 40 },
  { id: 'canopy-crowd-south', kind: 'crowd', pos: p3(W(1366, -100)), radius: 6, amount: 15 },
  { id: 'waterfall', kind: 'audio', pos: p3(W(1424, -100), 10), radius: 40, note: 'Indoor waterfall.' },
  { id: 'tunnel-item', kind: 'collectible', pos: p3(mid, 1.1) },
  { id: 'shore-view', kind: 'viewpoint', pos: p3(W(1392, -176), 2), heading: face(-0.9, -0.3) },
  { id: 'light-canopy', kind: 'light', light: 'arcade', pos: p3(W(1380, -122), 7), radius: 25, color: 0xffd9a8 },
];
// The passage is lit only once a track uses it.
if (BRANCH_LIVE) anchors.push(
  { id: 'light-tunnel', kind: 'light', light: 'interior', pos: p3(mid, 7), radius: 25, color: 0xffe6c8 },
  { id: 'light-tunnel-2', kind: 'light', light: 'interior', pos: p3(PASSAGE.at(TUBE_S[0] + 18), 7), radius: 20, color: 0xffe6c8 },
  { id: 'light-in', kind: 'light', light: 'interior', pos: p3(inP, 7), radius: 18, color: 0xe0ecff },
  { id: 'light-out', kind: 'light', light: 'interior', pos: p3(outP, 7), radius: 18, color: 0xe0ecff },
);

const line = (pts: [number, number][]) => pts.map(([x, z]) => p3(W(x, z)));

export default defineMeta({
  id: 'flower-dome-cloud-forest',
  name: 'Flower Dome and Cloud Forest',
  district: 'gardens-by-the-bay',
  tier: 'hero',
  fidelity: true,
  origin: ORIGIN,
  rotationY: 0,
  bounds: { center: [0, 25, 0], radius: 185 },
  height: 58,
  replaces: ['w171142595', 'w171142597', 'w172297160', 'w530421065', 'w530421066'],
  exclusion: [
    { ring: rr(offsetRing(every(FD.ring, 5), 5)) },
    { ring: rr(offsetRing(every(CF.ring, 4), 5)) },
    { ring: CANOPY_RING },
    { ring: rr(ribbonRing(PASSAGE.slice(APRON_S[0], APRON_S[1], 6), TUBE_HALF * 2 + 4)) },
  ],
  colliders,
  surfaces: [
    stripDeck('cloud-forest-passage', onLane(APRON_S[0], APRON_S[1], 4, floorY), TUBE_HALF * 2, 'concrete'),
  ],
  paths: [
    {
      id: 'cloud-forest-tunnel', kind: 'interior', width: LANE_HALF * 2, clearance: LANE_CLEAR,
      points: onLane(0, PASSAGE.length, 6, deckY),
      note: 'Proposed supertree-loop split "cloud-forest" (from s 160 to s 415, offsets -3.5): glass passage through the east side of Cloud Forest, north to south. Heights follow the compiled deck; the interior range runs between the tunnel-north and tunnel-south anchors.',
    },
    {
      id: 'conservatory-shore', kind: 'drive', width: 18, clearance: 12,
      points: TRACK.slice(0, TRACK.length - 60, 20).map((p) => p3(p)),
      note: 'supertree-loop main line along the shore north of Flower Dome and around Cloud Forest; rib feet stay at least 12.5 m off its centre.',
    },
    {
      id: 'canopy-link', kind: 'walk', width: 5, clearance: 7, bidirectional: true,
      points: line([[1382, -198], [1391, -170], [1392, -150], [1386, -128], [1383, -110], [1383, -90], [1384, -70], [1384, -50], [1380, -28]]),
      note: 'Passage between the two conservatories under The Canopy.',
    },
  ],
  anchors,
  interiors: [{
    id: 'flower-dome', ring: rr(offsetRing(every(FD.ring, 4), -4)), floorY: 0.2, topY: 33,
    entrances: ['flower-dome-entrance'],
    note: 'Usable floor inside the Flower Dome glazing. The roof is a shell: about 35 m at its crown toward the north side, falling to a few metres at the edges. Stand-in planting is in group contents:flower-dome; gate flower-dome opens the ground-level plug.',
  }],
  shelters: [{ ring: rr(ribbonRing(tubePts, TUBE_HALF * 2)), top: TUBE_H }, { ring: fdRing, top: 35 }, { ring: rr(every(CF.ring, 4)), top: 50 }, { ring: CANOPY_RING, top: 10 }],
  views: {
    main: { pos: [1165, 12, -470], target: [1360, 25, -140], fov: 40 },
    aerial: { pos: [1100, 190, -380], target: [1360, 10, -130], fov: 45 },
    tunnel: { pos: [1447, 7.2, -156.5], target: [1466, 8, -125], fov: 60 },
    shore: { pos: [1205, 7, -234], target: [1300, 20, -200], fov: 60 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', note: 'Footprints, canopy, Flower Dome garden layout.' },
    { title: 'Atelier Ten: In depth, Gardens by the Bay', url: 'https://www.atelierten.com/articles/in-depth-gardens-by-the-bay/', note: 'Overall heights 38 m and 58 m.' },
    { title: 'Ingenia: Singapore\'s Supertrees', url: 'https://www.ingenia.org.uk/articles/singapores-supertrees/', note: 'Enclosed heights 35 m and 54 m, north-tilted apex, external shade sails.' },
    { title: 'Teo et al., Flower Dome and Cloud Forest conservatories (2014)', url: 'https://rpsonline.com.sg/proceedings/9789810771379/pdf/304.pdf', note: 'Arch sections and structure.' },
    { title: 'Singapore Structural Steel Society newsletter (2010)', url: 'http://ssss.org.sg/~ssssorgs/images/stories/docs/newsletter/SSSS_SN&N_Jun_Sept_2010_Issue.pdf', note: 'Arch counts and lengths.' },
    { title: 'Wikipedia: Gardens by the Bay', url: 'https://en.wikipedia.org/wiki/Gardens_by_the_Bay', license: 'CC BY-SA 4.0' },
    { title: 'Wikimedia Commons reference photographs', url: 'https://commons.wikimedia.org/wiki/Category:Gardens_by_the_Bay', note: 'Visual reference only.' },
    { title: 'Straits Rush vegetation library', note: 'The pre-lit night interior is rendered offline from the game\'s own plant models; see attribution/vegetation.md and vegetation-hero-*.md.' },
    ...scanSources(['metal-painted', 'metal-brushed', 'concrete', 'paving', 'cast-stone', 'granite', 'shanghai-plaster', 'fabric']),
  ],
  approximations: [
    'Shell profiles and the fan layout of the arches are fitted by eye to photographs.',
    'The promenade under the north legs narrows where the race road takes its place.',
    'Arch feet on the water side are pulled in where needed to clear the supertree-loop road.',
    'The drive-through passage is invented; arches crossing its openings land on the portal frame and the mountain is shifted west. At night, while no track uses it, planting screens the passage until the camera approaches.',
    'Canopy ribbons and column positions are simplified, and the roof is carried up to both entrances as photographs show.',
    'Flower Dome planting is a stand-in, and the Cloud Forest floor uses tropical species in place of montane ones.',
  ],
});
