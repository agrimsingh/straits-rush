// All planting is drawn by the vegetation system.
import { pointInRing, rng, type Vec3 } from '../_kit/meta';
import { ALLOTMENT, axl, BANK, bankBack, bankCrest, bankY, BERM, beside, CANOPY, COURT_BOX, DECK_PATHS, FITNESS, GARDEN, MAIN_SIGN, onBank, onUpper, pa, padAt2, padRing, PAVILIONS, PLAYGROUNDS, PROM, RAMP, rampFoot, SHELTER, stairSlope, SUNK, TERRACES, terraceH, TRACES, wa, wl } from './grounds';
import { BASE, BRIDGES, DROPOFF, FOOD, foodAt, FRAME, ground, lineDist, LINKWAY, MID, mix2, PARK, PARK_PATH, PODIUM, ringDist, SIDE_PATHS, SITE, SOUTH, TOP, TOWERS, tp, type P2 } from './layout';
import { bedAt, edgeAt, edgeGround, edgeParts, EDGES, KERB_BEDS, openingY, strips } from './podium';
import { roofBeds, LEDGE, BEACH, COTTAGE, ISLE, LOUNGE, LOUNGE_BEDS, MOUND, moundH, ROOF_THEME, roofAt, spanAt, STONES, Theme } from './skygarden';

interface Plant { species: string; position: Vec3; height?: number; crown?: number; heading?: number }
interface Line { species: string; points: Vec3[]; opts?: { spacing?: number; jitter?: number; scale?: [number, number]; seed?: number } }
const plants: Plant[] = [], lines: Line[] = [];
const r = rng(77);
const add = (species: string, p: P2, y: number, height?: number) => plants.push({ species, position: [p[0], y, p[1]], ...(height ? { height } : {}) });
const pick = (a: string[]) => a[Math.floor(r() * a.length)];
const line = (species: string, pts: P2[], y?: number, opts: Line['opts'] = {}) => lines.push({ species, points: pts.map((p): Vec3 => [p[0], y ?? ground(p[0], p[1]), p[1]]), opts });

const lineOn = (species: string, pts: P2[], y: (p: P2) => number, opts: Line['opts'] = {}) => lines.push({ species, points: pts.map((p): Vec3 => [p[0], y(p), p[1]]), opts });
const range = (a: number, c: number, step: number) => { const o: number[] = []; for (let x = a; x <= c + 1e-6; x += step) o.push(x); return o; };

// Roof gardens: dense trees and beds along the crowns and paths.
const ROOF_TREES = ['tembusu', 'bucida', 'hero-small-tree'];
const roofTree = (species: string, p: P2, y: number, h = 7 + r() * 2) => plants.push({ species, position: [p[0], y, p[1]], height: h, crown: h * 0.75 });
const ROOF_SHRUBS = ['ixora', 'fern-clump', 'broadleaf-cluster', 'heliconia'];
const clump = (p: P2, rad: number, n: number, y = TOP, mix = ROOF_SHRUBS, h = 0.8) => {
  for (let k = 0; k < n; k++) { const a = k * 2.4, d = rad * Math.sqrt((k + 0.5) / n); add(pick(mix), [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d], y, h * (0.8 + r() * 0.5)); }
};
for (const t of TOWERS) {
  const th = ROOF_THEME[t.i], e = t.L / 2 - 4.5, bed = TOP + 0.5;
  if (t.i === 2) {
    for (const u of range(-18, -11, 2.2)) for (const v of [-5.4, 7.8]) { add(pick(ROOF_SHRUBS), tp(t, u, v), TOP, 0.9 + r() * 0.4); if (u > -15 && u < -13) roofTree('bucida', tp(t, u, v), TOP, 7); }
    continue;
  }
  line('bed-layered', [roofAt(t, -e, 0.8), roofAt(t, e, 0.8)], bed, { spacing: 1.4, scale: [0.9, 1.2], seed: t.i });
  for (let u = -e + 0.5; u < e; u += 1.6) add(pick(ROOF_SHRUBS), roofAt(t, u + r() * 0.5, 0.6 + r() * 0.5), bed, 0.9 + r() * 0.5);
  const step = th === Theme.Mound ? 7 : 5.5;
  for (let u = -e + 1.5; u < e - 1; u += step + r()) {
    if (th === Theme.Meadow && Math.abs(u - COTTAGE[0]) < 4) continue;
    if (th === Theme.Mound) add('frangipani', roofAt(t, u, 0.9), bed, 6 + r());
    else if (th === Theme.Meadow) add('macarthur-palm', roofAt(t, u, 0.9), bed, 7 + r() * 1.5);
    else roofTree(pick(ROOF_TREES), roofAt(t, u, 0.9), bed);
  }
  if (th === Theme.Mound) for (let k = 0; k < 110; k++) {
    const u = -12 + r() * 20, d = 1.8 + r() * 4.2;
    if (STONES.some((s) => Math.hypot(s[0] - u, s[1] - d) < 1.1) || Math.hypot(u - MOUND.u, d - MOUND.d + 0.6) < 1.9) continue;
    add(k % 4 ? 'fern-clump' : 'ornamental-grass', roofAt(t, u, d), TOP + moundH(u, d), 0.8 + r() * 0.5);
  }
  if (th === Theme.Meadow) {
    for (let k = 0; k < 70; k++) add(k % 5 ? 'ornamental-grass' : 'flower-bed', roofAt(t, -13 + r() * 18, 2 + r() * 5.5), TOP, 0.5 + r() * 0.4);
    for (const [u, d] of [[6.5, 3.5], [14, 4], [14, 7]]) add('macarthur-palm', roofAt(t, u, d), TOP, 5 + r());
  }
  if (th === Theme.Play) for (const u of [-7.5, 9, 14]) { roofTree('tembusu', roofAt(t, u, 4.5), TOP, 9.5); clump(roofAt(t, u, 4.5), 1.8, 10, TOP, ['heliconia', 'ixora', 'flower-bed'], 0.9); }
  if (th === Theme.Strip || t.i === 4) for (const u of t.i === 4 ? [-14, -5, 5, 14] : [5, 10]) { roofTree(pick(ROOF_TREES), roofAt(t, u, 3.6), TOP); clump(roofAt(t, u, 3.6), 1.3, 7); }
}
// Beach: planting behind the loungers and under the gallery.
for (const x of range(ISLE.x - 6.5, ISLE.x + 6.5, 1.3)) add(pick(['ornamental-grass', 'fern-clump', 'ixora']), spanAt(BEACH, x, ISLE.y + 1.3 + r() * 0.6), TOP, 0.6 + r() * 0.3);
for (const [x, v] of [[3.5, 14.5], [27.5, 11], [28.5, 6]]) { roofTree(x > 27 ? 'bucida' : 'tembusu', spanAt(BEACH, x, v), TOP, 7.5); clump(spanAt(BEACH, x, v), 1.4, 8); }
for (const [x, v, rad] of LOUNGE_BEDS) { const p = spanAt(LOUNGE, x, v); roofTree(pick(ROOF_TREES), p, TOP + 0.1); clump(p, rad * 0.85, Math.round(rad * 5), TOP + 0.1); }
// Perimeter planting on the 26th storey.
for (const t of TOWERS) for (const s of [-1, 1]) for (const u of range(-t.L / 2 + 8, t.L / 2 - 8, 3)) add(pick(['fern-clump', 'ornamental-grass', 'ixora']), tp(t, u, s * (t.W / 2 - 3.2)), MID + 0.45, 0.5 + r() * 0.2);
BRIDGES.forEach((br, i) => {
  if (br.edges.length !== 2 || br.span < 12) return;
  for (const e of br.curves) {
    const P = e.map((p, k): P2 => {
      const a = e[Math.max(0, k - 1)], c = e[Math.min(e.length - 1, k + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]), d = (LEDGE.outer + LEDGE.inner) / 2;
      return [p[0] + ((c[1] - a[1]) / l) * d, p[1] - ((c[0] - a[0]) / l) * d];
    });
    const run = [mix2(P[0], P[1], 0.5), ...P.slice(1, -1), mix2(P[P.length - 2], P[P.length - 1], 0.5)];
    line('hedge-low', run, MID + LEDGE.bed, { spacing: 1.2, scale: [0.9, 1.1], seed: i });
    for (const p of P.slice(1, -1).filter((_, k) => k % 3 !== 2)) add(pick(['ixora', 'heliconia', 'ti-plant']), p, MID + LEDGE.bed, 1.2);
  }
  for (const [x, v, rad] of roofBeds(i)) { const p = spanAt(i, x, v); roofTree(pick(ROOF_TREES), p, TOP + 0.1); clump(p, rad * 0.85, 12, TOP + 0.1, ROOF_SHRUBS, 1.1); }
  if (i === BEACH) for (const x of [3.5, 28.5]) add('macarthur-palm', spanAt(i, x, 11), MID, 4);
  if (i === LOUNGE) for (const [x, v] of [[16, 8], [16, 13.5], [30.5, 10], [23, 15.5]]) add('bucida', spanAt(i, x, v), MID, 4.5);
});

// Garden deck.
const deckY = (p: P2) => { const t = TERRACES.find((q) => pointInRing(p[0], p[1], q.ring)); return t ? terraceH(t, p) : BASE; };
const pads = [...PLAYGROUNDS, ...PAVILIONS, ALLOTMENT].map((p) => padRing(p, 1.5));
const free = (p: P2, gap = 2.6) => onUpper(p) && DECK_PATHS.every((l) => lineDist(p, l) > gap) && lineDist(p, LINKWAY) > 4.5 && !pads.some((q) => pointInRing(p[0], p[1], q));
const tree = (s: number, d: number, sp: string, h: number) => { const p = wa(s, d); if (free(p)) add(sp, p, deckY(p), h + r()); };
const row = (a: P2, c: P2, step: number, sp: string[], h: number) => { const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / step)); for (let k = 0; k <= n; k++) { const p = mix2(a, c, k / n); tree(p[0], p[1], pick(sp), h); } };
const hedge = (pts: P2[], sp = 'hedge-low') => {
  const out: P2[] = [];
  for (let i = 1; i < pts.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / 3)); for (let k = 0; k < n; k++) out.push(wa(...mix2(pts[i - 1], pts[i], k / n))); }
  out.push(wa(...pts[pts.length - 1]));
  lineOn(sp, out, deckY, { seed: out.length });
};
// Feature tree in the lawn enclosure.
add('rain-tree', wa(-20, 58), BASE, 11);
for (let k = 0; k < 8; k++) add('groundcover', wa(-20 + Math.cos(k) * 2, 58 + Math.sin(k) * 2), BASE, 0.4);
// Dense rows behind the trench and along the main walk.
row([-35, 41], [-25, 41], 5, ['bucida', 'young-street-tree'], 6);
row([-14, 40], [3, 39.5], 5.5, ['bucida', 'young-street-tree', 'trumpet-tree'], 6.5);
hedge([[-35, 43.2], [-25, 43.2]]); hedge([[-15, 43.2], [-3, 42.8]]);
hedge([[-40, 49.3], [-8, 49.3]]);
// Between and beside the straight walks.
row([2, 53], [2, 76], 6, ['frangipani', 'trumpet-tree'], 5.5);
hedge([[-0.8, 52], [-0.8, 60], [-2.6, 74]]); hedge([[6.8, 54], [6.8, 78]]);
row([13.5, 50], [13.5, 61], 5.5, ['young-street-tree'], 6);
hedge([[12.6, 48], [12.6, 70]]);
row([-9, 78], [6, 82], 7, ['trumpet-tree', 'bucida'], 6);
// Toward 1B.
row([-46, 54], [-32, 67], 6, ['young-street-tree', 'frangipani'], 6);
hedge([[-43, 51.5], [-29.5, 67]]);
row([-28, 72.5], [-16, 75], 6, ['bucida'], 6);
// South side of the walk to 1E.
row([13, 37], [26, 35.8], 6.5, ['bucida'], 5.5);
row([26, 44], [30, 52], 6, ['frangipani'], 5);
row([36, 50], [46, 49], 6, ['young-street-tree'], 6);
for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) add(i % 2 ? 'flower-bed' : 'ornamental-grass', padAt2(ALLOTMENT, -1.7 + i * 1.7, -1.2 + j * 2.4), BASE + 0.4, 0.5);
// Fill remaining open lawn with low planting.
let n = 0;
for (let k = 0; k < 600 && n < 40; k++) {
  const p = wa(-55 + r() * 90, 35 + r() * 58);
  if (!pointInRing(p[0], p[1], GARDEN) || !free(p) || pointInRing(p[0], p[1], TRACES) || ringDist(p, TRACES) < 1) continue;
  add(pick(['groundcover', 'ornamental-grass', 'ixora']), p, deckY(p), 0.5 + r() * 0.4);
  n++;
}
// Berm behind the court, canopy bed and heritage garden.
line('hedge-low', [wa(COURT_BOX.s0 + 1, BERM.d0 + 1), wa(COURT_BOX.s1 - 1, BERM.d0 + 1)], BERM.top - 0.1);
for (const s of range(COURT_BOX.s0 + 3, COURT_BOX.s1 - 2, 7)) add(pick(['bucida', 'young-street-tree']), wa(s, 28.6), BERM.top - 0.1, 5.5 + r() * 1.5);
line('hedge-low', [wa(COURT_BOX.s0 + 2, 6), wa(SHELTER.s1 - 2, 6)], CANOPY, { scale: [0.7, 0.9] });
for (const [s, d] of [[36, 14.5], [39.5, 25], [29, 22.5]]) add('frangipani', wa(s, d), SUNK, 4.5);
line('hedge-low', [beside(TOWERS[4], -2, 6.2), beside(TOWERS[4], 3, 6.2)], BASE);
for (const k of [-1, 1]) for (const x of range(RAMP.mid + 2, rampFoot(k) - 4, 3)) add('ornamental-grass', wa(k * x, 0.6), RAMP.landing + ((0.15 - RAMP.landing) * (x - RAMP.mid)) / (rampFoot(k) - RAMP.mid) + 0.3, 0.5);

// Drop-off island.
for (let i = 0; i < 5; i++) { const a = i * 1.26; add(i % 2 ? 'alexandra-palm' : 'travellers-palm', [DROPOFF[0] + Math.cos(a) * 2.4, DROPOFF[1] + Math.sin(a) * 2.4], 0.3, 6 + r() * 3); }
for (let i = 0; i < 14; i++) { const a = i * 0.45; add(i % 2 ? 'heliconia' : 'broadleaf-cluster', [DROPOFF[0] + Math.cos(a) * 4.4, DROPOFF[1] + Math.sin(a) * 4.4], 0.3, 1); }

// Street verge along Cantonment Road.
for (const s of [-66, -40, -27, -14, 8, 21, 27, 40, 70]) {
  const p = wa(s, -4.6), big = s === 8 || s === -27 || s === -66;
  add(big ? 'yellow-flame' : s % 2 ? 'young-street-tree' : 'bucida', p, ground(p[0], p[1]), big ? 11 : 6.5 + r() * 1.5);
}
const F = TOWERS[5], G = TOWERS[6];
for (const u of [-16, -8, 0, 8]) add('young-street-tree', tp(F, u, F.W / 2 + 6.5), 0, 5 + r());
for (const [t, u, v] of [[F, 22, 22], [G, 6, 24], [G, 20, 22]] as const) add('angsana', tp(t, u, v), 0, 12);
for (const k of KERB_BEDS) {
  const tall = k.s < 0 && k.depth > 3, n = Math.round((k.v1 - k.v0) * k.depth * 1.6);
  for (let i = 0; i < n; i++) {
    const v = k.v0 + 0.35 + r() * (k.v1 - k.v0 - 0.7), edge = Math.abs((v - (k.v0 + k.v1) / 2) / ((k.v1 - k.v0) / 2));
    const o = 0.3 + r() * Math.max(0.2, k.depth * (k.flare ? 1 - edge * edge * 0.6 : 0.9) - 0.7);
    add(tall ? (i % 5 ? 'heliconia' : 'broadleaf-cluster') : pick(['ixora', 'fern-clump', 'groundcover']), bedAt(k, o, v), 0.3, tall ? 1.2 + r() * 0.4 : 0.7 + r() * 0.3);
  }
  if (tall) for (let i = 0; i < Math.floor(k.v1 - k.v0); i += 1.5) for (const o of [1.2, 3.2]) add('fan-palm', bedAt(k, o + r() * 0.5, k.v0 + 0.9 + i * 0.7), 0.3, 3.2 + r());
}

// Foliage on the planted strips of the podium cladding.
const creeper = (p: P2, y: number, heading: number, h: number) => { for (const k of [0, 0.5]) plants.push({ species: 'creeper-wall', position: [p[0], y + k * h * 0.6, p[1]], height: 1.5, crown: 0.5, heading }); };
for (const e of EDGES) {
  const heading = Math.atan2(-(e.c[1] - e.a[1]), e.c[0] - e.a[0]) + Math.PI, { bays, runs } = edgeParts(e), g = edgeGround(e);
  for (const run of runs) for (const s of strips(run)) {
    if (s.tone !== 3) continue;
    const y0 = Math.max(run.y0, g) + (run.y0 > 0 ? 0.6 : 0.2), n = Math.max(1, Math.round((run.y1 - y0 - 0.6) / 1.6)), h = (run.y1 - y0 - 0.6) / n;
    for (let i = 0; i < n; i++) creeper(edgeAt(e, s.x + s.w / 2, -0.1), y0 + i * h, heading, h);
  }
  for (const o of bays) {
    if (o.kind === 'sign') for (const k of [-1, 1]) for (let i = 0; i < 2; i++) creeper(edgeAt(e, o.at + k * ((o.w - 2.6) / 2 + 0.8), 0.25), openingY(e, o) + 1.4 + i * 2.2, heading, 2.4);
    if (o.kind === 'stair') for (let x = o.x0 - 5.5; x < o.x0 - 0.5; x += 1) add(pick(['ixora', 'broadleaf-cluster', 'fern-clump']), edgeAt(e, x, 0.7), openingY(e, o) + 0.85, 0.9 + r() * 0.4);
  }
}
{
  const { p, n, y, w } = MAIN_SIGN, heading = Math.atan2(n[0], n[1]) + Math.PI;
  for (const k of [-1, 1]) for (let i = 0; i < 2; i++) { const o = k * (w / 2 + 0.8); creeper([p[0] + n[1] * o - n[0] * 0.05, p[1] - n[0] * o - n[1] * 0.05], y - 2.2 + i * 2.2, heading, 2.4); }
  // Trees and ground cover on the slope beside the main stair.
  const on = (sp: string, u: number, v: number, h: number) => { const [x, y0, z] = stairSlope(u, v); add(sp, [x, z], y0 - 0.1, h); };
  for (const u of [0.12, 0.4, 0.68]) on('young-street-tree', u, 0.45, 6.5 + r() * 1.5);
  for (let i = 0; i < 48; i++) on(pick(['groundcover', 'ornamental-grass', 'fern-clump', 'ixora']), (i + r()) / 48, 0.15 + r() * 0.75, 0.5 + r() * 0.4);
}

// Grounds around the towers and the park.
const clear = (p: P2) => !onBank(p) && !pointInRing(p[0], p[1], PODIUM) && ringDist(p, PODIUM) > 4 && !pointInRing(p[0], p[1], SOUTH) && ringDist(p, SOUTH) > 5
  && lineDist(p, PARK_PATH) > 5.5 && SIDE_PATHS.every((l) => lineDist(p, l) > 3.5) && Math.hypot(p[0] - FOOD.x, p[1] - FOOD.z) > 19
  && Math.hypot(p[0] - DROPOFF[0], p[1] - DROPOFF[1]) > 24 && lineDist(p, [[-18, -172], [-11, -148]]) > 7 && lineDist(p, [[50, -40], foodAt(-12, 0)]) > 4 && !(wl(p)[1] < 0 && wl(p)[0] > -70 && wl(p)[0] < 70);
// Heritage rubber tree east of 1D.
add('banyan', [52, -30], 0, 26);
n = 0;
const start = plants.length;
for (let k = 0; k < 6000 && n < 60; k++) {
  const p: P2 = [-75 + r() * 195, -186 + r() * 350];
  const inPark = pointInRing(p[0], p[1], PARK);
  if (!inPark && (!pointInRing(p[0], p[1], SITE) || (p[0] < -20 && p[1] > -130))) continue;
  if (!clear(p) || plants.slice(start - 1).some((q) => Math.hypot(q.position[0] - p[0], q.position[2] - p[1]) < 10)) continue;
  const g = ground(p[0], p[1]);
  add(pick(['angsana', 'tembusu', 'yellow-flame', 'sea-almond', 'mahogany', 'rain-tree']), p, g, 11 + r() * 6);
  for (let i = 0; i < 3; i++) { const q: P2 = [p[0] + r() * 5 - 2.5, p[1] + r() * 5 - 2.5]; add(pick(['broadleaf-cluster', 'fern-clump', 'heliconia', 'ti-plant']), q, ground(q[0], q[1]), 0.8 + r() * 0.7); }
  n++;
}
for (let i = 1; i < 2; i++) {
  const a = PARK_PATH[i - 1], c = PARK_PATH[i], l = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (-(c[1] - a[1]) / l) * 5.2, nz = ((c[0] - a[0]) / l) * 5.2;
  for (let s = 6; s < l - 12; s += 24) {
    const p = mix2(a, c, s / l), q = mix2(a, c, (s + 12) / l);
    line('bed-layered', [[p[0] - nx, p[1] - nz], [q[0] - nx, q[1] - nz]], undefined, { seed: s });
  }
}
// Park bank: clipped trees on the terrace, a hedge and shade trees at its foot.
const bankLine = (sp: string, s0: number, s1: number, d: (s: number) => number, opts: Line['opts'] = {}) => lineOn(sp, range(s0, s1, (s1 - s0) / Math.ceil((s1 - s0) / 4)).map((s) => pa(s, d(s))), (p) => bankY(...axl(PROM, p)), opts);
const onSlope = (sp: string, s: number, d: number, h: number) => add(sp, pa(s, d), bankY(s, d), h);
for (const s of range(24, 100, 4.5)) onSlope('hero-small-tree', s, Math.min(bankCrest(s) + 2.4, bankBack(s) - 2.5), 5 + r() * 0.5);
bankLine('hedge-low', 24, 56, (s) => bankCrest(s) + 0.8);
// Deep shrub beds up to the edge of the promenade.
for (const [s0, s1] of [[8, 34], [38, 60], [60, 84], [88, 96], [100, 104], [108, 114]]) {
  bankLine('hero-bed', s0, s1, () => 4.2, { scale: [0.9, 1.1], seed: s0 });
  if (s1 <= 60) {
    bankLine('bed-layered', s0 + 1, s1 - 1, () => 6.2, { scale: [1.1, 1.5], seed: s0 + 1 });
    for (const s of range(s0 + 1, s1 - 1, 2.5)) onSlope(pick(['broadleaf-cluster', 'wild-scrub', 'heliconia', 'ti-plant', 'golden-cane-palm']), s, 7.5 + r() * 3, 1.4 + r() * 1.2);
  }
}
for (const s of range(62, 94, 3)) onSlope(pick(['broadleaf-cluster', 'fern-clump', 'heliconia']), s, 8 + r() * 2, 1 + r() * 0.5);
for (const s of range(26, 98, 4.5)) onSlope('hero-shrub', s + 2, Math.min(bankCrest(s) + 1.6, bankBack(s) - 2), 1.1);
for (const s of [14, 30, 46, 66, 80]) onSlope(pick(['tembusu', 'hero-small-tree', 'yellow-flame']), s, 7.5, 8 + r() * 3);
for (let k = 0; k < 16; k++) onSlope(k % 2 ? 'fern-clump' : 'broadleaf-cluster', 104 + r() * 4, 4 + r() * 1.5, 0.8 + r() * 0.5);
// Shrubs scattered over the southern slope.
for (const s of range(60, 104, 1.6)) {
  onSlope(pick(['broadleaf-cluster', 'wild-scrub', 'heliconia', 'hero-shrub']), s + r() * 0.5, bankCrest(s) - 0.6 - r() * 1.2, 1.6 + r());
  onSlope(pick(['fern-clump', 'broadleaf-cluster', 'ixora']), s, 6.5 + r() * 2, 1.0 + r() * 0.6);
}
// Fill the gaps between them.
for (const s of range(60.8, 104, 1.6)) {
  onSlope(pick(['broadleaf-cluster', 'wild-scrub', 'hero-shrub']), s, bankCrest(s) - 1.2 - r() * 1.5, 1.5 + r() * 0.8);
  onSlope(pick(['broadleaf-cluster', 'ixora', 'fern-clump']), s + r() * 0.4, 6.2 + r() * 2.5, 1.1 + r() * 0.6);
}
for (const s of [20, 38, 58]) onSlope('alexandra-palm', s, BANK.toe + 9, 11);
// Shade trees and beds across the promenade.
onSlope('angsana', 106, -9.5, 17);
for (const s of [12, 34, 56, 78]) onSlope(pick(['angsana', 'tembusu', 'mahogany']), s, -7, 12 + r() * 3);
for (const s of [6, 28, 50, 72]) { bankLine('bed-layered', s, s + 14, () => -5, { seed: s }); bankLine('hero-bed', s + 1, s + 13, () => -6.6, { seed: s + 3 }); }
bankLine('hedge-low', FITNESS.s0, FITNESS.s1, () => -8.6);
bankLine('bed-layered', FITNESS.s0, FITNESS.s1, () => -10);
for (const u of [-14, 14]) add('royal-palm', foodAt(u * 1.15, 11), 0.1, 11);

export default { frame: FRAME, plants, lines };
