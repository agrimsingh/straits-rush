// Street furniture, edging and railings, modelled after the generated target photographs.
// Every model stands in g.f with -w facing the road.
import { TILES, type Tile } from './atlas';
import { Frame, Geo, Rng, UP, add, mul, norm, paint, sub, surf, toned, type Surf, type V } from './geo';
import { sample, type Station } from './plants';

export const M = {
  concrete: surf('concrete', { rough: 0.9, k: 0.65 }),
  render: surf('render', { rough: 0.9, k: 0.9 }),
  paving: surf('paving', { rough: 0.8, k: 1.2 }),
  brick: surf('brick', { rough: 0.85, k: 1.2 }),
  tiles: surf('tiles', { rough: 0.7, k: 1.6 }),
  tactile: surf('tactile', { rough: 0.8, k: 1.0 }),
  steel: surf('steel', { rough: 0.32, metal: 0.85, k: 1.1 }),
  dark: surf('dark', { rough: 0.5, metal: 0.3 }),
  wood: surf('wood', { rough: 0.8 }),
  mulch: surf('mulch', { rough: 1 }),
  grass: surf('grass', { rough: 1, leaf: 1, k: 0.9 }),
  sparse: surf('sparse', { rough: 1, leaf: 1 }),
  green: paint(0x24402e, 0.5, 0.1),
  post: paint(0x8c9094, 0.45, 0.5),
};

/** Level strip over stations from w0 to w1 at height y. */
export function floor(g: Geo, s: Surf, st: Station[], w0: number | ((q: Station) => number), w1: number | ((q: Station) => number), y: number, ao = 1, ao1 = ao, crown = 0) {
  const t = TILES[s.tile], A = typeof w0 === 'number' ? () => w0 : w0, B = typeof w1 === 'number' ? () => w1 : w1;
  const rows = crown ? 2 : 1;
  g.use(s).grid(st.length - 1, rows, (i, j) => {
    const q = st[i]!, k = j / rows, w = A(q) + (B(q) - A(q)) * k;
    return [q.at(w, y + crown * (1 - Math.abs(k * 2 - 1))), UP, q.d / t[5], w / t[6], ao + (ao1 - ao) * k];
  });
}

/** Upright face along stations at w. `sg` is -1 when it faces the road. */
export function face(g: Geo, s: Surf, st: Station[], w: number | ((q: Station) => number), y0: number, y1: number, sg: number, a0 = 0.6, a1 = 1) {
  const t = TILES[s.tile], W = typeof w === 'number' ? () => w : w;
  g.use(s).grid(st.length - 1, 1, (i, j) => { const q = st[i]!, y = j ? y1 : y0; return [q.at(W(q), y), mul(q.out, sg), q.d / t[5], (y + 0.3) / t[6], j ? a1 : a0]; });
}

/** Closes both ends of a raised strip. */
export function ends(g: Geo, s: Surf, st: Station[], y0: number, y1: number, w0 = 0) {
  g.use(s);
  for (const [q, t] of [[st[0]!, st[1]!], [st[st.length - 1]!, st[st.length - 2]!]] as const)
    g.quad(q.at(w0, y0), q.at(q.width, y0), q.at(q.width, y1), q.at(w0, y1), 0.65, 1, sub(q.at(0, 0), t.at(0, 0)));
}

/** A paved strip raised to y, skirted on both sides. */
export function slab(g: Geo, s: Surf, st: Station[], y: number, skirt: Surf = M.render) {
  floor(g, s, st, 0, (q) => q.width, y, 0.95);
  face(g, skirt, st, 0, -0.4, y, -1); face(g, skirt, st, (q) => q.width, -0.4, y, 1);
  ends(g, skirt, st, -0.4, y);
}

/** Edging of separate blocks about a metre long, from w to w + t, standing `h` above the station level. */
export function edging(g: Geo, st: Station[], w: (q: Station) => number, t: number, h: number, far: boolean, seed: number, s: Surf = M.render, striped = false) {
  const rng = new Rng(seed), d0 = st[0]!.d, d1 = st[st.length - 1]!.d;
  if (far) {
    face(g, s, st, w, -0.4, h, -1); floor(g, s, st, w, (q) => w(q) + t, h); face(g, s, st, (q) => w(q) + t, -0.4, h, 1);
    return;
  }
  const n = Math.max(1, Math.round(d1 - d0));
  const white = paint(0xb8b6ae, 0.8), black = paint(0x2a2a2a, 0.8);
  for (let i = 0; i < n; i++) {
    const A = sample(st, d0 + ((d1 - d0) * i) / n), B = sample(st, d0 + ((d1 - d0) * (i + 1)) / n);
    const a = A.at(w(A), 0), d = sub(B.at(w(B), 0), a), L = Math.hypot(d[0], d[2]);
    if (L < 0.05) continue;
    g.f = new Frame(a, [d[0] / L, 0, d[2] / L], A.out);
    g.shift = [rng.f() * 3, rng.f() * 3];
    const m = striped ? (Math.round(A.d) % 2 ? black : white) : s;
    g.use(toned(m, rng.r(0.88, 1.06))).box(0.006, -0.35, 0, L - 0.006, h + rng.r(-0.006, 0.006), t, 0.02, 0.6);
  }
  g.shift = [0, 0];
}

/** Solid planter wall of cast panels with a coping, standing on the plinth from y0. */
export function wall(g: Geo, st: Station[], far: boolean, y0: number, H: number) {
  const body = toned(M.concrete, 0.95), cope = toned(M.render, 0.85), t = 0.26, w = 0.04, top = y0 + H;
  if (far) {
    face(g, body, st, w, y0 - 0.05, top, -1); face(g, body, st, w + t, y0 - 0.3, top, 1); floor(g, cope, st, w, w + t, top);
    return;
  }
  const rng = new Rng(Math.round(st[0]!.d)), d0 = st[0]!.d, d1 = st[st.length - 1]!.d, n = Math.max(1, Math.round((d1 - d0) / 2));
  for (let i = 0; i < n; i++) {
    const A = sample(st, d0 + ((d1 - d0) * i) / n), B = sample(st, d0 + ((d1 - d0) * (i + 1)) / n);
    const a = A.at(w, 0), d = sub(B.at(w, 0), a), L = Math.hypot(d[0], d[2]);
    if (L < 0.05) continue;
    g.f = new Frame(a, [d[0] / L, 0, d[2] / L], A.out);
    g.shift = [rng.f() * 3, rng.f() * 3];
    g.use(toned(body, rng.r(0.9, 1.05))).box(0.008, y0 - 0.3, 0.02, L - 0.008, top - 0.07, t - 0.02, 0.012, 0.55);
    g.use(toned(cope, rng.r(0.92, 1.05))).box(0.004, top - 0.08, -0.02, L - 0.004, top, t + 0.02, 0.02, 0.8, true);
  }
  g.shift = [0, 0];
}

/** Dark green steel railing: round posts, two rails and close vertical bars, in panels under 2 m. */
export function railing(g: Geo, st: Station[], far: boolean, X = 0.15, y0 = 0.25, H = 0.85) {
  const d0 = st[0]!.d, d1 = st[st.length - 1]!.d, n = Math.max(1, Math.round((d1 - d0) / 1.9)), top = y0 + H;
  g.use(M.green);
  const bar = (y: number, r: number, seg: number) => g.tube(st.map((q) => q.at(X, y)), r, seg);
  bar(top, 0.035, far ? 3 : 6);
  bar(y0 + 0.12, 0.022, far ? 3 : 4);
  if (!far) bar(top - 0.14, 0.018, 4);
  for (let i = 0; i <= n; i++) {
    const q = sample(st, d0 + ((d1 - d0) * i) / n);
    g.tube([q.at(X, y0 - 0.05), q.at(X, top + 0.06)], 0.045, far ? 4 : 8, 0.95, !far);
    if (i === n) break;
    const L = (d1 - d0) / n, m = Math.max(2, Math.round(L / (far ? 0.6 : 0.24)));
    for (let k = 1; k < m; k++) {
      const p = sample(st, d0 + L * (i + k / m)), c = p.at(X, 0), ax: V = [p.out[2], 0, -p.out[0]], r = far ? 0.03 : 0.014;
      const nn = norm(add(mul(p.out, -1), UP, 0.2));
      const a = g.vert(add(add(c, ax, -r), UP, y0 + 0.12), nn, 0, 0, 0.8), b = g.vert(add(add(c, ax, r), UP, y0 + 0.12), nn, 0.05, 0, 0.8);
      const cc = g.vert(add(add(c, ax, r), UP, top), nn, 0.05, 0.7), dd = g.vert(add(add(c, ax, -r), UP, top), nn, 0, 0.7);
      g.quadI(a, b, cc, dd);
    }
  }
}

/** Crossed timber stakes holding a young tree. */
export function stakes(g: Geo, c: V, seed: number, far: boolean) {
  const rng = new Rng(seed), ph = rng.f() * 3;
  g.use(toned(M.wood, 1.3));
  for (let k = 0; k < (far ? 2 : 4); k++) {
    const a = ph + k * 1.5708, dx = Math.cos(a), dz = Math.sin(a);
    g.tube([[c[0] + dx * 0.75, c[1] - 0.1, c[2] + dz * 0.75], [c[0] - dx * 0.12, c[1] + 1.9, c[2] - dz * 0.12]], 0.035, far ? 3 : 5);
  }
  if (!far) g.use(M.dark).tube([[c[0], c[1] + 1.62, c[2]], [c[0], c[1] + 1.74, c[2]]], 0.13, 6);
}

/** Grey bollard with a chevron band. */
export function bollard(g: Geo, u: number, w: number, far: boolean, band = true) {
  const seg = far ? 6 : 12, body = paint(0x9a9ea0, 0.45, 0.3), r = 0.1;
  g.use(body);
  if (far) { g.lathe(u, w, [[r, -0.1, 0.6], [r, 0.9], [0, 0.93]], seg); return; }
  g.lathe(u, w, [[0.13, -0.1, 0.5], [0.13, 0.04, 0.8], [r, 0.07, 0.8], [r, 0.6]], seg);
  g.use(band ? surf('chev', { rough: 0.4, glow: 0.15 }) : M.dark).lathe(u, w, [[r + 0.002, 0.6], [r + 0.002, 0.86]], seg, [1, 1]);
  g.use(body).lathe(u, w, [[r, 0.86], [r, 0.92], [r * 0.8, 0.96], [0, 0.98]], seg);
}

/** Utility cabinet on a concrete plinth, its door recessed in a frame. */
export function cabinet(g: Geo, tile: Tile, W: number, H: number, D: number, far: boolean, col = 0xa8aaa6) {
  const f = g.f, body = paint(col, 0.55, 0.1), b = 0.2, face = surf(tile, { rough: 0.55, k: 0.85 });
  g.use(M.concrete).box(-W / 2 - 0.08, -0.3, -0.08, W / 2 + 0.08, b, D + 0.08, far ? 0 : 0.02, 0.6);
  g.use(body).box(-W / 2, b, 0.03, W / 2, b + H, D, far ? 0 : 0.015, 0.75);
  const out = mul(f.w, -1), e = far ? 0 : 0.05;
  g.use(face).image(f.p(-W / 2 + e, b + e, 0.025), f.p(W / 2 - e, b + e, 0.025), f.p(W / 2 - e, b + H - e, 0.025), f.p(-W / 2 + e, b + H - e, 0.025), out, 0.95);
  if (far) return;
  g.use(toned(body, 0.95));
  g.box(-W / 2, b, -0.01, W / 2, b + e, 0.04); g.box(-W / 2, b + H - e, -0.01, W / 2, b + H, 0.04);
  g.box(-W / 2, b, -0.01, -W / 2 + e, b + H, 0.04); g.box(W / 2 - e, b, -0.01, W / 2, b + H, 0.04);
  g.use(toned(body, 1.05)).box(-W / 2 - 0.04, b + H, -0.06, W / 2 + 0.04, b + H + 0.06, D + 0.04, 0.02, 0.8, true);
  g.use(M.steel).box(W / 2 - 0.16, b + H * 0.45, -0.01, W / 2 - 0.12, b + H * 0.6, 0.03);
  g.use(surf('louvre', { rough: 0.6, scale: 0.4 }));
  for (const s of [-1, 1]) g.quad(f.p(s * (W / 2 + 0.005), b + 0.2, 0.1), f.p(s * (W / 2 + 0.005), b + 0.2, D - 0.1), f.p(s * (W / 2 + 0.005), b + 0.55, D - 0.1), f.p(s * (W / 2 + 0.005), b + 0.55, 0.1), 0.9, 1, f.d(s, 0, 0));
}

/** A framed board facing -w, with the picture set back inside its frame. */
export function board(g: Geo, tile: Tile, u: number, v: number, w: number, W: number, H: number, far: boolean, o: { frame?: Surf; both?: boolean; k?: number; glow?: number; rim?: number } = {}) {
  const f = g.f, fr = o.frame ?? M.dark, r = o.rim ?? 0.04, t = 0.05, pic = surf(tile, { rough: 0.4, k: o.k ?? 0.85, glow: o.glow ?? 0.1 });
  const a = u - W / 2, b = u + W / 2;
  g.use(fr).box(a - r, v - r, w, b + r, v + H + r, w + t, 0, 1, true);
  g.use(pic).image(f.p(a, v, w - 0.004), f.p(b, v, w - 0.004), f.p(b, v + H, w - 0.004), f.p(a, v + H, w - 0.004), mul(f.w, -1));
  if (o.both) g.image(f.p(a, v, w + t + 0.004), f.p(b, v, w + t + 0.004), f.p(b, v + H, w + t + 0.004), f.p(a, v + H, w + t + 0.004), f.w);
  if (far || r <= 0.02) return;
  g.use(fr);
  g.box(a - r, v - r, w - 0.025, b + r, v, w, 0, 1, true); g.box(a - r, v + H, w - 0.025, b + r, v + H + r, w, 0, 1, true);
  g.box(a - r, v, w - 0.025, a, v + H, w); g.box(b, v, w - 0.025, b + r, v + H, w);
}

/** Direction sign on two posts. */
export function signpost(g: Geo, far: boolean, W = 2.2, H = 0.62, y = 2.3) {
  g.use(M.post);
  for (const s of [-1, 1]) g.rod([s * W * 0.3, -0.2, 0.1], [s * W * 0.3, y + H - 0.05, 0.1], 0.055, far ? 4 : 8);
  if (!far) for (const k of [0.2, 0.75]) g.box(-W / 2 + 0.1, y + H * k, 0.04, W / 2 - 0.1, y + H * k + 0.05, 0.08, 0, 1, true);
  board(g, 'dir', 0, y, 0, W, H, far, { frame: M.post, rim: 0.015, k: 0.9 });
}

/** Green street name blade on a post. */
export function nameSign(g: Geo, tile: Tile, far: boolean) {
  g.use(M.post).rod([0, -0.2, 0.02], [0, 2.75, 0.02], 0.04, 6);
  board(g, tile, 0, 2.7, 0, 1.5, 0.32, far, { frame: M.green, both: true, rim: 0.015, k: 0.95 });
}

/** Turns the picture on round signs the right way round when set to -1. */
export const discU = { k: 1 };

function disc(g: Geo, tile: Tile, y: number, R: number, far: boolean) {
  const f = g.f, seg = far ? 8 : 16;
  for (const side of [-1, 1]) {
    const n = mul(f.w, side), z = side < 0 ? 0 : 0.025;
    g.use(side < 0 ? surf(tile, { rough: 0.4, k: 0.9, glow: 0.12 }) : paint(0x8c9094, 0.5, 0.5));
    const c = g.vert(f.p(0, y, z), n, 0.5, 0.5);
    const ring = Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * Math.PI * 2; return g.vert(f.p(Math.cos(a) * R, y + Math.sin(a) * R, z), n, 0.5 + Math.cos(a) * 0.49 * discU.k, 0.5 + Math.sin(a) * 0.49); });
    for (let i = 0; i < seg; i++) g.idx.push(c, ring[i]!, ring[i + 1]!);
  }
}

/** Round road sign on a post, with a second disc or a small plate. */
export function discSign(g: Geo, tile: Tile, far: boolean, above?: Tile) {
  const y = 2.3, top = above ? y + 0.8 : y;
  g.use(M.post).rod([0, -0.2, 0.06], [0, top + 0.3, 0.06], 0.04, 6);
  disc(g, tile, y, 0.38, far);
  if (above) disc(g, above, top, 0.38, far);
  else g.use(paint(0xc8c8c2, 0.5)).box(-0.28, y - 0.72, 0, 0.28, y - 0.46, 0.025, 0, 1, true);
}

/** Upright plate on one post. */
export function plateSign(g: Geo, tile: Tile, W: number, H: number, y: number, far: boolean) {
  g.use(M.post).rod([0, -0.2, 0.09], [0, y + H - 0.05, 0.09], 0.045, 6);
  board(g, tile, 0, y, 0, W, H, far, { frame: M.post, rim: 0.015, k: 0.9 });
}
