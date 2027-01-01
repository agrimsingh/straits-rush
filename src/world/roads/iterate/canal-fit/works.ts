// Walled beds, raised footways and the covered linkway over Upper Hokien Street.
import { M, S, STRIDE, norm, scaleHex, sub, type G, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import { SOIL, batten, quadTo, roundel } from './models';
import { val, type Fit, type Num, type Side } from './site';

const UP: V = [0, 1, 0];
export const CONCRETE = 0x9a978f, GRANITE = 0xa8a59e, PAVE = 0xa09d96, BRICK = 0xa85a40, TACTILE = 0xc8a040;
const STEEL = 0x80868c, FRAME = 0x565c62, SHEET = 0xd8d8d2;

/** Sweeps a profile of [offset, height] along the route, heights relative to absolute `y`. */
export function ribbon(f: Fit, s0: number, s1: number, side: Side, base: Num, y: Num, prof: [number, number][], ao: number[] = [], step = 2.5) {
  const g = f.pen, n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, A = val(base, a), B = val(base, b), ya = val(y, a), yb = val(y, b);
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, h0] = prof[k]!, [o1, h1] = prof[k + 1]!, l = Math.hypot(o1 - o0, h1 - h0);
      const p = f.P(a, side, A + o0, ya + h0), q = f.P(b, side, B + o0, yb + h0), r = f.P(b, side, B + o1, yb + h1), t = f.P(a, side, A + o1, ya + h1);
      const k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      if (side > 0) g.quadW(p, q, r, t, k0, k1, [a, acc, b, acc, b, acc + l, a, acc + l]);
      else g.quadW(q, p, t, r, k0, k1, [b, acc, a, acc, a, acc + l, b, acc + l]);
      acc += l;
    }
  }
}
export function fill(f: Fit, s0: number, s1: number, side: Side, a: Num, b: Num, y: Num, ao = 0.9, step = 2.5) {
  const n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i < n; i++) {
    const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n, yu = val(y, u), yw = val(y, w);
    const a0 = val(a, u), a1 = val(a, w), b0 = val(b, u), b1 = val(b, w);
    quadTo(f.pen, f.P(u, side, a0, yu), f.P(w, side, a1, yw), f.P(w, side, b1, yw), f.P(u, side, b0, yu), UP, ao, ao, [u, a0, w, a1, w, b1, u, b0]);
  }
}
function ends(f: Fit, s0: number, s1: number, side: Side, a: Num, b: Num, y: Num, drop: number) {
  for (const [s, d] of [[s0, -1], [s1, 1]] as const) {
    const t = sub(f.route.out(s + d, side, 0), f.route.out(s, side, 0)), h = val(y, s);
    quadTo(f.pen, f.P(s, side, val(a, s), h - drop), f.P(s, side, val(b, s), h - drop), f.P(s, side, val(b, s), h), f.P(s, side, val(a, s), h), t, 0.5, 1);
  }
}

export interface Wall { stone?: number; mat?: number; drop?: number; len?: number; bands?: boolean }
/** A bed held by a jointed wall whose coping stands at absolute height `y`. Returns the height of the soil. */
export function planter(f: Fit, s0: number, s1: number, side: Side, a: Num, b: Num, y: Num, o: Wall = {}): Num {
  const g = f.in(), stone = o.stone ?? CONCRETE, mat = o.mat ?? M.concrete, drop = o.drop ?? 1.2;
  const A = (s: number) => val(a, s), B = (s: number) => val(b, s), soil = (s: number) => val(y, s) - 0.07;
  g.m(M.soil, SOIL); fill(f, s0, s1, side, (s) => A(s) + 0.15, (s) => B(s) - 0.12, soil, 0.7);
  const n = Math.max(1, Math.round((s1 - s0) / (o.len ?? (o.bands ? 1 : 2.4)))), L = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    g.m(mat, o.bands ? (i % 2 ? 0x3a3a3a : 0xc4c2bc) : scaleHex(stone, f.rng.r(0.92, 1.05)));
    ribbon(f, s0 + i * L + 0.01, s0 + (i + 1) * L - 0.01, side, A, y, [[0, -drop], [0, -0.04], [0.04, 0], [0.2, 0], [0.2, -0.07]], [0.55, 0.95, 1, 1, 0.6], 3);
  }
  g.m(mat, scaleHex(stone, 0.55)); ribbon(f, s0, s1, side, (s) => A(s) + 0.03, y, [[0, -drop], [0, -0.02]], [], 6);
  g.m(mat, stone); ribbon(f, s0, s1, side, B, y, [[-0.15, -0.07], [-0.15, 0], [0, 0], [0, -drop]], [0.6, 1, 1, 0.5]);
  ends(f, s0, s1, side, A, B, y, drop);
  return soil;
}

/** A bed at kerb height: a shallow mound of soil whose top lies at absolute height `y`. Returns that height. */
export function mound(f: Fit, s0: number, s1: number, side: Side, a: Num, b: Num, y: Num, rise = 0): Num {
  f.in().m(M.soil, SOIL);
  ribbon(f, s0, s1, side, a, y, [[-0.1, -0.3], [0.15, 0]], [0.7, 0.85]);
  ribbon(f, s0, s1, side, b, (s) => val(y, s) + rise, [[-0.15, 0], [0.1, -0.3 - rise]], [0.85, 0.7]);
  const n = Math.max(1, Math.ceil((s1 - s0) / 2.5));
  for (let i = 0; i < n; i++) {
    const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n, yu = val(y, u), yw = val(y, w);
    quadTo(f.pen, f.P(u, side, val(a, u) + 0.15, yu), f.P(w, side, val(a, w) + 0.15, yw), f.P(w, side, val(b, w) - 0.15, yw + rise), f.P(u, side, val(b, u) - 0.15, yu + rise), UP, 0.8, 0.8);
  }
  return y;
}

/** A paved footway at absolute height `y`, walled down to the ground. */
export function deck(f: Fit, s0: number, s1: number, side: Side, a: Num, b: Num, y: Num, o: { top?: number; hex?: number; par?: number; wall?: number; wallHex?: number; drop?: number } = {}) {
  const g = f.in(), drop = o.drop ?? 1.2;
  g.m(o.top ?? M.paving, o.hex ?? PAVE, 0, o.par ?? 0); fill(f, s0, s1, side, a, b, y, 0.95);
  g.m(o.wall ?? M.concrete, o.wallHex ?? CONCRETE);
  ribbon(f, s0, s1, side, a, y, [[0, -drop], [0, 0]], [0.55, 0.95]);
  ribbon(f, s0, s1, side, b, y, [[0, 0], [0, -drop]], [0.95, 0.55]);
  ends(f, s0, s1, side, a, b, y, drop);
}

/** Points along the route at absolute height y. */
export function line(f: Fit, s0: number, s1: number, side: Side, e: Num, y: Num, step = 2.2): V[] {
  const n = Math.max(1, Math.round((s1 - s0) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return f.P(s, side, val(e, s), val(y, s)); });
}

/** A translucent roof sheet seen from below, glowing faintly with the daylight that passes through it. */
function sheet(f: Fit, g: G, a: V, b: V, c: V, d: V, glow = 1.1) {
  const k = f.rng.r(0.93, 1.0);
  g.img(f.img('sheet', 0), glow * k, S.screen, scaleHex(0xd4d6d2, k)).quad(a, b, c, d);
  const up = (p: V): V => [p[0], p[1] + 0.03, p[2]];
  g.m(S.cloth, scaleHex(SHEET, k), 0.2).quad(up(b), up(a), up(d), up(c));
}

const GIRDER = 0x6c737a, WEB = 0x525860, PURLIN = 0x42484e;

/** Steel I-beam along local x: a recessed web between two flanges, with stiffeners. */
function iBeam(g: G, x0: number, x1: number, y: number, z: number, d = 0.5, w = 0.34, pitch = 1.8) {
  g.m(M.paint, PURLIN, 0, 0.5).bx(x0, y, z - w / 2, x1, y + 0.07, z + w / 2, 0);
  g.m(M.paint, GIRDER, 0, 0.5).bx(x0, y + d - 0.07, z - w / 2, x1, y + d, z + w / 2, 0);
  g.m(M.paint, WEB, 0, 0.55).bx(x0, y + 0.07, z - 0.03, x1, y + d - 0.07, z + 0.03, 12, 0.8);
  g.m(M.paint, GIRDER, 0, 0.5);
  for (let x = x0 + 0.4; x < x1 - 0.1; x += pitch) g.bx(x - 0.025, y + 0.07, z - w / 2 + 0.02, x + 0.025, y + d - 0.07, z + w / 2 - 0.02, 12, 0.85);
}
/** Steel column on a concrete plinth banded in yellow. */
function column(f: Fit, g: G, x: number, z: number, y0: number, y1: number, w = 0.28) {
  g.m(M.concrete, 0x9a9894).cbox(x, y0 - 0.1, z, 0.62, 0.85, 0.62, 0.05, 0.65);
  g.m(M.paint, 0xc8a428, 0, 0.6);
  for (const h of [0.36, 0.58]) g.box(x, y0 + h, z, 0.63, 0.1, 0.63, 12);
  g.m(M.paint, WEB, 0, 0.5).box(x, y0 + 0.75, z, w + 0.14, 0.04, w + 0.14);
  g.m(M.paint, GIRDER, 0, 0.5);
  g.box(x, y0 + 0.79, z, w, 1.2, w, 12, 0.75); g.box(x, y0 + 1.99, z, w, y1 - y0 - 1.99, w, 12);
  g.m(M.paint, PURLIN, 0, 0.5).box(x, y1 - 0.07, z, w + 0.4, 0.07, w + 0.2, 4);
  // Long knee braces under the beam and toward the middle of the span.
  g.m(M.paint, GIRDER, 0, 0.5);
  for (const k of [-1, 1]) g.bar([x + k * w * 0.4, y1 - 1.15, z], [x + k * (w / 2 + 1.05), y1 + 0.02, z], 0.1, 0.12);
  g.bar([x, y1 - 0.9, z], [x, y1 + 0.55, z * 0.6], 0.08, 0.1);
  // Rainwater pipe down the back.
  g.m(M.paint, 0x5e6266, 0, 0.5).cyl(x, y0 + 0.75, z - w / 2 - 0.07, 0.05, y1 - y0 - 0.8, 8, 0.05, false);
  f.hold(g.f.p(x, 0, z), 0.7);
  f.blob(g.f.at(0, y0, 0), x, z, 0.7, 0.7, 0.4);
}

/** Height of the beams of the linkway, their depth, half the depth of its roof and the shallow arch of that roof. */
const LINK = { beam: 6.2, depth: 0.5, half: 2.55, arch: 0.35 };

/**
 * The high covered linkway across the crossing at Chinatown Point (kartaview-1877720345-f299, -1877555449-f299),
 * 4.5 m deep in the survey: a shallow translucent roof on rafters that ride on two I-beams and four square
 * columns on banded plinths. In frame `F` +z faces drivers and +x points right.
 */
export function linkway(f: Fit, F: Xf, xl: number, xr: number, floor: number, brackets = true) {
  const g = f.in(F), zf = 2.15, zb = -2.15, x0 = xl - 2.0, x1 = xr + 1.8, R = LINK.half, H = LINK.beam, D = LINK.depth, T = H + D;
  const Y = (t: number) => T + 0.2 + Math.sin(t * Math.PI) * LINK.arch, Z = (t: number) => R - 2 * R * t;
  for (const x of [xl, xr]) for (const z of [zf, zb]) column(f, g, x, z, floor, H);
  for (const z of [zf, zb]) iBeam(g, x0, x1, H, z, D);
  // Rafters ride on the beams and show their ends over the front one.
  const n = Math.round((x1 - x0) / 1.5), w = (x1 - x0) / n, seg = 5;
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * w;
    g.m(M.paint, PURLIN, 0, 0.5).bx(x - 0.06, T, -R + 0.05, x + 0.06, T + 0.2, R - 0.05, 0, 0.85);
    if (i === n) break;
    for (let j = 0; j < seg; j++) {
      const a = j / seg, b = (j + 1) / seg;
      sheet(f, g, [x, Y(b), Z(b)], [x + w, Y(b), Z(b)], [x + w, Y(a), Z(a)], [x, Y(a), Z(a)], 1.1);
    }
  }
  g.m(M.paint, WEB, 0, 0.5);
  for (const t of [0.3, 0.5, 0.7]) g.bx(x0, Y(t) - 0.12, Z(t) - 0.04, x1, Y(t), Z(t) + 0.04, 4);
  for (const z of [-R, R]) g.bx(x0 - 0.15, T + 0.1, z - 0.06, x1 + 0.15, T + 0.3, z + 0.06, 0);
  for (const x of [-4, 0, 4]) batten(g, x, T - 0.02, 0, 1.2);
  // Height limits over each lane, clear of the race banner.
  for (const sx of [-4.8, 4.8]) {
    const sy = H + D / 2;
    g.m(M.paint, WEB, 0, 0.5).bx(sx - 0.04, sy - 0.28, zf + 0.1, sx + 0.04, sy + 0.28, zf + 0.24, 0);
    roundel(g, f.img('limit', 0), sx, sy, zf + 0.26, 0.36);
  }
  // Brackets holding the race banner.
  g.m(M['steel-dark'], 0x3a3e44);
  if (brackets) for (const x of [-2, 2]) g.bx(x - 0.05, H + 0.2, zf, x + 0.05, H + 0.3, 2.74, 0);
  f.tally('linkways');
}

/**
 * Covered walkway along local x from 0 to L, between z0 (back) and z1 (road side): translucent sheets on a
 * steel frame, round posts with knee braces and a fascia (kartaview-1877720377-f235). `rise` lifts the back edge.
 */
export function walkway(f: Fit, F: Xf, L: number, z0: number, z1: number, H: number, o: { rise?: number; bay?: number; back?: boolean; posts?: number[] } = {}) {
  const g = f.in(F), rise = o.rise ?? 0.35, Y = (z: number) => H + ((z1 - z) / (z1 - z0)) * rise;
  const n = Math.max(1, Math.round(L / (o.bay ?? 3.6))), bay = L / n, pz = z1 - 0.5, qz = z0 + 0.4;
  const posts = o.posts ?? Array.from({ length: n + 1 }, (_, i) => 0.4 + ((L - 0.8) * i) / n);
  const rows = o.back === false ? [pz] : [pz, qz];
  for (const x of posts) for (const z of rows) {
    g.m(M.concrete, 0x8c8a86).cyl(x, -0.1, z, 0.17, 0.55, 10);
    g.m(M.paint, STEEL, 0, 0.5).cyl(x, 0.4, z, 0.1, Y(z) - 0.6, 10, 0.1, false);
    for (const d of [-1, 1]) if (x + d * 0.8 > 0 && x + d * 0.8 < L) g.bar([x, Y(z) - 1.0, z], [x + d * 0.7, Y(z) - 0.3, z], 0.06, 0.08);
    const dz = z === pz ? -1 : 1;
    g.bar([x, Y(z) - 0.95, z], [x, Y(z + dz * 0.8) - 0.15, z + dz * 0.8], 0.07, 0.09);
    f.hold(F.p(x, 0, z), 0.25);
    f.blob(F, x, z, 0.3, 0.3, 0.3);
  }
  g.m(M.paint, STEEL, 0, 0.5);
  for (const z of [pz, qz]) g.bx(0, Y(z) - 0.36, z - 0.06, L, Y(z) - 0.14, z + 0.06, 0);
  const m = Math.max(2, Math.round(L / 2.1)), w = L / m;
  for (let i = 0; i <= m; i++) {
    const x = i * w;
    g.m(M.paint, STEEL, 0, 0.5).bar([x, Y(z0) - 0.07, z0], [x, Y(z1) - 0.07, z1], 0.07, 0.13);
    if (i === m) break;
    sheet(f, g, [x, Y(z0), z0], [x + w, Y(z0), z0], [x + w, Y(z1), z1], [x, Y(z1), z1], 2.4);
  }
  g.m(M.paint, FRAME, 0, 0.5);
  g.bx(-0.04, Y(z1) - 0.16, z1 - 0.04, L + 0.04, Y(z1) + 0.1, z1 + 0.05, 0);
  g.bx(-0.04, Y(z0) - 0.16, z0 - 0.05, L + 0.04, Y(z0) + 0.1, z0 + 0.04, 0);
  for (const x of [0, L]) g.bar([x, Y(z0) - 0.03, z0], [x, Y(z1) - 0.03, z1], 0.08, 0.26);
  const zm = (z0 + z1) / 2;
  g.m(M.paint, STEEL, 0, 0.5);
  for (const z of [zm - 0.4, zm + 0.4]) g.bx(0, Y(z) - 0.1, z - 0.03, L, Y(z), z + 0.03, 4);
  for (let i = 0; i < n; i++) { batten(g, (i + 0.5) * bay, Y(zm) - 0.12, zm); if (i % 2 === 0) f.lamp(F.p((i + 0.5) * bay, H - 0.6, zm), 0xfff4e8, 6, 7); }
  f.tally('walkwayM', Math.round(L));
}

/** Wide granite steps climbing away from the road from offset `a` and height `y`. Returns the offset and height of the head. */
export function stairs(f: Fit, s0: number, s1: number, side: Side, a: number, y: number, n: number, rise = 0.17, run = 0.45, rails: number[] = []): [number, number] {
  const g = f.in();
  for (let i = 0; i < n; i++) {
    const e = a + i * run, h = y + (i + 1) * rise, lo = i ? -rise : -1.4, v0 = g.b.n;
    g.m(M.concrete, 0xb8b5ae); ribbon(f, s0, s1, side, e, h, [[0.02, lo], [0.02, -0.05]], [i ? 0.8 : 0.6, 1], 2);
    g.m(M.concrete, 0xf4f2ec); ribbon(f, s0, s1, side, e, h, [[0.02, -0.05], [0, -0.05], [0, 0]], [0.9, 1, 1], 2);
    // Light bounced off the pale treads keeps the risers readable.
    for (let k = v0 * STRIDE; k < g.b.n * STRIDE; k += STRIDE) { const q = norm([g.b.a[k + 3]!, g.b.a[k + 4]! + 0.9, g.b.a[k + 5]!]); g.b.a.set(q, k + 3); }
    g.m(M.concrete, 0xf0ede6); fill(f, s0, s1, side, e, e + run + 0.02, h, 1, 2);
    g.m(M.concrete, 0xb4b1aa); ends(f, s0, s1, side, e, e + run, h, h - y + 1.4);
  }
  const top = a + n * run, head = y + n * rise;
  g.m(M.paint, 0xd0d2d4, 0, 0.35);
  for (const s of rails) {
    g.tubeW([f.P(s, side, a - 0.3, y + 0.95), f.P(s, side, a, y + 0.95 + rise), f.P(s, side, top - run, head + 0.95), f.P(s, side, top + 0.2, head + 0.95)], 0.04, 6);
    for (const [e, h] of [[a + 0.1, y + rise], [top - run + 0.1, head]] as const) g.tubeW([f.P(s, side, e, h), f.P(s, side, e, h + 0.95)], 0.035, 6);
  }
  f.tally('stairs');
  return [top, head];
}

/** Frame at one end of a run beside the route, its +x along the run and +z toward the road. Returns the frame and length. */
export function along(f: Fit, s0: number, s1: number, side: Side, e: number, y: number): [Xf, number] {
  const a = f.P(s0, side, e, y), b = f.P(s1, side, e, y), F = f.face((s0 + s1) / 2, side, e, y);
  const d = sub(b, a), L = Math.hypot(d[0], d[2]);
  const start = d[0] * F.x[0] + d[2] * F.x[2] > 0 ? a : b;
  return [F.at(...local(F, start)), L];
}
function local(F: Xf, p: V): V { const d = sub(p, F.o); return [d[0] * F.x[0] + d[2] * F.x[2], d[1], d[0] * F.z[0] + d[2] * F.z[2]]; }

/** Paving that climbs from height `y0` at offset `a` to `y1` at offset `b`, walled down to the ground. */
export function bank(f: Fit, s0: number, s1: number, side: Side, a: number, b: number, y0: Num, y1: Num, o: { top?: number; hex?: number; par?: number; drop?: number } = {}) {
  const g = f.in(), drop = o.drop ?? 3.4, n = Math.max(1, Math.ceil((s1 - s0) / 2));
  g.m(o.top ?? M.paving, o.hex ?? PAVE, 0, o.par ?? 0);
  for (let i = 0; i < n; i++) {
    const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n;
    quadTo(g, f.P(u, side, a, val(y0, u)), f.P(w, side, a, val(y0, w)), f.P(w, side, b, val(y1, w)), f.P(u, side, b, val(y1, u)), UP, 0.9, 1, [u, a, w, a, w, b, u, b]);
  }
  g.m(M.concrete, CONCRETE);
  ribbon(f, s0, s1, side, a, y0, [[0, -drop], [0, 0]], [0.55, 0.95]);
  ribbon(f, s0, s1, side, b, y1, [[0, 0], [0, -drop]], [0.95, 0.55]);
  for (const [s, d] of [[s0, -1], [s1, 1]] as const) {
    const t = sub(f.route.out(s + d, side, 0), f.route.out(s, side, 0)), h0 = val(y0, s), h1 = val(y1, s);
    quadTo(g, f.P(s, side, a, h0 - drop), f.P(s, side, b, h0 - drop), f.P(s, side, b, h1), f.P(s, side, a, h0), t, 0.5, 1);
  }
}
