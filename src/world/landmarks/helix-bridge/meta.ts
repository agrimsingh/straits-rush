import { scanSources } from '../_kit/bake/scans';
import { defineMeta, ribbonRing, stripDeck, type Anchor, type Collider, type DeckSurface, type LandmarkPath } from '../_kit/meta';
import {
  arcRuns, at, BED, DECK, face, flightP, FORKS, HALF, heading, joinD, NORTH_PAD, off, ORIGIN, PIERS, plan, POD_E, POD_GATE,
  podLoop, r2, RAIL_E, RAIL_S0, RAIL_S1, railH, RAMPS, rampOut, range, route, S_N, S_S, STAIR_N, STAIR_S, TERRACE,
  v2r, v3r, WATER, wayAt, wayP, type Flight, type Ramp, type V2, type V3,
} from './layout';

const arcStrip = (s0: number, s1: number, e0: number, e1: number, step = 12): V2[] => {
  const ss = range(s0, s1, step);
  return [...ss.map((s) => v2r(plan(s, e0))), ...ss.reverse().map((s) => v2r(plan(s, e1)))];
};
const rampStrip = (r: Ramp, d0: number, d1: number, a: (d: number) => number, b: (d: number) => number, step = 5): V2[] => {
  const ds = range(d0, d1, step);
  return [...ds.map((d) => v2r(wayP(r, d, a(d)))), ...ds.reverse().map((d) => v2r(wayP(r, d, b(d))))];
};
const wall = (ring: V2[], y0: number, y1: number, tag = 'barrier'): Collider => ({ shape: 'prism', ring, y0: r2(y0), y1: r2(y1), roof: false, tag });

/** Barrier strip lying to one side of a polyline. */
function along(pts: (V2 | V3)[], push: number, thick = 0.6): V2[] {
  const P = pts.map(v2r);
  const side = (k: number) => P.map((p, i): V2 => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return v2r([p[0] - (dz / l) * push * k, p[1] + (dx / l) * push * k]);
  });
  return [...side(0), ...side(thick).reverse()];
}
const quad = (f: Flight, k0: number, k1: number, t0 = 0, t1 = 1): V2[] =>
  [flightP(f, t0, k0), flightP(f, t0, k1), flightP(f, t1, k1), flightP(f, t1, k0)].map(v2r);

const colliders: Collider[] = [];
for (const side of [1, -1] as const)
  for (let [a, b] of arcRuns(side)) {
    // Keep the nose of each fork clear of the route.
    if (b === FORKS[1].inn.s) b -= 4;
    if (a === FORKS[0].inn.s) a += 4;
    if (b - a < 1) continue;
    colliders.push(wall(arcStrip(a, b, side * (HALF + 0.05), side * (HALF + 1.1)), DECK - 1, DECK + 3.5));
  }
// Pod loop runs out on +s, round the rim and back; the outside lies to the right of travel.
PIERS.forEach((_, i) => colliders.push(wall(along(podLoop(i, 14), 1), DECK - 1, DECK + 3)));

/** Matches the height below which the links are solid fill. */
const FILL_H = 3.2;
RAMPS.forEach((r, i) => {
  const o = rampOut(r), end = r.id === 'south' ? joinD(r) - 1 : r.len - 4;
  for (const [sign, d0] of [[o, FORKS[i].out.d], [-o, FORKS[i].inn.d + 1]]) {
    // Short pieces that follow the slope, leaving the ground beneath clear.
    let a = d0;
    while (a < end - 0.5) {
      let b = a + 1;
      while (b < end && wayAt(r, a).y - wayAt(r, b).y < 2.2) b += 1;
      b = Math.min(b, end);
      if (end - b < 4) b = end;
      const ring = rampStrip(r, a, b, (d) => sign * (r.half(d) + 0.15), (d) => sign * (r.half(d) + 0.9));
      colliders.push(wall(ring, wayAt(r, b).y - 0.6, wayAt(r, a).y + 2.2));
      a = b;
    }
  }
  // Solid toe.
  let d = FORKS[i].inn.d;
  while (d < r.len && wayAt(r, d).y > FILL_H) d += 0.5;
  while (d < r.len - 1 && wayAt(r, d).y > 1.2) {
    let e = d;
    while (e < r.len && wayAt(r, d).y - wayAt(r, e).y < 2.1) e += 1;
    colliders.push(wall(rampStrip(r, d, e, (k) => -r.half(k), (k) => r.half(k)), -1.5, wayAt(r, e).y - 0.1, 'embankment'));
    d = e;
  }
});
for (const p of PIERS) colliders.push(wall(arcStrip(p - 3, p + 3, -7.6, 7.6), BED, WATER + 1.4, 'pier'));

// Landings and stairs.
const T = TERRACE;
colliders.push(wall(along(T.slice(0, 4), -1), DECK - 1, DECK + 3), wall(along(T.slice(4), -1), DECK - 1, DECK + 3));
colliders.push(wall(along([NORTH_PAD[0], NORTH_PAD[1]], 1), DECK - 1, DECK + 3), wall(along([NORTH_PAD[3], NORTH_PAD[2]], -1), DECK - 1, DECK + 3));
{
  const R = T.map(v2r), cx = R.reduce((a, p) => a + p[0], 0) / R.length, cz = R.reduce((a, p) => a + p[1], 0) / R.length;
  colliders.push(wall(R.map((p) => v2r([cx + (p[0] - cx) * 0.6, cz + (p[1] - cz) * 0.6])), -1.5, DECK - 0.8, 'abutment'));
  colliders.push(wall(quad(STAIR_N[0], -2.2, 2.2, -0.09, 0.09), -1.5, DECK - 0.8, 'abutment'));
}
for (const fl of [STAIR_N, STAIR_S]) {
  const hw = fl[0].w / 2;
  for (const f of fl) {
    if (f.b[1] > 5) { if (f.a[1] === f.b[1]) colliders.push(wall(quad(f, -hw * 0.6, hw * 0.6, 0.3, 0.7), -1.5, f.b[1] - 0.6, 'stair')); }
    else if (f.b[1] > 1) colliders.push(wall(quad(f, -hw, hw), -1.5, f.b[1] - 0.1, 'stair'));
    if (f.a[1] > f.b[1]) for (const s of [-1, 1]) {
      const g = f.b[1] > 1 ? fl[fl.indexOf(f) + 1] : f, t1 = g === f ? 1 : 1 + Math.hypot(g.b[0] - g.a[0], g.b[2] - g.a[2]) / Math.hypot(f.b[0] - f.a[0], f.b[2] - f.a[2]);
      colliders.push(wall(quad(f, s * hw, s * (hw + 0.5), 0, t1), f.b[1] - 0.5, f.a[1] + 2));
    }
  }
}

const surfaces: DeckSurface[] = [
  { id: 'deck', ring: arcStrip(S_N, S_S, -HALF, HALF + 0.8), y: DECK, material: 'concrete', thickness: 0.8 },
  ...PIERS.map((_, i): DeckSurface => ({ id: `pod-${i}`, ring: [plan(PIERS[i] + POD_GATE, HALF - 1), ...podLoop(i, 14), plan(PIERS[i] - POD_GATE, HALF - 1)].map(v2r), y: DECK, material: 'concrete', thickness: 0.6 })),
  { id: 'landing-north', ring: [at(S_N + 1, HALF), NORTH_PAD[1], NORTH_PAD[2], at(S_N + 1, -HALF)].map(v2r), y: DECK, material: 'concrete', thickness: 0.8 },
  { id: 'landing-south', ring: [at(S_S - 1, -HALF), ...T.slice(0, 6), at(S_S - 1, HALF)].map(v2r), y: DECK, material: 'concrete', thickness: 0.8 },
];
for (const [id, fl] of [['stair-north', STAIR_N], ['stair-south', STAIR_S]] as const)
  surfaces.push(stripDeck(id, [flightP(fl[0], -0.1), ...fl.map((f) => f.a), fl[fl.length - 1].b].map((p, i) => v3r(i ? p : [p[0], DECK, p[2]])), fl[0].w, 'concrete', 0.8));
for (const [i, r] of RAMPS.entries()) {
  const d0 = Math.max(0, FORKS[i].out.d - 1), mid = Math.round(r.len * 0.55);
  const pts = (a: number, b: number) => range(a, b, 4).map((d) => v3r(wayP(r, d)));
  surfaces.push(stripDeck(`ramp-${r.id}`, pts(d0, mid), 2 * r.half(d0) + 0.8, 'concrete', 0.8));
  surfaces.push(stripDeck(`ramp-${r.id}-foot`, pts(mid, r.len), 2 * r.half(r.len) + 0.4, 'concrete', 0.8));
}

const paths: LandmarkPath[] = [
  {
    id: 'helix-split', kind: 'drive', width: 2 * HALF, clearance: 4.0, bidirectional: true,
    points: route(5).map((p) => v3r(off(p, 0))),
    note: 'marina-night: limited-capacity Helix Bridge split, south to north. Suggested ai.capacity 3. The deck is level at world y 12.9; 4.0 m clearance holds across the full width (about 4.8 m at the centre). ' +
      'Starts beside Bayfront Bridge at its deck height (world y 6.0, track s 2666) and ends on the at-grade approach by the final corner (world y 4.05, track s 3024). Grades up to 14%, tightest radius 32 m. ' +
      'The north fork leaves a walkway straight ahead, marked with a chevron board.',
  },
  {
    id: 'helix-grind', kind: 'rail', width: 0.3, clearance: 3.2, bidirectional: true,
    points: range(RAIL_S0, RAIL_S1, 4).map((s) => v3r(at(s, RAIL_E, railH(s)))),
    note: 'marina-night: 144 m grind rail beside the right (east) balustrade, 3.15 m off the axis, south to north. Drive-on ends 0.3 m up, 0.7 m in the middle.',
  },
  {
    id: 'helix-walk', kind: 'walk', width: 4, clearance: 4, bidirectional: true,
    points: [...[...STAIR_S].reverse().map((f) => f.b), STAIR_S[0].a, ...range(S_S, S_N, 12).map((s) => at(s)), STAIR_N[0].a, ...STAIR_N.map((f) => f.b)].map(v3r),
    note: 'Pedestrian route from the stair by The Shoppes over the full deck and down into Youth Olympic Park.',
  },
];

const anchors: Anchor[] = [
  { id: 'poi', kind: 'poi', pos: v3r(at(0)), heading: r2(heading(0, -1)), radius: 150, note: 'The Helix' },
];
RAMPS.forEach((r) => {
  const p = wayAt(r, r.len - 1);
  anchors.push({ id: `entrance-${r.id}`, kind: 'entrance', pos: v3r(off(p, 0)), heading: r2(face(p)), radius: 5 });
});
const sp = wayAt(RAMPS[0], joinD(RAMPS[0]) - 4);
anchors.push({ id: 'spawn-south', kind: 'spawn', pos: v3r(off(sp, 0)), heading: r2(face(sp, -1)), note: 'marina-night split entry' });
PIERS.forEach((p, i) => {
  const out = r2(heading(p) - Math.PI / 2); // face west over the bay
  anchors.push({ id: `pod-crowd-${i}`, kind: 'crowd', pos: v3r(at(p, POD_E + 1)), heading: out, radius: 3, amount: 14 });
  anchors.push({ id: `pod-view-${i}`, kind: 'viewpoint', pos: v3r(at(p, POD_E + 2.5, 1.7)), heading: out });
  anchors.push({ id: `light-${i}`, kind: 'light', light: 'neon', pos: v3r(at(p - 4, 0, 3.6)), color: 0xc870b4, amount: 8, radius: 14 });
});
for (const [i, s] of [-65, 0, 65].entries())
  anchors.push({ id: `deck-light-${i}`, kind: 'light', light: 'street', pos: v3r(at(s, 0, 4.2)), color: 0xfff0e0, amount: 10, radius: 18 });

export default defineMeta({
  id: 'helix-bridge', name: 'The Helix', district: 'marina-bay', tier: 'major', fidelity: true,
  origin: ORIGIN, rotationY: 0,
  bounds: { center: [-22, 6, -10], radius: 200 }, height: 16.9,
  lodDistances: [320, 1100],
  replaces: [
    'r18007977', 'ob-7832528db9', 'w395120470', 'w395120469', 'w164881537', 'w687965213', 'w687965212', 'w687965211',
    'w164881555', 'w164881554', 'w164881553', 'w162525603', 'w164881552',
    'w172892316', 'w172892317', 'w172892318', 'w172892319',
  ],
  exclusion: [
    { ring: arcStrip(S_N - 2, S_S + 1, -6, 6.5) },
    ...PIERS.map((p) => ({ ring: arcStrip(p - 7.5, p + 7.5, 5, 15) })),
    ...RAMPS.map((r) => ({ ring: rampStrip(r, 10, r.len, (d) => -r.half(d) - 1.5, (d) => r.half(d) + 1.5, 6) })),
    { ring: T.map(v2r) },
    ...[STAIR_N, STAIR_S].map((fl) => ({ ring: ribbonRing([v2r(fl[0].a), v2r(fl[fl.length - 1].b)], fl[0].w + 3) })),
  ],
  colliders, surfaces, paths, anchors,
  views: {
    main: { pos: [700, 16, -470], target: [845, 13, -500], fov: 50 },
    deck: { pos: [832.6, 14.8, -420], target: [846, 15, -470], fov: 60 },
    fork: { pos: [866, 9, -300], target: [830, 12, -385], fov: 55 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Euro Inox: Footbridge in Singapore (2012)', url: 'https://www.worldstainless.org/wp-content/uploads/2025/02/Helix_Bridge.pdf' },
    { title: 'SCI: Helix Pedestrian Bridge case study', url: 'https://steel-sci.com/assets/helix-pedestrian-bridge-case-study.pdf' },
    { title: 'Wikipedia: Helix Bridge', url: 'https://en.wikipedia.org/wiki/Helix_Bridge' },
    { title: 'Generated Helix Bridge textures', license: 'Generated', note: 'Canopy light and fritted glass made with an image generator.' },
    { title: 'Helix Bridge at night, Singapore, 20240121 2041 2875 by Jakub Hałun', url: 'https://commons.wikimedia.org/wiki/File:Helix_Bridge_at_night,_Singapore,_20240121_2041_2875.jpg', license: 'CC BY 4.0', note: 'Modified for the night reflections on the steel and used as reference for the generated night skyline.' },
    { title: 'The Helix Bridge and Marina Bay Sands Hotel, Singapore - 20140513 by Giorces .', url: 'https://commons.wikimedia.org/wiki/File:The_Helix_Bridge_and_Marina_Bay_Sands_Hotel,_Singapore_-_20140513.jpg', license: 'CC BY 2.5', note: 'Modified for the daylight reflections on the steel.' },
    { title: 'The Helix Bridge, Singapore (2023-11-24 08-43) by William Warby from London, England', url: 'https://commons.wikimedia.org/wiki/File:The_Helix_Bridge,_Singapore_(2023-11-24_08-43).jpg', license: 'CC BY 2.0', note: 'Modified for the daylight reflections on the steel.' },
    ...scanSources(['metal-brushed', 'granite', 'concrete', 'cast-stone', 'metal-painted']),
  ],
  approximations: [
    'Drive links fork off east to the in-game Bayfront Bridge, which is about 5 m lower than the real road; the steel rises over each fork.',
    'Stairs at both ends replace the real raised approaches, which in the game would have to drop 9 m.',
    'The short link toward Bayfront Bridge is omitted because the in-game road is 5 m below it.',
    'Walkway widened from 6 to 7.2 m and the inner helix raised about 0.8 m and squared for headroom; outer envelope unchanged.',
    'Struts, nodes and canopy outlines are simplified. Fixed magenta-violet night scheme.',
  ],
});
