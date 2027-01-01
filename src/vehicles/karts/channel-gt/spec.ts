/**
 * Channel GT: a long, low wedge drawn from fast patrol launches. Split needle nose over a bare
 * carbon splitter, deeply cut side channels and twin tail fins joined by a light bar.
 */
import {
  Geo, box, boxUv, centroid, curve, decal, defineSurface, disc, fasteners, joined, linspace, mix, mix3, onDeck, panels, planSlab, poly, projector, recess, sections, shutCuts, slab, smooth, stations, sub, superellipse, surface, tailbar, tube,
  type Builder, type KartSpec, type MaterialRef, type P3, type V2, type V3,
} from '../kit';

const PAINT: MaterialRef = { base: 'primarySatin', roughness: 0.36, metalness: 0.5, clearcoat: 0.45 };
const CARBON: MaterialRef = { base: 'carbonMatte', color: '#3f4247' };
const GLOSS: MaterialRef = { base: 'carbon', color: '#36393e' };
const LINER: MaterialRef = { base: 'leather', color: '#5a5d63' };
const ACCENT: MaterialRef = { base: 'secondarySatin', roughness: 0.36 };
const BLADE = { base: 'taillamp', color: '#dceaff', emit: 'head', glow: 1.1 } as const;
const STRIPE = { stripe: 0.009, stripeColor: 'secondary', shift: true } as const;
const both = (p: V3): V3[] => [[-p[0], p[1], p[2]], p];
const plan = (pts: V2[], y: number, t: number) => boxUv(planSlab(pts, y, y + t, { bevel: 0.006 }));

/** Mirrored painted panel. `at` places the pinstripe across face (0..1); `w` is the face width in metres. */
function paint(b: Builder, g: Geo, o: { at?: number; w?: number; cuts?: number[] } = {}) {
  const c = g.clone();
  if (o.at !== undefined) { const j = Math.floor(Math.min(c.uv[0], c.uv[2]) + 1e-6); c.field((_, __, uv) => (uv[0] - j - o.at!) * (o.w ?? 0.1)); }
  if (o.cuts && !b.lo) c.shutlines((p) => shutCuts(p[2] + p[1] * 0.3, o.cuts!));
  b.pair(PAINT, boxUv(c), o.at !== undefined ? STRIPE : {});
}
/**
 * Smooth lofted skin. `round[j]` is the fillet radius at knot j; knots with radius 0 stay sharp.
 * Returns one Geo per original span, each with uv.x running from j to j + 1 across it.
 */
function soft(b: Builder, secs: P3[][], round: number[], o: { closed?: boolean; face?: V3 } = {}): Geo[] {
  const closed = o.closed ?? true, m = secs[0].length, st = b.pick(3, 1, 0), R0 = b.hi ? 0 : 0.04;
  const rows = secs.map((r) => {
    const out: P3[] = [];
    for (let j = 0; j < m; j++) {
      const p = r[j], a = r[(j + m - 1) % m], c = r[(j + 1) % m], R = (round[j] ?? 0) >= R0 ? round[j] ?? 0 : 0;
      if (!st || R <= 0 || (!closed && (j === 0 || j === m - 1))) { out.push(p); continue; }
      const la = Math.hypot(...sub(a, p)) || 1, lc = Math.hypot(...sub(c, p)) || 1;
      const A = mix3(p, a, Math.min(0.45, R / la)), C = mix3(p, c, Math.min(0.45, R / lc));
      for (let i = 0; i <= st; i++) { const t = i / st; out.push(mix3(mix3(A, p, t), mix3(p, C, t), t)); }
    }
    return out;
  });
  // Map each output face back to its span.
  const owner: number[] = [], crease: number[] = [];
  let k = 0;
  for (let j = 0; j < m; j++) {
    const n = st && (round[j] ?? 0) > 0 && round[j] >= R0 && (closed || (j > 0 && j < m - 1)) ? st : 0;
    if (!n) crease.push(k);
    for (let i = 0; i < n; i++) owner.push(i < n / 2 ? (j + m - 1) % m : j);
    owner.push(j); k += n + 1;
  }
  const faces = panels(rows, { closed, crease, face: o.face });
  return Array.from({ length: closed ? m : m - 1 }, (_, j) => {
    const ids = faces.map((_, i) => i).filter((i) => owner[i] === j);
    // The fillet at knot 0 closes the loop, so its first half belongs after the last span.
    if (closed && j === m - 1) ids.sort((p, q) => ((p + faces.length - st) % faces.length) - ((q + faces.length - st) % faces.length));
    return joined(...ids.map((id, i) => faces[id].mapUv((_, uv) => [j + Math.min(0.999, (i + uv[0] - id) / ids.length), uv[1]])));
  });
}
const carbon = (b: Builder, g: Geo, m: MaterialRef = CARBON) => b.pair(m, boxUv(g.clone()));

/** Pocket recessed behind a rim on the right side (mirrored unless `single`). */
function pocket(b: Builder, rim: readonly V3[], into: V3, depth: number, floor: MaterialRef = 'grille', wall: MaterialRef = 'plastic', single = false) {
  const put = (m: MaterialRef, g: Geo) => (single ? b.add(m, g) : b.pair(m, g));
  if (b.lo) { put(floor === 'grille' ? 'void' : floor, poly(rim, [-into[0], -into[1], -into[2]])); return; }
  const r = recess(rim, into, depth, 0.9);
  put(wall, r.walls);
  put(floor, r.floor.shade(0.75));
}
/** Emissive strip between edges a→c and e→d. */
function lens(a: V3, c: V3, d: V3, e: V3, toward: V3): Geo {
  const L = Math.hypot(...sub(c, a));
  return poly([a, c, d, e], toward, (_, i) => [i === 1 || i === 2 ? L : 0, i > 1 ? 1 : 0]);
}
const loop = (half: readonly P3[]): P3[] => [...half, ...half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z] as P3)];

// ---------------- monocoque ----------------
const MZ = [-1.06, -0.93, -0.86, -0.815, -0.68, -0.56, -0.46, -0.36, -0.15, 0.3, 0.42, 0.52, 0.7, 0.86, 0.97];
const MT = {
  w: [0.006, 0.13, 0.26, 0.3, 0.31, 0.37, 0.42, 0.44, 0.46, 0.46, 0.455, 0.45, 0.445, 0.44, 0.42],
  top: [0.27, 0.36, 0.44, 0.475, 0.495, 0.525, 0.5, 0.478, 0.47, 0.482, 0.48, 0.475, 0.472, 0.468, 0.462],
  sh: [0.265, 0.33, 0.4, 0.435, 0.44, 0.45, 0.45, 0.44, 0.44, 0.458, 0.465, 0.465, 0.465, 0.462, 0.452],
  rim: [0.003, 0.09, 0.2, 0.245, 0.26, 0.31, 0.37, 0.385, 0.39, 0.39, 0.37, 0.33, 0.3, 0.29, 0.28],
  bot: [0.26, 0.2, 0.15, 0.13, 0.115, 0.115, 0.115, 0.115, 0.115, 0.115, 0.117, 0.12, 0.135, 0.165, 0.2],
};
const TAIL_Z = MZ[MZ.length - 1];
const C0 = -0.52, C1 = 0.48, FLOOR = 0.15;
const openX = curve([[C0, 0], [-0.51, 0.14], [-0.48, 0.25], [-0.42, 0.305], [-0.365, 0.325], [-0.2, 0.34], [0.2, 0.34], [0.37, 0.33], [0.44, 0.29], [0.47, 0.2], [C1, 0]], { monotone: true });
const RISE = 0.02;
const S = stations(MZ, MT, { monotone: true });
/** Height of the closed deck, which arches gently to the centre line. */
const deckY = (x: number, z: number) => S.top(z) + RISE * Math.min(1, S.rim(z) / 0.2) * (1 - (x / S.rim(z)) ** 2);

function monocoque(b: Builder): Geo {
  const zs = sections(MZ, MT, 28, () => [[0, 0]], b.lo ? [C0, -0.4, 0.4, C1] : [C0, -0.515, -0.505, -0.48, -0.42, -0.365, 0.37, 0.44, 0.46, 0.47, C1]).map((s) => s[0][2]);
  const outer = (z: number): P3[] => {
    const w = S.w(z), top = S.top(z), sh = S.sh(z), rim = S.rim(z), bot = S.bot(z);
    return ([[0, bot], [w * 0.8, bot], [w * 0.95, mix(bot, sh, 0.35)], [w, sh], [mix(rim, w, 0.55), mix(top, sh, 0.3)], [rim, top]] as V2[]).map(([x, y]) => [x, y, z]);
  };
  const edge = (z: number) => (z > C0 && z < C1 ? openX(z) : 0);
  const f = soft(b, zs.map(outer), [0, 0.05, 0.06, 0, 0.06, 0], { closed: false, face: [1, 0, 0] });
  const deckRows = zs.map((z) => { const r = S.rim(z), e = edge(z); return (b.hi ? [r, mix(r, e, 0.35), mix(r, e, 0.7), e] : [r, mix(r, e, 0.5), e]).map((x) => [x, deckY(x, z), z] as P3); });
  const deck = panels(deckRows, { closed: false, face: [0, 1, 0] });

  // Cockpit liner, roofing forward over the footwell.
  const cz = zs.filter((z) => z >= C0 - 1e-6 && z <= C1 + 1e-6);
  const liner = panels(cz.map((z) => {
    const e = edge(z), y = deckY(e, z), fw = smooth(-0.28, -0.4, z), bk = smooth(0.36, C1, z) * 0.03;
    const x = mix(e, 0.24, fw), fz = mix(z + bk, -0.81, fw), rz = mix(z + bk, Math.min(z, -0.48), fw);
    return [[e, y, z], [x, mix(0.4, 0.435, fw), rz], [x, mix(0.28, 0.435, fw), mix(z + bk, -0.81, fw * fw)], [x, FLOOR, fz], [0, FLOOR, fz]] as P3[];
  }), { closed: false, crease: [3], face: [-1, 0.4, 0] });

  carbon(b, joined(f[0], f[1]));
  paint(b, f[2], { cuts: [-0.15, 0.62] });
  paint(b, f[3], { cuts: [-0.15, 0.62] });
  paint(b, f[4], { cuts: [-0.15, 0.62] });
  // A broad accent band runs down the foredeck.
  const d = joined(...deck).field((p) => Math.max(Math.abs(p[0]) - S.rim(p[2]) * 0.4, p[2] - C0));
  d.mapUv((p) => [p[2], p[0]]);
  b.pair(PAINT, d, { split: ACCENT });
  b.pair(LINER, boxUv(joined(...liner)).shade((p) => 0.45 + 0.55 * smooth(FLOOR, 0.48, p[1])));
  if (!b.lo) b.pair({ base: 'leather', color: '#6a6d74' }, tube(cz.filter((_, i) => !b.hi || i % 2 === 0 || i === cz.length - 1).map((z) => [edge(z), Math.min(deckY(edge(z), z), z > 0.3 ? 0.488 : 1), z] as P3), 0.013, 6, { caps: false }), { noOcclude: true });

  b.add(PAINT, poly(loop(outer(MZ[0]).concat(deckRows[0].slice(1))), [0, 0, -1]));
  // Rear bay sunk into the transom.
  const rearRows = deckRows[deckRows.length - 1];
  pocket(b, loop(outer(TAIL_Z).concat(rearRows.slice(1))), [0, 0, -1], 0.05, { base: 'grille', color: '#6a6e75' }, GLOSS, true);
  return joined(...f, ...deck);
}

// ---------------- nose prongs ----------------
// Each prong is a lower needle with an upper blade stepped back above a recessed lamp.
const PZ = [-1.09, -1.03, -0.94, -0.82, -0.66, -0.52, -0.4, -0.33];
const PT = {
  xi: [0.33, 0.3, 0.27, 0.255, 0.26, 0.28, 0.33, 0.38], xo: [0.345, 0.4, 0.45, 0.47, 0.475, 0.48, 0.5, 0.5],
  yb: [0.17, 0.16, 0.15, 0.145, 0.15, 0.17, 0.2, 0.24], ym: [0.185, 0.21, 0.24, 0.27, 0.31, 0.34, 0.36, 0.37],
  yt: [0.19, 0.23, 0.325, 0.41, 0.49, 0.515, 0.49, 0.46],
};
const P0 = -0.97;
const pAt = stations(PZ, PT, { monotone: true });

function prongs(b: Builder): Geo {
  const lower = sections(PZ, PT, 16, (_, v) => {
    const W = v.xo - v.xi, H = v.ym - v.yb;
    return [[v.xi + W * 0.5, v.yb], [v.xo, v.yb + H * 0.55], [v.xo - W * 0.04, v.ym], [v.xi + W * 0.08, v.ym], [v.xi, v.yb + H * 0.45]];
  });
  const upperRow = (z: number): P3[] => {
    const xi = pAt.xi(z), xo = pAt.xo(z), ym = pAt.ym(z), yt = pAt.yt(z), W = xo - xi, H = yt - ym;
    return ([[xo - W * 0.04, ym], [xo, ym + H * 0.6], [xi + W * 0.6, yt], [xi + W * 0.1, yt - H * 0.22], [xi + W * 0.08, ym]] as V2[]).map(([x, y]) => [x, y, z]);
  };
  const upper = linspace(P0, PZ[PZ.length - 1], b.pick(16, 8, 4)).map(upperRow);
  // Rake the lamp mouth back.
  upper.forEach((r, i) => { const k = 1 - smooth(0, 0.3, i / (upper.length - 1)); for (const p of r) p[2] += k * (p[1] - pAt.ym(P0)) * 0.7; });
  const lo = soft(b, lower, [0.03, 0, 0.02, 0.02, 0.03]);
  const up = soft(b, upper, [0, 0.025, 0.05, 0.04, 0], { closed: false, face: [0.3, 1, 0] });
  carbon(b, joined(lo[0], lo[4], lo[3]), GLOSS);
  paint(b, joined(lo[1], lo[2]));
  paint(b, up[0]);
  paint(b, up[1], { at: 0.2, w: 0.12 });
  b.pair(ACCENT, boxUv(up[2].clone()));
  paint(b, up[3]);
  b.pair(PAINT, poly(lower[0], [0, 0, -1]));
  b.pair(PAINT, poly(lower[lower.length - 1], [0, 0, 1]));
  b.pair(PAINT, poly(upper[upper.length - 1], [0, 0, 1]));

  // Recessed lamp in the step.
  const mouth = upper[0], D = 0.035;
  pocket(b, mouth, [0, 0, 1], D, 'plasticGloss', 'gunmetal');
  const c = centroid(mouth);
  const inM = (p: P3, k: number, dz: number): P3 => [mix(c[0], p[0], k), mix(c[1], p[1], k), p[2] + dz];
  const z = b.lo ? -0.005 : D * 0.55;
  const a0 = inM(mix3(mouth[3], mouth[4], 0.3), 0.85, z), a1 = inM(mix3(mouth[1], mouth[2], 0.35), 0.85, z);
  const strip = (p: P3, q: P3, h: number, dz = 0) => lens([p[0], p[1] - h, p[2] + dz], [q[0], q[1] - h, q[2] + dz], [q[0], q[1] + h, q[2] + dz], [p[0], p[1] + h, p[2] + dz], [0, 0, -1]);
  // Chrome reflector bowl behind a light guide and two projector lenses.
  if (!b.lo) b.pair({ base: 'gunmetal', color: '#7c8088', roughness: 0.25 }, strip(a0, a1, 0.02, 0.012));
  b.pair(BLADE, strip(a0, a1, 0.007, -0.004).move(0, 0.016, 0), { noOcclude: true });
  for (const t of b.lo ? [] : [0.3, 0.7]) {
    const p = mix3(a0, a1, t);
    b.pair('headlamp', disc(0.017, 14, { rings: 1 }).rot(-Math.PI / 2).move(p[0], p[1] - 0.008, p[2] - 0.002), { noOcclude: true });
  }
  if (b.hi) b.pair({ base: 'glass', opacity: 0.12 }, poly(mouth.map((p) => inM(p, 0.98, 0.004)), [0, 0, -1]));
  return joined(...lo, ...up);
}

function splitter(b: Builder) {
  // Arrow-shaped splitter tying both prongs to the keel.
  const half: V2[] = [[0, -0.98], [0.22, -1.0], [0.34, -1.05], [0.47, -0.97], [0.47, -0.9], [0.3, -0.83], [0.28, -0.4]];
  const out: V2[] = [...half, ...half.slice(1).reverse().map(([x, z]) => [-x, z] as V2)];
  b.add(CARBON, plan(out, 0.1, 0.022));
  // Keel strakes under each prong.
  b.pair(CARBON, boxUv(slab([[-1.0, 0.12], [-0.97, 0.18], [-0.82, 0.17], [-0.82, 0.12]], 0.34, 0.365, { bevel: 0.004, steps: 1 })), { maxLod: 1 });
  b.add(CARBON, boxUv(slab([[-0.96, 0.12], [-0.92, 0.22], [-0.8, 0.15], [-0.8, 0.12]], -0.015, 0.015, { bevel: 0.004, steps: 1 })), { maxLod: 1 });
}

// ---------------- side pods ----------------
const SZ = [-0.36, -0.3, -0.18, 0.02, 0.18, 0.28, 0.36];
const ST = {
  xo: [0.64, 0.7, 0.73, 0.73, 0.72, 0.68, 0.54], yt: [0.4, 0.42, 0.445, 0.48, 0.505, 0.5, 0.46],
  c: [0.1, 0.13, 0.15, 0.15, 0.13, 0.1, 0.04], hi: [0.085, 0.085, 0.09, 0.095, 0.1, 0.1, 0.1], lo: [0.08, 0.075, 0.07, 0.07, 0.075, 0.08, 0.08],
};
const S_BOT = 0.135, S_IN = 0.42;
function pods(b: Builder): Geo {
  const secs = sections(SZ, ST, 14, (_, v) => {
    const up = v.yt - v.hi, dn = S_BOT + v.lo, xi = v.xo - v.c;
    return [[S_IN, S_BOT], [v.xo - 0.04, S_BOT], [v.xo - 0.005, S_BOT + 0.025], [v.xo, dn], [xi + 0.01, dn + 0.012], [xi - 0.01, up - 0.03], [v.xo, up], [v.xo - 0.01, v.yt - 0.035], [v.xo - 0.07, v.yt], [S_IN, v.yt - 0.005]];
  });
  // The mouth leans forward into a wedge.
  secs.forEach((r) => { for (const p of r) { const k = 1 - smooth(SZ[0], -0.1, p[2]); p[2] -= k * ((p[1] - S_BOT) * 0.15 - (0.7 - p[0]) * 0.4); } });
  const f = soft(b, secs, [0, 0.03, 0.03, 0, 0.03, 0.04, 0, 0.04, 0.07, 0], { closed: false, face: [1, 0, 0] });
  carbon(b, joined(f[0], f[1]));
  paint(b, f[2], { cuts: [0.1] });
  carbon(b, joined(f[3], f[5]), GLOSS);
  carbon(b, f[4].shade((q) => 0.75 + 0.25 * smooth(-0.3, 0.3, q[2])), { base: 'carbon', color: '#6a6e76' });
  paint(b, f[6], { at: 0.5, w: 0.065, cuts: [0.1] });
  b.pair(ACCENT, boxUv(f[7].clone()));
  paint(b, f[8], { cuts: [0.1] });
  // Intake at the front, in the upper and lower lips and the channel floor.
  const r = secs[0];
  pocket(b, [r[0], r[1], r[2], r[3], r[4]], [0, 0, 1], 0.05);
  pocket(b, [r[4], r[5], [S_IN + 0.02, r[5][1], r[5][2]], [S_IN + 0.02, r[4][1], r[4][2]]], [0, 0, 1], 0.08);
  pocket(b, [r[5], r[6], r[7], r[8], r[9], [r[9][0], r[5][1], r[9][2]]], [0, 0, 1], 0.04);
  const e = secs[secs.length - 1];
  b.pair(CARBON, boxUv(poly([e[0], e[1], e[2], e[3], e[6], e[7], e[8], e[9]], [0.6, 0, 1])));
  // Angled vanes bridging the channel.
  if (!b.lo) {
    const A = stations(SZ, ST, { monotone: true });
    for (const z of [0.02, 0.11, 0.2]) {
      const xo = A.xo(z), dn = S_BOT + A.lo(z), up = A.yt(z) - A.hi(z);
      b.pair(GLOSS, boxUv(slab([[z - 0.04, dn - 0.005], [z + 0.0, dn - 0.005], [z + 0.07, up + 0.02], [z + 0.05, up - 0.01]], xo - 0.13, xo - 0.03, { bevel: 0.006, steps: 2 })), { noOcclude: true, maxLod: 0 });
    }
  }
  // Floor edge with a raised fence.
  b.pair(CARBON, plan([[0.3, -0.42], [0.55, -0.37], [0.735, -0.34], [0.735, 0.2], [0.6, 0.35], [0.3, 0.36]], 0.105, 0.03));
  if (b.hi) for (const z of [-0.2, -0.02, 0.16]) b.pair('gunmetal', disc(0.007, 8).move(0.715, 0.1365, z), { noOcclude: true });
  return joined(...f);
}

// ---------------- tail ----------------
const FIN_X = 0.405, BAR_Y = 0.452, BAR_Z = 1.02;
const EXH: V3 = [0.17, 0.32, 1.05];
/** Horizontal aerofoil section from leading edge z0 tapering to a thin trailing edge at z1. */
function finRow(y: number, z0: number, z1: number, t: number, x: number): P3[] {
  const L = z1 - z0, at = (s: number, k: number): P3 => [x + k * t, y, z0 + s * L];
  return [at(0, 0), at(0.25, 1), at(0.65, 0.7), at(1, 0.2), at(1, -0.2), at(0.65, -0.7), at(0.25, -1)];
}
function fins(b: Builder): Geo {
  // Root fillets flare into the body; the trailing edge carries a vertical lamp.
  // Above the deck the fins cant outward.
  const K = curve([[0.3, 0.6], [0.42, 0.54], [0.49, 0.52], [0.56, 0.62], [0.66, 0.8], [0.76, 0.99]], { monotone: true });
  const T = curve([[0.3, 0.98], [0.42, 1.02], [0.49, 1.045], [0.76, 1.08]], { monotone: true });
  const Th = curve([[0.3, 0.045], [0.42, 0.048], [0.49, 0.032], [0.56, 0.022], [0.76, 0.01]], { monotone: true });
  const fx = (y: number) => FIN_X - 0.03 + 0.03 * smooth(0.3, 0.49, y) + 0.4 * Math.max(0, y - 0.49);
  const rows = linspace(0.3, 0.76, b.pick(12, 6, 4)).map((y) => finRow(y, K(y), T(y), Th(y), fx(y)));
  const f = soft(b, rows, [0.012, 0.06, 0.08, 0, 0, 0.08, 0.06]);
  // Pinstripe follows the leading edge.
  const lead = curve(rows.map((r) => [r[0][1], r[0][2]] as V2), { monotone: true });
  const all = joined(...f);
  // Contrasting cap along the top of each fin.
  b.pair(PAINT, boxUv(joined(f[0], f[1], f[2], f[4], f[5], f[6])).field((p) => Math.min(0.69 - p[1], p[2] - lead(p[1]) - 0.035 + (p[1] < 0.5 ? 1 : 0))), { split: ACCENT });
  b.pair(ACCENT, poly(rows[rows.length - 1], [0, 1, 0]));
  b.pair('plasticGloss', f[3]);
  const mid = (i: number, k: number): P3 => [mix3(rows[i][3], rows[i][4], k)[0], rows[i][3][1], rows[i][3][2] + 0.004];
  for (let i = 0; i < rows.length - 1; i++) if (rows[i][0][1] > 0.4 && rows[i + 1][0][1] < 0.68) b.pair('taillamp', lens(mid(i, 0), mid(i + 1, 0), mid(i + 1, 1), mid(i, 1), [0, 0, 1]), { noOcclude: true });
  return all;
}

/** Slim trapezoid outlet, splayed outward with a raked mouth. */
function outlet(b: Builder) {
  const N = b.pick(20, 10, 6), L = 0.11;
  const P = (k: number, a: number, g = 0): P3 => {
    const [x, y] = superellipse(a * Math.PI * 2, 0.07 + g, 0.028 + g, 3.5), w = 1 - 0.18 * (y / 0.028);
    return [EXH[0] + x * w * mix(0.85, 1, k) - 0.03 * (1 - k), EXH[1] + y * mix(0.85, 1, k) + 0.012 * k, EXH[2] - L * (1 - k) - x * 0.35 * k];
  };
  const as = linspace(0, 1, N);
  b.pair('heatTint', surface((k, a) => P(k, a), 1, 1, { us: [0, 0.5, 1], vs: as, flip: true, uv: (k, a) => [a, 1 - k * 0.95] }));
  if (b.lo) { b.pair('void', poly(as.slice(0, N).map((a) => P(1, a)), [0, 0, 1])); return; }
  b.pair('heatTint', surface((k, a) => P(1, a, -0.006 * k), 1, 1, { vs: as, face: [0, 0, 1], uv: (_, a) => [a, 0.1] }));
  b.pair('castMetal', surface((k, a) => P(k, a, -0.006), 1, 1, { us: [0.4, 1], vs: as }).shade(0.35));
  b.pair('boostGlow', poly(as.slice(0, N).map((a) => P(0.5, a, -0.005)), [0, 0, 1]), { noOcclude: true });
  b.pair('gunmetal', surface((k, a) => P(mix(0.1, 0.35, k), a, mix(0.014, 0.004, k)), 1, 1, { vs: as, flip: true }));
}

function tail(b: Builder) {
  // Low blade wing joining the fins, carrying the light bar and staying under the tail channel.
  b.add(GLOSS, boxUv(slab([[0.93, 0.44], [0.97, 0.432], [BAR_Z - 0.01, 0.435], [BAR_Z - 0.01, 0.478], [1.0, 0.486], [0.94, 0.47]], -FIN_X, FIN_X, { bevel: 0.006, steps: 1 })));
  tailbar(b, linspace(-0.385, 0.385, 4).map((x) => [x, BAR_Y, BAR_Z + 0.004 + 0.012 * (x / 0.385) ** 2] as V3), { height: 0.026, depth: 0.04, bezel: 'gunmetal', lens: { base: 'taillamp', glow: 1.2 } });
  // Visor over the lens housing.
  b.add(GLOSS, box(0.8, 0.008, 0.03, 0).move(0, BAR_Y + 0.024, BAR_Z + 0.004), { maxLod: 1 });
  b.pair(GLOSS, slab([[0.86, 0.38], [0.95, 0.37], [0.99, 0.44], [0.94, 0.445]], 0.265, 0.285, { bevel: 0.004, steps: 1 }), { maxLod: 1 });

  // Mechanical detail in the bay: a finned cooler between angled, flattened outlets.
  const bz = TAIL_Z - 0.045;
  b.add('castMetal', box(0.56, 0.12, 0.04, b.lo ? 0 : 0.015, 1).move(0, EXH[1], bz));
  if (!b.lo) {
    for (let i = 0; i < b.pick(6, 3, 1); i++) b.add({ base: 'aluminium', color: '#8a8e94' }, box(0.13, 0.006, 0.03, 0).move(0, EXH[1] - 0.05 + (i * 0.1) / (b.pick(6, 3, 1) - 1), bz + 0.03), { noOcclude: true });
    b.pair('gunmetal', tube([[0.27, EXH[1] - 0.06, bz + 0.03], [0.33, EXH[1], bz + 0.04], [0.33, EXH[1] + 0.07, bz + 0.03]], 0.014, 8), { noOcclude: true });
  }
  outlet(b);

  // One-piece valance sweeping into a diffuser.
  const val = sections([0.7, 0.85, 1.0], { w: [0.4, 0.43, 0.44], y: [0.13, 0.16, 0.215] }, 4, (_, v) => [[0, v.y], [v.w, v.y], [v.w, v.y + 0.05], [v.w - 0.02, v.y + 0.05], [v.w - 0.02, v.y + 0.02], [0, v.y + 0.02]]);
  carbon(b, joined(...panels(val, { closed: true, crease: true })));
  b.pair(CARBON, poly(val[val.length - 1], [0, 0, 1]));
  if (!b.lo) for (const x of [0.12, 0.27]) b.pair(CARBON, slab([[0.78, 0.145], [0.9, 0.14], [1.0, 0.17], [1.0, 0.22], [0.8, 0.16]], x - 0.006, x + 0.006, { bevel: 0.002, steps: 1 }));

  // Louvred engine cover on the rear deck.
  if (!b.lo) {
    const hw = (z: number) => mix(0.17, 0.13, (z - 0.6) / 0.3);
    const on = (z: number, k: number, l: number): P3 => [hw(z) * k, deckY(hw(z) * k, z) + l, z];
    const zz = linspace(0.6, 0.9, 4);
    b.pair('grille', boxUv(joined(...panels(zz.map((z) => [on(z, 0, 0.004), on(z, 0.5, 0.004), on(z, 1, 0.004)]), { closed: false, face: [0, 1, 0] }))), { noOcclude: true });
    if (b.hi) {
      b.pair(GLOSS, tube([on(0.6, 0, 0.004), on(0.6, 1, 0.004), ...zz.slice(1).map((z) => on(z, 1, 0.004)), on(0.9, 0, 0.004)], 0.006, 4, { caps: false }), { noOcclude: true });
      for (const z of linspace(0.64, 0.86, 5)) b.pair('gunmetal', joined(...panels([[on(z - 0.012, 0.05, 0.004), on(z - 0.012, 0.95, 0.004)], [on(z + 0.008, 0.05, 0.011), on(z + 0.008, 0.95, 0.011)]], { closed: false, face: [0, 1, 0] })), { noOcclude: true });
    }
  }
}

function screen(b: Builder) {
  // Shallow V-shaped wind deflector.
  const s = defineSurface((u, v) => {
    const x = (u - 0.5) * 2, ax = Math.abs(x), h = 0.075 * (1 - ax * ax * 0.8), k = Math.max(0, Math.min(1, v));
    return [x * 0.25, 0.52 - 0.035 * ax * ax + k * h - 0.01, -0.585 + 0.1 * ax + k * 0.06];
  }, { face: [0, 0.5, -1] });
  if (b.lo) return;
  b.add({ base: 'glass', color: '#18222c', opacity: 0.45 }, s.mesh(12, 2));
  b.add(GLOSS, boxUv(tube(s.line([0, 0.1], [1, 0.1], 16), 0.009, 5, { caps: false })), { noOcclude: true, maxLod: 0 });
}

function body(b: Builder) {
  const hull = monocoque(b), pr = prongs(b), pd = pods(b), fn = fins(b);
  splitter(b); tail(b); screen(b);
  const target = projector(joined(hull, pr, pd, fn).both());
  for (const s of [-1, 1]) {
    decal(b, 'roundel', target, [s * 0.46, 0.57, 0.92], [s, -0.35, 0], 0.12);
  }
  if (b.hi) {
    // Quick-release fasteners on the foredeck.
    for (const z of [-0.74, -0.62]) { const x = S.rim(z) * 0.72; b.pair('gunmetal', disc(0.009, 10).rot(-0.15).move(x, deckY(x, z) + 0.002, z), { noOcclude: true }); }
    // And at the corners of the engine cover.
    fasteners(b, [onDeck(target, 0.19, 0.61), onDeck(target, 0.15, 0.89)], 'aluminium', 0.008);
  }
}

export const channelGt: KartSpec = {
  id: 'channel-gt',
  body,
  wheels: { style: 'twin', radius: 0.225, rearRadius: 0.245, width: 0.23, rearWidth: 0.28, track: 0.625, rearTrack: 0.61, rim: 0.73, face: { base: 'gunmetal', color: '#6a6e75' }, lip: { base: 'aluminium', color: '#8e9196' }, nut: 'aluminium', caliper: { base: 'secondary', roughness: 0.35 }, maxSteer: 0.3, band: 'secondary' },
  anchors: { headlights: both([0.33, pAt.ym(P0) + 0.03, P0 + 0.02]), taillights: [[0, BAR_Y, BAR_Z]], exhausts: both(EXH),
    liftPoints: [...both([0.4, pAt.yt(-0.6) - 0.004, -0.6]), ...both([0.58, 0.485, 0.12])] },
  headlamps: false, tailbar: false, exhausts: false, liftPoints: false,
  seat: { back: 'low', mat: { base: 'leather', color: '#5c6068' }, insert: { base: 'mesh', slot: 'secondary', color: '#b0b0b0' }, shell: 'carbon', width: 0.5 },
  steering: { rim: { base: 'leather', color: '#25262a' }, spokes: GLOSS, marker: 'secondary', shape: 'flat' },
  suspension: { inner: 0.32, rearInner: 0.38, spread: 0.1, arm: { base: 'carbon', color: '#5a5e65' }, spring: 'secondary' },
  undertray: { y: 0.09, halfWidth: 0.42, front: -0.8, rear: 0.85, noseWidth: 0.24, tailWidth: 0.32, mat: CARBON },
  glider: { mount: [0.275, 0.49, 0.72], podLength: 0.34, pod: GLOSS, fairing: PAINT },
  foils: { accent: 'secondary' },
  finish: 'satin',
  grime: 0.15,
};
