// Street furniture the Maxwell streetscape lacks, drawn into its meshes with its atlas.
// Every model stands in g.f with -w facing the road.
import type { Tile } from '../maxwell-photo/atlas';
import { Frame, Geo, Rng, UP, add, mul, norm, paint, sub, surf, toned, type Surf, type V } from '../maxwell-photo/geo';
import type { Station } from '../maxwell-photo/plants';
import { M, board, ends, face, floor } from '../maxwell-photo/props';

export const F = {
  zinc: paint(0x9a9ea2, 0.45, 0.3),
  stone: paint(0x8e8c86, 0.8),
  concrete: toned(M.concrete, 1.5),
  coping: surf('render', { rough: 0.85, k: 1.35, glow: 0.03 }),
  black: paint(0x1c1c1c, 0.7),
  pole: paint(0x8e9294, 0.5, 0.1),
  housing: { ...paint(0x2a2c2e, 0.55), leaf: 0.25 },
};
/** A surface that keeps its own colour at dusk, as sign faces and lamps do. */
const own = (hex: number, glow = 0.05): Surf => ({ ...paint(hex, 0.5, 0, glow), leaf: 0.25 });

/** Stations along a polyline on the ground, `out` to its left. */
export function along(pts: V[], width = 0.3, height = 0): Station[] {
  let d = 0;
  return pts.map((p, i) => {
    if (i) d += Math.hypot(p[0] - pts[i - 1]![0], p[2] - pts[i - 1]![2]);
    const f = norm(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
    const out: V = norm([f[2], 0, -f[0]]);
    return { at: (w, h) => [p[0] + out[0] * w, p[1] + h, p[2] + out[2] * w], out, d, width, height };
  });
}

/** Points every `step` metres or less from a to b. */
export function between(a: V, b: V, step = 1.5): V[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / step));
  return Array.from({ length: n + 1 }, (_, i) => add(a, sub(b, a), i / n));
}

function disc(g: Geo, tile: Tile, y: number, far: boolean, R: number) {
  const f = g.f, seg = far ? 8 : 16;
  for (const side of [-1, 1]) {
    const nn = mul(f.w, side), z = side < 0 ? 0 : 0.025;
    g.use(side < 0 ? surf(tile, { rough: 0.45, k: 0.85, glow: 0.06 }) : F.zinc);
    const c = g.vert(f.p(0, y, z), nn, 0.5, 0.5);
    const ring = Array.from({ length: seg + 1 }, (_, i) => {
      const a = (i / seg) * Math.PI * 2, x = Math.cos(a), v = Math.sin(a);
      // +u runs to the viewer's left.
      return g.vert(f.p(x * R, y + v * R, z), nn, 0.5 - x * 0.49, 0.5 + v * 0.49);
    });
    for (let i = 0; i < seg; i++) g.idx.push(c, ring[i]!, ring[i + 1]!);
  }
}

function post(g: Geo, h: number, far: boolean, r = 0.04) {
  g.use(M.post).rod([0, -0.3, 0.065], [0, h, 0.065], r, far ? 4 : 8);
  if (!far) g.use(F.concrete).lathe(0, 0.065, [[0.1, -0.1, 0.6], [0.1, 0.05, 0.8], [0.05, 0.08]], 8);
}

/** Black and yellow bands on the foot of a post. */
function bands(g: Geo, far: boolean, top = 1.1, r = 0.046) {
  if (far) return;
  for (let i = 0; i * 0.25 < top; i++) g.use(i % 2 ? F.black : own(0xc89a30, 0.02)).lathe(0, 0.065, [[r, 0.1 + i * 0.25], [r, 0.35 + i * 0.25]], 8);
}

/** Supplementary plate with an arrow under a sign. */
function under(g: Geo, y: number, kind: 'arrow' | 'arrows', far: boolean) {
  const W = 0.42, H = 0.13;
  g.use(own(0xb4b4ae, 0.04)).box(-W, y - H, 0, W, y + H, 0.025, 0, 1, true);
  if (far) return;
  const f = g.f, out = mul(f.w, -1), z = -0.004;
  g.use(F.black);
  g.quad(f.p(-0.26, y - 0.025, z), f.p(0.26, y - 0.025, z), f.p(0.26, y + 0.025, z), f.p(-0.26, y + 0.025, z), 1, 1, out);
  for (const s of kind === 'arrows' ? [-1, 1] : [-1]) g.quad(f.p(s * 0.24, y - 0.08, z), f.p(s * 0.36, y - 0.005, z), f.p(s * 0.36, y + 0.005, z), f.p(s * 0.24, y + 0.08, z), 1, 1, out);
}

export type SignKind = 'noentry2' | 'nowalk' | 'nowalk1' | 'beacon' | 'name';

/** Surveyed road signs on their posts. */
export function sign(g: Geo, kind: SignKind, far: boolean, tile?: Tile) {
  switch (kind) {
    case 'noentry2': {
      // No-entry disc on a tall white backing plate, as at the end of Banda Street.
      post(g, 3.0, far);
      g.use(F.zinc).box(-0.31, 2.2, 0.005, 0.31, 3.1, 0.03, 0, 1, true);
      g.use(own(0xa8a8a2, 0.03)); flat(g, -0.31, 2.2, 0.31, 3.1, 0);
      g.f = g.f.moved(0, 0, -0.012); disc(g, 'noentry', 2.65, far, 0.3);
      return;
    }
    case 'nowalk': case 'nowalk1': post(g, 2.9, far); disc(g, 'nowalk', 2.7, far, 0.32); under(g, 2.18, kind === 'nowalk' ? 'arrows' : 'arrow', far); return;
    case 'beacon': {
      // Flashing amber globe of a zebra crossing on a banded post.
      post(g, 2.7, far, 0.05); bands(g, far, 2.4);
      g.use(F.black).lathe(0, 0.065, [[0.06, 2.6], [0.1, 2.75], [0.08, 2.8]], far ? 5 : 8);
      g.use(own(0xe8a030, 0.3)).lathe(0, 0.065, [[0.08, 2.8], [0.17, 2.9], [0.19, 3.0], [0.15, 3.12], [0, 3.19]], far ? 6 : 10);
      return;
    }
    case 'name': post(g, 2.8, far); board(g, tile ?? 'n_maxwell', 0, 2.75, 0.02, 1.4, 0.3, far, { frame: M.green, both: true, rim: 0.015, k: 0.9, glow: 0.08 }); return;
    default: { const never: never = kind; return never; }
  }
}

/** Round grey stone bollard with a steel collar, as at the Cross Street corner. */
export function stoneBollard(g: Geo, far: boolean) {
  const r = 0.15;
  g.use(F.stone);
  if (far) { g.lathe(0, 0, [[r, -0.2, 0.6], [r, 0.85], [0, 0.92]], 6); return; }
  g.lathe(0, 0, [[r + 0.02, -0.2, 0.5], [r + 0.02, 0.06, 0.75], [r, 0.1, 0.8], [r, 0.72]], 12);
  g.use(F.zinc).lathe(0, 0, [[r + 0.008, 0.72], [r + 0.008, 0.78]], 12);
  g.use(F.stone).lathe(0, 0, [[r, 0.78], [r, 0.82], [r * 0.8, 0.88], [r * 0.4, 0.91], [0, 0.92]], 12);
}

/** A bicycle standing along w. */
function bike(g: Geo, u: number, hex: number, flip: number, far: boolean) {
  const P = (w: number, v: number, du = 0): V => [u + du + v * 0.06, v, w * flip];
  const body = own(hex, 0.03);
  g.use(F.black);
  for (const c of [-0.52, 0.52]) {
    const n = far ? 6 : 12;
    g.tube(Array.from({ length: n + 1 }, (_, i) => g.f.p(...P(c + Math.cos((i / n) * 6.2832) * 0.32, 0.34 + Math.sin((i / n) * 6.2832) * 0.32))), far ? 0.035 : 0.03, 4);
  }
  const A = P(-0.52, 0.34), B = P(-0.05, 0.32), C = P(-0.2, 0.82), D = P(0.36, 0.85), E = P(0.52, 0.34);
  g.use(body);
  for (const [p, q] of far ? [[B, C], [C, D], [B, D], [D, E]] : [[A, B], [A, C], [B, C], [C, D], [B, D], [D, E]]) g.rod(p!, q!, far ? 0.04 : 0.03, far ? 3 : 4);
  if (far) return;
  g.use(F.black);
  const s = P(-0.22, 0.9);
  g.rod(C, s, 0.016, 4); g.box(s[0] - 0.07, 0.9, s[2] - 0.13, s[0] + 0.07, 0.95, s[2] + 0.13, 0, 1, true);
  g.rod(D, P(0.32, 1.02), 0.018, 4); g.rod(P(0.32, 1.02, -0.28), P(0.32, 1.02, 0.28), 0.016, 4);
}

/** Row of inverted-U bicycle stands with a few bicycles. */
export function bikeRack(g: Geo, n: number, seed: number, far: boolean) {
  const rng = new Rng(seed);
  for (let i = 0; i < n; i++) {
    const u = (i - (n - 1) / 2) * 0.85, f = g.f;
    g.use(F.zinc).tube((far ? [[u, 0, -0.35], [u, 0.78, -0.3], [u, 0.78, 0.3], [u, 0, 0.35]] : [[u, -0.1, -0.35], [u, 0.62, -0.35], [u, 0.74, -0.3], [u, 0.8, -0.18], [u, 0.8, 0.18], [u, 0.74, 0.3], [u, 0.62, 0.35], [u, -0.1, 0.35]]).map((p) => f.p(p[0]!, p[1]!, p[2]!)), 0.028, far ? 3 : 5);
    if (rng.f() < 0.95 || i % 2 === 0) bike(g, u + 0.14, rng.pick([0x7c9a34, 0x7c9a34, 0x3c6c94, 0x5a5a5a, 0x8a3a30, 0xa8a8a2]), rng.f() < 0.5 ? 1 : -1, far);
  }
}

/** Green wheelie bin. */
export function wheelie(g: Geo, far: boolean) {
  const body = paint(0x2f5a3c, 0.6);
  g.use(body).box(-0.27, 0.05, -0.3, 0.27, 0.95, 0.3, far ? 0 : 0.04, 0.6);
  g.use(toned(body, 0.85)).box(-0.31, 0.95, -0.36, 0.31, 1.03, 0.36, far ? 0 : 0.02, 0.9, true);
  if (far) return;
  g.use(toned(body, 0.9)).box(-0.3, 0.86, -0.33, 0.3, 0.95, 0.33);
  g.use(F.black);
  for (const s of [-1, 1]) g.tube([g.f.p(s * 0.24, 0.1, 0.25), g.f.p(s * 0.31, 0.1, 0.25)], 0.1, 8, 0.8, true);
}

/** Cast iron drain grating in a concrete surround, lying at the frame's origin. */
export function grating(g: Geo, W: number, D: number, far: boolean) {
  const f = g.f;
  g.use(toned(M.concrete, 1.1)).box(-W / 2 - 0.1, -0.3, -D / 2 - 0.1, W / 2 + 0.1, 0.0, D / 2 + 0.1, 0, 0.7);
  g.use(F.black).quad(f.p(-W / 2, 0.006, -D / 2), f.p(W / 2, 0.006, -D / 2), f.p(W / 2, 0.006, D / 2), f.p(-W / 2, 0.006, D / 2), 0.5, 0.5, UP);
  if (far) return;
  g.use(paint(0x4a4844, 0.6, 0.3));
  const n = Math.round(W / 0.09);
  for (let i = 0; i <= n; i++) {
    const u = -W / 2 + (W * i) / n;
    g.quad(f.p(u - 0.02, 0.014, -D / 2), f.p(u + 0.02, 0.014, -D / 2), f.p(u + 0.02, 0.014, D / 2), f.p(u - 0.02, 0.014, D / 2), 1, 1, UP);
  }
  for (const w of [-D / 2, 0, D / 2]) g.quad(f.p(-W / 2, 0.018, w - 0.025), f.p(W / 2, 0.018, w - 0.025), f.p(W / 2, 0.018, w + 0.025), f.p(-W / 2, 0.018, w + 0.025), 1, 1, UP);
}

/** Low wall with a pale coping, from w0 to w0 + t. */
export function seatWall(g: Geo, st: Station[], w0: (q: Station) => number, t: number, h: number, far: boolean, body: Surf = toned(M.concrete, 1.1)) {
  const w1 = (q: Station) => w0(q) + t, a = (q: Station) => w0(q) - 0.04, b = (q: Station) => w1(q) + 0.04;
  face(g, body, st, w0, -0.5, h - 0.08, -1, 0.55, 0.95); face(g, body, st, w1, -0.5, h - 0.08, 1, 0.55, 0.95);
  face(g, F.coping, st, a, h - 0.08, h, -1, 0.8); face(g, F.coping, st, b, h - 0.08, h, 1, 0.8);
  floor(g, F.coping, st, a, b, h);
  if (!far) floor(g, toned(F.coping, 0.6), st, a, b, h - 0.08, 0.6);
  ends(g, body, st.map((q) => ({ ...q, at: (w: number, y: number) => q.at(w0(q) + w, y), width: t })), -0.5, h);
}

/** Small lit cap on a railing post, in place of the kit's edge marker. */
export function marker(g: Geo, p: V, warm: boolean, far: boolean) {
  g.f = new Frame(p, [1, 0, 0], [0, 0, 1]);
  g.use(M.green).lathe(0, 0, [[0.045, -0.3], [0.045, 0.0], [0.05, 0.0], [0.05, 0.02]], far ? 4 : 6);
  g.use(own(warm ? 0xd89050 : 0xcfc4b0, 0.45)).lathe(0, 0, [[0.045, 0.02], [0.045, 0.1]], far ? 4 : 8);
  g.use(M.green).lathe(0, 0, [[0.05, 0.1], [0.05, 0.12], [0, 0.14]], far ? 4 : 6);
}

/** Flat disc facing -w. */
function lamp(g: Geo, u: number, v: number, w: number, R: number, seg = 10) {
  const f = g.f, n = mul(f.w, -1), c = g.vert(f.p(u, v, w), n, 0.5, 0.5);
  const ring = Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * 6.2832; return g.vert(f.p(u + Math.cos(a) * R, v + Math.sin(a) * R, w), n, 0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3); });
  for (let i = 0; i < seg; i++) g.idx.push(c, ring[i]!, ring[i + 1]!);
}
const flat = (g: Geo, u0: number, v0: number, u1: number, v1: number, w: number) => g.quad(g.f.p(u0, v0, w), g.f.p(u1, v0, w), g.f.p(u1, v1, w), g.f.p(u0, v1, w), 1, 1, mul(g.f.w, -1));

/** Three-aspect signal head showing green on a backboard, centred at (u, v) and facing -w. */
function head(g: Geo, u: number, v: number, w: number, far: boolean) {
  g.use(F.housing).box(u - 0.17, v - 0.5, w, u + 0.17, v + 0.5, w + 0.24, far ? 0 : 0.03, 1, true);
  g.use(own(0x1a1a1a, 0)); flat(g, u - 0.27, v - 0.62, u + 0.27, v + 0.62, w + 0.2);
  if (!far) {
    g.use(own(0xa8a8a2, 0.02));
    flat(g, u - 0.27, v - 0.62, u + 0.27, v - 0.58, w + 0.195); flat(g, u - 0.27, v + 0.58, u + 0.27, v + 0.62, w + 0.195);
    flat(g, u - 0.27, v - 0.62, u - 0.23, v + 0.62, w + 0.195); flat(g, u + 0.23, v - 0.62, u + 0.27, v + 0.62, w + 0.195);
  }
  const cols = [0xe03020, 0xe8a020, 0x20d080], on = 2;
  cols.forEach((c, i) => {
    const y = v + 0.32 - i * 0.32;
    if (far && i !== on) return;
    g.use(i === on ? own(c, 1) : own(0x141414, 0)); lamp(g, u, y, w - 0.01, 0.115, far ? 6 : 10);
    if (!far) g.use(F.housing).box(u - 0.13, y + 0.12, w - 0.14, u + 0.13, y + 0.14, w, 0, 1, true);
  });
}

/** Two-aspect pedestrian signal centred at (u, v), showing the red figure. `k` scales it. */
function walker(g: Geo, u: number, v: number, w: number, far: boolean, k = 1) {
  const F2 = (a: number, b: number, c: number, d: number, z: number) => flat(g, u + a * k, v + b * k, u + c * k, v + d * k, z);
  g.use(F.housing).box(u - 0.2 * k, v - 0.42 * k, w, u + 0.2 * k, v + 0.42 * k, w + 0.22, far ? 0 : 0.02, 1, true);
  g.use(own(0x101010, 0)); F2(-0.17, -0.39, 0.17, 0.39, w - 0.006);
  g.use(own(0xf04030, 1));
  const y = 0.2, z = w - 0.012;
  if (far) { F2(-0.06, y - 0.15, 0.06, y + 0.15, z); return; }
  lamp(g, u, v + (y + 0.115) * k, z, 0.042 * k, 8);
  F2(-0.05, y - 0.03, 0.05, y + 0.065, z);
  F2(-0.095, y - 0.04, -0.065, y + 0.06, z); F2(0.065, y - 0.04, 0.095, y + 0.06, z);
  F2(-0.048, y - 0.16, -0.01, y - 0.03, z); F2(0.01, y - 0.16, 0.048, y - 0.03, z);
  g.use(F.housing);
  for (const q of [0.4, 0.0]) g.box(u - 0.19 * k, v + q * k, w - 0.12, u + 0.19 * k, v + q * k + 0.02, w, 0, 1, true);
}

function column(g: Geo, h: number, r: number, far: boolean) {
  g.use(F.pole).lathe(0, 0, [[r * 1.25, -0.3, 0.6], [r * 1.25, 0.5], [r, 0.6], [r * 0.85, h], [0, h + 0.03]], far ? 5 : 10);
  if (!far) g.use(F.black).lathe(0, 0, [[r * 1.3, -0.1], [r * 1.3, 0.25]], 10);
}

/** Surveyed traffic signal on its own pole, with a pedestrian head and a sign above or below. */
export function signal(g: Geo, far: boolean, o: { walk?: boolean; above?: Tile; below?: Tile; only?: boolean } = {}) {
  const top = o.only ? 3.5 : o.above ? 4.9 : 4.1;
  column(g, top, o.only ? 0.09 : 0.075, far);
  const f = g.f;
  if (o.only) {
    // The head hangs beside the pole, as at the Cross Street corner.
    g.use(F.zinc).box(0, 2.6, -0.03, 0.2, 3.1, 0.03, 0, 1, true);
    walker(g, 0.36, 2.85, -0.16, far, 1.2);
    if (!far) {
      g.use(own(0x7a4a30, 0.04)); flat(g, -0.26, 2.3, -0.1, 2.58, -0.1);
      g.use(own(0xc0b8a8, 0.04)); flat(g, -0.22, 2.36, -0.14, 2.52, -0.105);
    }
  } else {
    head(g, 0, 3.35, -0.34, far);
    if (o.walk) walker(g, 0, 2.25, -0.3, far);
    if (o.above) { g.f = f.moved(0, 0, -0.12); disc(g, o.above, 4.5, far, 0.38); g.f = f; }
    if (o.below) { g.f = f.moved(0, 0, -0.12); disc(g, o.below, 2.2, far, 0.36); g.f = f; }
  }
  if (!far && (o.only || o.walk)) {
    // Push button for the crossing.
    g.use(own(0xc8a030, 0.03)).box(-0.08, 1.0, -0.2, 0.08, 1.3, -0.08, 0, 1, true);
    g.use(F.black); lamp(g, 0, 1.12, -0.205, 0.035, 8);
  }
}

/** Overhead signal: a mast whose arm reaches `reach` metres along +u or -u. */
export function mast(g: Geo, reach: number, dir: number, far: boolean) {
  const H = 6.4, f = g.f;
  column(g, H + 0.3, 0.12, far);
  g.use(F.pole).tube([f.p(0, H - 0.7, 0), f.p(dir * 0.15, H - 0.35, 0), f.p(dir * 0.45, H - 0.1, 0), f.p(dir * 0.9, H, 0), f.p(dir * reach, H + 0.25, 0)], [0.1, 0.1, 0.095, 0.09, 0.06], far ? 4 : 8);
  // The hanging head lies along the arm.
  const keep = g.f;
  g.f = f.moved(dir * (reach - 0.9), H - 0.12, 0);
  g.use(F.housing).box(-0.6, -0.2, -0.2, 0.6, 0.2, 0.04, far ? 0 : 0.03, 1, true);
  g.use(own(0x1a1a1a, 0)); flat(g, -0.74, -0.3, 0.74, 0.3, 0.02);
  [0xe03020, 0xe8a020, 0x20d080].forEach((c, i) => {
    if (far && i < 2) return;
    g.use(i === 2 ? own(c, 1) : own(0x141414, 0)); lamp(g, 0.38 - i * 0.38, 0, -0.21, 0.14, far ? 6 : 10);
  });
  g.f = keep;
  g.use(F.pole).rod([dir * (reach - 0.9), H + 0.2, -0.08], [dir * (reach - 0.9), H, -0.08], 0.03, 4);
}

/** Tall grey lamp column with a curved arm reaching toward -w and a festival banner across u. */
export function bannerLamp(g: Geo, far: boolean, side = 1) {
  const H = 8.6, f = g.f;
  column(g, H - 0.8, 0.1, far);
  g.use(F.pole).tube([f.p(0, H - 0.9, 0), f.p(0, H - 0.3, -0.1), f.p(0, H, -0.5), f.p(0, H + 0.15, -1.2), f.p(0, H + 0.2, -2.2)], [0.085, 0.08, 0.07, 0.06, 0.05], far ? 4 : 6);
  g.use(F.pole).box(-0.16, H + 0.12, -2.9, 0.16, H + 0.24, -2.1, far ? 0 : 0.03, 1, true);
  g.use(own(0xf0e6d0, 0.5)).quad(f.p(-0.12, H + 0.115, -2.8), f.p(0.12, H + 0.115, -2.8), f.p(0.12, H + 0.115, -2.25), f.p(-0.12, H + 0.115, -2.25), 1, 1, [0, -1, 0]);
  // Banner on two brackets, square to the traffic.
  const u0 = side * 0.16, u1 = side * 1.0, a = Math.min(u0, u1), b = Math.max(u0, u1), y0 = 3.3, y1 = 5.9;
  g.use(F.zinc);
  for (const y of [y0, y1]) g.rod([0, y, 0], [u1 + side * 0.05, y, 0], 0.02, 4);
  const band = (c: Surf, v0: number, v1: number, i0 = 0, i1 = 1, z = 0) => {
    g.use(c);
    for (const s of [-1, 1]) g.quad(f.p(a + (b - a) * i0, v0, s * (0.01 + z)), f.p(a + (b - a) * i1, v0, s * (0.01 + z)), f.p(a + (b - a) * i1, v1, s * (0.01 + z)), f.p(a + (b - a) * i0, v1, s * (0.01 + z)), 1, 1, mul(f.w, s));
  };
  band(own(0xb8b2a8, 0.04), y0, y1);
  band(own(0xc03a2a, 0.1), y0 + 0.25, y0 + 1.0, 0, 1, 0.006);
  band(own(0xc88a78, 0.06), y0 + 1.0, y0 + 2.05, 0, 1, 0.006);
  band(own(0xc03a2a, 0.08), y1 - 0.3, y1 - 0.2, 0.15, 0.85, 0.006);
  if (far) return;
  band(own(0x4a5a8a, 0.06), y0 + 1.0, y0 + 1.6, 0.1, 0.48, 0.012);
  band(own(0xa83a34, 0.08), y0 + 1.0, y0 + 1.65, 0.52, 0.9, 0.012);
  band(own(0xb88868, 0.06), y0 + 1.6, y0 + 1.82, 0.2, 0.38, 0.012);
  band(own(0xb88868, 0.06), y0 + 1.65, y0 + 1.87, 0.62, 0.8, 0.012);
  for (const v of [0.5, 0.68]) band(own(0xd8d0c0, 0.08), y0 + v, y0 + v + 0.08, 0.25, 0.75, 0.012);
}

/** Blue information board on one post, its lines of text drawn as bars. */
export function infoBoard(g: Geo, far: boolean) {
  post(g, 3.1, far, 0.045);
  g.use(F.zinc).box(-0.4, 2.1, 0, 0.4, 3.15, 0.03, 0, 1, true);
  g.use(own(0xb8bcc0, 0.05)); flat(g, -0.4, 2.1, 0.4, 3.15, -0.004);
  g.use(own(0x1e52a8, 0.12)); flat(g, -0.365, 2.135, 0.365, 3.115, -0.008);
  if (far) return;
  g.use(own(0xc0c4c8, 0.08));
  [[0.24, 2.96], [0.29, 2.8], [0.22, 2.66], [0.28, 2.52], [0.18, 2.38], [0.24, 2.25]].forEach(([w, y]) => flat(g, -w!, y! - 0.028, w!, y! + 0.028, -0.012));
}
