/** Reusable kit components. All functions add geometry to a Builder. */
import { FIT } from '../../core/fit';
import type { Builder, PartOpts } from './builder';
import {
  Geo, add, blob, box, clamp01, cross, cyl, defineSurface, disc, dot, drape, ellipseProfile, exact, isHero, pipe, extrude, fillet, lathe, madd, mix, mix3, mul, norm,
  patch, path, prism, projector, rectProfile, segs, slab, smooth, solidify, strut, sub, superellipse, surface, sweep, torus, tube,
  type P3, type V2, type V3,
} from './geo';
import { resolveRole, type MaterialRef } from './roles';

const along = (g: Geo, at: V3, dir: V3) => g.orient([0, 1, 0], dir, at);

// ---------- generic hardware ----------
/** Bolt head standing on `at`, pointing along `n`. */
export function bolt(b: Builder, at: V3, n: V3 = [0, 1, 0], r = 0.008, m: MaterialRef = 'steel') {
  if (b.lod === 0) b.add(m, along(prism(r, r * 0.6), madd(at, n, -r * 0.1), n), { noOcclude: true });
}

export interface LampOpts {
  radius?: number; bezel?: MaterialRef; housing?: MaterialRef | false; depth?: number; lens?: MaterialRef; /** Stretch [x, y]. */ aspect?: V2;
  /** Glass cover over a recessed reflector. Defaults on for headlamps at LOD 0. */
  glass?: boolean;
  /** Depth of the reflector behind the bezel, as a share of the radius. */
  recess?: number;
}
/**
 * Round lamp whose bezel face is centred at `at`, pointing along `dir`. The lens sits recessed
 * inside the bezel. Pass `lens: 'tailLens'` for a tail lamp.
 */
export function headlamp(b: Builder, at: V3, dir: V3 = [0, 0, -1], o: LampOpts = {}) {
  const r = o.radius ?? 0.06, d = o.depth ?? r * 1.1, [ax, ay] = o.aspect ?? [1, 1];
  const F = norm(dir), Xa = norm(cross([0, 1, 0], F)), Ya = cross(F, Xa);
  const put = (g: Geo) => g.rot(Math.PI / 2).scale(ax, ay, 1).frame(Xa, Ya, F, at);
  const lens = o.lens ?? 'headlamp';
  if (b.lo) { b.add(lens, put(exact(() => disc(r * 1.08, 8)))); return; }
  const tail = resolveRole(lens).emit === 'tail';
  if (o.housing !== false) b.add(o.housing ?? 'plasticGloss', put(lathe([[0, -d], [r * 0.6, -d * 0.92], [r * 0.95, -d * 0.5], [r * (tail ? 1.2 : 1.08), -r * 0.08]], 20, { smooth: b.hi ? 5 : 0, crease: 80 })));
  const glass = b.hi && (o.glass ?? lens === 'headlamp'), rec = r * (o.recess ?? (glass ? 0.12 : tail ? 0.22 : 0.1)), n = 22;
  if (tail) {
    // Slim trim ring around a dark gasket that holds the lens back from the face.
    const hero = b.hi && isHero();
    b.add(o.bezel ?? 'chrome', put(lathe(hero ? [[r * 1.2, -r * 0.25], [r * 1.22, 0], [r * 1.17, r * 0.08], [r * 1.12, r * 0.05]] : b.hi ? [[r * 1.22, -r * 0.2], [r * 1.16, r * 0.08], [r * 1.11, r * 0.05]] : [[r * 1.22, -r * 0.2], [r * 1.12, r * 0.06]], n, { crease: 80 })));
    b.add({ base: 'plasticGloss', color: '#0d0d0e' }, put(lathe(hero ? [[r * 1.13, r * 0.05], [r * 1.02, r * 0.04], [r * 0.95, -rec]] : [[r * 1.13, r * 0.05], [r * 0.95, -rec]], n, { crease: 50 })));
    b.add(lens, put(disc(r * 0.97, n, { rings: 2, dome: r * 0.08 }).move(0, -rec, 0)), { aspect: ax / ay });
  } else {
    b.add(o.bezel ?? 'chrome', put(lathe(b.hi ? [[r * 1.1, -r * 0.2], [r * 1.12, 0], [r * 1.05, r * 0.08], [r * 0.97, r * 0.04], [r * 0.94, -rec]] : [[r * 1.12, -r * 0.15], [r * 1.05, r * 0.08], [r * 0.94, -rec]], n, { crease: 80 })));
    b.add(lens, put(disc(r * 0.96, n, { rings: 2, dome: glass ? -r * 0.04 : r * 0.06 }).move(0, -rec, 0)));
  }
  if (glass) b.add({ base: 'glass', opacity: 0.08, color: '#a9b8c2' }, put(disc(r * 0.97, n, { rings: 1, dome: r * 0.14 }).move(0, -r * 0.04, 0)));
}

/** Tail light bar following a path, lens facing `dir`, seated in a housing with an optional bezel. */
export function tailbar(b: Builder, pts: readonly V3[], o: { height?: number; depth?: number; dir?: V3; housing?: MaterialRef; lens?: MaterialRef; bezel?: MaterialRef | false } = {}) {
  const h = o.height ?? 0.03, d = o.depth ?? 0.03, dir = o.dir ?? [0, 0, 1];
  const N = pts.length, ext = (i: number, j: number, k: number): P3 => madd(pts[i], norm(sub(pts[i], pts[j])), k);
  const run = [ext(0, 1, h * 0.4), ...pts.slice(1, -1), ext(N - 1, N - 2, h * 0.4)];
  if (!b.lo) {
    b.add(o.housing ?? 'plasticGloss', sweep(run.map((p) => madd(p, dir, -d * 0.5)), 0, 0, { profile: rectProfile(h * 1.7, d, h * 0.5, 1), up: dir }));
    if (b.hi && o.bezel !== false) {
      const T = norm(sub(pts[N - 1], pts[0])), S = norm(cross(dir, T)), e = h * 0.72;
      const loop: P3[] = [...pts.map((p) => madd(p, S, e)), madd(ext(N - 1, N - 2, e * 0.8), S, e * 0.5), madd(ext(N - 1, N - 2, e * 0.8), S, -e * 0.5),
        ...pts.slice().reverse().map((p) => madd(p, S, -e)), madd(ext(0, 1, e * 0.8), S, -e * 0.5), madd(ext(0, 1, e * 0.8), S, e * 0.5)];
      b.add(o.bezel ?? 'chrome', tube(loop.map((p) => madd(p, dir, 0.002)), Math.min(0.005, h * 0.18), 5, { closed: true }), { noOcclude: true });
    }
  }
  let L = 0; const acc = pts.map((p, i) => (i ? (L += Math.hypot(...sub(p, pts[i - 1]))) : 0));
  const lens = surface((u, v) => {
    const f = clamp01(u) * (N - 1), i = Math.min(N - 2, Math.floor(f)), c = mix3(pts[i], pts[i + 1], f - i);
    const S = norm(cross(dir, sub(pts[i + 1], pts[i])));
    return madd(madd(c, S, (v - 0.5) * h), dir, 0.002 + Math.sin(v * Math.PI) * h * 0.3);
  }, 1, 2, { us: acc.map((_, i) => i / (N - 1)), face: dir, uv: (u, v) => [acc[Math.round(u * (N - 1))] ?? 0, v] });
  b.add(o.lens ?? 'taillamp', lens);
}

/**
 * Exhaust tip with a rolled lip, heat tint and a dark bore. `at` is the outlet centre.
 * `mount` adds a mounting flange at the root.
 */
export function exhaustTip(b: Builder, at: V3, o: { radius?: number; length?: number; dir?: V3; mat?: MaterialRef; glow?: boolean; mount?: MaterialRef | false } = {}) {
  const r = o.radius ?? 0.035, L = o.length ?? 0.14, d = o.dir ?? [0, 0, 1], t = Math.max(0.004, r * 0.13);
  const prof: V2[] = b.lo ? [[r, -L], [r, 0], [0, 0]] : b.hi ? [[r, -L], [r, -L * 0.5], [r * 1.04, -t], [r * 1.02, -t * 0.2], [r - t * 0.6, 0], [r - t * 1.3, -t * 0.6]] : [[r, -L], [r * 1.04, -t], [r - t, 0]];
  b.add(o.mat ?? 'heatTint', along(lathe(prof, 16, { crease: 80 }).mapUv((p, uv) => [uv[0], 0.08 - (p[1] / Math.max(L, 0.08)) * 0.9]), at, d));
  if (b.lo) return;
  b.add('castMetal', along(lathe([[r - t * 1.2, -t * 0.5], [r - t * 1.2, -L * 0.6], [0, -L * 0.6]], 16), at, d).shade(0.35));
  if (o.glow) b.add({ base: 'boostGlow', color: '#ff7a2a' }, along(disc(r * 0.8, 16), madd(at, d, -L * 0.55), d));
  if (b.hi && isHero() && L >= 0.06) {
    // Band clamp with its screw housing.
    const y = -L * (o.mount ? 0.36 : 0.7), rc = r * 1.02 + 0.003;
    b.add('steel', along(lathe([[r, y - 0.007], [rc, y - 0.006], [rc, y + 0.006], [r, y + 0.007]], 16, { crease: 60 }), at, d), { noOcclude: true });
    b.add('gunmetal', along(box(0.012, 0.018, 0.012, 0.003, 1).move(rc + 0.003, y, 0), at, d), { noOcclude: true });
  }
  if (o.mount) b.add(o.mount, along(lathe([[r * 1.45, -L - 0.01], [r * 1.45, -L * 0.6], [r * 1.3, -L * 0.54], [r * 0.98, -L * 0.52]], 16), at, d));
}

/** Number roundel or league badge conformed to target geometry. */
export function decal(b: Builder, kind: 'roundel' | 'badge', target: Geo | ReturnType<typeof projector>, at: V3, normal: V3, size = 0.16, o: { up?: V3; color?: string } = {}) {
  if (b.lo && kind === 'badge') return;
  const t = target instanceof Geo ? projector(target) : target;
  const face = b.lo ? exact(() => disc(size / 2, 10, { rings: 2 })) : disc(size / 2, 28, { rings: 3 });
  const g = kind === 'roundel' ? face.rot(Math.PI / 2).mapUv((_, uv) => [uv[0] * 0.5 + 0.5, uv[1] * 0.5 + 0.5]) : patch(size, size, 6);
  b.add(kind, drape(g, t, at, normal, o.up ?? [0, 1, 0], b.pick(0.002, 0.004, 0.012)), { color: o.color });
}

// ---------- cockpit ----------
export interface SeatStyle {
  mat?: MaterialRef; insert?: MaterialRef; shell?: MaterialRef | false;
  /**
   * 'notched': backrest with a U-shaped opening that tails pass through.
   * 'tunnel': tall backrest with a framed opening low in the centre that clears FIT.tailPort.
   * 'low': backrest stops below the tail port. 'full': closed backrest; it blocks tails, so avoid it.
   */
  back?: 'notched' | 'tunnel' | 'low' | 'full';
  height?: number; width?: number;
  /** Frame around the tunnel opening. Defaults to the seat upholstery. */
  port?: MaterialRef;
  /** Upholstered panel that closes the opening for racers without a tail. Default true. */
  fill?: boolean;
}

/** Space tails need through the seat back. */
const TAIL_PORT = FIT.tailPort;

/** Rounded profile for padded lips. */
const lip = (w: number, h: number): V2[] => ellipseProfile(w, h, 8);

export function buildSeat(b: Builder, s: SeatStyle = {}) {
  const mat = s.mat ?? 'leather', def = resolveRole(mat), leather = def.pattern === 'leather' || def.pattern === 'stitched' || def.pattern === 'pleated';
  const ins: MaterialRef = s.insert ?? (leather ? { ...def, pattern: 'pleated' } : mat), shell0 = s.shell === undefined ? 'carbon' : s.shell || mat;
  // Lift near-black shells a little so pressing and lips stay readable.
  const shell: MaterialRef = shell0 === 'carbon' ? { base: 'carbon', color: '#55595f', roughness: 0.32, metalness: 0.4 } : shell0;
  const shellDef = resolveRole(shell);
  const pad: MaterialRef = leather ? { ...def, pattern: 'stitched' } : mat;
  const [lo, hi] = [FIT.seatBack.low, FIT.seatBack.high], [, sy, sz] = FIT.seat;
  const kind = s.back ?? 'notched', tunnel = kind === 'tunnel';
  // Clear half-width of seat openings, leaving room for the frame outside the port.
  const gap = TAIL_PORT.halfWidth + 0.022, below = TAIL_PORT.low - 0.025, crown = TAIL_PORT.high + 0.045;
  const W = Math.max((s.width ?? 0.48) / 2, tunnel ? gap + 0.11 : kind === 'notched' ? gap + 0.1 : 0);
  // Backrests stay low enough that short racers show from the chase camera.
  const top = kind === 'low' ? 0.42 : tunnel ? Math.max(crown + 0.09, Math.min(0.72, s.height ?? 0.7)) : kind === 'notched' ? Math.min(0.64, s.height ?? 0.62) : s.height ?? 0.78;
  const zb = (y: number) => mix(lo[2], hi[2], (y - lo[1]) / (hi[1] - lo[1]));
  const grain = (q: P3, _: V2, n: P3): V2 => (Math.abs(n[1]) > 0.7 ? [q[0], q[2]] : [q[0] + q[2], q[1]]);
  b.with({ fitExempt: true, tag: 'seat' }, () => {
    const base = defineSurface((u, v) => {
      const x = u * 2 - 1, ax = Math.abs(x);
      const z = mix(sz - 0.22, lo[2] + 0.04, v), w = W * mix(0.84, 1, smooth(0, 0.5, v));
      // Flat cushion between squared bolsters.
      const y = sy + 0.006 * (0.5 - v) + 0.052 * smooth(0.6, 0.82, ax) - 0.035 * smooth(0.88, 1, ax) - 0.035 * (1 - smooth(0, 0.08, v));
      return [x * w, y, z];
    }, { face: [0, 1, 0] });
    const samples = (a: number[]) => a.map((x) => (x + 1) / 2);
    if (b.lo) b.add(ins, base.mesh(4, 3));
    else {
      const vs = b.hi ? [0, 0.03, 0.08, 0.5, 1] : [0, 0.08, 1];
      b.add(ins, base.mesh(4, 6, { us: samples([-0.62, 0, 0.62]), vs, uv: (u, v) => [v * 0.5, (u - 0.5) * 0.5] }));
      for (const k of [-1, 1]) {
        const xs = [0.62, 0.69, 0.76, 0.88, 0.95, 1].map((x) => x * k).sort((p, q) => p - q);
        b.add(pad, base.mesh(5, 6, { us: samples(b.hi ? xs : [0.62 * k, 0.78 * k, k].sort((p, q) => p - q)), vs, uv: (u, v) => [v * 0.5, k * (Math.abs(u * 2 - 1) - 0.62) * 0.24 + k * 1e-4] }));
      }
      b.add(shell, solidify(base.mesh(6, 4, { vs: [0.02, 0.5, 1], lift: -0.012 }), 0.05, { back: false }).mapUv(grain));
    }

    // Front face of the backrest at half-width fraction x (-1..1) and height y.
    const SPLIT = tunnel ? 0.72 : kind === 'full' ? 0.6 : Math.min(0.8, gap / W + 0.12);
    const halfW = (y: number) => W * (1 - (tunnel ? 0.2 : 0.26) * clamp01((y - (tunnel ? 0.5 : 0.35)) / (tunnel ? 0.3 : 0.45)) ** 1.6);
    /** Metres across the backrest. Through the tunnel, x = 0.62 stays on the edge of the opening. */
    const X = (x: number, y: number, g = 0) => {
      const w = halfW(y) + g, ax = Math.abs(x);
      if (!tunnel) return x * w;
      const m = ax < 0.62 ? (ax / 0.62) * gap : mix(gap, w, (ax - 0.62) / 0.38);
      return Math.sign(x) * m;
    };
    const face = (x: number, y: number): P3 => {
      const k = clamp01((y - 0.35) / 0.45), ax = Math.abs(x);
      // Bolsters step forward from the insert, then taper out toward the shoulders.
      const bol = smooth(SPLIT - 0.04, SPLIT + 0.16, ax);
      return [X(x, y), y, zb(y) - (0.022 * bol + 0.06 * smooth(SPLIT, 1, ax)) * (1 - 0.55 * k)];
    };
    /** Smoother back surface that the shell follows. */
    const backZ = (x: number, y: number) => { const k = clamp01((y - 0.35) / 0.45); return zb(y) + 0.036 - 0.07 * smooth(tunnel ? 0.6 : 0.45, 1, Math.abs(x)) * (1 - 0.55 * k); };

    // Rounded shoulders: an elliptical falloff toward the outer edge.
    const round = (t: number) => 1 - Math.sqrt(Math.max(0, 1 - clamp01(t) ** 2));
    const kindTop = (x: number) => { const ax = Math.abs(x); return kind === 'notched' ? top - 0.07 * round((ax - 0.72) / 0.28) : top - 0.02 * ax * ax - 0.1 * round((ax - 0.45) / 0.55); };
    const floorY = sy - 0.04;
    // Tunnel outline: a superellipse that passes outside the port's upper corners.
    const corner = TAIL_PORT.high + 0.02, SIDE = 0.62, POST = 0.02;
    const archY = (ax: number) => {
      if (ax < SIDE) {
        // Inner span maps onto |X| in 0..gap.
        const t = ax / SIDE;
        return corner + (crown - corner) * Math.sqrt(Math.max(0, 1 - t ** 4));
      }
      return mix(corner, floorY, clamp01((ax - SIDE) / POST));
    };
    const y0 = (x: number) => (tunnel ? archY(Math.abs(x)) : floorY);
    const nX = gap / halfW(below);
    const y1 = (x: number) => (kind === 'notched' || kind === 'low' ? mix(below, kind === 'low' ? top - 0.03 * smooth(0.9, 1, Math.abs(x)) : kindTop(x), smooth(nX + 0.02, Math.min(0.86, nX + 0.2), Math.abs(x))) : kindTop(x));
    const cols = tunnel
      ? b.pick([0, 0.2, 0.36, 0.48, 0.56, 0.6, SIDE, SIDE + POST, 0.72, 0.78, 0.85, 0.93, 1], [0, 0.4, 0.56, SIDE, SIDE + POST, 0.82, 1], [0, 0.5, SIDE, SIDE + POST, 1])
      : kind === 'notched' || kind === 'low'
        ? [0, ...b.pick([0.5, 1, 1.07, 1.15, 1.23, 1.33], [1, 1.15, 1.33], [1, 1.33]).map((k) => Math.min(0.86, nX * k)).filter((x, i, a) => i === 0 || x - a[i - 1] > 0.02), ...(b.hi ? [0.92, 0.97] : []), 1]
        : b.pick([0, 0.2, 0.4, 0.5, 0.58, 0.64, 0.7, 0.78, 0.86, 0.93, 1], [0, 0.5, 0.62, 0.74, 1], [0, 0.6, 0.8, 1]);
    const rows = kind === 'low' ? b.pick([0, 0.5, 1], [0, 1], [0, 1]) : b.pick([0, 0.15, 0.4, 0.7, 1], [0, 0.5, 1], [0, 1]);
    const both = (a: number[]) => [...a.slice(1).reverse().map((x) => -x), ...a];
    const front = defineSurface((x, v) => face(x, mix(y0(x), y1(x), v)), { face: [0, 0, -1], domain: [-1, 1, 0, 1] });

    if (b.lo) b.add(mat, front.mesh(1, 1, { us: both(cols), vs: rows }));
    else {
      // 'notched' keeps the pleated insert out on the shoulders, where it shows.
      const [im, om]: [MaterialRef, MaterialRef] = kind === 'notched' ? [pad, ins] : [ins, pad];
      const st = cols.reduce((p, q) => (Math.abs(q - SPLIT) < Math.abs(p - SPLIT) ? q : p)), mid = cols.filter((x) => x <= st);
      const side = [st, ...cols.filter((x) => x > st)];
      b.add(im, front.mesh(1, 1, { us: both(mid), vs: rows, uv: (x, _, q) => (im === pad ? [q[1], (st - Math.abs(x)) * 0.22 + 0.0005] : [q[1], q[0] + 0.025]) }));
      for (const k of [-1, 1]) b.add(om, front.mesh(1, 1, { us: side.map((x) => x * k).sort((p, q) => p - q), vs: rows, uv: (x, _, q) => (om === pad ? [q[1], k * ((Math.abs(x) - st) * 0.22 + 0.0005)] : [q[1], q[0]]) }));
    }

    // Rear shell. Its outline is slightly larger than the pad, and carries pressed detailing.
    const grow = 0.006;
    const rear = (x: number, v: number): P3 => {
      const ya = y0(x), yb = y1(x) + grow, y = mix(ya, yb, v);
      return [X(x, y, grow), y, backZ(x, y)];
    };
    const backCols = both(cols);
    const back = defineSurface((x, v) => rear(x, v), { face: [0, 0, 1], domain: [-1, 1, 0, 1] });
    b.add(shell, back.mesh(1, 1, { us: backCols, vs: b.hi ? [0, 0.5, 1] : rows, uv: (_, __, q) => [q[0], q[1]] }));

    if (!b.lo && kind !== 'low') {
      // Raised ribs moulded up each side of the shell, an inset centre panel and fasteners.
      const on = (x: number, y: number, l = 0): P3 => [X(x, y, grow), y, backZ(x, y) + l];
      const ribX = tunnel ? 0.84 : kind === 'notched' ? Math.min(0.9, nX + 0.24) : 0.7;
      for (const k of [-1, 1]) {
        const ys = Array.from({ length: 4 }, (_, i) => mix(0.42, Math.max(0.46, kindTop(ribX) - 0.07), i / 3));
        b.add(shell, sweep(ys.map((y) => on(k * ribX, y, 0.001)), 0, 0, { profile: [[0.014, -0.004], [0.008, 0.007], [-0.008, 0.007], [-0.014, -0.004]], up: [0, 0, 1] }), { noOcclude: true });
        bolt(b, on(k * ribX, kindTop(ribX) - 0.045), [0, 0.19, 1], 0.007);
        if (b.hi && isHero()) {
          // Harness webbing over the shoulder and down the shell to an adjuster.
          const x = k * (tunnel ? 0.8 : ribX), yt = kindTop(ribX), f = face(x, yt), r0 = on(x, yt, 0);
          const pts: P3[] = [madd(face(x, yt - 0.16), [0, 0, -1], 0.008), madd(face(x, yt - 0.06), [0, 0, -1], 0.01), [f[0], yt + 0.012, f[2] - 0.006], [r0[0], yt + 0.018, mix(f[2], r0[2], 0.55)], on(x, yt - 0.01, 0.016), on(x, yt - 0.08, 0.013), on(x, Math.max(0.4, yt - 0.2), 0.013)];
          b.add({ base: 'fabric', color: '#6d3a30' }, sweep(path(pts, 14), 0, 0, { profile: rectProfile(0.034, 0.005, 0.002, 1), up: [0, 0, -1] }), { noOcclude: true });
          b.add('steel', box(0.042, 0.022, 0.012, 0.003, 1).rot(0.19).move(on(x, yt - 0.1, 0.015)), { noOcclude: true });
        }
      }
      if (kind === 'full') {
        const ya = 0.45, yb = top - 0.035, xw = 0.5;
        const recess: MaterialRef = shell0 === 'carbon' ? { ...shellDef, base: 'carbonMatte', color: '#3a3d42', clearcoat: 0.2 } : { ...shellDef, roughness: 0.6, clearcoat: 0.1 };
        b.add(recess, surface((u, v) => on(mix(-xw, xw, u), mix(ya, yb, v), 0.002), 4, 2, { face: [0, 0, 1] }).shade(0.8), { noOcclude: true });
        if (b.hi) for (const k of [-1, 1]) {
          // Harness slots.
          const c = on(k * 0.27, yb - 0.05);
          b.add('void', extrude(rectProfile(0.06, 0.026, 0.01, 2), 0.004, { bevel: 0 }).move(c[0], c[1], c[2] - 0.001), { noOcclude: true });
          b.add('gunmetal', tube(rectProfile(0.068, 0.034, 0.013, 2).map(([a, d]) => [c[0] + a, c[1] + d, on(0, c[1] + d, 0.003)[2]] as P3), 0.004, 4, { closed: true }), { noOcclude: true });
        }
      }
    }

    // Edge: a slim rolled pad lip inside a chamfered shell flange that closes the gap.
    const edge = (pts: V2[]) => {
      const F = pts.map(([x, v]) => front.at(x, v)), R = pts.map(([x, v]) => rear(x, v));
      const out = pts.map(([x, v]): P3 => (Math.abs(x) > 0.999 ? [Math.sign(x), 0, 0] : [0, v > 0.5 ? 1 : -1, 0]));
      if (b.lo) return;
      // Flange between the outer pad edge and the shell edge.
      const wall = new Geo();
      F.forEach((f, i) => { wall.vertex(f, out[i], i * 0.03, 0); wall.vertex(R[i], out[i], i * 0.03, 0.04); });
      for (let i = 0; i < F.length - 1; i++) {
        const a = i * 2, n = cross(sub(wall.p(a + 1), wall.p(a)), sub(wall.p(a + 3), wall.p(a)));
        if (dot(n, out[i]) > 0) wall.quad(a, a + 1, a + 3, a + 2); else wall.quad(a, a + 2, a + 3, a + 1);
      }
      b.add(shell, wall.smoothNormals(80));
      b.add(def.pattern === 'stitched' || def.pattern === 'pleated' ? { ...def, pattern: 'leather' } : mat, sweep(F.map((f, i) => madd(madd(f, out[i], -0.002), [0, 0, 1], 0.01)), 0, 0, { profile: b.hi ? lip(0.011, 0.014) : [[0.013, 0], [0, 0.015], [-0.013, 0], [0, -0.015]], up: [0, 0, 1] }));
      if (b.hi && kind !== 'low') b.add(shell, sweep(R.filter((_, i) => i % 2 === 0 || i === R.length - 1 || Math.abs(pts[i][0]) === 1), 0, 0, { profile: [[0.011, -0.01], [0.006, 0.006], [-0.012, 0.006]], up: [0, 0, 1] }));
    };
    edge([[-1, 0.02], [-1, 0.5], ...backCols.map((x) => [x, 1] as V2), [1, 0.5], [1, 0.02]]);
    if (tunnel) {
      // Slim padded trim around the port, with a sill across the bottom.
      const arc = backCols.filter((x) => Math.abs(x) <= SIDE + 1e-6), sill = TAIL_PORT.low - 0.02;
      const at = (x: number, y: number): P3 => [X(x, y), y, (face(x, y)[2] + backZ(x, y)) / 2];
      const ring = [at(-SIDE, sill), at(-SIDE, mix(sill, corner, 0.5)), ...arc.map((x) => at(x, archY(Math.abs(x)))), at(SIDE, mix(sill, corner, 0.5)), at(SIDE, sill), at(0, sill)];
      b.add(s.port ?? mat, sweep(ring, 0, 0, { profile: ellipseProfile(0.009, 0.026, b.hi ? 8 : 4, 2.6), closed: true, up: () => [0, -0.19, 1] }));
    }
    // Filler panel on its own bone; the runtime shows it only for racers without a tail.
    if (s.fill !== false && (tunnel || kind === 'notched') && !b.lo) {
      const o: PartOpts = { bone: 'seatFill', noOcclude: true, noAo: true, tag: 'seatFill' };
      const hw = tunnel ? gap + 0.008 : gap + 0.05, ya = tunnel ? TAIL_PORT.low - 0.03 : below - 0.01, yb = tunnel ? crown + 0.01 : top - 0.02;
      const P = (u: number, v: number, back: boolean): P3 => {
        const x = (u * 2 - 1) * hw * (tunnel ? 1 : mix(1.15, 0.85, v)), y = mix(ya, yb, v) - (tunnel ? 0 : 0.01 * (u * 2 - 1) ** 2 * v);
        return [x, y, back ? zb(y) + 0.03 : zb(y) + 0.004];
      };
      b.add(ins, surface((u, v) => P(u, v, false), 4, 2, { face: [0, 0, -1], uv: (_, __, q) => [q[1], q[0] + 0.025] }), o);
      b.add(shell, surface((u, v) => P(u, v, true), 4, 2, { face: [0, 0, 1], uv: (_, __, q) => [q[0], q[1]] }), o);
      if (!tunnel) b.add(shell, surface((u, v) => mix3(P(u, 1, false), P(u, 1, true), v), 4, 1, { face: [0, 1, 0] }), o);
    }
  });
}

export interface SteeringStyle { rim?: MaterialRef; spokes?: MaterialRef; hub?: MaterialRef; marker?: MaterialRef | false; /** 'round' or 'flat' bottom. */ shape?: 'round' | 'flat'; column?: number }

export function buildSteering(b: Builder, s: SteeringStyle = {}) {
  const Z = norm(FIT.wheelAxis), Xa: P3 = [1, 0, 0], Ya = cross(Z, Xa), C = FIT.wheelCenter, R = FIT.wheelGripRadius;
  const put = (g: Geo) => g.frame(Xa, Ya, Z, C);
  const rim = s.rim ?? 'leather', sp = s.spokes ?? 'aluminium';
  b.with({ fitExempt: true, tag: 'steering' }, () => {
    b.on('steer', () => {
      const n = segs(32, 12), pts: P3[] = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; let y = Math.sin(a) * R; if (s.shape === 'flat') y = Math.max(y, -R * 0.78); pts.push([Math.cos(a) * R, y, 0]); }
      b.add(rim, put(tube(pts, 0.016, 8, { closed: true, up: [0, 0, 1] }).mapUv((_, uv) => [uv[1], uv[0]])));
      if (s.marker !== false && b.hi) {
        const m: P3[] = Array.from({ length: 5 }, (_, i) => { const a = Math.PI / 2 + (i - 2) * 0.04; return [Math.cos(a) * R, Math.sin(a) * R, 0]; });
        b.add(s.marker ?? 'primary', put(tube(m, 0.0172, 10)));
      }
      if (b.lo) { for (const a of [0, Math.PI, -Math.PI / 2]) b.add(sp, put(strut([0, 0, -0.03], [Math.cos(a) * R, Math.sin(a) * R, 0], 0.015, 4, { caps: false }))); return; }
      const angs = s.shape === 'flat' ? [0, Math.PI, Math.PI * 1.5] : [Math.PI * 1.08, -Math.PI * 0.08, Math.PI * 1.5];
      for (const a of angs) {
        const L = s.shape === 'flat' && a === Math.PI * 1.5 ? R * 0.78 : R;
        const g = extrude([[0.02, -0.024], [L, -0.011], [L, 0.011], [0.02, 0.024]], 0.007, { bevel: 0.002, steps: 1, holes: b.hi ? [[[0.09, -0.008], [L - 0.04, -0.004], [L - 0.04, 0.004], [0.09, 0.008]]] : [] });
        b.add(sp, put(g.warp((p) => [p[0], p[1], p[2] - 0.035 * (1 - smooth(0.03, L, p[0])) - 0.004]).rot(0, 0, a)));
      }
      b.add(s.hub ?? 'plasticGloss', put(cyl(0.048, 0.04, { radial: 18, bevel: 0.008, steps: 1 }).rot(Math.PI / 2).move(0, 0, -0.052)));
      if (b.hi) {
        b.add(sp, put(torus(0.046, 0.004, 18, 4).rot(Math.PI / 2).move(0, 0, -0.014)));
        b.add('badge', put(patch(0.06, 0.06, 1).move(0, 0, -0.0105)));
        for (let i = 0; i < 6; i++) { const a = i * 1.0472 + 0.52; bolt(b, add(C, add(mul(Xa, Math.cos(a) * 0.038), add(mul(Ya, Math.sin(a) * 0.038), mul(Z, -0.012)))), Z, 0.004); }
      }
    });
    // The column passes between the driver's legs into the front bulkhead.
    const L = s.column ?? 0.6, end = madd(C, Z, -L);
    b.add('gunmetal', strut(madd(C, Z, -0.05), end, 0.016, 8));
    if (!b.lo) b.add('plastic', along(lathe([[0.0, -0.16], [0.024, -0.16], [0.036, -0.1], [0.036, -0.07], [0.03, -0.055]], 16, { crease: 60 }), C, Z));
  });
}

// ---------- running gear ----------
export interface UndertrayStyle { y?: number; halfWidth?: number; front?: number; rear?: number; mat?: MaterialRef; noseWidth?: number; tailWidth?: number }
export function buildUndertray(b: Builder, o: UndertrayStyle = {}) {
  const y = o.y ?? 0.11, w = o.halfWidth ?? 0.36, f = o.front ?? -0.88, r = o.rear ?? 0.88, nw = o.noseWidth ?? w * 0.65, tw = o.tailWidth ?? w * 0.7;
  const half: V2[] = [[nw, f], [w * 0.8, -0.5], [w, -0.3], [w, 0.32], [w * 0.85, 0.55], [tw, r]];
  const out: V2[] = [...half, ...half.slice().reverse().map(([x, z]) => [-x, z] as V2)];
  if (b.lo) {
    // From afar the tray reads as a black slab; a tucked-in underside is enough.
    const ax = FIT.wheelbase / 2, hw = Math.min(w, 0.4) * 0.9;
    b.add(o.mat ?? { base: 'rubber', color: '#2a2b2d' }, exact(() => surface((u, v) => [(u * 2 - 1) * hw, y + 0.03, mix(Math.max(f, -ax), Math.min(r, ax), v)], 1, 1, { face: [0, -1, 0] })), { tag: 'undertray' });
    return;
  }
  const g = extrude(fillet(out, 0.06, 2, true) as [number, number][], 0.035, { bevel: 0.01, steps: 1 }).rot(Math.PI / 2).move(0, y + 0.035, 0);
  // Kick the nose and tail up slightly.
  b.add(o.mat ?? 'carbonMatte', g.warp((p) => [p[0], p[1] + 0.03 * smooth(r - 0.25, r, p[2]) + 0.02 * smooth(f + 0.15, f, p[2]), p[2]]), { tag: 'undertray' });
}

export function buildLiftPoints(b: Builder, pts: readonly V3[], m: MaterialRef = 'steel') {
  if (!b.hi) return;
  for (const p of pts) b.with({ tag: 'lift' }, () => {
    b.add('gunmetal', cyl(0.024, 0.03, { radial: 10, bevel: 0.005, steps: 1 }).move(p[0], p[1] - 0.03, p[2]));
    if (b.hi) {
      b.add(m, torus(0.014, 0.0045, 8, 4).rot(0, 0, Math.PI / 2).move(p[0], p[1] + 0.01, p[2]));
      b.add('hazard', disc(0.021, 12, { inner: 0.012 }).scaleUv(0.4).move(p[0], p[1] + 0.0008, p[2]));
    }
  });
}

export interface SuspensionStyle { /** Inboard pick-up x for front and rear. */ inner?: number; rearInner?: number; spread?: number; upper?: number; arm?: MaterialRef; spring?: MaterialRef; coilovers?: boolean }
export function buildSuspension(b: Builder, corner: string, c: V3, w: number, rim: number, rear: boolean, o: SuspensionStyle = {}) {
  if (b.lo) return;
  b.with({ tag: 'suspension' }, () => {
  const sg = Math.sign(c[0]), hub = 'hub' + corner, arm = o.arm ?? { base: 'steel', color: '#a4a8ae', roughness: 0.36, metalness: 0.55 };
  const xo = c[0] - sg * (w / 2 - 0.01), xi = sg * ((rear ? o.rearInner ?? o.inner : o.inner) ?? 0.2), sp = o.spread ?? 0.13;
  const yU = c[1] + (o.upper ?? 0.085), yL = c[1] - 0.09;
  const link = (m: MaterialRef, pts: V3[], r: number) => {
    // Aerofoil-section links catch more light than round rods.
    const g = (b.hi && r > 0.012 && r < 0.02 ? sweep(pts, 0, 0, { profile: ellipseProfile(r * 1.35, r * 0.8, 6), caps: false, up: [0, 1, 0] }) : b.hi ? sweep(pts, r, 6, { caps: false }) : sweep(pts, 0, 0, { profile: [[r, 0], [-r * 0.5, r], [-r * 0.5, -r]], caps: false })).weights((p) => (p[0] - xi) / (xo - xi));
    b.add(m, g, { bone: 'chassis', bone2: hub, noOcclude: true, tag: 'suspension' });
  };
  for (const y of [yL, yU]) {
    const out: V3 = [xo, y, c[2]], yi = y + 0.01;
    for (const k of [-1, 1]) link(arm, [[xi, yi, c[2] + k * sp], out], y === yL ? 0.019 : 0.017);
    if (b.hi) b.add('castMetal', blob(0.023, 0.02, 0.026, 2.4, 2.4, 6, 4).move(out), { bone: hub, noOcclude: true });
  }
  if (b.hi || !rear) link({ base: 'steel', color: '#b0b3b8', metalness: 0.5 }, [[xi, c[1], c[2] + 0.09], [xo, c[1], c[2] + 0.08]], 0.011);
  if (rear && b.hi) {
    link({ base: 'steel', color: '#6c7076', metalness: 0.6, roughness: 0.4 }, [[xi, c[1], c[2]], [xo + sg * 0.03, c[1], c[2]]], 0.021);
    if (isHero()) {
      // Brake disc and caliper on the inboard face of the hub, seen from behind.
      const fixed: PartOpts = { bone: hub, noOcclude: true }, R = rim * 0.62, x = xo - sg * 0.022;
      b.add({ base: 'rotor', color: '#a0a0a2', metalness: 0.6 }, disc(R, 20, { inner: R * 0.45 }).orient([0, 1, 0], [-sg, 0, 0], [x, c[1], c[2]]), fixed);
      b.add({ base: 'caliper', color: '#8c2a22', roughness: 0.4 }, box(0.04, 0.05, R * 0.75, 0.01, 1).move(0, R * 0.85, 0).rot(2.2).move(x, c[1], c[2]), fixed);
    }
  }
  b.add('castMetal', box(0.035, 0.21, 0.07, 0.012, 1).move(xo + sg * 0.005, c[1], c[2]), { bone: hub, noOcclude: true });
  if (b.hi) b.add('castMetal', cyl(Math.min(0.06, rim * 0.4), 0.05, { radial: 8, bevel: 0, open: true }).orient([0, 1, 0], [sg, 0, 0], [xo, c[1], c[2]]), { bone: hub, noOcclude: true });
  if (b.hi && isHero()) {
    const opt: PartOpts = { bone: 'chassis', bone2: hub, noOcclude: true, tag: 'suspension' };
    const wt = (g: Geo) => g.weights((p) => clamp01((p[0] - xi) / (xo - xi)));
    // Brake hose slung along the rear upper arm, held by two clips.
    const A: V3 = [xi, yU + 0.01, c[2] + sp], B: V3 = [xo, yU, c[2]];
    const at = (t: number, dy: number, dz: number): P3 => add(mix3(A, B, t), [0, dy, dz]);
    b.add('rubber', wt(pipe([at(0, 0.02, 0.02), at(0.3, 0.017, 0.012), at(0.5, 0.03, 0.03), at(0.7, 0.017, 0.012), at(0.9, 0.0, 0.035), [xo, c[1] + 0.03, c[2] + 0.05]], 0.006, 12, 5, { caps: false })), opt);
    for (const t of [0.3, 0.7]) b.add('aluminium', wt(box(0.012, 0.04, 0.04, 0.004, 1).move(at(t, 0.006, 0.006))), opt);
    // Rod-end collars on the lower arms.
    for (const k of [-1, 1]) {
      const a: V3 = [xi, yL + 0.01, c[2] + k * sp], e: V3 = [xo, yL, c[2]];
      b.add('gunmetal', wt(strut(mix3(a, e, 0.74), mix3(a, e, 0.84), 0.021, 6)), opt);
    }
    // Ribbed rubber boot on the drive shaft.
    if (rear) b.add('rubber', wt(lathe([[0.02, 0], [0.036, 0.012], [0.028, 0.024], [0.034, 0.036], [0.024, 0.048], [0.028, 0.058], [0.02, 0.07]], 10, { crease: 120 }).orient([0, 1, 0], [-sg, 0, 0], [xo - sg * 0.005, c[1], c[2]])), opt);
  }
  if (o.coilovers !== false && b.hi) {
    const cz = c[2] + (rear ? 0.05 : -0.03), A: V3 = [xo - sg * 0.045, yL + 0.02, cz], B: V3 = [xi + sg * 0.02, yU + 0.05, cz];
    const len = Math.hypot(...sub(B, A));
    const place = (g: Geo) => g.weights((p) => 1 - p[1] / len).orient([0, 1, 0], sub(B, A), A);
    const opt: PartOpts = { bone: 'chassis', bone2: hub, noOcclude: true, tag: 'suspension' };
    b.add('gunmetal', place(strut([0, 0, 0], [0, len * 0.6, 0], 0.015, 6, { caps: false })), opt);
    b.add('chrome', place(strut([0, len * 0.5, 0], [0, len, 0], 0.008, 6, { caps: false })), opt);
    const coil: P3[] = [], turns = 3.5;
    for (let i = 0; i <= turns * 6; i++) { const t = i / (turns * 6), a = t * turns * Math.PI * 2; coil.push([Math.cos(a) * 0.026, mix(0.25, 0.88, t) * len, Math.sin(a) * 0.026]); }
    b.add(o.spring ?? 'primary', place(tube(coil, 0.0065, 4, { caps: false })), opt);
    for (const t of [0.23, 0.88]) b.add('aluminium', place(cyl(0.033, 0.008, { radial: 8, bevel: 0 }).move(0, t * len, 0)), opt);
  }
  });
}

// ---------- glider ----------
export interface GliderStyle {
  /** Right-hand pod centre; left mirrors. Put it on or just above the deck. */
  mount?: V3;
  /** Height and centre z of the deployed wing root. Default is above the driver's head. */
  height?: number; z?: number; span?: number;
  sail?: MaterialRef; tip?: MaterialRef; pod?: MaterialRef | false;
  /** Material of the skirt that fairs the pod into the body. Defaults to `pod`. */
  fairing?: MaterialRef | false;
  podLength?: number;
  /** Keep the lower struts behind this z, e.g. to clear a roll hoop. */
  strutZ?: number;
}
export function gliderLayout(o: GliderStyle = {}) {
  const mount = o.mount ?? FIT.gliderMountR, span = o.span ?? FIT.gliderSpan;
  const root: P3 = [Math.max(0.36, mount[0] + 0.08), o.height ?? 1.8, o.z ?? 0.3];
  const half = span / 2, chord = 1.05;
  /** Crescent planform for x in 0..half: both edges sweep back, the trailing edge less. */
  const le = (x: number) => { const t = clamp01(x / half); return root[2] - chord * 0.55 + 1.05 * t ** 1.8 + 0.15 * t; };
  const ch = (x: number) => { const t = clamp01(x / half); return chord * (0.06 + 0.94 * (1 - t ** 1.35) ** 1.1) * (1 - 0.6 * smooth(0.94, 1, t)); };
  const yy = (x: number) => { const t = clamp01(x / half); return root[1] + 0.07 * Math.sin(t * Math.PI * 0.8) - 0.06 * t * t; };
  const top: P3 = [root[0], yy(root[0]) - 0.01, le(root[0]) + ch(root[0]) * 0.62];
  const tip: P3 = [half, yy(half), le(half) + ch(half) * 0.5];
  return { mount, root, half, le, ch, yy, top, tip };
}
/** Matches the panel seams of the 'sail' pattern. */
const RIB = 0.28;

/** `deck` is optional body geometry the pod skirts conform to. */
export function buildGlider(b: Builder, o: GliderStyle = {}, deck: Geo[] = []) {
  const L = gliderLayout(o), pl = o.podLength ?? 0.4;
  let proj: ReturnType<typeof projector> | null = null;
  const deckY = (x: number, z: number): number | null => {
    if (!deck.length) return null;
    proj ??= projector(...deck);
    return proj.hit([x, L.mount[1] + 0.12, z], [0, -1, 0])?.p[1] ?? null;
  };
  for (const [sg, s] of [[1, 'R'], [-1, 'L']] as const) {
    const M = (g: Geo) => (sg > 0 ? g : g.mirrored());
    if (o.pod !== false) b.with({ tag: 'glider-pod' }, () => {
      const m = L.mount, pm = o.pod || 'plasticGloss';
      // Lofted teardrop: blunter nose, tapering tail. `grow` widens it, `drop` lowers the base.
      const body = (drop: number, hgt: number) => defineSurface((u, v) => {
        const a = v * Math.PI * 2, k = clamp01(u);
        const q = Math.pow(Math.max(0, Math.sin(Math.PI * (0.03 + k * 0.97))), 0.4) * mix(1, 0.8, k);
        const [x, y] = superellipse(a, 0.058 * q, hgt * q, 3);
        return [m[0] + x, m[1] + (y < 0 ? (y / (hgt * q || 1)) * drop : y), m[2] + (k - 0.5) * (pl - 0.012)];
      }, { wrapV: true, face: [1, 0, 0], center: [0.5, 0] });
      if (o.fairing !== false) {
        // Skirt: a collar around the pod that flares outward and down into the deck.
        const ring = (t: number, k: number) => superellipse(t * Math.PI * 2, 0.066 * (1 + 0.3 * k * k), (pl / 2 + 0.012) * (1 + 0.1 * k * k), 2.8);
        const N = 16, floorY = Array.from({ length: N }, (_, i) => {
          const [x, z] = ring(i / N, 1), h = deckY(m[0] + x, m[2] + z + 0.015);
          return Math.max(m[1] - 0.14, Math.min(m[1] - 0.02, h === null ? m[1] - 0.09 : h - 0.008));
        });
        const skirt = defineSurface((u, v) => {
          const k = clamp01(v), f = (((u % 1) + 1) % 1) * N, i = Math.floor(f) % N, [x, z] = ring(u, k);
          return [m[0] + x, mix(m[1] - 0.006, mix(floorY[i], floorY[(i + 1) % N], f - Math.floor(f)), k ** 1.2), m[2] + z + 0.015 * k];
        }, { wrapU: true, face: [1, 0, 0], center: [0, 0.5] });
        b.add(o.fairing ?? pm, M(skirt.mesh(16, 3)));
        // Narrow shadow gap between skirt and lid.
        if (!b.lo) b.add(o.fairing ?? pm, M(defineSurface((u, v) => {
          const [x, z] = superellipse(u * Math.PI * 2, 0.066 * v, (pl / 2 + 0.012) * v, 2.8); return [m[0] + x, m[1] - 0.008, m[2] + z];
        }, { face: [0, 1, 0] }).mesh(16, 1, { v: [0.6, 1] }).shade(0.6)), { noOcclude: true, maxLod: 0 });
      }
      const pod = body(o.fairing === false ? 0.05 : 0.012, 0.036);
      b.add(pm, M(pod.mesh(8, 12)));
      if (!b.lo) b.add('void', M(pod.mesh(6, 2, { u: [0.2, 0.8], v: [0.215, 0.285], lift: 0.0015 })), { noOcclude: true });
      if (b.hi) b.add(pm === 'plasticGloss' ? 'gunmetal' : 'steel', M(box(0.03, 0.008, 0.014, 0.003, 1).move(m[0], pod.at(0.12, 0.25)[1], pod.at(0.12, 0.25)[2])), { noOcclude: true });
    });

    const billow = (x: number, t: number) => {
      const f = (x / RIB) % 1, e = Math.sin(Math.PI * f);
      return e * (1 - 0.7 * Math.exp(-(((t - 0.55) / 0.12) ** 2))) * clamp01(1.15 - x / L.half) * Math.sin(Math.PI * clamp01(t * 0.95 + 0.03));
    };
    const P = (u: number, v: number, sideY: number, puff = 0): P3 => {
      const x = mix(0.0, L.half, u), c = L.ch(x), t = clamp01(v);
      const th = (0.05 * (1 - u * 0.7) + 0.006) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.8);
      const lift = puff * 0.032 * billow(x, t);
      return [x, L.yy(x) + 0.06 * Math.sin(Math.PI * t) * (1 - u * 0.6) + sideY * th * (sideY > 0 ? 0.6 : 0.4) + lift, L.le(x) + c * t];
    };
    const per = b.pick(3, 0, 0), us: number[] = [];
    if (per) { for (let x = 0; x < L.half - 0.02; x += RIB / per) us.push(x / L.half); us.push(1); }
    b.with({ bone: 'wing' + s, noOcclude: true, noAo: true, tag: 'glider' }, () => {
      for (const k of [1, -1]) {
        const f = (u: number, v: number) => P(u, v, k, 1);
        const g = surface(f, 12, 4, { us: per ? us : undefined, face: [0, k, 0], uv: (u, v, p) => [p[0], p[2]] })
          // A straight-edged tip panel, which interpolates cleanly across the coarse cloth grid.
          .field((p) => L.half * 0.66 - p[0] - (p[2] - L.root[2]) * 0.35)
          .shade((p) => 0.86 + 0.14 * Math.sin(Math.PI * ((p[0] / RIB) % 1)));
        b.add(o.sail ?? 'sail', M(g), { split: o.tip ?? { base: 'sail', slot: 'fixed', color: '#d8d2c4' } });
      }
      // Leading-edge spar and a rear spar inside a cloth sleeve that tapers into the tip.
      const spar: MaterialRef = { base: 'carbon', color: '#303338' };
      const n = segs(10, 4), along = (f: (u: number) => P3, end: number) => Array.from({ length: n + 1 }, (_, i) => f((i / n) * end));
      const lead: V2[] = b.hi ? ellipseProfile(0.03, 0.03, 8) : [[0.03, 0], [0, 0.03], [-0.03, 0], [0, -0.03]];
      b.add(spar, M(sweep(along((u) => P(u, 0.02, 1), 0.98), 0, 0, { profile: lead, caps: false, up: [0, 1, 0], scale: (t) => [mix(1, 0.4, t), mix(1, 0.4, t)] })));
      if (!b.lo) for (const k of [1, -1]) {
        const cap3: V2[] = [[0.035, -0.012 * k], [0.016, 0.012 * k], [-0.016, 0.012 * k], [-0.035, -0.012 * k]];
        const sleeve: MaterialRef = { ...resolveRole(o.sail ?? 'sail'), color: '#a8a8a8' };
        b.add(sleeve, M(sweep(along((u) => P(u, 0.55, k), 0.8), 0, 0, { profile: cap3, caps: false, up: [0, 1, 0], scale: (t) => [mix(1, 0.15, t ** 1.5), mix(1, 0.2, t)] })));
      }
      if (b.hi) for (let x = RIB; x < L.half * 0.85; x += RIB) {
        const u = x / L.half;
        b.add('carbonMatte', M(sweep([0.05, 0.3, 0.55, 0.8, 0.97].map((v) => P(u, v, -1)), 0, 0, { profile: [[0.01, 0], [0, -0.01], [-0.01, 0]], up: [0, 1, 0], caps: false })));
      }
      // Hinged clevis where the strut meets the wing.
      if (!b.lo) {
        if (b.hi) b.add('gunmetal', M(box(0.07, 0.06, 0.18, 0.015, 1).move(L.top)));
        b.add('aluminium', M(cyl(0.036, 0.11, { radial: 10, bevel: 0 }).rot(0, 0, Math.PI / 2).move(L.top[0] + 0.055, L.top[1] - 0.05, L.top[2])));
      }
    });
    b.with({ bone: 'chassis', bone2: 'strut' + s, noOcclude: true, noAo: true, tag: 'glider' }, () => {
      // Rise behind the cockpit before leaning forward under the wing.
      const H = L.top[1] - L.mount[1], up = FIT.clearance.upper, tall = H > 0.8;
      const knee: P3 = [L.top[0], Math.min(L.top[1] - 0.3, mix(L.mount[1], L.top[1], 0.55)), // Keeping the knee ahead of the mount stops the stowed strut poking out behind the pod.
        Math.min(L.mount[2] - 0.08, Math.max(mix(L.mount[2], L.top[2], 0.3), up.max[2] + 0.08, o.strutZ ?? -Infinity))];
      const pts = tall ? path([L.mount, knee, L.top], 8) : [L.mount as P3, mix3(L.mount, L.top, 0.5), L.top];
      const skin = (g: Geo) => M(g.weights((p) => (p[1] - L.mount[1]) / H));
      const rad = (t: number) => mix(1.45, 0.8, t ** 0.8);
      b.add('carbon', skin(sweep(pts, 0, 0, { profile: ellipseProfile(0.022, 0.042, 8), caps: false, up: [0, 0, 1], scale: (t) => [rad(t), rad(t)] })));
      const atT = (t: number) => { const f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)); return mix3(pts[i], pts[i + 1], f - i); };
      if (!b.lo) {
        // Telescoping collars and a hinge knuckle at the foot.
        for (const t of b.hi ? [0.3, 0.62, 0.93] : []) b.add('aluminium', skin(sweep([atT(t - 0.022), atT(t + 0.022)], 0, 0, { profile: ellipseProfile(0.03, 0.052, 6), up: [0, 0, 1], scale: () => [rad(t), rad(t)] })));
        const foot = atT(0.03);
        if (b.hi) b.add('gunmetal', skin(cyl(0.03, 0.075, { radial: 10, bevel: 0 }).rot(0, 0, Math.PI / 2).move(foot[0] + 0.0375, foot[1] + 0.06, foot[2])));
      }
      if (b.hi) {
        const A2: P3 = [L.mount[0], L.mount[1], L.mount[2] + pl * 0.32], B2 = atT(0.3);
        if (b.hi) b.add('gunmetal', skin(strut(A2, mix3(A2, B2, 0.55), 0.014, 6)));
        b.add('chrome', skin(strut(mix3(A2, B2, 0.5), B2, 0.008, 6)));
      }
    });
  }
}

// ---------- water ----------
export interface FoilStyle {
  /** No longer used: foils now mount on the wheel hubs. Accepted for compatibility. */
  x?: number; y?: number; frontOffset?: number; rearOffset?: number;
  /** Outboard span of each fin in metres (max 0.32). */
  reach?: number; mat?: MaterialRef; accent?: MaterialRef;
}
/** Hinge on the carrier arm below and outboard of a wheel hub. */
export const foilMount = (c: V3, outer: number): P3 => [Math.sign(c[0]) * (outer + 0.045), c[1] * 0.5, c[2]];
/** Hinge position for a wheel. */
export function foilHinge(c: V3, _rear?: boolean, _o: FoilStyle = {}): P3 { return foilMount(c, Math.abs(c[0]) + 0.12); }

export function buildFoil(b: Builder, corner: string, c: V3, rear: boolean, outer: number, o: FoilStyle = {}) {
  if (b.lo) return;
  const h = foilMount(c, outer), sg = Math.sign(c[0]), M = (g: Geo) => (sg > 0 ? g : g.mirrored());
  const x0 = Math.abs(h[0]), L = Math.min(0.32, o.reach ?? (rear ? 0.27 : 0.24)), mat = o.mat ?? 'carbon', z = c[2], y = h[1];
  b.with({ bone: 'foil' + corner, noOcclude: true, noAo: true, tag: 'foils' }, () => {
    // Hub flange, a raked strut and a clevis at the hinge.
    b.add('steel', M(cyl(0.04, 0.11, { r2: 0.03, radial: 10, bevel: 0 }).rot(0, 0, -Math.PI / 2).move(x0 - 0.12, c[1], z)));
    if (b.hi) b.add('aluminium', M(disc(0.018, 10).orient([0, 1, 0], [1, 0, 0], [x0 - 0.0085, c[1], z])));
    const arm: V2[] = [[z - 0.022, c[1]], [z + 0.022, c[1]], [z + 0.016, y], [z - 0.016, y]];
    b.add({ base: 'gunmetal', color: '#7a7e85' }, M(b.hi ? slab(arm, x0 - 0.03, x0 - 0.012, { bevel: 0.004, steps: 1 }) : box(0.018, c[1] - y, 0.04, 0).move(x0 - 0.02, (c[1] + y) / 2, z)));
    if (b.hi) b.add('aluminium', M(cyl(0.022, 0.13, { radial: 8, bevel: 0 }).rot(Math.PI / 2).move(x0 - 0.012, y, z - 0.065)));
  });
  b.with({ bone: 'fin' + corner, noOcclude: true, noAo: true, tag: 'foils' }, () => {
    if (b.hi) b.add('gunmetal', M(cyl(0.026, 0.07, { radial: 8, bevel: 0 }).rot(Math.PI / 2).move(x0 - 0.012, y, z - 0.035)));
    // Swept aerofoil with an accented outer panel.
    const fin = defineSurface((u, v) => {
      const a = v * Math.PI * 2, k = clamp01(u), chd = mix(0.1, 0.055, k) * (1 - 0.75 * smooth(0.93, 1, k)), th = mix(0.024, 0.009, k);
      const ca = Math.cos(a), sa = Math.sin(a);
      return [x0 - 0.01 + u * L, y + sa * th * (sa > 0 ? 1.2 : 0.6) * (1 - 0.45 * ca) + 0.015 * smooth(0.8, 1, k), z + 0.08 * k + ca * chd];
    }, { wrapV: true, face: [0, 1, 0], center: [0.5, 0.25] });
    b.add(mat, M(fin.mesh(1, 1, { us: b.hi ? [0, 0.3, 0.55, 0.8, 0.93, 1] : [0, 0.55, 0.93, 1], vs: Array.from({ length: b.hi ? 9 : 5 }, (_, i) => i / (b.hi ? 8 : 4)) }).field((p) => x0 + L * 0.55 - p[0])), { split: o.accent ?? 'primary' });
  });
}
