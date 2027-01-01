/**
 * Breezeblock: a featherweight open-frame buggy. Cast lattice panels after 1960s estate
 * ventilation blocks are bolted over an exposed aluminium spaceframe.
 */
import {
  Geo, bolt, box, cross, cyl, decal, detailLevel, disc, exact, exhaustTip, extrude, fillet, headlamp, joined, loft, madd, mix, mix3, norm, panels, poly, projector, recess, sphere, sub, superellipse, sweep,
  type Builder, type KartSpec, type MaterialRef, type P3, type PartOpts, type V2, type V3,
} from '../kit';
import { Frame, bent, face, lattice, rod, type Lattice, type LatticeOpts } from './lattice';

/** Satin powder coat in the livery colour. */
const COAT: MaterialRef = { base: 'primary', roughness: 0.4, metalness: 0, clearcoat: 0.55 };
const ACCENT: MaterialRef = { base: 'secondary', roughness: 0.38, metalness: 0, clearcoat: 0.6 };
const ALU: MaterialRef = { base: 'aluminium', color: '#c9ccd0', roughness: 0.3 };
const WELD: MaterialRef = { base: 'steel', color: '#a7a39c', roughness: 0.42 };
const LUG: MaterialRef = { base: 'gunmetal', color: '#5d6168', roughness: 0.38 };
const DARK: MaterialRef = { base: 'plastic', color: '#34373c', roughness: 0.6 };
const LINER: MaterialRef = { base: 'grille', color: '#2a2c30' };
const HOLE: MaterialRef = { color: '#1c1d20', roughness: 0.8 };
const MATS = { tube: ALU, weld: WELD, lug: LUG };
const NEAR: PartOpts = { maxLod: 1 }, FINE: PartOpts = { maxLod: 0, noOcclude: true };
const both = (p: V3): V3[] => [[-p[0], p[1], p[2]], p];
const flip = (p: V3, s: number): P3 => [p[0] * s, p[1], p[2]];

const blk = (b: Builder, c: V3, w: number, h: number, d: number, r = 0.008) => box(w, h, d, b.hi ? r : 0, 1).move(c);
const along = (g: Geo, at: V3, dir: V3) => g.orient([0, 1, 0], dir, at);
const bev = (b: Builder, v = 0.005) => ({ bevel: b.hi ? v : 0, steps: 1 });

/** Chamfered bar section for panel surrounds. */
function bar(b: Builder, pts: readonly V3[], w: number, d: number, up: V3 | ((t: number, p: P3) => V3), closed = false): Geo {
  const c = Math.min(w, d) * 0.3;
  const profile: V2[] = b.hi ? [[w, -d + c], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c], [-w, -d + c], [-w + c, -d], [w - c, -d]] : [[w, -d], [w, d], [-w, d], [-w, -d]];
  return sweep(pts, 0, 0, { profile, up, closed, flat: true });
}

/** Framed lattice panel. Returns the lattice for placing other parts. */
function panel(b: Builder, q: readonly [V3, V3, V3, V3], o: LatticeOpts, x: { pair?: boolean; liner?: number; frame?: MaterialRef | false; mat?: MaterialRef; w?: number } = {}): Lattice {
  const depth = o.depth ?? 0.028, L = lattice(b.lod, q, { ...o, depth });
  const put = (m: MaterialRef, g: Geo, p: PartOpts = {}) => (x.pair ? b.pair(m, g, p) : b.add(m, g, p));
  put(x.mat ?? COAT, L.skin, { tag: 'lattice' });
  if (L.holes.triangles) put(HOLE, L.holes, { tag: 'lattice', noOcclude: true, noAo: true });
  if (x.liner && !b.lo) put(LINER, poly([L.map(0, 0, -x.liner), L.map(1, 0, -x.liner), L.map(1, 1, -x.liner), L.map(0, 1, -x.liner)], o.out, (p) => [p[0] + p[2], p[1] + p[2]]));
  if (x.frame !== false) {
    const n = L.normal(0.5, 0.5), w = x.w ?? 0.014;
    put(x.frame ?? COAT, bar(b, q.map((p) => madd(p, n, -depth / 2 + 0.003)), w, depth / 2 + 0.006, n, true));
  }
  return L;
}

/** Solid sheet between four corners, with a little thickness. */
function sheet(b: Builder, q: readonly V3[], out: V3, t = 0.012): Geo {
  const g = new Geo(), c = q.reduce<P3>((s, p) => madd(s, p, 0.25), [0, 0, 0]);
  let n = norm(cross(sub(q[1], q[0]), sub(q[3], q[0])));
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
  face(g, q, n);
  if (!b.lo) for (let i = 0; i < 4; i++) {
    const a = q[i], d = q[(i + 1) % 4];
    face(g, [a, d, madd(d, n, -t), madd(a, n, -t)], norm(sub(mix3(a, d, 0.5), c)));
  }
  return g;
}

/** Smooth closed shell through rounded sections [z, cx, cy, halfW, halfH]. */
function shell(st: readonly (readonly [number, number, number, number, number])[], e = 3.2, nu = 10, nv = 16): Geo {
  const ring = ([z, cx, cy, w, h]: readonly number[]): P3[] => Array.from({ length: 12 }, (_, i) => { const [x, y] = superellipse((i / 12) * Math.PI * 2, w, h, e); return [cx + x, cy + y, z]; });
  if (detailLevel() < 0.3) return exact(() => loft([st[0], st[st.length - 1]].map(ring), 1, 8, { caps: true }));
  return loft(st.map(ring), nu, nv, { caps: true });
}
const round = (b: Builder, o: V2[], r: number): V2[] => (b.hi ? (fillet(o, r, 2, true) as [number, number][]) : o);
const atZ = (o: readonly V2[], z: number): P3[] => o.map(([x, y]) => [x, y, z]);

/** Fascia plate in XY with recessed openings. `dir` is the facing along z. */
function fascia(b: Builder, m: MaterialRef, o: V2[], holes: V2[][], z: number, dir: 1 | -1, pair = false, floors: MaterialRef[] = []) {
  const put = (mm: MaterialRef, g: Geo) => (pair ? b.pair(mm, g) : b.add(mm, g));
  if (b.lo) { put(m, poly(atZ(o, z), [0, 0, dir])); return; }
  const H = holes.map((h) => round(b, h, 0.012)), t = 0.055;
  put(m, extrude(round(b, o, 0.012), t, { ...bev(b, 0.006), holes: H }).move(0, 0, dir < 0 ? z : z - t));
  H.forEach((h, i) => {
    const rc = recess(atZ(h, z - dir * 0.006), [0, 0, -dir], 0.04, 0.96);
    put(DARK, rc.walls); put(floors[i] ?? 'plasticGloss', rc.floor);
  });
}

// ---------------- layout ----------------
const R = 0.018, r2 = 0.014;
const L0: V3 = [0.25, 0.15, -0.85], L1: V3 = [0.265, 0.15, -0.5], L2: V3 = [0.335, 0.15, -0.33], L3: V3 = [0.335, 0.15, 0.33], L4: V3 = [0.3, 0.155, 0.5], L5: V3 = [0.29, 0.2, 0.87];
const U0: V3 = [0.262, 0.415, -0.83], U1: V3 = [0.3, 0.465, -0.49], U2: V3 = [0.36, 0.47, -0.34], U3: V3 = [0.36, 0.47, 0.36], U4: V3 = [0.33, 0.41, 0.52], U5: V3 = [0.31, 0.4, 0.87];

const ZF = -0.95, ZR = 0.925;
const LAMP: V3 = [0.158, 0.32, ZF + 0.016];
const TAIL: V3 = [0.27, 0.385, ZR - 0.014];
const EXH: V3 = [0.085, 0.275, 0.985];

function chassis(b: Builder) {
  const f = new Frame(b, MATS);
  f.run([L0, L1, L2, L3, L4, L5], R, 0.08);
  f.run([U0, U1, U2, U3, U4, U5], R, 0.08);
  f.link(L0, U0, R, 'weld').link(L2, U2, R, 'lug').link(L3, U3, R, 'lug').link(L5, U5, R, 'lug');
  if (!b.lo) f.link(L1, U1, r2, 'lug').link(L4, U4, r2, 'lug');
  if (!b.lo) {
    const m0 = mix3(L0, L1, 0.5), m1 = mix3(L4, L5, 0.5);
    f.link(U0, m0, 0.012).link(m0, U1, 0.012);
    if (b.hi) f.link(U1, L2, 0.012);
    f.link(U4, m1, 0.012).link(m1, U5, 0.012);
    if (b.hi) f.link(U3, L4, 0.012);
    f.gusset(m0, L0, U0, 0.055).gusset(m1, L4, U4, 0.055).gusset(L2, L1, U2, 0.06);
  }
  if (b.hi) for (const z of [0, 0.26]) f.link([0.17, 0.15, z], [0.17, 0.26, z], 0.012, 'weld', 0.005);
  f.done({ tag: 'frame' });

  const c = new Frame(b, MATS);
  for (const p of b.hi ? [L0, L3, L5, U1] : [L5]) c.link(flip(p, -1), p, r2, p === L5 ? 'weld' : 'none');
  c.done({ tag: 'frame' }, false);

  b.add(DARK, blk(b, [0, 0.142, -0.25], 0.5, 0.02, 1.2, 0));
  b.add(DARK, blk(b, [0, 0.14, 0.0], 0.66, 0.02, 0.68, 0));
  const wall: MaterialRef = { base: 'carbonMatte', color: '#4a4d53' };
  b.pair(wall, sheet(b, [[0.325, 0.15, -0.33], [0.325, 0.15, 0.34], [0.35, 0.46, 0.36], [0.35, 0.46, -0.34]], [-1, 0, 0]));
  if (!b.lo) {
    b.pair(LINER, poly([[0.235, 0.15, -0.84], [0.235, 0.15, -0.5], [0.25, 0.45, -0.5], [0.24, 0.42, -0.83]], [1, 0, 0]));
    b.pair(wall, sheet(b, [[0.325, 0.15, 0.34], [0.29, 0.16, 0.5], [0.32, 0.41, 0.52], [0.35, 0.46, 0.36]], [1, 0, 0.2]));
  }
  b.pair(wall, sheet(b, [[0.26, 0.15, -0.5], [0.325, 0.15, -0.33], [0.35, 0.46, -0.34], [0.29, 0.46, -0.49]], [1, 0, -0.4]));
  b.pair({ base: 'leather', color: '#55585f' }, rod(b, [madd(mix3(U2, U3, 0.1), [-1, 1, 0], 0.006), madd(mix3(U2, U3, 0.9), [-1, 1, 0], 0.006)], 0.025, { caps: true }), NEAR);
}

function nose(b: Builder) {
  const z0 = -0.8, z1 = -0.53, y0 = 0.47, y1 = 0.53, w0 = 0.225, w1 = 0.275;
  panel(b, [[-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1]], { cols: 4, rows: 3, out: [0, 1, 0], web: 0.012, depth: 0.03 }, { liner: 0.042 });
  // Rounded shoulders carrying the deck down onto the rails.
  const sh = (t: number): P3[] => {
    const z = mix(z0 - 0.03, z1 + 0.01, t), x = mix(w0, w1, t), y = mix(y0, y1, t), o = mix3(U0, U1, (z - U0[2]) / (U1[2] - U0[2]));
    const g = 0.006 * (1 - t);
    return [[x, y + 0.006, z], [mix(x, o[0], 0.55) + 0.01 + g, y + 0.002, z], [o[0] + 0.018 + g, mix(y, o[1], 0.45), z], [o[0] + 0.026 + g * 0.3, o[1] + 0.005, z], [o[0] + 0.02, o[1] - 0.016, z]];
  };
  b.pair(ACCENT, joined(...panels([0, 0.5, 1].map(sh), { closed: false, face: [1, 1, 0], across: 2 })));
  // Cowl.
  b.add(COAT, shell([[-0.525, 0, 0.49, 0.29, 0.04], [-0.49, 0, 0.485, 0.315, 0.045], [-0.455, 0, 0.47, 0.32, 0.04]], 5, 4, 16));

  // Wedge nose cone flowing into a fascia of the same section.
  const outer: V2[] = [[-0.215, 0.2], [0.215, 0.2], [0.25, 0.235], [0.25, 0.345], [0.215, 0.38], [-0.215, 0.38], [-0.25, 0.345], [-0.25, 0.235]];
  const rear: V2[] = [[-0.25, 0.17], [0.25, 0.17], [0.285, 0.21], [0.29, 0.425], [0.24, 0.48], [-0.24, 0.48], [-0.29, 0.425], [-0.285, 0.21]];
  const zc = ZF + 0.03;
  const secs = (b.lo ? [0, 1] : [0, 0.35, 0.7, 1]).map((t) => outer.map(([x, y], i) => {
    const e = 1 - (1 - t) ** 1.6;
    return [mix(x * 0.99, rear[i][0], e), mix(0.29 + (y - 0.29) * 0.98, rear[i][1], e), mix(zc, -0.81, t)] as P3;
  }));
  const cone = joined(...panels(secs, { closed: true, across: 2, crown: 0.04 }));
  cone.merge(poly(secs[secs.length - 1], [0, 0, 1]));
  b.add(COAT, cone);
  const mouth: V2[] = [[-0.15, 0.218], [0.15, 0.218], [0.17, 0.268], [-0.17, 0.268]];
  const sock = (s: number): V2[] => [[s * 0.085, 0.288], [s * 0.232, 0.288], [s * 0.232, 0.352], [s * 0.085, 0.352]];
  fascia(b, COAT, outer, [mouth, sock(1), sock(-1)], ZF, -1, false, [LINER]);
  if (b.hi) b.add(ACCENT, bar(b, Array.from({ length: 9 }, (_, i) => [-0.14 + i * 0.035, i % 2 ? 0.27 : 0.216, ZF + 0.018] as V3), 0.005, 0.008, [0, 0, -1]), FINE);
  for (const l of both(LAMP)) headlamp(b, [l[0], l[1], b.lo ? ZF - 0.008 : l[2]], [0, 0, -1], { radius: 0.027, aspect: [2.3, 1], housing: false, bezel: 'plasticGloss' });

  const bz = -0.985;
  b.add(ALU, bent(b, [[-0.25, 0.15, -0.85], [-0.3, 0.165, bz], [0.3, 0.165, bz], [0.25, 0.15, -0.85]], R, 0.07), { tag: 'frame' });
  if (b.hi) {
    const f = new Frame(b, MATS); f.joint(L0, [0.3, 0.165, bz], R, 'lug', 0.005); f.done({ tag: 'frame' });
    for (const s of [-1, 1]) for (const [x, y, z] of [[w0, y0, z0], [w1, y1, z1]]) bolt(b, [s * x, y + 0.009, z], [0, 1, -0.2], 0.007);
  }
  decal(b, 'badge', poly([[-0.1, 0.27, ZF], [0.1, 0.27, ZF], [0.1, 0.37, ZF], [-0.1, 0.37, ZF]], [0, 0, -1]), [0, 0.322, ZF], [0, 0, -1], 0.07);
}

const P = { a: [0.585, 0.215, -0.31] as V3, b: [0.645, 0.215, 0.27] as V3, c: [0.61, 0.45, 0.35] as V3, d: [0.545, 0.4, -0.2] as V3 };
const Q = { a: [0.35, 0.16, -0.34] as V3, b: [0.35, 0.16, 0.33] as V3, c: [0.378, 0.495, 0.37] as V3, d: [0.378, 0.49, -0.34] as V3 };

function pods(b: Builder) {
  const cut = 0.64, lo = mix3(P.a, P.b, cut), hi = mix3(P.d, P.c, cut);
  panel(b, [P.a, lo, hi, P.d], { cols: 3, rows: 2, out: [1, 0.15, 0], web: 0.012, depth: 0.032 }, { pair: true, liner: 0.09 });
  const board = sheet(b, [lo, P.b, P.c, hi], [1, 0.15, 0], 0.03), pr = projector(board.clone().both());
  b.pair(COAT, board);
  if (!b.lo) b.pair(COAT, bar(b, [lo, P.b, P.c, hi].map((p) => madd(p, [-1, 0, 0], 0.013)), 0.014, 0.022, [1, 0, 0], true));
  const mid = mix3(mix3(lo, P.b, 0.5), mix3(hi, P.c, 0.5), 0.5);
  for (const s of [-1, 1]) decal(b, 'roundel', pr, flip(mid, s), [s, 0.15, -0.1], 0.17);
  const t = (k: number, rear: boolean) => (rear ? mix3(P.c, Q.c, k) : mix3(P.d, Q.d, k));
  panel(b, [t(0.1, false), t(0.1, true), t(0.92, true), t(0.92, false)], { cols: 5, rows: 1, out: [0.3, 1, 0], web: 0.012, depth: 0.025, flat: true }, { pair: true, liner: 0.06, w: 0.012 });
  b.pair(COAT, sheet(b, [P.d, P.c, t(0.1, true), t(0.1, false)], [0.5, 1, 0]));
  b.pair(COAT, sheet(b, [t(0.92, false), t(0.92, true), Q.c, Q.d], [0.3, 1, 0]));
  // Accent sill sweeping under the lattice.
  const sa: V3 = [0.56, 0.15, -0.3], sb: V3 = [0.62, 0.15, 0.27];
  b.pair(ACCENT, bar(b, [madd(mix3(sa, P.a, 0.45), [0, 0, -1], 0.01), madd(mix3(sb, P.b, 0.45), [0, 0, 1], 0.015)], 0.022, 0.03, [0, 1, 0]));
  b.pair(DARK, sheet(b, [Q.a, Q.b, sb, sa], [0, -1, 0]));
  for (const [lo, hi, qlo, qhi, s, dir] of [[P.a, P.d, Q.a, Q.d, sa, -1], [P.b, P.c, Q.b, Q.c, sb, 1]] as [V3, V3, V3, V3, V3, number][]) {
    b.pair(dir < 0 ? LINER : COAT, sheet(b, [qlo, s, hi, qhi], [0, 0, dir]));
    b.pair(COAT, poly([s, lo, hi], [0, 0, dir]));
    if (!b.lo) b.pair(COAT, bar(b, [s, qlo, qhi, hi], 0.014, 0.014, [0, 0, dir]));
  }
  // Intake slats in the leading face.
  if (b.hi) for (const k of [0.3, 0.5, 0.7]) b.pair(COAT, bar(b, [madd(mix3(Q.a, Q.d, k), [0.3, 0, -1], 0.006), madd(mix3(sa, P.d, k), [0, 0, -1], 0.006)], 0.006, 0.008, [0, 0, -1]), FINE);
  const f = new Frame(b, MATS);
  if (!b.lo) {
    const o: V3[] = [[0.335, 0.15, -0.25], [0.64, 0.155, -0.22], [0.695, 0.155, 0.2], [0.335, 0.15, 0.26]];
    f.run(o, 0.015, 0.06).joint(o[0], o[1], 0.015, 'lug').joint(o[3], o[2], 0.015, 'lug');
    f.done({ tag: 'frame' });
  }
  if (b.hi) for (const s of [-1, 1]) for (const p of [P.a, P.b, P.c, P.d]) bolt(b, flip(madd(p, [1, 0, 0], 0.025), s), [s, 0, 0], 0.007);
}

function engine(b: Builder) {
  b.add({ base: 'castMetal', color: '#4a4c50' }, blk(b, [0, 0.27, 0.66], 0.3, 0.17, 0.28, 0.03));
  if (!b.lo) {
    const base: V3 = [-0.02, 0.33, 0.66], dir = norm([0, 1, -0.4]);
    b.add({ base: 'castMetal', color: '#5c5e62' }, along(cyl(0.055, 0.12, { radial: 12, bevel: 0, open: true }), base, dir));
    if (b.hi) for (let i = 0; i < 4; i++) b.add({ base: 'aluminium', color: '#a0a3a7' }, along(cyl(0.08, 0.008, { radial: 12, bevel: 0 }), madd(base, dir, 0.035 + i * 0.022), dir), FINE);
    b.add(ACCENT, along(cyl(0.072, 0.03, { radial: 12, bevel: 0.008, steps: 1 }), madd(base, dir, 0.12), dir));
    b.add({ base: 'fabric', color: '#6b6f76' }, along(cyl(0.042, 0.08, { r2: 0.034, radial: 12, bevel: 0.005, steps: 1 }), [-0.08, 0.39, 0.72], [-0.5, 0.15, 1]));
    b.add('heatTint', bent(b, [[0.03, 0.41, 0.66], [0.1, 0.41, 0.73], [0.085, 0.3, 0.76]], 0.02, 0.04).mapUv((_, uv) => [uv[0], 0.2 + uv[1] * 3]));
    b.add({ base: 'aluminium', color: '#b4b0aa' }, along(cyl(0.046, 0.17, { radial: 14, bevel: 0.01, steps: 1 }), [0.085, 0.275, 0.74], [0, 0, 1]));
    if (b.hi) b.add(LUG, along(cyl(0.049, 0.015, { radial: 14, bevel: 0, open: true }), [0.085, 0.275, 0.84], [0, 0, 1]), FINE);
    b.add(LUG, along(cyl(0.062, 0.03, { radial: 14, bevel: 0.008, steps: 1 }), [-0.065, 0.27, 0.8], [0, 0, 1]));
    if (b.hi) for (let i = 0; i < 5; i++) { const a = i * 1.2566; bolt(b, [-0.065 + Math.cos(a) * 0.044, 0.27 + Math.sin(a) * 0.044, 0.83], [0, 0, 1], 0.006); }
  }
  exhaustTip(b, EXH, { radius: 0.03, length: 0.09, glow: true, mount: LUG });
}

function tail(b: Builder) {
  // Tapered carriers for the glider pods.
  b.pair(COAT, shell([[0.52, 0.27, 0.41, 0.05, 0.025], [0.6, 0.27, 0.395, 0.098, 0.055], [0.8, 0.27, 0.39, 0.106, 0.06], [ZR - 0.045, 0.27, 0.387, 0.095, 0.05]], 4.5, 8, 16));
  const o: V2[] = [[0.19, 0.337], [0.35, 0.337], [0.368, 0.355], [0.368, 0.42], [0.35, 0.438], [0.19, 0.438], [0.172, 0.42], [0.172, 0.355]];
  const h: V2[] = [[0.188, 0.355], [0.352, 0.355], [0.352, 0.415], [0.188, 0.415]];
  fascia(b, COAT, o, [h], ZR, 1, true);
  for (const l of both(TAIL)) headlamp(b, [l[0], l[1], b.lo ? ZR + 0.008 : l[2]], [0, 0, 1], { radius: 0.025, aspect: [3.0, 1], housing: false, bezel: 'plasticGloss', lens: 'tailLens' });
  // Pierced valance below each lamp.
  panel(b, [[0.19, 0.225, 0.905], [0.36, 0.225, 0.905], [0.36, 0.325, 0.915], [0.18, 0.325, 0.915]], { cols: 2, rows: 1, out: [0, 0, 1], web: 0.01, depth: 0.025, flat: true }, { pair: true, liner: 0.05, frame: ACCENT, w: 0.011 });
  // Rear guard tying the valances together.
  b.add(ALU, bent(b, [[-0.29, 0.2, 0.87], [-0.36, 0.2, 0.95], [0.36, 0.2, 0.95], [0.29, 0.2, 0.87]], R, 0.05), { tag: 'frame' });
  b.add(ACCENT, rod(b, [[-0.16, 0.2, 0.95], [0.16, 0.2, 0.95]], 0.023, { caps: true }), NEAR);
}

/** Twin rear buttresses either side of the driver, braced inward by bicycle-thin stays. */
function stays(b: Builder) {
  // Canted outward so the pierced webs show from behind.
  const A: V3 = [0.46, 0.47, 0.36], B: V3 = [0.56, 0.83, 0.55], C: V3 = [0.52, 0.79, 0.68], D: V3 = [0.4, 0.42, 0.9];
  const f = new Frame(b, MATS);
  f.run([A, B, C], 0.017, 0.1);
  f.joint(A, B, 0.017, 'lug', 0);
  // The post tapers into the stay through a cast sleeve.
  f.link(C, D, 0.011, 'none').joint(C, D, 0.011, 'lug', 0.03).joint(D, C, 0.011, 'lug', 0.01);
  f.link(A, U3, 0.016, 'none');
  const s1 = mix3(B, C, 0.55), s2 = mix3(C, D, 0.45), in1: V3 = [0.37, 0.41, 0.6], in2: V3 = [0.375, 0.39, 0.76];
  f.link(s1, in1, 0.009, 'lug', 0.012);
  if (!b.lo) {
    f.link(s2, in2, 0.009, 'lug', 0.008);
    f.link(A, mix3(U3, U4, 0.6), 0.013);
    f.link(D, [0.36, 0.41, 0.87], 0.013, 'none').link(D, mix3(L4, L5, 0.85), 0.012);
    f.link(mix3(A, B, 0.25), mix3(C, D, 0.8), 0.01, 'weld', 0.012);
  }
  f.done({ tag: 'frame' });
  b.pair(LUG, sphere(0.022, 10, 6).move(D), NEAR);
  b.pair(LUG, sphere(0.024, 10, 6).move(A), NEAR);
  const lo0 = mix3(A, B, 0.25), lo1 = mix3(C, D, 0.8), hi0 = mix3(A, B, 0.9), hi1 = mix3(C, D, 0.12);
  panel(b, [lo0, lo1, hi1, hi0], { cols: 3, rows: 2, out: [1, -0.2, 0.2], web: 0.011, depth: 0.016, back: true, flat: true }, { pair: true, frame: false });
}

function cabin(b: Builder) {
  if (b.lo) return;
  const tilt = (g: Geo) => g.rot(-0.5).move(0, 0.565, -0.5);
  b.add(DARK, tilt(box(0.16, 0.07, 0.035, b.hi ? 0.01 : 0, 1)));
  b.add({ base: 'screen', color: '#7fd0c0' }, tilt(poly([[-0.065, -0.024, 0.019], [0.065, -0.024, 0.019], [0.065, 0.024, 0.019], [-0.065, 0.024, 0.019]], [0, 0, 1], (p) => [p[0] / 0.13 + 0.5, p[1] / 0.048 + 0.5])), FINE);
  b.add(ALU, rod(b, [[0, 0.5, -0.49], [0, 0.55, -0.51]], 0.012));
}

/** Flush lift sockets let into the bodywork. */
const LIFT: V3[] = [[0.2, 0.53, -0.49], [0.4, 0.5, 0.3]];
function lifts(b: Builder) {
  if (!b.hi) return;
  for (const p of LIFT) {
    b.pair(LUG, cyl(0.018, 0.03, { radial: 10, bevel: 0.003, steps: 1 }).move(p[0], p[1] - 0.026, p[2]), FINE);
    b.pair(ALU, disc(0.012, 10, { inner: 0.006 }).move(p[0], p[1] + 0.005, p[2]), FINE);
  }
}

function body(b: Builder) {
  chassis(b); nose(b); pods(b); engine(b); tail(b); stays(b); cabin(b); lifts(b);
}

const SEAT: MaterialRef = { base: 'fabric', color: '#5a5e66' };
export const breezeblock: KartSpec = {
  id: 'breezeblock',
  body,
  wheels: { style: 'five', spokes: 6, radius: 0.225, rearRadius: 0.235, width: 0.2, rearWidth: 0.24, track: 0.62, rearTrack: 0.605, rim: 0.7, tread: 'tread',
    face: { base: 'aluminium', color: '#a3a7ac', roughness: 0.35 }, lip: { base: 'gunmetal', color: '#6c7077' }, nut: 'gunmetal', caliper: ACCENT, maxSteer: 0.3 },
  anchors: { headlights: both(LAMP), taillights: both(TAIL), exhausts: [EXH], liftPoints: [...both(LIFT[0]), ...both(LIFT[1])] },
  headlamps: false, tailbar: false, exhausts: false, liftPoints: false,
  seat: { back: 'tunnel', height: 0.77, mat: SEAT, insert: { base: 'mesh', color: '#6d727b' }, shell: { base: 'primary', color: '#c0c0c0', roughness: 0.45, clearcoat: 0.3 }, port: { base: 'plastic', color: '#3a3d42' } },
  steering: { rim: { base: 'leather', color: '#3a3c40' }, spokes: ALU, marker: ACCENT, shape: 'round', column: 0.32 },
  suspension: { inner: 0.27, rearInner: 0.31, spread: 0.1, upper: 0.085, arm: { base: 'steel', color: '#a4a8ae' }, spring: ACCENT },
  undertray: { y: 0.1, halfWidth: 0.34, front: -0.86, rear: 0.84, noseWidth: 0.24, tailWidth: 0.26, mat: { base: 'carbonMatte', color: '#3a3d42' } },
  glider: { mount: [0.27, 0.475, 0.71], podLength: 0.26, strutZ: 0.72, pod: ACCENT, fairing: COAT, tip: { base: 'sail', slot: 'secondary' } },
  foils: { mat: { base: 'aluminium', color: '#9ea3a9' }, accent: 'primary' },
  finish: 'coat',
  grime: 0.18,
};
