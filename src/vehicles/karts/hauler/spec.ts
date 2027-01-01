/**
 * Container Hauler: a stubby port tractor in miniature. Corrugated container modules with
 * corner castings sit on a heavy chassis under a girder roll hoop.
 */
import {
  Geo, bolt, box, corrugated, cross, cyl, decal, disc, extrude, fillet, headlamp, isHero, lathe, linspace, mix, poly, projector, recess, slab, smooth, surface, sweep, torus, tube,
  type Builder, type KartSpec, type MaterialRef, type P3, type PartOpts, type V2, type V3,
} from '../kit';

const SKIN: MaterialRef = { base: 'primaryIndustrial', roughness: 0.34, metalness: 0.25, clearcoat: 0.4 };
const EDGE: MaterialRef = { base: 'primaryIndustrial', color: '#d0d0d0', roughness: 0.36 };
/** Chassis, guards, gantries and bands carry the racer's livery. */
const LIVERY: MaterialRef = { base: 'secondaryIndustrial', roughness: 0.36 };
const TRIM: MaterialRef = 'trimIndustrial';
const FRAME: MaterialRef = { base: 'secondaryIndustrial', slot: 'fixed', color: '#3a3d42', roughness: 0.55 };
const GALV: MaterialRef = 'galvanised';
const HAZARD: MaterialRef = { base: 'hazard', color: '#f2b400', roughness: 0.5, clearcoat: 0.1 };
const both = (p: V3): V3[] => [[-p[0], p[1], p[2]], p];
const NEAR: PartOpts = { maxLod: 1 }, FINE: PartOpts = { maxLod: 0, noOcclude: true };

/** Block spanning two corners; bevelled up close only. */
function blk(b: Builder, a: V3, c: V3, r = 0.008): Geo {
  return box(Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1]), Math.abs(c[2] - a[2]), b.hi ? r : 0, 1).move((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2);
}
const quad = (x0: number, y0: number, x1: number, y1: number): V2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const chamfer = (x0: number, y0: number, x1: number, y1: number, c: number): V2[] =>
  [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]];
const bev = (b: Builder, v: number) => ({ bevel: b.hi ? v : 0, steps: 1 });
/** Plate in XY extruded from z0 to z1. */
const plate = (b: Builder, o: readonly V2[], z0: number, z1: number, holes: V2[][] = [], r = 0.006) => extrude(o, z1 - z0, { ...bev(b, r), holes }).move(0, 0, z0);
const outline = (o: readonly V2[], z: number): P3[] => o.map(([x, y]) => [x, y, z]);

type Facing = readonly [V3, V3];
const SIDE: Facing = [[0, 0, -1], [1, 0, 0]], ROOF: Facing = [[0, 0, 1], [0, 1, 0]], FORE: Facing = [[-1, 0, 0], [0, 0, -1]], AFT: Facing = [[1, 0, 0], [0, 0, 1]];
/** Corrugated sheet centred at `c`. */
function sheet(b: Builder, w: number, h: number, c: V3, [dir, n]: Facing, pitch = 0.13): Geo {
  // Grime gathers toward the lower edge.
  return corrugated(w, h, b.hi ? pitch : pitch * 1.4, 0.022).frame(dir, cross(n, dir), n, c).shade((p) => mix(0.7, 1, smooth(0.18, 0.4, p[1])));
}

// Three-by-five stencil glyphs, one bit row per string.
const GLYPHS: Record<string, string> = { S: '111100111001111', G: '111100101101111', T: '111010010010010', U: '101101101101111', 2: '111001111100111', 4: '101101111001001', 0: '111101101101111' };
/** Stencilled lettering starting at `o`, running along `right`. */
function stencil(b: Builder, text: string, o: V3, right: V3, n: V3, px = 0.008) {
  if (!b.hi) return;
  const up = cross(n, right), g = new Geo();
  const P = (i: number, j: number): P3 => [0, 1, 2].map((k) => o[k] + right[k] * i * px + up[k] * j * px) as P3;
  [...text].forEach((ch, c) => {
    const bits = GLYPHS[ch]; if (!bits) return;
    for (let r = 0; r < 5; r++) for (let i = 0; i < 3; i++) if (bits[r * 3 + i] === '1') {
      const x = c * 4 + i, y = 4 - r;
      g.merge(poly([P(x, y), P(x + 0.9, y), P(x + 0.9, y + 0.9), P(x, y + 0.9)], n));
    }
  });
  b.add({ base: 'plastic', color: '#d8d4c8', roughness: 0.6 }, g, FINE);
}
/** Small, sharp bare-metal chips along the edge from `a` to `c`, gathered toward its ends. */
function chips(b: Builder, a: V3, c: V3, n: V3, count: number, seed: number, size = 0.012, extra = false) {
  const hero = isHero();
  if (!b.hi || (extra && !hero)) return;
  const g = new Geo(), d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], L = Math.hypot(...d), t = d.map((v) => v / L) as P3, s = cross(n, t);
  const rnd = (i: number) => { const v = Math.sin(seed * 91.7 + i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < (hero ? count * 2 : count); i++) {
    const e = rnd(i) ** 2.2 * 0.45, u = (i % 2 ? 1 - e : e) * L, l = size * (0.4 + rnd(i + 50) * 0.9), w = size * (0.2 + rnd(i + 90) * 0.3);
    const off = (rnd(i + 130) - 0.5) * size * 0.6;
    const P = (x: number, y: number): P3 => [0, 1, 2].map((k) => a[k] + t[k] * (u + x) + s[k] * (y + off)) as P3;
    g.merge(poly(hero ? [P(-l, 0), P(-l * 0.4, w), P(0, w * 0.35), P(l * 0.45, w * 0.9), P(l, -w * 0.1), P(l * 0.2, -w), P(-l * 0.5, -w * 0.6)] : [P(-l, 0), P(-l * 0.3, w), P(l * 0.5, w * 0.7), P(l, -w * 0.2), P(0, -w)], n));
  }
  b.add({ base: 'steel', color: '#8a8680', roughness: 0.45, metalness: 0.5 }, g, FINE);
}

/** Container corner casting with oval apertures. */
function casting(b: Builder, c: V3, end: 1 | -1, up = true) {
  if (b.lo) return;
  const w = 0.066, h = 0.062;
  b.pair(EDGE, box(w, h, w, b.hi ? 0.01 : 0, 1).move(c));
  if (!b.hi) return;
  const hole = (n: V3, k: number) => b.pair('void', disc(0.016, 8).scale(1, 1, 0.6).orient([0, 1, 0], n, [c[0] + n[0] * (k + 0.001), c[1] + n[1] * (k + 0.001), c[2] + n[2] * (k + 0.001)]), FINE);
  hole([1, 0, 0], w / 2); hole([0, 0, end], w / 2);
  if (up) hole([0, 1, 0], h / 2);
}

/** Straight member with a chamfered rectangular section. */
function girder(b: Builder, p: V3, q: V3, w: number, d: number, up: V3 = [0, 0, 1]): Geo {
  const s = b.hi ? chamfer(-w / 2, -d / 2, w / 2, d / 2, Math.min(w, d) * 0.2) : quad(-w / 2, -d / 2, w / 2, d / 2);
  return sweep([p, q], 0, 0, { profile: s, flat: true, up });
}
const bent = (pts: V3[], r: number, n = 8) => tube(fillet(pts, 0.05, 3) as unknown as V3[], r, n, { caps: false });

/** Opening sunk behind the plane z = `z`. */
function sink(b: Builder, o: readonly V2[], z: number, into: number, depth: number, floor: MaterialRef = 'grille') {
  if (b.lo) { b.add('void', poly(outline(o, z - into * 0.006), [0, 0, -into])); return; }
  const r = recess(outline(o, z), [0, 0, into], depth, 0.95);
  b.add(FRAME, r.walls); b.add(floor, r.floor.shade(0.7));
}

/** Work lamp recessed in a square housing whose face is centred at `c`. */
function workLamp(b: Builder, c: V3, dir: 1 | -1, w: number, h: number, lens: MaterialRef) {
  const iw = w / 2 - 0.016, ih = h / 2 - 0.016, rad = ih * 0.98;
  headlamp(b, [c[0], c[1], c[2] - dir * (b.lo ? 0 : 0.016)], [0, 0, dir], { radius: rad, aspect: [(iw * 0.98) / rad, 1], housing: false, bezel: dir > 0 ? 'gunmetal' : 'steel', lens });
  if (b.lo) return;
  const box2 = (x: number, y: number, k: number) => (b.hi ? chamfer(c[0] - x, c[1] - y, c[0] + x, c[1] + y, k) : quad(c[0] - x, c[1] - y, c[0] + x, c[1] + y));
  const inner = box2(iw, ih, 0.012), z0 = dir > 0 ? c[2] - 0.07 : c[2];
  b.add(FRAME, plate(b, box2(w / 2, h / 2, 0.018), z0, z0 + 0.07, [inner]));
  sink(b, inner, c[2], -dir, 0.04, 'plastic');
}

// ---------------- layout ----------------
const FRONT = -0.97, REAR = 0.97, W = 0.4, TOP = 0.63;
const LAMP: V3 = [0.295, 0.455, FRONT - 0.045];
const TAIL_L: V3 = [0.32, 0.4, REAR + 0.042];
const EXH: V3 = [0.105, 0.272, 1.035];
const POD = { x0: 0.42, x1: 0.765, y0: 0.17, y1: 0.515, z0: -0.3, z1: 0.3 };

function chassis(b: Builder) {
  b.pair(FRAME, blk(b, [0.26, 0.15, FRONT + 0.05], [0.33, 0.25, REAR - 0.05], 0));
  b.add(FRAME, blk(b, [-0.33, 0.11, -0.86], [0.33, 0.15, 0.5], 0));
  // Cockpit walls, trimmed with galvanised sills.
  b.pair(LIVERY, blk(b, [0.33, 0.13, -0.48], [0.425, 0.48, 0.5], 0));
  b.pair(GALV, blk(b, [0.325, 0.48, -0.47], [0.42, 0.5, 0.5], 0.006));
  b.pair({ base: 'rubber', color: '#2e2f32' }, blk(b, [0.322, 0.2, -0.34], [0.332, 0.45, 0.4], 0), FINE);
  b.add(FRAME, blk(b, [-0.4, 0.435, -0.5], [0.4, 0.51, -0.455], 0.008));
}

function hood(b: Builder) {
  const z0 = FRONT + 0.05, z1 = -0.49, y0 = 0.17, zm = (z0 + z1) / 2, L = z1 - z0, R = 0.04;
  if (b.lo) { b.add(SKIN, blk(b, [-W, y0, FRONT], [W, TOP, z1])); return; }
  // Hollow core over the footwell.
  b.add(SKIN, blk(b, [-W + 0.018, 0.455, z0], [W - 0.018, TOP - 0.018, z1], 0));
  b.pair(SKIN, blk(b, [0.25, y0 + 0.02, z0], [W - 0.018, 0.46, z1], 0));
  b.add(FRAME, blk(b, [-0.26, y0, -0.88], [0.26, 0.46, -0.82], 0));
  b.pair(SKIN, sheet(b, L - R, TOP - y0 - 2 * R, [W - 0.019, (y0 + TOP) / 2, zm - R / 2 + 0.01], SIDE));
  b.pair(SKIN, sheet(b, L - R, 0.26, [0.235, TOP - 0.019, zm - R / 2 + 0.01], ROOF));
  b.add(LIVERY, blk(b, [-0.12, TOP - 0.02, z0 - 0.005], [0.12, TOP + 0.008, z1 - 0.03], 0.006));
  b.pair(LIVERY, blk(b, [W - R, y0, z0], [W, y0 + R, z1], 0));
  b.pair(EDGE, blk(b, [W - R, TOP - R, z0], [W, TOP, z1], 0.006));
  b.add(EDGE, blk(b, [-W + 0.01, TOP - R, z1 - R], [W - 0.01, TOP + 0.001, z1 + 0.001], 0.006));
  b.pair(EDGE, blk(b, [W - R, y0 + R, z1 - R], [W, TOP - R, z1], 0.006));
  casting(b, [W - 0.028, TOP - 0.026, z1 - 0.028], 1);
  casting(b, [W - 0.028, TOP - 0.026, FRONT + 0.028], -1);
  // Livery chevron on the hood cheeks.
  b.pair(LIVERY, slab([[-0.74, 0.27], [-0.62, 0.27], [-0.56, 0.55], [-0.68, 0.55]], W - 0.02, W + 0.002, bev(b, 0.004)));
}

function nose(b: Builder) {
  const grille = chamfer(-0.185, 0.34, 0.185, 0.56, 0.03);
  if (!b.lo) b.add(EDGE, plate(b, chamfer(-W - 0.004, 0.17, W + 0.004, TOP + 0.004, 0.035), FRONT, FRONT + 0.07, [grille], 0.01));
  sink(b, grille, FRONT + 0.002, 1, 0.055);
  const n = b.pick(5, 3, 0);
  for (let i = 1; i <= n; i++) b.add({ base: 'galvanised', color: '#7d8185' }, box(0.37, 0.012, 0.03, 0).rot(0.6).move(0, 0.34 + (0.22 * i) / (n + 1), FRONT + 0.028), { noOcclude: true });
  b.add(LIVERY, blk(b, [-0.014, 0.34, FRONT + 0.012], [0.014, 0.56, FRONT + 0.04], 0.004), FINE);
  for (const l of both(LAMP)) workLamp(b, b.lo ? [l[0], l[1], FRONT - 0.008] : l, -1, 0.17, 0.135, 'headlamp');
  // Hazard bumper on chassis horns, with tow eyes.
  const bz = -1.05;
  b.add(HAZARD, plate(b, chamfer(-0.55, 0.17, 0.55, 0.29, 0.03), bz, bz + 0.085, [], 0.01).scaleUv(0.7));
  b.pair(FRAME, blk(b, [0.26, 0.185, bz + 0.07], [0.34, 0.275, FRONT + 0.1], 0), NEAR);
  // Scrapes along the bumper face.
  chips(b, [-0.5, 0.275, bz - 0.0015], [0.5, 0.27, bz - 0.0015], [0, 0, -1], 9, 1, 0.02);
  chips(b, [-0.5, 0.19, bz - 0.0015], [0.5, 0.2, bz - 0.0015], [0, 0, -1], 7, 2, 0.018);
  if (b.hi) for (const s of [-1, 1]) {
    b.add(GALV, blk(b, [s * 0.3 - 0.032, 0.2, bz - 0.012], [s * 0.3 + 0.032, 0.26, bz + 0.01], 0.005), FINE);
    b.add({ base: 'caliper', color: '#b8352a' }, torus(0.022, 0.007, 12, 5).rot(Math.PI / 2).move(s * 0.3, 0.215, bz - 0.02), FINE);
    for (const x of [0.47, 0.12]) bolt(b, [s * x, 0.23, bz], [0, 0, -1], 0.01);
  }
}

function pods(b: Builder) {
  const { x0, x1, y0, y1, z0, z1 } = POD, R = 0.04, I = 0.018, L = z1 - z0, H = y1 - y0, D = x1 - x0, ym = (y0 + y1) / 2, zm = (z0 + z1) / 2, xm = (x0 + x1) / 2;
  if (b.lo) b.pair(SKIN, blk(b, [x0, y0, z0], [x1, y1, z1]));
  else {
    b.pair(SKIN, blk(b, [x0, y0 + 0.01, z0 + I], [x1 - I, y1 - I, z1 - I], 0));
    b.pair(SKIN, sheet(b, L - 2 * R + 0.01, H - 2 * R + 0.01, [x1 - I - 0.001, ym, zm], SIDE));
    b.pair(SKIN, sheet(b, D - R, H - 2 * R + 0.01, [xm - R / 2, ym, z0 + I + 0.001], FORE));
    b.pair(SKIN, sheet(b, D - R, H - 2 * R + 0.01, [xm - R / 2, ym, z1 - I - 0.001], AFT));
    b.pair(SKIN, sheet(b, L - 2 * R + 0.01, D - R, [xm - R / 2, y1 - I - 0.001, zm], ROOF));
    b.pair(LIVERY, blk(b, [x0, y0, z0], [x1, y0 + R, z1], 0));
    b.pair(EDGE, blk(b, [x1 - R, y1 - R, z0], [x1, y1, z1], 0.006));
    for (const z of [z0, z1 - R]) {
      b.pair(EDGE, blk(b, [x0, y1 - R, z], [x1 - R, y1, z + R], 0));
      b.pair(EDGE, blk(b, [x1 - R, y0 + R, z], [x1, y1 - R, z + R], 0.006));
    }
    for (const [z, e] of [[z0 + 0.028, -1], [z1 - 0.028, 1]] as const) { casting(b, [x1 - 0.028, y1 - 0.026, z], e); casting(b, [x1 - 0.028, y0 + 0.026, z], e, false); }
    for (const z of [-0.17, 0.17]) b.pair(FRAME, blk(b, [0.3, 0.13, z - 0.03], [0.7, y0 + 0.005, z + 0.03], 0));
    b.pair(GALV, bent([[x1 - 0.03, 0.25, -0.27], [0.782, 0.235, -0.21], [0.782, 0.235, 0.21], [x1 - 0.03, 0.25, 0.27]], 0.016), { noOcclude: true });
  }
  // Livery number board over the ribs.
  b.pair(LIVERY, slab([[-0.22, 0.275], [0.2, 0.275], [0.23, 0.455], [-0.19, 0.455]], x1 - 0.02, x1 + 0.012, bev(b, 0.005)));
  for (const s of [-1, 1]) {
    const x = s * (x1 + 0.0135), r: V3 = [0, 0, -s], n: V3 = [s, 0, 0], at = (d: number, y: number): V3 => [x, y, -s * d];
    stencil(b, 'SGTU', at(0.02, 0.39), r, n, 0.009);
    stencil(b, '2400', at(0.02, 0.325), r, n, 0.009);
    chips(b, [s * (x1 + 0.0015), y1 - 0.02, z0 + 0.05], [s * (x1 + 0.0015), y1 - 0.02, z1 - 0.05], n, 6, 3 + s);
    chips(b, [s * (x1 + 0.0015), y0 + 0.02, z0 + 0.05], [s * (x1 + 0.0015), y0 + 0.02, z1 - 0.05], n, 6, 7 + s);
  }
  b.pair(LIVERY, blk(b, [x0, y1 - 0.01, z0 + R], [x0 + 0.07, y1 + 0.004, z1 - R], 0.004), NEAR);
  if (b.hi) for (const s of [-1, 1]) for (const [z, y] of [[-0.2, 0.29], [0.19, 0.29], [0.21, 0.44], [-0.18, 0.44]]) bolt(b, [s * (x1 + 0.012), y, z], [s, 0, 0], 0.007);
}

/** Angular mudguard tied back to the body. */
function guard(b: Builder, z: number, r: number, x0: number, x1: number, rear: boolean) {
  const R = r + 0.04;
  const arc = (k: number): V2[] => {
    const h = r + k, e = k * 0.98;
    return rear
      ? [[z - e * 0.92, r + k * 0.62], [z - 0.13, h], [z + 0.15, h], [z + e * 0.93, r + k * 0.5], [z + e, r + 0.03]]
      : [[z - k * 0.78, r + k * 0.7], [z - 0.13, h], [z + 0.13, h], [z + e * 0.92, r + k * 0.62], [z + e, r + 0.12]];
  };
  const A = arc(R), B = arc(R - 0.022);
  b.pair(LIVERY, slab([...A, ...B.slice().reverse()], x0, x1, bev(b, 0.005)));
  if (!b.lo) {
    // Side cheek over the crown.
    const C = arc(R - 0.06);
    b.pair(LIVERY, slab([A[1], A[2], A[3], C[3], C[2], C[1]], x1 - 0.004, x1 + 0.008, bev(b, 0.003)));
    b.pair(SKIN, blk(b, [x0 + 0.1, r + R - 0.004, z - 0.125], [x1 - 0.1, r + R + 0.005, z + 0.125], 0.003), FINE);
    // Pressed ribs running down the sloped ends.
    for (const x of [x0 + 0.09, x1 - 0.09]) for (const [i, j] of rear ? [[2, 3], [3, 4], [0, 1]] : [[0, 1], [2, 3]]) {
      const dz = A[j][0] - A[i][0], dy = A[j][1] - A[i][1], l = Math.hypot(dz, dy);
      const P = (k: number): V3 => [x, mix(A[i][1], A[j][1], k) + (dz / l) * 0.004, mix(A[i][0], A[j][0], k) - (dy / l) * 0.004];
      b.pair(LIVERY, girder(b, P(0.12), P(0.88), 0.03, 0.014, [0, dz / l, -dy / l]), { noOcclude: true });
    }
  }
  // Bracket plate from the core out under the guard.
  const top = r + R - 0.015;
  b.pair(FRAME, plate(b, [[W - 0.01, 0.34], [x0 + 0.03, top - 0.05], [x0 + 0.1, top], [x0, top], [W - 0.01, 0.46]], z - 0.08, z + 0.08), NEAR);
  if (!rear) return;
  const fz = A[4][0] - 0.012;
  // Moulded rubber flap that bows outward toward its hem.
  const flap = (u: number, v: number, l = 0): P3 => [mix(x0 + 0.01, x1 - 0.01, u), mix(r + 0.05, 0.08, v), fz + 0.035 * v * v + 0.012 * Math.sin(Math.PI * u) * v + l];
  const RUBBER: MaterialRef = { base: 'rubber', color: '#303032', roughness: 0.85 };
  b.pair(RUBBER, surface((u, v) => flap(u, v), 6, 4, { face: [0, 0, 1] }).doubleSided());
  if (b.hi) for (const v of [0.35, 0.5, 0.65]) b.pair(RUBBER, tube(linspace(0.1, 0.9, 4).map((u) => flap(u, v, 0.003)), 0.005, 4, { caps: false }), FINE);
  b.pair(GALV, blk(b, [x0, r + 0.01, fz - 0.012], [x1, r + 0.045, fz + 0.014], 0.003), NEAR);
  b.pair(TRIM, surface((u, v) => flap(mix(0.12, 0.88, u), mix(0.78, 0.9, v), 0.003), 4, 1, { face: [0, 0, 1] }), FINE);
}

function rear(b: Builder) {
  const y0 = 0.18, y1 = 0.47, z0 = 0.5, z1 = REAR - 0.04;
  b.add(SKIN, blk(b, [-0.4, y0, z0], [0.4, y1, b.lo ? REAR : z1], 0.01));
  b.add(LIVERY, blk(b, [-0.165, y1 - 0.005, z0], [0.165, 0.492, z1], 0.006));
  if (!b.lo) {
    // Tread-plate walkway down the tail channel, corrugated lockers alongside.
    b.add({ base: 'perforated', color: '#6f7378' }, blk(b, [-0.12, 0.49, z0 + 0.06], [0.12, 0.497, z1 - 0.04], 0).scaleUv(1.6), { noOcclude: true });
    b.pair(SKIN, sheet(b, z1 - z0 - 0.06, 0.22, [0.282, y1 - 0.002, (z0 + z1) / 2 + 0.02], ROOF));
    b.pair(EDGE, blk(b, [0.39, y0, z0], [0.425, 0.492, z1 + 0.005], 0));
    b.pair(SKIN, sheet(b, 0.3, 0.2, [0.423, 0.33, 0.74], SIDE));
  }
  // Tail plate: recessed exhaust bay between two lamp housings.
  const open = chamfer(-0.2, 0.205, 0.2, 0.34, 0.025);
  if (!b.lo) {
    b.add(EDGE, plate(b, chamfer(-0.43, 0.17, 0.43, 0.495, 0.035), z1, REAR, [open]));
    casting(b, [0.402, 0.47, REAR - 0.028], 1);
    casting(b, [0.402, 0.197, REAR - 0.028], 1, false);
  }
  sink(b, open, REAR - 0.002, -1, 0.04);
  for (const s of [-1, 1]) {
    // Heavy oval outlets in the bay, with heat staining on the plate above them.
    const [x, y, z] = [s * EXH[0], EXH[1], EXH[2]], put = (g: Geo) => g.rot(Math.PI / 2).scale(1.25, 0.9, 1).move(x, y, z);
    b.add('heatTint', put(lathe([[0.04, -0.12], [0.04, -0.06], [0.046, -0.03], [0.046, 0], [0.038, 0]], 16).mapUv((p, uv) => [uv[0], 0.9 + p[1] * 7])));
    if (!b.lo) {
      b.add('boostGlow', put(disc(0.038, 14).move(0, -0.04, 0)));
      b.add('castMetal', put(lathe([[0.038, 0], [0.038, -0.05]], 14)));
      b.add(GALV, put(lathe([[0.058, -0.12], [0.058, -0.085], [0.04, -0.08]], 16)));
    }
    if (b.hi) b.add({ base: 'heatTint', color: '#6a5a50' }, disc(0.05, 12).scale(1.3, 1, 0.2).rot(Math.PI / 2).mapUv((_, uv) => [uv[0], 0.3 + uv[1] * 0.3]).move(x, 0.35, REAR + 0.002), FINE);
  }
  for (const l of both(TAIL_L)) workLamp(b, b.lo ? [l[0], l[1], REAR + 0.008] : l, 1, 0.17, 0.115, 'tailLens');
  // Corrugation carried across the tail between and below the lamps.
  if (!b.lo) {
    b.add(SKIN, sheet(b, 0.44, 0.1, [0, 0.41, REAR], AFT, 0.11));
    for (const s of [-1, 1]) b.add(SKIN, sheet(b, 0.15, 0.11, [s * 0.29, 0.27, REAR], AFT, 0.075));
  }
  chips(b, [-0.42, 0.16, REAR + 0.0415], [0.42, 0.16, REAR + 0.0415], [0, 0, 1], 6, 11, 0.012);
  chips(b, [-0.42, 0.12, REAR + 0.0415], [0.42, 0.12, REAR + 0.0415], [0, 0, 1], 6, 12, 0.012, true);
  chips(b, [-0.42, 0.1715, REAR + 0.03], [0.42, 0.1715, REAR + 0.03], [0, 1, 0], 5, 13, 0.012, true);
  chips(b, [-0.36, 0.482, REAR + 0.0015], [0.36, 0.482, REAR + 0.0015], [0, 0, 1], 5, 14, 0.012, true);
  // Underrun bar.
  b.add(HAZARD, plate(b, chamfer(-0.45, 0.11, 0.45, 0.17, 0.015), REAR - 0.03, REAR + 0.04).scaleUv(0.6));
  b.pair(FRAME, blk(b, [0.26, 0.15, REAR - 0.12], [0.33, 0.2, REAR], 0), NEAR);
}

/** Roll hoop with a slim, raised crossbar that leaves low racers in view. */
const GZ = 0.6, GD = 0.06, BAR = 1.1;
const OUTER: V2[] = [[0.47, 0.36], [0.54, 0.6], [0.55, BAR - 0.1], [0.45, BAR]], INNER: V2[] = [[0.4, 0.36], [0.48, 0.61], [0.505, BAR - 0.115], [0.43, BAR - 0.04]];
function hoop(b: Builder) {
  const flip = (o: readonly V2[]): V2[] => o.map(([x, y]) => [-x, y]);
  const O = [...OUTER, ...flip(OUTER).reverse()], I = [...INNER, ...flip(INNER).reverse()];
  const opts: PartOpts = { tag: 'hoop' };
  b.add(LIVERY, plate(b, [...O, ...I.slice().reverse()], GZ, GZ + GD, [], 0.008), opts);
  // Tubular back stays and mounting feet.
  b.pair(GALV, tube([[0.52, 0.86, GZ + GD - 0.02], [0.4, 0.5, 0.94]], 0.017, 10));
  b.pair(FRAME, blk(b, [0.365, 0.47, 0.9], [0.44, 0.53, 0.965], 0.01), NEAR);
  b.pair(FRAME, slab([[GZ - 0.06, 0.34], [GZ + GD + 0.08, 0.34], [GZ + GD + 0.02, 0.46], [GZ - 0.02, 0.46]], 0.385, 0.48, bev(b, 0.008)), NEAR);
  if (b.hi) for (const s of [-1, 1]) for (const [x, y] of [[0.46, 0.52], [0.48, 0.57]]) bolt(b, [s * x, y, GZ + GD], [0, 0, 1], 0.009);
  // Amber beacon on the crossbar and marker lamps at the shoulders.
  b.add(FRAME, cyl(0.035, 0.015, { radial: 12, bevel: 0 }).move(0, BAR - 0.002, GZ + GD / 2), { ...opts, maxLod: 1 });
  b.add({ base: 'amber', pattern: 'plain', glow: 0.6 }, lathe([[0.028, 0], [0.026, 0.03], [0.015, 0.045], [0, 0.048]], 12).move(0, BAR + 0.012, GZ + GD / 2), { ...opts, noOcclude: true });
  if (!b.lo) b.pair('led', poly(outline(quad(0.3, BAR - 0.03, 0.4, BAR - 0.012), GZ - 0.002), [0, 0, -1]), { ...opts, noOcclude: true });
}

function cabin(b: Builder) {
  if (!b.hi) return;
  // Tilted gauge cluster to the right of the column.
  const tilt = (g: Geo) => g.rot(-0.45).move(0.17, 0.54, -0.505);
  b.add(FRAME, tilt(box(0.2, 0.085, 0.04, 0.01, 1)));
  b.add({ base: 'screen', color: '#e8a030' }, tilt(poly(outline(quad(-0.085, -0.03, 0.085, 0.03), 0.022), [0, 0, 1], (p) => [p[0] / 0.17 + 0.5, p[1] / 0.06 + 0.5])), FINE);
  b.add(GALV, bent([[-0.33, TOP - 0.01, -0.56], [-0.31, TOP + 0.05, -0.56], [-0.15, TOP + 0.05, -0.56], [-0.13, TOP - 0.01, -0.56]], 0.012, 6), FINE);
}

function body(b: Builder) {
  const start = b.recs.length;
  chassis(b); hood(b); nose(b); pods(b); rear(b); hoop(b); cabin(b);
  guard(b, -0.625, 0.26, 0.505, 0.785, false);
  guard(b, 0.625, 0.27, 0.49, 0.79, true);
  const pr = projector(...b.recs.slice(start).map((r) => r.geo));
  for (const s of [-1, 1]) decal(b, 'roundel', pr, [s * 0.777, 0.365, s * 0.085], [s, 0, 0], 0.155);
  decal(b, 'roundel', pr, [0, TOP, -0.72], [0, 1, 0], 0.17, { up: [0, 0, 1] });
  decal(b, 'badge', pr, [0, 0.598, FRONT], [0, 0, -1], 0.055);
}

export const hauler: KartSpec = {
  id: 'hauler',
  body,
  wheels: { style: 'steel', radius: 0.26, rearRadius: 0.27, width: 0.27, rearWidth: 0.3, track: 0.65, rearTrack: 0.645, rim: 0.58, lugs: true, spokes: 6, face: LIVERY, lip: GALV, maxSteer: 0.28 },
  anchors: { headlights: both(LAMP), taillights: both(TAIL_L), exhausts: both(EXH), liftPoints: [...both([0.3, TOP + 0.005, -0.66]), ...both([0.62, POD.y1 + 0.004, 0.1])] },
  headlamps: false, tailbar: false, exhausts: false, liftPoints: GALV,
  seat: { back: 'notched', height: 0.6, mat: { base: 'leather', color: '#55585e' }, shell: 'carbon' },
  steering: { rim: { base: 'rubber', color: '#28282a' }, spokes: GALV, marker: 'primary' },
  suspension: { inner: 0.3, spread: 0.11, upper: 0.09, arm: GALV, spring: 'primary' },
  undertray: { y: 0.085, halfWidth: 0.4, front: -0.9, rear: 0.9, noseWidth: 0.3, tailWidth: 0.3, mat: FRAME },
  glider: { mount: [0.27, 0.5, 0.81], strutZ: 0.78, podLength: 0.28, pod: LIVERY, fairing: SKIN, sail: { base: 'sail', slot: 'secondary' }, tip: { base: 'sail', slot: 'primary' } },
  foils: { mat: { base: 'steel', color: '#b4b8bc' }, accent: { base: 'hazard', pattern: 'paint', color: '#e0a020' }, reach: 0.32 },
  motion: { gain: 1.2, lag: 0.12 },
  finish: 'work',
  grime: 0.4,
};
