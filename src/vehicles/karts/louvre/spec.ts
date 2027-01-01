/**
 * Louvre: a narrow sprinter drawn from shophouse lanes. Each side pod carries a framed shutter
 * of horizontal slats, and one round arch on pilasters, after a five-foot-way arcade, forms the
 * roll hoop. All curved bodywork is tessellated from smooth analytic surfaces.
 */
import {
  Geo, box, clamp01, cross, curve, decal, disc, dot, extrude, fillet, headlamp, isHero, joined, len, lidFasteners, linspace, madd, mix, mix3, mul, norm, panels, poly, projector, smooth, sub, superellipse, surface, sweep, tube,
  type Builder, type KartSpec, type Lid, type MaterialRef, type P3, type PartOpts, type SurfFn, type V2, type V3,
} from '../kit';

const MAIN: MaterialRef = { base: 'primarySolid', roughness: 0.4 };
const SECOND: MaterialRef = { base: 'secondarySolid', roughness: 0.4 };
const TRIM: MaterialRef = { base: 'trimSolid', roughness: 0.42 };
const HIDE: MaterialRef = { base: 'leather', color: '#cbbd9e' };
const DARK: MaterialRef = { base: 'plastic', color: '#2e2a28' };
const FINE: PartOpts = { maxLod: 0, noOcclude: true };
const both = (p: V3): V3[] => [[-p[0], p[1], p[2]], p];
const mirrorLoop = (h: readonly V3[]): P3[] => [...h.map((p) => [p[0], p[1], p[2]] as P3), ...h.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z] as P3)];
const spow = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);
const merge = (a: number[], extra: number[]) => {
  const out = [...extra];
  for (const z of a) if (extra.every((e) => Math.abs(e - z) > 0.008)) out.push(z);
  return out.sort((p, q) => p - q);
};

/** Grid over explicit samples with supplied normals; winding follows the normals. */
function grid(us: readonly number[], vs: readonly number[], f: SurfFn, n: SurfFn, keep?: (u: number, v: number) => boolean, uv: (u: number, v: number, p: P3) => V2 = (u, v) => [u, v]): Geo {
  const g = new Geo(), N = us.length;
  for (const v of vs) for (const u of us) { const p = f(u, v) as P3, t = uv(u, v, p); g.vertex(p, n(u, v), t[0], t[1]); }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < N - 1; i++) {
    if (keep && !keep((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue;
    const a = j * N + i, c = a + N + 1, A = g.p(a), C = g.p(c);
    const face = cross(sub(C, A), sub(g.p(a + N), g.p(a + 1)));
    if (len(face) < 1e-12) continue;
    if (dot(face, g.n(a)) + dot(face, g.n(c)) >= 0) g.quad(a, a + 1, c, a + N); else g.quad(a, a + N, c, a + 1);
  }
  return g;
}
/** Outward normal of a function, evaluated away from degenerate ends. */
const normalOf = (f: SurfFn, sgn: number, eu: number, ev: number, u0: number, u1: number, v0: number, v1: number): SurfFn => (u, v) => {
  const cu = Math.min(u1 - eu, Math.max(u0 + eu, u)), cv = Math.min(v1 - ev, Math.max(v0 + ev, v));
  return mul(norm(cross(sub(f(cu + eu, cv), f(cu - eu, cv)), sub(f(cu, cv + ev), f(cu, cv - ev)))), sgn);
};

// ---------------- central body ----------------
const NOSE = -1.0, TAIL = 0.9, NOSE_L = 0.2;
const W = curve([[-0.8, 0.275], [-0.62, 0.305], [-0.46, 0.365], [-0.3, 0.405], [0, 0.415], [0.3, 0.41], [0.6, 0.4], [TAIL, 0.35]], { monotone: true });
const TOP = curve([[-0.8, 0.49], [-0.6, 0.54], [-0.45, 0.5], [-0.2, 0.49], [0.4, 0.478], [TAIL, 0.47]], { monotone: true });
const BOT = curve([[-0.8, 0.12], [-0.5, 0.115], [0.4, 0.12], [TAIL, 0.2]], { monotone: true });
/** Elliptical closure of the nose, 0 at the tip and 1 where it meets the body. */
const closure = (z: number) => { const s = clamp01((z - NOSE) / NOSE_L); return Math.sqrt(Math.max(0, 1 - (1 - s) ** 2)); };
const EXP = 2 / 4;
const midY = (z: number) => mix(BOT(z), TOP(z), 0.42);
const halfW = (z: number) => W(z) * closure(z);

/** Half section: t = 0 on the crown, 0.5 at the widest point, 1 at the keel. */
const bodyF: SurfFn = (z, t) => {
  const k = closure(z), m = midY(z), a = clamp01(t) * Math.PI, c = Math.cos(a);
  const h = (c > 0 ? TOP(z) - m : m - BOT(z)) * k;
  return [W(z) * k * Math.pow(Math.max(0, Math.sin(a)), EXP), m + h * spow(c, EXP), z];
};
const bodyRaw = normalOf(bodyF, 1, 0.004, 0.004, NOSE + 0.001, TAIL, 0, 1);
const bodyN: SurfFn = (z, t) => {
  const n = bodyRaw(z, t), tip = 1 - smooth(NOSE, NOSE + 0.03, z);
  const q = norm(mix3(n, [0, 0, -1], tip));
  // Keep the crown and keel seamless across the mirror plane.
  const seam = smooth(0, 0.03, Math.min(t, 1 - t));
  return norm([q[0] * seam, q[1], q[2]]);
};
const onBody = (z: number, t: number, l = 0) => madd(bodyF(z, t), bodyN(z, t), l);
const tAtX = (z: number, x: number) => Math.asin(Math.pow(clamp01(x / Math.max(1e-4, halfW(z))), 1 / EXP)) / Math.PI;
const deckY = (x: number, z: number) => bodyF(z, tAtX(z, Math.abs(x)))[1];

const C0 = -0.52, C1 = 0.47, FLOOR = 0.15;
const openX = curve([[C0, 0], [-0.512, 0.12], [-0.485, 0.23], [-0.44, 0.295], [-0.365, 0.322], [-0.1, 0.335], [0.2, 0.335], [0.37, 0.325], [0.43, 0.285], [0.46, 0.19], [C1, 0]], { monotone: true });
const edge = (z: number) => (z > C0 && z < C1 ? openX(z) : 0);
const waist = (z: number) => mix(0.25, 0.33, smooth(-1.0, 0.9, z));

function tub(b: Builder): Geo {
  const extra = b.lo ? [C0, -0.42, 0.4, C1] : [C0, -0.515, -0.505, -0.485, -0.44, -0.365, 0.37, 0.43, 0.45, 0.46, C1];
  const nose = linspace(0, 1, b.pick(12, 6, 3)).map((s) => NOSE + NOSE_L * (1 - Math.cos((s * Math.PI) / 2)));
  const zs = merge([...nose, ...linspace(NOSE + NOSE_L, TAIL, b.pick(26, 12, 6))], extra);
  const rows = b.pick([...linspace(0, 0.7, 16), ...linspace(0.7, 1, 4).slice(1)], [...linspace(0, 0.7, 8), 0.85, 1], [0, 0.2, 0.38, 0.55, 0.75, 1]);
  const T = (z: number, r: number) => mix(edge(z) > 0 ? tAtX(z, edge(z)) : 0, 1, r);
  const g = grid(zs, rows, (z, r) => bodyF(z, T(z, r)), (z, r) => bodyN(z, T(z, r)), undefined, (z, r) => [z, T(z, r)]);
  // Mint below the waistline and in a broad band down the spine.
  const painted = g.clone().field((p, _, uv) => {
    const spine = uv[1] < 0.45 ? p[0] - 0.085 : 0.5;
    return Math.min(p[1] - waist(p[2]), spine);
  });
  b.pair(MAIN, painted, { split: SECOND, bead: 0.003 });

  const cz = zs.filter((z) => z >= C0 - 1e-6 && z <= C1 + 1e-6);
  const liner = panels(cz.map((z) => {
    const e = edge(z), y = deckY(e, z), fw = smooth(-0.28, -0.4, z), bk = smooth(0.36, C1, z) * 0.03;
    const x = mix(e, 0.24, fw), fz = mix(z + bk, -0.81, fw), rz = mix(z + bk, Math.min(z, -0.48), fw);
    return [[e, y, z], [x, mix(0.4, 0.44, fw), rz], [x, mix(0.28, 0.44, fw), mix(z + bk, -0.81, fw * fw)], [x, FLOOR, fz], [0, FLOOR, fz]] as P3[];
  }), { closed: false, crease: [3], face: [-1, 0.4, 0] });
  b.pair({ base: 'pleated', color: '#a08c70' }, joined(...liner).mapUv((p) => [p[2], p[1] + p[0]]).shade((p) => 0.6 + 0.4 * smooth(FLOOR, 0.48, p[1])));
  // Padded leather coaming.
  if (!b.lo) {
    const rim = cz.filter((z, i) => !b.hi || i % 2 === 0 || i === cz.length - 1 || Math.abs(z - C0) < 0.1 || Math.abs(z - C1) < 0.06);
    b.add(HIDE, tube(mirrorLoop(rim.map((z) => [edge(z), deckY(edge(z), z) + 0.002, z] as P3)), 0.014, 8, { closed: true }));
  }
  return g;
}

// ---------------- louvres ----------------
/**
 * Stack of angled slats in a local frame: slats run along `run` for `length`, stacked along
 * `up` over `height`, with their outer edges toward `out`.
 */
function slats(b: Builder, o: V3, run: V3, up: V3, out: V3, length: number, height: number, count: number, depth = 0.034): Geo {
  const g = new Geo(), pitch = height / count;
  // Profile in (out, up): outer lip low, inner edge high.
  const prof: V2[] = b.hi
    ? [[-0.5, 0.3], [0.42, -0.3], [0.5, -0.38], [0.46, -0.48], [0.36, -0.48], [-0.5, 0.1]]
    : [[-0.5, 0.3], [0.5, -0.42], [-0.5, 0.08]];
  const P = (s: number, i: number, q: V2): P3 => madd(madd(madd(o, run, s * length), up, (i + 0.5) * pitch + q[1] * pitch * 1.15), out, q[0] * depth);
  for (let i = 0; i < count; i++) {
    const faces = b.hi ? [[0, 1, 2, 3, 4], [4, 5]] : [[0, 1], [1, 2]];
    for (const [fi, f] of faces.entries()) {
      const strip = joined(...panels([f.map((k) => P(0, i, prof[k])), f.map((k) => P(1, i, prof[k]))], { closed: false, face: fi ? mul(up, -1) : norm(madd(out, up, 0.8)) }));
      g.merge(fi ? strip.shade(0.55) : strip.shade((_, __, t) => 0.55 + 0.45 * smooth(0, 1, t[0])));
    }
  }
  return g;
}

// ---------------- side pods ----------------
const P0 = -0.37, P1 = 0.37, PX = 0.675, PIN = 0.36, PY0 = 0.13, PY1 = 0.44;
const WIN = { z0: -0.2, z1: 0.22, y0: 0.19, y1: 0.365 };
/** Outer half-width of the pod, rounding off at both ends. */
const podX = (z: number) => {
  const f = clamp01((z - P0) / 0.15), r = clamp01((P1 - z) / 0.13);
  const k = Math.min(Math.sqrt(1 - (1 - f) ** 2), Math.sqrt(1 - (1 - r) ** 2));
  return mix(z < 0 ? 0.47 : 0.5, PX, k);
};
const podTop = (z: number) => PY1 + 0.015 * (z / P1) - 0.07 * (1 - smooth(P0 - 0.04, -0.18, z)) - 0.03 * smooth(0.24, P1 + 0.03, z);
const podBot = (z: number) => PY0 + 0.03 * (1 - smooth(P0 - 0.03, -0.2, z)) + 0.02 * smooth(0.24, P1 + 0.03, z);
/**
 * Pod section parameter v: 0..1 across the top, 1..2 over the shoulder, 2..3 down the flat
 * face (2 at the window head, 3 at the sill), 3..4 under the sill, 4..5 back along the floor.
 */
const podF: SurfFn = (z, v) => {
  const x = podX(z), t = podTop(z), bt = podBot(z), r = 0.075, rb = 0.045;
  const y2 = Math.min(WIN.y1 + 0.012, t - r * 0.6), y3 = WIN.y0 - 0.012;
  const R = Math.max(0.01, Math.min(r, t - y2));
  if (v <= 1) return [mix(PIN, x - R, v), t + 0.016 * Math.sin(Math.PI * v), z];
  if (v <= 2) { const a = (v - 1) * Math.PI * 0.5; return [x - R + R * Math.sin(a), y2 + (t - y2) * Math.cos(a), z]; }
  if (v <= 3) return [x, mix(y2, y3, v - 2), z];
  if (v <= 4) { const a = (v - 3) * Math.PI * 0.5; return [x - rb + rb * Math.cos(a), y3 - (y3 - bt) * Math.sin(a), z]; }
  return [mix(x - rb, PIN, v - 4), bt, z];
};
const podN = normalOf(podF, 1, 0.003, 0.02, P0 + 0.002, P1 - 0.002, 0, 5);

const rrect = (a0: number, a1: number, c0: number, c1: number, r: number, n = 3) => fillet([[a0, c0], [a1, c0], [a1, c1], [a0, c1]], r, n, true) as [number, number][];

function pods(b: Builder): Geo {
  const ends = (n: number) => linspace(0, 1, n).map((s) => 0.13 * (1 - Math.cos((s * Math.PI) / 2)));
  const e = ends(b.pick(7, 3, 2));
  const zs = merge([...e.map((d) => P0 + (d / 0.13) * 0.15), ...e.map((d) => P1 - d), ...linspace(-0.24, 0.24, b.pick(6, 2, 1))], [WIN.z0, WIN.z1]);
  const vs = b.pick([0, 0.5, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3, 3.25, 3.5, 3.75, 4, 5], [0, 1, 1.5, 2, 3, 3.5, 4, 5], [0, 1, 2, 3, 4, 5]);
  const inWin = (z: number, v: number) => z > WIN.z0 && z < WIN.z1 && v > 2 && v < 3;
  const g = grid(zs, vs, podF, podN, b.lo ? undefined : (z, v) => !inWin(z, v));
  // Terracotta skirt under the mint pod.
  b.pair(SECOND, g.clone().field((p) => p[1] - 0.165), { split: MAIN });
  for (const [z, d] of [[P0, -1], [P1, 1]] as const) b.pair(SECOND, poly(vs.map((v) => podF(z, v)), [0, 0, d]));

  const { z0, z1, y0, y1 } = WIN, zc = (z0 + z1) / 2, yc = (y0 + y1) / 2, L = z1 - z0, H = y1 - y0;
  if (b.lo) { b.pair(DARK, poly([[PX + 0.006, y0, z0], [PX + 0.006, y0, z1], [PX + 0.006, y1, z1], [PX + 0.006, y1, z0]], [1, 0, 0])); return g; }
  // Dark plenum behind the slats.
  const back = PX - 0.06;
  b.pair(DARK, box(0.01, H + 0.03, L + 0.02, 0).move(back, yc, zc).shade(0.6));
  for (const y of [y0 - 0.012, y1 + 0.012]) b.pair(DARK, box(0.06, 0.01, L, 0).move(PX - 0.03, y, zc));
  for (const z of [z0, z1]) b.pair(DARK, box(0.06, H + 0.03, 0.01, 0).move(PX - 0.03, yc, z));
  // Cream shutter frame with a centre stile, like a pair of shutters.
  const outer = rrect(z0 - 0.022, z1 + 0.022, y0 - 0.022, y1 + 0.022, 0.025), inner = rrect(z0 + 0.008, z1 - 0.008, y0 + 0.008, y1 - 0.008, 0.008, 2);
  const side = (o: V2[]) => o.map(([z, y]) => [-z, y] as V2);
  b.pair(TRIM, extrude(side(outer), 0.03, { bevel: 0.008, steps: 2, holes: [side(inner)] }).frame([0, 0, -1], [0, 1, 0], [1, 0, 0], [PX - 0.016, 0, 0]));
  b.pair(TRIM, box(0.03, H, 0.03, b.hi ? 0.007 : 0, 2).move(PX - 0.004, yc, zc));
  b.pair(SECOND, slats(b, [PX - 0.016, y0 + 0.008, z0 + 0.004], [0, 0, 1], [0, 1, 0], [1, 0, 0], L - 0.008, H - 0.016, b.pick(6, 3, 3)));
  if (b.hi) for (const z of [z0 - 0.006, z1 + 0.006]) for (const y of [y0 + 0.04, y1 - 0.04]) b.pair({ base: 'brass', color: '#b89a64' }, tube([[PX + 0.016, y - 0.016, z], [PX + 0.016, y + 0.016, z]], 0.005, 8), FINE);
  return g;
}

// ---------------- arch ----------------
const AZ = 0.57, AR = 0.375, SPRING = 0.6, RISE = 0.375;
/** Centre line of the arch for s in -1..1 over the crown. */
const archAt = (s: number): P3 => { const a = s * Math.PI * 0.5; return [AR * Math.sin(a), SPRING + RISE * Math.cos(a), AZ]; };

function hoop(b: Builder) {
  const o: PartOpts = { tag: 'hoop' };
  const ss = linspace(-1, 1, b.pick(30, 14, 10));
  const line: P3[] = [[-AR, 0.36, AZ], ...ss.map(archAt), [AR, 0.36, AZ]];
  // Sweep profile: (radial, depth). The section slims toward the crown.
  const sec = (rw: number, d: number, n: number): V2[] => Array.from({ length: n }, (_, i) => superellipse((i / n) * Math.PI * 2, rw, d, 3.2));
  const slim = (t: number) => mix(1, 0.72, smooth(0.15, 0.5, 0.5 - Math.abs(t - 0.5)));
  const arch = sweep(line, 0, 0, { profile: sec(0.034, 0.04, b.pick(16, 8, 6)), up: () => [0, 0, 1], scale: (t) => [slim(t), mix(1, 0.85, (1 - slim(t)) / 0.28)], caps: false });
  // Cream archivolt band painted down both faces of the crown.
  arch.field((p) => {
    const s = Math.atan2(p[0] / AR, (p[1] - SPRING) / RISE) / (Math.PI / 2), c = archAt(Math.max(-1, Math.min(1, s)));
    return Math.max(Math.hypot(p[0] - c[0], p[1] - c[1]) - 0.011, SPRING - p[1]);
  });
  b.add(MAIN, arch, { ...o, split: TRIM });
  // Pilaster capitals and plinths.
  b.pair(TRIM, box(0.09, 0.028, 0.108, b.hi ? 0.008 : 0, 2).move(AR, SPRING, AZ), o);
  b.pair(TRIM, box(0.08, 0.014, 0.096, b.hi ? 0.005 : 0, 1).move(AR, SPRING - 0.022, AZ), { ...o, maxLod: 0 });
  b.pair(TRIM, box(0.095, 0.07, 0.118, b.hi ? 0.015 : 0, 2).move(AR, 0.45, AZ), o);
  // Back stays down to the haunches.
  const from = archAt(0.8);
  b.pair(MAIN, tube([from, [0.345, 0.36, 0.84]], (t) => mix(0.015, 0.02, t), 10), o);
}

// ---------------- nose ----------------
const LAMP: P3 = [0.225, 0.4, -0.93];
/** Where the nose surface passes through (x, y), pushed forward by `l`. */
function noseAt(x: number, y: number, l: number): P3 {
  let lo = NOSE, hi = NOSE + NOSE_L;
  for (let i = 0; i < 16; i++) {
    const z = (lo + hi) / 2, m = midY(z), k = Math.max(1e-4, closure(z)), h = (y > m ? TOP(z) - m : m - BOT(z)) * k;
    if ((Math.abs(x) / (W(z) * k)) ** (2 / EXP) + (Math.abs(y - m) / h) ** (2 / EXP) > 1) lo = z; else hi = z;
  }
  return [x, y, hi - l];
}
function nose(b: Builder) {
  // Faired nacelles on the nose shoulders carry recessed oval lamps.
  const nac: SurfFn = (u, v) => {
    const a = v * Math.PI * 2, k = clamp01(u), q = k < 0.08 ? mix(0.88, 1, Math.sin((k / 0.08) * Math.PI * 0.5)) : 1 - 0.6 * smooth(0.25, 1, k);
    const [x, y] = superellipse(a, 0.078 * q, 0.046 * q, 2.8);
    return [LAMP[0] + 0.045 * k + x, LAMP[1] + 0.03 * k + y, LAMP[2] + 0.006 + 0.3 * k];
  };
  const nn = normalOf(nac, -1, 0.005, 0.005, 0, 1, -1, 2);
  const us = b.pick([0, 0.02, 0.05, 0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 1], [0, 0.08, 0.4, 0.7, 1], [0, 0.5, 1]);
  // The buried inner wall of each nacelle stops short of the footwell.
  const clear = (g: Geo) => g.warp((p) => (p[2] > -0.81 && p[1] < 0.425 ? [Math.max(p[0], 0.225), p[1], p[2]] : p));
  b.pair(MAIN, clear(grid(us, linspace(0, 1, b.pick(20, 10, 6)), nac, nn)));
  b.pair(DARK, poly(linspace(0, 1, 12).slice(0, 12).map((v) => nac(0, v)), [0, 0, -1]));
  for (const s of [-1, 1]) headlamp(b, [s * LAMP[0], LAMP[1], LAMP[2] - 0.002], [0.1 * s, 0.04, -1], { radius: 0.036, aspect: [1.75, 0.95], bezel: TRIM, housing: false });

  // Arched intake on the nose, framed in cream and crossed by slats.
  const gy = 0.205, gw = 0.17, gh = 0.12, M = b.pick(28, 14, 8);
  const ex = (s: number) => (s > 0 ? 2.8 : 5);
  const rim: V2[] = linspace(0, Math.PI * 2, M).slice(0, M).map((a) => { const [px, py] = superellipse(a, gw, gh / 2, ex(Math.sin(a))); return [px, gy + gh / 2 + py]; });
  const gp = (i: number, k: number): P3 => { const [x, y] = rim[i % M]; return noseAt(x * k, mix(gy + gh / 2, y, k), b.lo ? 0.015 : 0.005); };
  b.add(b.lo ? DARK : 'grille', grid(linspace(0, M, M), b.lo ? [0, 1] : [0, 0.5, 1], gp, (i, k) => { const p = gp(i, Math.max(k, 0.3)); return norm([p[0] * 3, (p[1] - midY(p[2])) * 3, -0.6]); }, undefined, (_, __, p) => [p[0], p[1]]), { noOcclude: true });
  if (!b.lo) {
    b.add(TRIM, tube(rim.map(([x, y]) => noseAt(x, y, 0.006)), 0.008, 6, { closed: true }), { noOcclude: true });
    for (const d of b.hi ? [0.03, 0.058, 0.086] : [0.04, 0.08]) {
      const s = (d - gh / 2) / (gh / 2), e = ex(s), w = gw * (1 - Math.abs(s) ** e) ** (1 / e);
      b.add(SECOND, tube(linspace(-w, w, b.pick(8, 4, 2)).map((x) => noseAt(x, gy + d, 0.009)), 0.006, 5, { caps: false }), { noOcclude: true });
    }
  }
  // Wrap-around screen.
  if (!b.lo) {
    const scr: SurfFn = (u, v) => {
      const x = (u * 2 - 1) * 0.27, z = -0.62 + 0.09 * (x / 0.27) ** 2, h = 0.006 + 0.07 * Math.sqrt(Math.max(0, 1 - (x / 0.27) ** 4));
      return [x * (1 - 0.04 * v), deckY(x, z) - 0.006 + v * h, z + v * 0.06];
    };
    b.add({ base: 'glass', color: '#6f8a86', opacity: 0.3 }, surface(scr, 16, 2, { face: [0, 0.5, -1] }));
    if (b.hi) b.add(TRIM, tube(linspace(0.02, 0.98, 16).map((u) => scr(u, 1)), 0.005, 5), FINE);
  }
}

// ---------------- tail ----------------
const TL: P3 = [0.215, 0.385, TAIL + 0.012];
const EXH: P3 = [0, 0.285, TAIL + 0.085];
/** Arch outline in XY, centred on x with its sill at y. */
const archShape = (x: number, y: number, w: number, h: number, n: number): V2[] => [[x + w, y], ...linspace(0, Math.PI, n).map((a) => [x + w * Math.cos(a), y + h - w + w * Math.sin(a)] as V2), [x - w, y]];

function tail(b: Builder) {
  const ring = mirrorLoop(linspace(0, 1, b.pick(16, 8, 4)).map((t) => bodyF(TAIL, t)));
  // Rolled lip into a recessed, slatted transom.
  const c: P3 = [0, midY(TAIL), TAIL];
  const inset = (p: V3, k: number, d: number): P3 => { const q = mix3(c, p, k); return [q[0], q[1], TAIL + d]; };
  if (b.lo) b.add(SECOND, poly(ring, [0, 0, 1]));
  else {
    const lip: V2[] = b.hi ? [[1, 0], [0.985, 0.01], [0.95, 0.014], [0.91, 0.01], [0.885, 0], [0.87, -0.03]] : [[1, 0], [0.95, 0.014], [0.9, 0.005], [0.87, -0.03]];
    const M = ring.length, ids = linspace(0, M, M), steps = lip.map((_, i) => i);
    const at = (i: number, j: number) => inset(ring[i % M], lip[j][0], lip[j][1]);
    const ln = (i: number, j: number): P3 => {
      const r = norm(sub(ring[i % M], c)), a = lip[Math.max(0, j - 1)], d = lip[Math.min(lip.length - 1, j + 1)];
      return norm(madd([0, 0, (a[0] - d[0]) * 0.3], r, d[1] - a[1]));
    };
    b.add(SECOND, grid(ids, steps, at, ln));
    b.add({ base: 'grille', color: '#4a4644' }, poly(ring.map((p) => inset(p, 0.87, -0.03)), [0, 0, 1], (p) => [p[0], p[1]]));
    // Horizontal slats fill the transom, each cut to the width of the opening.
    const n = b.pick(8, 5, 2), lo = BOT(TAIL) + 0.03, hi = TOP(TAIL) - 0.03, pitch = (hi - lo) / n;
    const halfAt = (y: number) => { const m = c[1], h = (y > m ? TOP(TAIL) - m : m - BOT(TAIL)) * 0.87; return W(TAIL) * 0.87 * Math.max(0, 1 - Math.min(1, Math.abs(y - m) / h) ** (2 / EXP)) ** (EXP / 2); };
    const bank = new Geo();
    for (let i = 0; i < n; i++) { const y = lo + i * pitch, w = Math.min(halfAt(y), halfAt(y + pitch)) + 0.01; bank.merge(slats(b, [-w, y, TAIL - 0.016], [1, 0, 0], [0, 1, 0], [0, 0, 1], 2 * w, pitch, 1, 0.022)); }
    b.add({ base: 'secondarySolid', color: '#8a8a8a', roughness: 0.5 }, bank);
  }
  // Arched tail lamps, one each side, divided into horizontal cells.
  const n = b.pick(10, 5, 3);
  for (const s of [-1, 1]) {
    const x = s * TL[0], y = TL[1] - 0.055;
    const lensO = archShape(x, y, 0.046, 0.11, n), lz = TAIL + 0.008;
    if (!b.lo) {
      b.add('plasticGloss', extrude(archShape(x, y - 0.006, 0.052, 0.122, n), 0.04, { bevel: 0 }).move(0, 0, lz - 0.043));
      b.add('plasticGloss', tube(archShape(x, y, 0.046, 0.11, n).map(([a, d]) => [a, d, lz + 0.002] as P3), 0.008, 6, { closed: true }), { noOcclude: true });
      if (isHero()) b.add(TRIM, tube(archShape(x, y - 0.008, 0.054, 0.126, n).map(([a, d]) => [a, d, lz] as P3), 0.0045, 5, { closed: true }), { noOcclude: true });
    }
    b.add({ base: 'tailLens', glow: 1.1 }, poly(lensO.map(([a, d]) => [a, d, lz] as P3), [0, 0, 1], (p) => [(p[1] - y - 0.05) / 0.066, (p[0] - x) / 0.056]), { noOcclude: true, aspect: 1.25 });
  }
  outlet(b);
}

/** One wide, flattened outlet divided by horizontal vanes, with a slash-cut heat-tinted mouth. */
function outlet(b: Builder) {
  const [cx, cy, cz] = EXH, L = 0.13, rx = 0.13, ry = 0.045;
  const ring = (k: number, a: number, grow = 0): P3 => {
    const flare = mix(0.82, 1, smooth(0, 0.8, k));
    const [x, y] = superellipse(a * Math.PI * 2, rx * flare + grow, ry * flare + grow, 3.4);
    return [cx + x, cy + y + 0.012 * k, cz - L + L * k + (y / ry) * 0.018 * k];
  };
  const N = b.pick(28, 12, 8), as = linspace(0, 1, N);
  const outer: SurfFn = (k, a) => ring(k, a);
  const nrm = normalOf(outer, -1, 0.01, 0.005, 0, 1, -1, 2);
  b.add('heatTint', grid(b.hi ? [0, 0.4, 0.7, 1] : [0, 1], as, outer, nrm, undefined, (k, a) => [a, 1.2 - k * 0.95]));
  if (b.lo) { b.add('void', poly(as.slice(0, N).map((a) => ring(1, a)), [0, 0, 1])); return; }
  const inner: SurfFn = (k, a) => ring(k, a, -0.007);
  b.add({ base: 'heatTint', color: '#e0d8d0' }, grid([0, 0.5, 1], as, (k, a) => ring(1 + 0.03 * Math.sin(k * Math.PI), a, -0.007 * k), () => [0, 0.3, 1], undefined, (_, a) => [a, 0.55]));
  b.add('castMetal', grid([0.3, 1], as, inner, (k, a) => mul(nrm(k, a), -1)).shade((p) => 0.3 + 0.5 * smooth(cz - 0.08, cz, p[2])));
  b.add('boostGlow', poly(as.slice(0, N).map((a) => ring(0.4, a, -0.006)), [0, 0, 1]), { noOcclude: true });
  // Two vanes across the mouth.
  for (const d of [-0.014, 0.014]) b.add({ base: 'heatTint', color: '#e0d8d0' }, box(rx * 1.9, 0.006, 0.05, 0).rot(-0.15).move(cx, cy + 0.01 + d, cz - 0.03 + (d / ry) * 0.016).mapUv((p) => [p[0], 0.8 - (p[2] - cz + 0.05) * 6]), { noOcclude: true });
  // Bezel where the outlet leaves the transom.
  const collar: SurfFn = (k, a) => { const p = ring(0.3, a, mix(0.02, 0.004, k)); return [p[0], p[1], mix(TAIL - 0.035, TAIL + 0.005, k)]; };
  b.add(TRIM, grid([0, 0.7, 1], as, collar, normalOf(collar, -1, 0.01, 0.005, 0, 1, -1, 2)));
}

const GM: P3 = [0.245, 0.5, 0.75];
// Bonnet and engine lid, kept clear of the nacelles, plinths and grille surround.
const LIDS: Lid[] = [[-0.86, -0.655, 0.12, 0.15], [0.53, 0.86, 0.145, 0.135]];
function body(b: Builder) {
  const t = tub(b), p = pods(b);
  hoop(b); nose(b); tail(b);
  // Low plinths seat the glider pods in the deck.
  b.pair(MAIN, box(0.14, 0.08, 0.26, b.pick(0.035, 0.02, 0), 2).move(GM[0], GM[1] - 0.045, GM[2]));
  const target = projector(joined(t, p).both());
  lidFasteners(b, target, LIDS);
  decal(b, 'roundel', target, [0, 0.52, -0.72], [0, 1, -0.25], 0.17, { up: [0, 0, 1] });
  for (const s of [-1, 1]) decal(b, 'roundel', target, [s * 0.55, PY1, 0], [0, 1, 0], 0.17, { up: [-s, 0, 0] });
  // Flush lift sockets.
  if (b.hi) for (const q of LIFTS) {
    b.add(DARK, disc(0.016, 16).move(q[0], q[1] + 0.003, q[2]), FINE);
    b.add({ base: 'aluminium', color: '#a8a49c' }, disc(0.021, 16, { inner: 0.015 }).move(q[0], q[1] + 0.004, q[2]), FINE);
  }
}
const LIFTS = [...both([0.2, deckY(0.2, -0.6), -0.6]), ...both([0.5, podTop(0.27) + 0.016, 0.27])];

export const louvre: KartSpec = {
  id: 'louvre',
  body,
  wheels: { style: 'multi', spokes: 10, radius: 0.225, rearRadius: 0.235, width: 0.2, rearWidth: 0.23, track: 0.6, rearTrack: 0.59, rim: 0.7, face: TRIM, lip: { base: 'aluminium', color: '#9c9890' }, nut: 'secondarySolid', caliper: MAIN, maxSteer: 0.3 },
  anchors: { headlights: both(LAMP), taillights: both(TL), exhausts: [EXH], liftPoints: LIFTS },
  headlamps: false, tailbar: false, exhausts: false, liftPoints: false,
  seat: { back: 'notched', height: 0.68, mat: HIDE, insert: { base: 'pleated', color: '#b9a888' }, shell: SECOND, width: 0.5 },
  steering: { rim: HIDE, spokes: { base: 'aluminium', color: '#b0aca4' }, marker: 'primarySolid' },
  suspension: { inner: 0.3, rearInner: 0.34, spread: 0.1, spring: 'secondarySolid' },
  undertray: { y: 0.09, halfWidth: 0.6, front: -0.85, rear: 0.8, noseWidth: 0.18, tailWidth: 0.26, mat: DARK },
  glider: { mount: GM, podLength: 0.2, pod: SECOND, fairing: false, tip: { base: 'sail', slot: 'secondary' } },
  foils: { accent: 'secondarySolid', mat: { base: 'primarySolid', roughness: 0.45 } },
  lids: LIDS,
  grime: 0.12,
};
