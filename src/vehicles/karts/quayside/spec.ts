import {
  Geo, box, cross, decal, defineSurface, disc, dot, exhaustTip, headlamp, lathe, lidFasteners, madd, mix, mul, norm, projector, smooth, sub, superellipse, surface, sweep, torus, tube,
  type Builder, type KartSpec, type Lid, type P3, type SurfFn, type V2, type V3,
} from '../kit';
import { K, atZX, deckEdge, hull, hullF, tForX, uAt } from './hull';

const lin = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const uniq = (a: number[]) => [...a].sort((p, q) => p - q).filter((v, i, s) => i === 0 || v - s[i - 1] > 1.5e-3);
const flipX = (p: V3, s: number): P3 => [p[0] * s, p[1], p[2]];
const loop = (r: P3[]): P3[] => [...r, ...r.slice(1, -1).reverse().map((p) => flipX(p, -1))];

// Cockpit opening in plan.
const C0 = -0.5, C1 = 0.475, CZ = (C0 + C1) / 2, CL = (C1 - C0) / 2;
const openX = (z: number) => 0.36 * Math.sqrt(Math.max(0, 1 - Math.abs((z - CZ) / CL) ** 6));
const U0 = uAt(C0), U1 = uAt(C1), TM = 0.5;
const rimCache = new Map<number, number>();
const rimT = (u: number) => {
  if (u <= U0 || u >= U1) return 0;
  let r = rimCache.get(u);
  if (r === undefined) rimCache.set(u, (r = tForX(u, openX(hullF(u, 0.5)[2]))));
  return r;
};
const wound = dot(cross(sub(hullF(0.21, 0.3), hullF(0.2, 0.3)), sub(hullF(0.2, 0.31), hullF(0.2, 0.3))), hull.normal(0.2, 0.3)) > 0;

function hullPatch(us: number[], rows: number[], t: (u: number, s: number) => number): Geo {
  const g = new Geo(), n = us.length;
  for (const s of rows) for (const u of us) { const tt = t(u, s); g.vertex(hullF(u, tt), hull.normal(u, tt), u * 2, tt); }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n + 1, d = a + n;
    const tri = (x: number, y: number, z: number) => {
      if (Math.hypot(...sub(g.p(x), g.p(y))) < 1e-6 || Math.hypot(...sub(g.p(x), g.p(z))) < 1e-6) return;
      if (wound) g.tri(x, y, z); else g.tri(x, z, y);
    };
    tri(a, b, c); tri(a, c, d);
  }
  return g;
}

/** Cream deck: negative inside. Distances are in approximate metres. */
const cream = (p: P3, uv: readonly number[]) => (uv[1] - deckEdge(p[2])) * 0.9;

const sec = (n: number, rx: number, ry: number, e = 2): V2[] => Array.from({ length: n }, (_, i) => superellipse((i / n) * Math.PI * 2, rx, ry, e));

// Fixed hardware positions derived from the hull.
const onHull = (z: number, x: number, lift = 0): P3 => atZX(z, x, lift);
const MOUNT: V3 = (() => { const p = onHull(0.735, 0.355); return [0.35, p[1] - 0.008, 0.735]; })();
const LIFT = [onHull(-0.66, 0.325, 0.004), onHull(0.545, 0.36, 0.004)];
const LAMP_R = 0.058;
/** Seat the lamp just proud of the most forward hull point behind its face. */
let lampAt: P3 | null = null;
const lamp = (): P3 => lampAt ??= (() => {
  const x = 0.275, y = 0.455;
  let z = 0;
  for (let i = 0; i < 120; i++) for (let j = 10; j <= 110; j++) {
    const p = hullF(i / 600, j / 140);
    if (Math.hypot(p[0] - x, p[1] - y) < LAMP_R * 1.3 && p[2] < z) z = p[2];
  }
  // Keep the recessed reflector clear of the hull.
  return [x, y, z - LAMP_R * 0.3 - 0.008] as P3;
})();
const TAIL: P3 = [0.235, 0.415, 0.99];
const EXH: P3 = [0.15, 0.285, 1.04];

function shell(b: Builder): Geo {
  const q = b.pick(1, 0.48, 0.2), n = (k: number, m = 2) => Math.max(m, Math.round(k * q));
  const cock = lin(0, 1, n(26, 6)).map((s) => mix(U0, U1, mix(s, 0.5 - 0.5 * Math.cos(s * Math.PI), 0.65)));
  const front = lin(0, 1, n(22, 5)).map((s) => U0 * s ** 1.3), rear = lin(0, 1, n(18, 5)).map((s) => 1 - (1 - U1) * (1 - s) ** 1.3);
  const us = uniq([...front, ...cock, ...rear, 1]);
  if (us[us.length - 1] !== 1) us[us.length - 1] = 1;
  const low = b.hi ? [0, 0.13, 0.27, 0.42, 0.58, 0.78, 1] : lin(0, 1, n(8, 3));
  const half = hullPatch(us, lin(0, 1, n(14, 5)), (u, s) => mix(rimT(u), TM, s)).merge(hullPatch(us, low, (_, s) => mix(TM, 1, s)));
  const both = half.both();
  b.add('primary', both.clone().field((p, _, uv) => cream(p, uv)), { split: 'secondary', bead: 0.012 });

  // Cockpit liner. Ahead of the knees it turns forward to roof the footwell.
  const floor = 0.158, roof = 0.435;
  const cockpit = (s: number, grow = 0): [number, number] => {
    const z = mix(C0, C1, Math.min(1, Math.max(0, s)));
    const x = s <= 0 || s >= 1 ? 0 : openX(z), end = Math.abs((z - CZ) / CL) ** 6;
    const u = uAt(z + Math.sign(z - CZ) * grow * end);
    return [u, x > 0 ? tForX(u, x + grow * (1 - 0.5 * end)) : 0];
  };
  const liner: SurfFn = (s, d) => {
    const p = hullF(...cockpit(s)), fw = smooth(-0.28, -0.4, p[2]);
    const knee = Math.min(0.24, p[0]);
    const a: P3 = [p[0], p[1] - 0.002, p[2]];
    const c: P3 = [mix(p[0], knee, fw), mix(mix(p[1], floor, 0.4), roof, fw), mix(p[2], -0.42, fw)];
    const e: P3 = [mix(p[0], knee, fw), mix(floor, roof, fw), mix(p[2], -0.82, fw)];
    const f: P3 = [mix(p[0], knee, fw), floor, mix(p[2], -0.82, fw)];
    const pts: P3[] = [a, c, e, f, [0, floor, f[2]]];
    const k = Math.min(3.9999, Math.max(0, d * 4)), i = Math.floor(k);
    return [0, 1, 2].map((j) => mix(pts[i][j], pts[i + 1][j], k - i)) as P3;
  };
  const ws = cock.map((u) => (hullF(u, 0.5)[2] - C0) / (C1 - C0));
  ws[0] = 0; ws[ws.length - 1] = 1;
  b.pair({ base: 'leather', color: '#44301f' }, surface(liner, 1, 1, { us: ws, vs: [0, 0.25, 0.5, 0.75, 0.9999], face: [-1, 0.3, 0] }).shade((p) => 0.5 + 0.5 * smooth(floor, 0.5, p[1])));

  const around = (count: number, grow: number, lift: number): P3[] => loop(lin(0, 1, count).map((s) => hull.at(...cockpit(mix(s, 0.5 - 0.5 * Math.cos(s * Math.PI), 0.7), grow), lift)));
  if (!b.lo) {
    b.add({ base: 'leather', color: '#6e4128' }, tube(around(n(32), 0, 0), 0.017, 6, { closed: true }));
    // Polished rim set flush into the deck around the coaming.
    b.add('chrome', hullBand(around(n(32), 0.022, 0.0015), around(n(32), 0.034, 0.0015)), { maxLod: 0, noOcclude: true });
  }
  return both;
}

/** Closed strip between two loops. */
function hullBand(a: P3[], c: P3[]): Geo {
  const g = new Geo(), N = a.length;
  for (let i = 0; i <= N; i++) {
    const A = a[i % N], C = c[i % N], T = sub(a[(i + 1) % N], a[(i + N - 1) % N]);
    let nn = norm(cross(T, sub(C, A))); const up = nn[1] >= 0; if (!up) nn = mul(nn, -1);
    g.vertex(madd(A, nn, 0.002), nn, i * 0.05, 0); g.vertex(madd(C, nn, 0.002), nn, i * 0.05, 0.01);
    if (i) { const k = i * 2 - 2; if (up) g.quad(k, k + 2, k + 3, k + 1); else g.quad(k, k + 1, k + 3, k + 2); }
  }
  return g;
}

/** A patch lying on the hull. `map(a, c)` gives [u, t] for grid coords a, c in 0..1. */
function decalPatch(na: number, nc: number, map: (a: number, c: number) => V2, lift: number | ((a: number, c: number) => number)): Geo {
  const g = new Geo();
  for (let j = 0; j <= nc; j++) for (let i = 0; i <= na; i++) {
    const a = i / na, c = j / nc, [u, t] = map(a, c);
    const p = hull.at(u, t, typeof lift === 'number' ? lift : lift(a, c));
    g.vertex(p, hull.normal(u, t), p[2], p[1] + p[0]);
  }
  for (let j = 0; j < nc; j++) for (let i = 0; i < na; i++) {
    const k = j * (na + 1) + i;
    if (wound) g.quad(k, k + 1, k + na + 2, k + na + 1); else g.quad(k, k + na + 1, k + na + 2, k + 1);
  }
  return g;
}

function vent(b: Builder, z0: number, z1: number, t0: number, t1: number, slats: number) {
  const u0 = uAt(z0), u1 = uAt(z1);
  const map = (a: number, c: number): V2 => {
    const pinch = 1 - 0.75 * (1 - Math.sin(Math.PI * (0.06 + 0.88 * a))) ** 3;
    return [mix(u0, u1, a), mix((t0 + t1) / 2, mix(t0, t1, c), pinch)];
  };
  b.pair('void', decalPatch(b.pick(8, 4, 2), 2, map, 0.002), { noOcclude: true, maxLod: 1 });
  if (!b.hi) return;
  for (let i = 1; i <= slats; i++) {
    const a = i / (slats + 1);
    const pts = [0, 0.5, 1].map((c) => hull.at(...map(a - 0.06 * c, 0.08 + 0.84 * c), 0.004));
    b.pair('gunmetal', tube(pts, 0.0045, 4, { caps: false }), { noOcclude: true });
  }
}

type Proj = ReturnType<typeof projector>;

/** Conform a superellipse plate to the body, projected along `dir`. */
function plate(pr: Proj, c: V3, rx: number, ry: number, dir: 1 | -1, e = 3, lift = 0.003, rings = 3, segsN = 28): { g: Geo; edge: P3[]; n: V3 } {
  const n: V3 = [0, 0, -dir];
  const g = new Geo(), edge: P3[] = [];
  const at = (k: number, a: number, l: number): P3 => {
    const [x, y] = superellipse(a, rx * k, ry * k, e);
    const h = pr.hit([c[0] + x, c[1] + y, c[2] - dir * 0.5], [0, 0, dir]);
    return [c[0] + x, c[1] + y, (h ? h.p[2] : c[2]) - dir * l];
  };
  for (let j = 0; j <= rings; j++) for (let i = 0; i < segsN; i++) {
    const a = (i / segsN) * Math.PI * 2, p = at(Math.max(0.02, j / rings), a, lift);
    g.vertex(p, n, p[0], p[1]);
    if (j === rings) edge.push(p);
    if (j) {
      const A = (j - 1) * segsN + i, B = j * segsN + i, C = j * segsN + ((i + 1) % segsN), D = (j - 1) * segsN + ((i + 1) % segsN);
      if (dir < 0) g.quad(A, B, C, D); else g.quad(A, D, C, B);
    }
  }
  return { g, edge, n };
}

/** Grille opening: a body-coloured surround rises from the hull and turns in to a sunk mesh. */
function mouth(b: Builder, pr: Proj, c: V3, rx: number, ry: number, dir: 1 | -1, e: number, mat: 'primary' | 'carbonMatte' = 'primary') {
  const N = b.pick(32, 16, 10), m = plate(pr, c, rx, ry, dir, e, b.lo ? 0.012 : 0.004, b.pick(3, 2, 1), N);
  b.add({ base: 'grille', color: '#45484c' }, m.g.shade(0.85), { noOcclude: true });
  if (b.lo) return;
  // [outset in metres, lift off the hull]
  const prof: V2[] = b.hi ? [[-0.004, 0.002], [0, 0.018], [0.008, 0.024], [0.02, 0.02], [0.04, -0.004]] : [[0, 0.002], [0.004, 0.022], [0.04, -0.004]];
  const g = new Geo();
  for (let j = 0; j < prof.length; j++) for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, [x, y] = superellipse(a, rx + prof[j][0], ry + prof[j][0] * 0.8, e);
    const h = pr.hit([c[0] + x, c[1] + y, c[2] - dir * 0.5], [0, 0, dir]);
    g.vertex([c[0] + x, c[1] + y, (h ? h.p[2] : m.edge[i % N][2]) - dir * prof[j][1]], m.n, x, y);
    if (j && i) { const A = (j - 1) * (N + 1) + i - 1, B = A + N + 1; if (dir < 0) g.quad(A, B, B + 1, A + 1); else g.quad(A, A + 1, B + 1, B); }
  }
  b.add(mat, g.smoothNormals(70));
  if (b.hi) b.add('chrome', tube(m.edge.map((p) => [p[0], p[1], p[2] - dir * 0.016] as P3), 0.004, 5, { closed: true }), { noOcclude: true });
}

const SCREEN_Y = onHull(-0.575, 0)[1], SCREEN_DROP = SCREEN_Y - onHull(-0.51, 0.27)[1];

function front(b: Builder, pr: Proj) {
  // Lamps recessed inside painted brows that grow out of the front wings.
  const R = LAMP_R, LAMP = lamp();
  const brow: SurfFn = (u, v) => {
    const a = v * Math.PI * 2, k = Math.min(1, Math.max(0, u));
    // The lip rolls over the bezel, then the brow swells and tapers into the wing.
    const lipR = k < 0.1 ? mix(1.08, 1.3, Math.sin((k / 0.1) * Math.PI * 0.5)) : 1.3;
    const r = R * lipR * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.35) / 0.65) ** 2));
    return [LAMP[0] + Math.cos(a) * r + 0.04 * k, LAMP[1] + Math.sin(a) * r - 0.03 * k, LAMP[2] - 0.004 + k * 0.32];
  };
  const bs = defineSurface(brow, { wrapV: true, face: [1, 0, 0], center: [0.3, 0] });
  b.pair('primary', bs.mesh(8, 20, { us: b.hi ? [0, 0.03, 0.07, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1] : undefined }));
  for (const s of [-1, 1]) headlamp(b, flipX([LAMP[0], LAMP[1], LAMP[2] + 0.004], s), [0, 0, -1], { radius: R, housing: false, recess: 0.2 });

  // Oval mouth grille sunk inside a moulded surround.
  const gc: V3 = [0, 0.31, -1.0];
  mouth(b, pr, gc, 0.17, 0.05, 1, 2.6);
  if (b.hi) for (let i = -4; i <= 4; i++) {
    const x = i * 0.034, hh = 0.05 * (1 - (Math.abs(x) / 0.17) ** 2.6) ** (1 / 2.6);
    const pts = [-1, 0, 1].map((k) => { const y = gc[1] + k * hh, h = pr.hit([x, y, -1.5], [0, 0, 1]); return [x, y, (h?.p[2] ?? -1) - 0.009] as P3; });
    b.add({ base: 'aluminium', color: '#9a9da1' }, tube(pts, 0.004, 4, { caps: false }), { noOcclude: true });
  }

  // Low wraparound aeroscreen.
  const screen = defineSurface((u, v) => {
    const s = (u - 0.5) * 2, ax = Math.abs(s), z = -0.575 + 0.065 * ax ** 3, base = SCREEN_Y - 0.01 - SCREEN_DROP * ax * ax;
    const v1 = Math.min(1, Math.max(0, v)), hgt = 0.1 * Math.sqrt(1 - s * s * 0.9);
    return [s * 0.27, base + v1 * hgt, z + v1 * 0.045];
  }, { face: [0, 0, -1] });
  if (!b.lo) {
    b.add({ base: 'glass', opacity: 0.25, color: '#5d7482' }, screen.mesh(20, 3));
    b.add('chrome', tube(screen.line([0, 1], [1, 1], 24), 0.0065, 6), { noOcclude: true });
    b.add('rubber', tube(screen.line([0, 0.1], [1, 0.1], 20), 0.008, 5, { caps: false }), { noOcclude: true, maxLod: 0 });
  }
  vent(b, -0.8, -0.58, 6.9 / K, 7.9 / K, 6);
}

function cabin(b: Builder, pr: Proj) {
  for (const s of [-1, 1]) {
    decal(b, 'roundel', pr, [s * 0.67, 0.265, -0.03], [s, -0.1, 0], 0.2);
    decal(b, 'badge', pr, [s * 0.62, 0.3, -0.24], [s, 0.1, -0.5], 0.07);
  }
  decal(b, 'roundel', pr, [0, 0.5, -0.76], [0, 1, -0.25], 0.2, { up: [0, 0, 1] });
  if (b.hi) {
    // Walnut dash with twin instruments.
    b.add({ base: 'wood', color: '#6d3b20' }, box(0.52, 0.045, 0.04, 0.012, 1).move(0, 0.47, -0.475), { fitExempt: true });
    for (const x of [-0.15, 0.15]) {
      b.add('chrome', torus(0.019, 0.004, 16, 4).rot(Math.PI / 2).move(x, 0.47, -0.453), { fitExempt: true });
      b.add('screen', disc(0.018, 16).rot(Math.PI / 2).mapUv((_, uv) => [uv[0] / 2 + 0.5, uv[1] / 2 + 0.5]).move(x, 0.47, -0.454), { fitExempt: true });
    }
  }
}

function rear(b: Builder, pr: Proj) {
  const hitZ = (x: number, y: number) => pr.hit([x, y, 1.6], [0, 0, -1])?.p[2] ?? 0.9;
  // Paired pill tail lamps in chrome bezels, following the curve of the transom.
  for (const s of [-1, 1]) {
    const x = s * TAIL[0], y = TAIL[1], z = hitZ(x, y), slope = (hitZ(x + 0.05, y) - hitZ(x - 0.05, y)) / 0.1;
    const dir = norm([-slope * 0.8, 0.05, 1]);
    headlamp(b, madd([x, y, z], dir, 0.022), dir, { radius: 0.038, aspect: [2.3, 1], lens: { base: 'tailLens', glow: 1.3 }, bezel: 'chrome', housing: 'plasticGloss', depth: 0.06 });
  }
  decal(b, 'badge', pr, [0, 0.405, 1], [0, 0, 1], 0.07);

  // One moulded valance carries both exhausts.
  const vc: V3 = [0, 0.29, 0.98];
  mouth(b, pr, vc, 0.25, 0.055, -1, 3.2, 'carbonMatte');
  // Horizontal slats tie the valance together between the exhausts.
  if (b.hi) for (const d of [-0.022, 0, 0.022]) b.add('gunmetal', tube(lin(-0.1, 0.1, 4).map((x) => [x, vc[1] + d, hitZ(x, vc[1] + d) + 0.01] as P3), 0.005, 5), { noOcclude: true });
  for (const s of [-1, 1]) {
    const e = flipX(EXH, s);
    exhaustTip(b, e, { radius: 0.036, length: 0.1, glow: true, mount: 'gunmetal' });
    if (b.hi) b.add('chrome', lathe([[0.056, -0.02], [0.058, 0], [0.052, 0.004]], 18).rot(Math.PI / 2).move(e[0], e[1], hitZ(e[0], e[1]) + 0.012), { noOcclude: true });
  }

  // Engine-bay vent on the rear deck and gills on the haunches.
  if (!b.lo) {
    const u0 = uAt(0.57), u1 = uAt(0.88);
    const bayMap = (a: number, c: number): V2 => [mix(u0, u1, a), c * 0.11 * (0.8 + 0.2 * Math.sin(Math.PI * a))];
    b.pair('grille', decalPatch(b.pick(8, 4, 2), 3, bayMap, 0.002), { noOcclude: true });
    if (b.hi) {
      for (let i = 0; i < 7; i++) {
        const a0 = i / 7, a1 = a0 + 0.1;
        b.pair('gunmetal', decalPatch(1, 4, (a, c) => bayMap(mix(a0, a1, a), c * 0.95), (a) => 0.004 + 0.008 * a), { noOcclude: true });
      }
      b.pair('chrome', tube(lin(0, 1, 8).map((a) => hull.at(...bayMap(a, 1), 0.004)), 0.005, 4), { noOcclude: true });
    }
  }
  vent(b, 0.5, 0.86, 6.4 / K, 7.6 / K, 8);
}

// Removable bonnet and engine lid.
const LIDS: Lid[] = [[-0.9, -0.625, 0.15, 0.2], [0.53, 0.925, 0.2, 0.185]];

function body(b: Builder) {
  const hullGeo = shell(b), pr = projector(hullGeo);
  front(b, pr); cabin(b, pr); rear(b, pr);
  lidFasteners(b, pr, LIDS);
  if (rimCache.size > 5000) rimCache.clear();
}

const both = (p: V3): V3[] => [flipX(p, -1), p];
export const quayside: KartSpec = {
  id: 'quayside',
  body,
  wheels: { style: 'classic', radius: 0.235, rearRadius: 0.255, width: 0.22, rearWidth: 0.27, track: 0.63, rearTrack: 0.625, maxSteer: 0.3 },
  get anchors() { return { headlights: both(lamp()), taillights: both(TAIL), exhausts: both(EXH), liftPoints: [...both(LIFT[0]), ...both(LIFT[1])] }; },
  headlamps: false, tailbar: false, exhausts: false,
  seat: { back: 'notched', height: 0.6, mat: { base: 'leather', color: '#6e4128' }, shell: { base: 'leather', color: '#4a2c1c', roughness: 0.5 } },
  glider: { mount: MOUNT, podLength: 0.34, pod: 'primary', fairing: 'primary' },
  suspension: { inner: 0.36, rearInner: 0.39, spread: 0.1 },
  lids: LIDS,
  grime: 0.3,
  undertray: { halfWidth: 0.5, front: -0.86, rear: 0.9, noseWidth: 0.26, tailWidth: 0.3 },
};
