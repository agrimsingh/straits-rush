import { SIGN, add, at, child, frame, mix, P, up, type F, type Mesh, type V } from './kit';

export const RED = 0x7a2e26, GOLD = 0xa08450, IRON = 0x2a3a32, WHITE = 0xd6d0c2, TIMBER = 0x4a2e1c;
export const WALLS = [0xc4a060, 0x8fb0a2, 0xc08a78, 0xd2c4a4, 0x8fa4b8, 0xb4bc8c];
export const SHUT = [0x2f5a48, 0x6a3a26, 0x34506a, 0x7a2a24];
const GOODS = [0x8a3a2c, 0xa88448, 0x4a6454, 0x7a6048, 0xc4b8a0, 0x4a5668, 0x6a4a34, 0x9a8a70];

export const rng = (seed: number) => { let r = (seed * 7919 + 17) % 2147483647 || 1; return () => ((r = (r * 16807) % 2147483647) / 2147483647); };
export const pick = <T>(a: readonly T[], r: number) => a[Math.floor(r * a.length) % a.length];

/** Frame on the segment p→q whose +z faces `toward`. */
export function face(p: V, q: V, toward: V): [F, number] {
  const c = mix(p, q, 0.5), dx = q[0] - p[0], dz = q[2] - p[2];
  let nx = -dz, nz = dx;
  if (nx * (toward[0] - c[0]) + nz * (toward[2] - c[2]) < 0) { nx = -nx; nz = -nz; }
  return [frame(c, Math.atan2(nx, nz)), Math.hypot(dx, dz)];
}

/** Silk lantern with ribs, brass caps and a tassel. */
export function lantern(g: Mesh, c: V, r: number, hex = 0xe8502c, n = 8, gain = 1.7, rich = false) {
  const keep = g.cover;
  g.m(hex, P.lantern, gain); g.unit = true;
  const prof: [number, number][] = rich
    ? [[0.42, -0.78], [0.72, -0.62], [0.92, -0.36], [1, 0], [0.92, 0.36], [0.72, 0.62], [0.42, 0.78]]
    : [[0.42, -0.78], [0.86, -0.45], [1, 0], [0.86, 0.45], [0.42, 0.78]];
  g.lathe(c, prof.map(([a, b]) => [a * r, b * r]), n);
  const nc = rich ? n : 5;
  g.m(GOLD, P.glow, 0.35).lathe(c, [[0.04, -0.95 * r], [0.46 * r, -0.74 * r]], nc);
  g.lathe(c, [[0.46 * r, 0.74 * r], [0.04, 0.95 * r]], nc);
  if (rich) g.m(0xd8a030, P.glow, 0.6).lathe(c, [[0.02, -1.15 * r], [0.1 * r, -1.05 * r], [0.02, -0.93 * r]], 4);
  g.m(hex, P.glow, 0.7).lathe(c, [[0.14 * r, -1.9 * r], [0.05 * r, -0.95 * r]], rich ? 5 : 3);
  g.cover = keep;
}

/** A louvred shutter leaf hinged at x, swung open by `ang`. */
function leaf(g: Mesh, f: F, x: number, y: number, w: number, h: number, dir: number, ang: number, col: number, rich: boolean) {
  const c = child(f, x, y, 0.02, -dir * ang), m = (dir * w) / 2;
  g.m(col, P.shutters).box(c, m, 0, 0, w, h, 0.04, 1, 0);
  if (rich) { g.m(col, P.wood, 0, 0.85); for (const yy of [0, h * 0.45, h - 0.07]) g.box(c, m, yy, 0, w, 0.07, 0.07, 1, 0); for (const e of [0.03, w - 0.03]) g.box(c, dir * e, 0, 0, 0.06, h, 0.07, 1, 0); }
}

export interface Win { x: number; w: number; lit: number; open: number }

/**
 * One storey of facade in frame f (origin at floor level, +z out). The wall stands `d` proud of z = 0
 * so windows sit in real reveals.
 */
export function storey(g: Mesh, f: F, W: number, H: number, wins: Win[], wall: number, trim: number, shut: number, rich: boolean, sill = 0.8, wh = 2.3) {
  const d = 0.24, top = sill + wh;
  g.m(wall, P.plaster);
  g.box(f, 0, 0, d / 2, W, sill, d, 0.85, 1); g.box(f, 0, top, d / 2, W, H - top, d, 0.8, 2);
  let x0 = -W / 2;
  for (const w of [...wins, { x: W / 2, w: 0, lit: 0, open: 0 }]) {
    const x1 = w.x - w.w / 2;
    if (x1 - x0 > 0.01) g.m(wall, P.plaster).box(f, (x0 + x1) / 2, sill, d / 2, x1 - x0, wh, d, 0.9, 0);
    x0 = w.x + w.w / 2;
  }
  for (const w of wins) {
    g.m(0xffc890, P.window, w.lit).panel(f, w.x, sill, 0.03, w.w, wh);
    g.m(TIMBER, P.wood);
    g.box(f, w.x, sill, 0.06, 0.05, wh, 0.05, 1, 0); g.box(f, w.x, sill + wh * 0.68, 0.06, w.w, 0.06, 0.06, 1, 2);
    g.m(trim, P.plaster);
    g.box(f, w.x, sill - 0.12, d + 0.04, w.w + 0.4, 0.12, 0.2);
    g.box(f, w.x, top, d + 0.03, w.w + 0.36, 0.16, 0.12);
    if (rich) { g.box(f, w.x, top + 0.16, d + 0.06, w.w + 0.5, 0.08, 0.18); for (const s of [-1, 1]) g.box(f, w.x + s * (w.w / 2 + 0.07), sill, d + 0.02, 0.14, wh, 0.06, 1, 0); }
    g.m(0xc8b890, P.peranakan).panel(f, w.x, sill - 0.62, d + 0.01, w.w, 0.42);
    const c = child(f, 0, 0, d, 0);
    if (w.open > 0.05) for (const s of [-1, 1]) leaf(g, c, w.x + s * w.w / 2, sill, w.w / 2, wh, -s, w.open, shut, rich);
    else leaf(g, child(f, 0, 0, d - 0.08, 0), w.x - w.w / 2, sill, w.w, wh, 1, 0, shut, rich);
  }
  g.m(trim, P.plaster);
  g.box(f, 0, H - 0.3, d + 0.08, W + 0.02, 0.3, 0.2); g.box(f, 0, H - 0.42, d + 0.03, W, 0.12, 0.1, 1, 2);
}

/** Turned wares, drawn only on the side that faces +z of frame f. */
const WARES: [number, number][][] = [
  [[0.34, 0], [0.5, 0.4], [0.3, 0.85], [0.36, 1]], // jar
  [[0.3, 0], [0.5, 0.45], [0.2, 0.8], [0.28, 1]], // vase
  [[0.5, 0], [0.5, 0.88], [0.42, 1], [0, 1]], // tin
  [[0.25, 0], [0.5, 0.5], [0.5, 1], [0, 0.9]], // stacked bowls
];
function ware(g: Mesh, f: F, x: number, y: number, z: number, kind: number, r: number, h: number, n: number, full = false) {
  const prof = WARES[kind].map(([a, b]): [number, number] => [a * 2 * r, b * h]);
  if (full) g.lathe(at(f, x, y, z), prof, n);
  else g.lathe(at(f, x, y, z), prof, n, Math.atan2(f.c, f.s) - Math.PI * 0.6, false, Math.PI * 1.2);
}

/** Modelled shop room behind an opening in frame f. The opening spans w × h at z = 0; the room runs back `D`. */
export function shopRoom(g: Mesh, f: F, w: number, h: number, D: number, seed: number, rich: boolean, kind = 0) {
  const R = rng(seed), keepF = g.fill, keepC = g.cover;
  const out: V = at(f, 0, h / 2, -D / 2), away = (a: V, c: V): V => { const p = mix(a, c, 0.5); return add(p, [p[0] - out[0], p[1] - out[1], p[2] - out[2]]); };
  const A = (x: number, y: number, z: number) => at(f, x, y, z);
  const n = rich ? 6 : 4, kopi = kind === 5, yaw = Math.atan2(f.s, f.c);
  const lamps = [-w / 4, w / 4].map((x) => A(x, h - 0.6, -D * 0.45));
  // Light falls off from the two pendants, mostly downward.
  g.cover = 1;
  g.fillAt = (p) => {
    let e = 0.3;
    for (const l of lamps) { const dy = l[1] - p[1], r2 = (p[0] - l[0]) ** 2 + (p[2] - l[2]) ** 2; e += (dy > 0 ? 4.4 : 0.9) / (1 + (r2 + dy * dy * 0.3) * 1.6); }
    return e;
  };
  const nu = rich ? 8 : 6, nv = rich ? 6 : 4;
  const wall = (a: V, b: V, c: V, d: V, u = nu, v = nv) => g.grid(a, b, c, d, u, v, away(a, c));
  const shade = (x: number, z: number, rx: number, rz: number, a = 0.75) => g.contact(A(x, 0.04, z), rx, rz, yaw, a);
  g.m(kopi ? 0x8a5a48 : 0x7a7066, kopi ? P.clay : P.tile); wall(A(-w / 2, 0.04, 0), A(w / 2, 0.04, 0), A(w / 2, 0.04, -D), A(-w / 2, 0.04, -D));
  const paint = kopi ? 0xc8c0a8 : pick([0xb0a494, 0xa8a898, 0xb8a890, 0xa4a8a4], R());
  g.m(paint, P.interior, 0.06);
  wall(A(-w / 2, 0, -D), A(w / 2, 0, -D), A(w / 2, h, -D), A(-w / 2, h, -D));
  for (const s of [-1, 1]) wall(A(s * w / 2, 0, 0), A(s * w / 2, 0, -D), A(s * w / 2, h, -D), A(s * w / 2, h, 0));
  g.m(0xc8c0b2, P.interior, 0.12); wall(A(-w / 2, h, 0), A(w / 2, h, 0), A(w / 2, h, -D), A(-w / 2, h, -D));
  if (kopi) g.m(0x7a9a88, P.walltile, 0.04); else g.m(0x5a3a26, P.boards, 0.04);
  for (const s of [-1, 1]) wall(A(s * (w / 2 - 0.02), 0, 0), A(s * (w / 2 - 0.02), 0, -D), A(s * (w / 2 - 0.02), 1.2, -D), A(s * (w / 2 - 0.02), 1.2, 0), 4, 2);
  const left = child(f, -w / 2 + 0.03, 0, -D * 0.5, Math.PI / 2), right = child(f, w / 2 - 0.03, 0, -D * 0.5, -Math.PI / 2);
  for (const l of lamps) {
    const p = up(l, 0.05);
    g.m(0x1a1a1a).beam(up(p, 0.55), up(p, 0.15), 0.02, 0.02, 3);
    g.m(0x3a4a3a, P.lacquer, 0.05).lathe(p, [[0.24, 0], [0.06, 0.18]], 8);
    g.m(0xffe0b0, P.glow, 4).lathe(p, [[0, -0.04], [0.21, 0.02]], 8);
  }
  const back = -D + 0.02, cw = w - 0.3;
  const shelving = (c: F, sw: number, z: number, tint: number, top = 2.6) => {
    g.m(0x5a3420, P.wood, 0.05).box(c, 0, 0, z + 0.18, sw, 0.9, 0.36, 0.6, 1);
    g.m(tint, P.stock, 0.14).panel(c, 0, 0.9, z + 0.01, sw, top - 0.9);
    const cols = Math.max(1, Math.round(sw / 1.1));
    g.m(0x4a2a18, P.wood, 0.05);
    for (let i = 0; i <= cols; i++) g.box(c, -sw / 2 + (sw * i) / cols, 0.9, z + 0.14, 0.06, top - 0.9, 0.28, 1, 0);
    g.box(c, 0, top, z + 0.16, sw + 0.1, 0.1, 0.32);
    for (let r = 1; r < 4; r++) g.box(c, 0, 0.9 + (r * (top - 0.9)) / 4 - 0.02, z + 0.14, sw, 0.04, 0.28, 1, 3);
  };
  if (kopi) {
    // Drinks counter with urns, cups and a lit menu; a ceiling fan; marble tables.
    g.m(0xc8c4b8, P.walltile, 0.05).box(f, 0, 0, back + 0.25, cw, 0.95, 0.5, 0.6, 1);
    g.m(0x9a9a98, P.iron, 0.08).box(f, 0, 0.95, back + 0.27, cw + 0.04, 0.04, 0.56);
    shade(0, back + 0.5, cw * 0.6, 0.5);
    g.m(0x2a2a2a, P.iron).box(f, 0, 2.05, back + 0.04, cw, 0.85, 0.08, 1, 2);
    g.m(0xffffff, P.menuBoard, 1.1).panel(f, 0, 2.1, back + 0.09, cw - 0.1, 0.75);
    g.m(0xd0ccc0, P.walltile, 0.05).panel(f, 0, 1.0, back, cw, 1.05);
    g.m(0x9a9a98, P.iron, 0.08).box(f, 0, 1.6, back + 0.12, cw, 0.03, 0.24);
    for (let i = 0; i < 2; i++) { g.m(0xb0b0ac, P.iron, 0.1); ware(g, f, -cw / 2 + 0.4 + i * 0.45, 0.99, back + 0.28, 2, 0.17, 0.5, n + 1); }
    const cups = rich ? 12 : 7;
    for (let i = 0; i < cups; i++) { g.m(i % 3 ? 0xe0dcd0 : 0x5a7a5a, P.lacquer, 0.1); ware(g, f, -cw / 2 + 0.2 + ((cw - 0.4) * i) / (cups - 1), 1.63, back + 0.14, 3, 0.07, 0.12, 3); }
    for (let i = 0; i < 3; i++) { g.m(0x8a5a30, P.lacquer, 0.1); ware(g, f, cw * 0.1 + i * 0.3, 0.99, back + 0.3, 0, 0.11, 0.24, n); }
    g.m(0x2a2a2a, P.iron).box(left, 0.1, 1.5, 0.02, 1.5, 0.7, 0.04, 1, 0);
    g.m(0xffffff, P.menuBoard, 0.8).panel(left, 0.1, 1.54, 0.05, 1.42, 0.62);
    const rw = Math.min(2.0, D - 0.9);
    g.m(0x2a2a2a, P.iron).box(right, -0.1, 1.75, 0.02, rw + 0.1, 0.7, 0.04, 1, 0);
    g.m(0xffffff, P.menuBoard, 0.8).panel(right, -0.1, 1.79, 0.05, rw, 0.62);
    g.m(0x5a3420, P.wood, 0.05).box(right, -0.1, 0, 0.18, rw, 0.95, 0.36, 0.6, 1); g.box(right, -0.1, 1.3, 0.12, rw, 0.04, 0.24);
    for (let i = 0; i < (rich ? 8 : 5); i++) { g.m(pick(GOODS, R()), P.lacquer, 0.1); ware(g, right, -0.1 - rw / 2 + 0.2 + ((rw - 0.4) * i) / (rich ? 7 : 4), i % 2 ? 1.34 : 0.95, 0.14, i % 3, 0.1, 0.24, n); }
    g.m(0xe8e4dc, P.lacquer, 0.1).disc(right, 0, 2.8, 0.03, 0.2, 12);
    g.m(0x222222).box(right, 0, 2.8, 0.04, 0.02, 0.14, 0.01, 1, 0); g.box(right, 0.05, 2.79, 0.04, 0.1, 0.02, 0.01, 1, 0);
    const fan = A(0, h - 0.4, -D * 0.4);
    g.m(0x8a8478, P.lacquer, 0.05).lathe(fan, [[0.02, 0], [0.13, 0.04], [0.13, 0.12], [0.03, 0.15], [0.03, 0.4]], 8);
    for (let i = 0; i < 3; i++) g.box(frame(fan, seed + i * 2.094), 0.42, 0.06, 0, 0.6, 0.015, 0.13);
    const tz = -Math.min(D - 1.25, Math.max(0.95, D * 0.45));
    table(g, child(f, -w * 0.24, 0.04, tz, 0), seed, rich, 3, 0.8);
    table(g, child(f, w * 0.24, 0.04, tz + 0.1, 0), seed + 2, rich, 3, 0.8);
  } else {
    g.m(0x3a2416, P.wood, 0.05).box(left, 0, 1.9, 0, 1.3, 0.5, 0.04, 1, 0);
    g.sign(SIGN.shops + (seed % 5), 0.35).panel(left, 0, 1.95, 0.03, 1.2, 0.4);
    if (kind !== 1) shelving(child(right, -0.2, 0, 0, 0), Math.min(1.5, D - 0.9), 0, 0xb0a898, 2.3);
    shade(0, back + 0.45, cw * 0.6, 0.45);
    if (kind === 2 || kind === 1) {
      g.m(0x5a3420, P.wood, 0.05).box(f, 0, 0, back + 0.2, cw, 0.95, 0.4, 0.6, 1);
      g.m(0x7a4a2c, P.wood, 0.06).box(f, 0, 0.95, back + 0.22, cw + 0.06, 0.05, 0.46);
    }
    if (kind === 2) {
      g.m(0xffffff, P.drawers, 0.14).panel(f, 0, 1.0, back + 0.1, cw, 1.7);
      g.m(0x4a2a18, P.wood, 0.05).box(f, 0, 2.7, back + 0.12, cw + 0.1, 0.12, 0.24);
      const jars = rich ? 5 : 3;
      for (let i = 0; i < jars; i++) { g.m(pick([0xc8c0b0, 0x4a6a8a, 0x8a6a40], R()), P.lacquer, 0.1); ware(g, f, (i - (jars - 1) / 2) * 0.7, 1.0, back + 0.3, 0, 0.12, 0.3, n); }
    } else if (kind === 1) {
      g.m(0x1c1612, P.lacquer, 0.03).panel(f, 0, 1.1, back, cw, 1.5);
      g.m(0xc8a050, P.lacquer, 0.2); for (const y of [1.1, 2.6]) g.box(f, 0, y, back + 0.04, cw, 0.06, 0.08);
      for (let i = 0; i < (rich ? 6 : 4); i++) { const x = -cw / 2 + (cw * (i + 0.5)) / (rich ? 6 : 4); g.m(0x7a1410, P.cloth, 0.12).panel(f, x, 1.4, back + 0.02, 0.4, 0.9); g.m(0xe8b850, P.lacquer, 0.8).disc(f, x, 1.85, back + 0.04, 0.09, 8); }
    } else {
      shelving(f, cw, back, kind === 3 ? 0xd0b0c0 : kind === 4 ? 0xd09070 : 0xc0b8a0, 2.7);
      if (rich) for (let i = 0; i < 10; i++) { g.m(pick(GOODS, R()), P.lacquer, 0.1); ware(g, f, -cw / 2 + 0.25 + ((cw - 0.5) * i) / 9, 0.92 + (i % 3) * 0.45, back + 0.18, kind === 0 ? 2 : i % 2, 0.09, 0.24 + R() * 0.08, 5); }
    }
    if (kind === 3) {
      // Bolts of cloth leaning in a rack.
      shade(0, -D * 0.5, w * 0.45, 0.45);
      for (let i = 0; i < (rich ? 9 : 6); i++) {
        const x = -w * 0.35 + (w * 0.6 * i) / (rich ? 8 : 5), p = A(x, 0.05, -D * 0.5), tall = 1.2 + R() * 0.35;
        g.m(pick(GOODS, R()), P.cloth, 0.1).lathe(p, [[0.1, 0], [0.1, tall], [0, tall]], n + 2);
      }
      g.m(0x5a3420, P.wood, 0.06).box(f, -w * 0.05, 0.9, -D * 0.5 + 0.12, w * 0.7, 0.06, 0.05);
    } else {
      // Panelled counter with a stone top.
      const cx = -w * 0.08, cz = -D * 0.48, L = Math.min(2.2, w * 0.55);
      shade(cx, cz, L * 0.75, 0.75, 0.85);
      g.m(0x5a2a1a, P.wood, 0.06).box(f, cx, 0.08, cz, L, 0.84, 0.55, 0.5, 0);
      g.m(0x2a1810, P.wood).box(f, cx, 0, cz, L - 0.08, 0.1, 0.5, 1, 0);
      const np = rich ? 4 : 2;
      g.m(0x7a3e24, P.lacquer, 0.06); for (let i = 0; i < np; i++) g.box(f, cx - L / 2 + (L * (i + 0.5)) / np, 0.22, cz + 0.28, L / np - 0.14, 0.56, 0.03, 1, 1);
      g.m(0xcfc6b4, P.stone, 0.1).box(f, cx, 0.92, cz, L + 0.1, 0.06, 0.65);
      const items = rich ? 5 : 3;
      for (let i = 0; i < items; i++) {
        g.m(kind === 1 ? 0xd8a840 : pick(GOODS, R()), P.lacquer, kind === 1 ? 0.5 : 0.1);
        ware(g, f, cx - L * 0.35 + (L * 0.7 * i) / (items - 1), 0.98, cz, kind === 0 ? 2 : kind === 4 ? 3 : i % 2, 0.1, kind === 1 ? 0.12 : 0.26, n, rich);
      }
    }
  }
  g.fillAt = null; g.fill = keepF; g.cover = keepC;
}

/** Ground-floor frontage: piers, a recessed shop, folded doors, transom and signboard. */
export function shopfront(g: Mesh, f: F, W: number, H: number, wall: number, shut: number, seed: number, rich: boolean, D = 2.6, o: { kind?: number; sign?: number } = {}) {
  const ow = W - 1.1, oh = Math.min(3.3, H - 1.3);
  g.m(wall, P.plaster);
  for (const s of [-1, 1]) g.box(f, s * (W / 2 - 0.275), -0.4, -0.15, 0.55, oh + 0.4, 0.3, 0.7, 0);
  g.box(f, 0, oh, -0.15, W, H - oh, 0.3, 0.85, 2);
  g.m(0xffffff, P.peranakan); for (const s of [-1, 1]) g.panel(f, s * (W / 2 - 0.275), 0.15, 0.01, 0.5, 1.2);
  g.m(0x6a645a, P.stone); for (const s of [-1, 1]) g.box(f, s * (W / 2 - 0.275), -0.2, 0.02, 0.56, 0.35, 0.06, 1, 1);
  const kind = o.kind ?? (seed % 4 === 3 ? 5 : seed % 5);
  shopRoom(g, child(f, 0, 0, -0.3, 0), ow, oh, D, seed, rich, kind);
  g.m(TIMBER, P.wood);
  g.box(f, 0, oh - 0.55, -0.2, ow, 0.1, 0.12); g.box(f, 0, oh - 0.08, -0.2, ow, 0.08, 0.12);
  const n = rich ? 9 : 5;
  for (let i = 1; i < n; i++) g.box(f, -ow / 2 + (ow * i) / n, oh - 0.45, -0.2, 0.04, 0.4, 0.05, 1, 0);
  for (const s of [-1, 1]) {
    g.m(TIMBER, P.wood).box(f, s * (ow / 2 - 0.05), 0, -0.2, 0.1, oh, 0.14, 1, 0);
    g.m(shut, P.boards); for (let i = 0; i < 3; i++) g.box(child(f, s * (ow / 2 - 0.16 - i * 0.09), 0, -0.5, s * 0.12), 0, 0.03, 0, 0.05, oh - 0.6, 0.55, 0.8, 0);
  }
  g.m(0x8a847a, P.stone).box(f, 0, -0.1, -0.15, ow, 0.16, 0.34, 1, 1);
  const sh = Math.min(0.85, H - oh - 0.3), sw = Math.min(W - 1.4, sh * 4.5);
  g.m(0x2a1a12, P.lacquer).box(f, 0, oh + 0.12, 0.04, sw + 0.14, sh + 0.14, 0.1);
  g.sign(o.sign ?? (kind === 5 ? SIGN.kopi : SIGN.shops + kind), 1.1).panel(f, 0, oh + 0.19, 0.1, sw, sh);
}

/** Glazed planter. The vegetation layer grows the plant when it is available. */
export function pot(g: Mesh, p: V, s: number, seed: number, rich: boolean) {
  const R = rng(seed), n = rich ? 14 : 9;
  const prof: [number, number][] = [[0.2, 0], [0.3, 0.12], [0.37, 0.35], [0.34, 0.52], [0.37, 0.56], [0.32, 0.58]];
  g.m(pick([0x9a5a3a, 0x3a5a78, 0x6a6a60], R()), P.lacquer).lathe(p, prof.map(([a, b]) => [a * s, b * s]), n);
  g.contact(p, 0.75 * s, 0.75 * s, 0, 0.85);
  g.m(0x3a2c22, P.gravel).lathe(p, [[0.32 * s, 0.54 * s], [0, 0.56 * s]], n);
  const o = up(p, 0.54 * s);
  if (g.plants) {
    g.plants.push({ species: pick(['ti-plant', 'broadleaf-cluster', 'ixora', 'heliconia'], R()), position: up(o, -0.04), height: 1.3 * s, crown: 1.15 * s });
    return;
  }
  const leaves = rich ? 26 : 16;
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.4 + R() * 0.4, ca = Math.cos(a), sa = Math.sin(a), l = s * (0.6 + R() * 0.5), reach = 0.35 + R() * 0.5;
    g.m(pick([0x3e5a2a, 0x4e6a30, 0x2f4a26, 0x5a7034], R()), P.leaf);
    const seg = 3;
    const pt = (t: number, side: number): V => {
      const d = l * reach * t * t + 0.04 * s, y = l * (1.1 * t - 0.55 * t * t * reach * 1.6), wd = side * 0.13 * s * Math.sin(Math.PI * Math.min(0.98, t * 0.9 + 0.08));
      return [o[0] + ca * d - sa * wd, o[1] + y, o[2] + sa * d + ca * wd];
    };
    for (let k = 0; k < seg; k++) {
      const t0 = k / seg, t1 = (k + 1) / seg, c = [pt(t0, -1), pt(t0, 1), pt(t1, 1), pt(t1, -1)] as V[];
      g.quad(c[0], c[1], c[2], c[3], undefined, 0.6 + 0.4 * t0, 0.6 + 0.4 * t1); g.quad(c[1], c[0], c[3], c[2], undefined, 0.5 + 0.4 * t0, 0.5 + 0.4 * t1);
    }
  }
}

/** Kopitiam table: marble top on a cast-iron foot, with bentwood stools. */
export function table(g: Mesh, f: F, seed: number, rich = false, stools = 4, k = 1) {
  const o = at(f, 0, 0, 0), n = rich ? 14 : 10, e = g.cover > 0.9 ? 0.08 : 0;
  g.contact(o, 1.2 * k, 1.2 * k, 0, 0.7);
  g.m(0x2a2a2a, P.iron, e * 0.5).lathe(o, [[0.26, 0], [0.2, 0.04], [0.05, 0.1], [0.035, 0.4], [0.06, 0.45], [0.035, 0.5], [0.035, 0.72]], 6);
  g.m(0xd0ccc4, P.stone, e).lathe(o, [[0.44 * k, 0.72], [0.46 * k, 0.74], [0.45 * k, 0.765], [0, 0.765]], n);
  g.m(0x6a4428, P.wood, e);
  for (let i = 0; i < stools; i++) {
    const a = (i * Math.PI * 2) / stools + seed, c = at(f, Math.cos(a) * 0.72 * k, 0, Math.sin(a) * 0.72 * k);
    g.lathe(c, [[0.16, 0.42], [0.17, 0.44], [0.16, 0.46], [0, 0.46]], rich ? 10 : 7);
    for (let k = 0; k < 4; k++) { const b = k * 1.571 + a; g.beam([c[0] + Math.cos(b) * 0.17, c[1], c[2] + Math.sin(b) * 0.17], [c[0] + Math.cos(b) * 0.11, c[1] + 0.43, c[2] + Math.sin(b) * 0.11], 0.035, 0.035, 3); }
  }
}

/** Hawker cart: iron wheels, a framed counter, a curved canvas hood and a hanging lamp. Faces +z. */
export function stall(g: Mesh, f: F, seed: number, rich: boolean) {
  const R = rng(seed), W = 2.4, A = (x: number, y: number, z: number) => at(f, x, y, z);
  const body = pick([0x7a2a20, 0x2a5a44, 0x8a5a20, 0x2a4468], R());
  g.contact(A(0, 0, 0), 1.9, 1.0, Math.atan2(f.s, f.c), 0.7);
  g.m(body, P.lacquer).prism(f, 0, 0.35, 0, W, 0.6, 0.9, 0.06, 0.7);
  g.m(0xd8ccb0, P.lacquer).panel(f, 0, 0.45, 0.455, W - 0.4, 0.4);
  g.sign(seed % 6, 0.8).panel(f, 0, 0.47, 0.46, 1.6, 0.36);
  g.m(0xa8a8a4, P.iron).box(f, 0, 0.95, 0, W + 0.1, 0.04, 1.0);
  for (const s of [-1, 1]) {
    const c = child(f, -0.6, 0.32, s * 0.52, 0);
    g.m(0x1c1c1c).disc(c, 0, 0, 0, 0.32, 12, s);
    g.m(0x8a8a88, P.iron).disc(c, 0, 0, s * 0.01, 0.22, 10, s);
    g.m(0x1c1c1c).disc(c, 0, 0, s * 0.02, 0.06, 6, s);
    g.m(0x444444, P.iron).beam(A(0.9, 0, s * 0.35), A(0.9, 0.4, s * 0.35), 0.05);
    for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) g.beam(A(x, 0.99, s * 0.4), A(x, 2.1, s * 0.4), 0.04, 0.04, 3);
  }
  // Arched hood.
  const seg = rich ? 8 : 5, hood = (t: number, x: number) => A(x, 2.05 + 0.4 * Math.sin(Math.PI * t), 0.75 - 1.5 * t);
  g.m(body, P.cloth, 0.08);
  for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg, x = W / 2 + 0.15;
    for (const c of [A(0, 1, 0), A(0, 6, 0)]) g.quad(hood(t0, -x), hood(t0, x), hood(t1, x), hood(t1, -x), c);
  }
  g.panel(f, 0, 1.9, 0.75, W + 0.3, 0.15); g.panel(f, 0, 1.9, 0.75, W + 0.3, 0.15, -1);
  const keep = g.fill; g.fill = 1.5;
  g.m(0x9a9a98, P.iron, 0.1).lathe(A(-0.6, 0.99, -0.05), [[0.28, 0], [0.3, 0.4], [0.32, 0.42], [0.1, 0.48], [0, 0.5]], rich ? 14 : 9);
  for (let i = 0; i < 3; i++) { g.m(0xd8d0c0, P.lacquer, 0.2); ware(g, f, 0.2 + i * 0.35, 0.99, 0.15, 3, 0.12, 0.14 + R() * 0.12, rich ? 10 : 7, true); }
  g.m(0xffe2b0, P.glow, 4).lathe(A(0.3, 1.75, 0.1), [[0, -0.07], [0.06, 0], [0, 0.08]], 6);
  g.m(0x151515).beam(A(0.3, 1.8, 0.1), A(0.3, 2.4, 0.1), 0.015, 0.015, 3);
  g.fill = keep;
}

/** Park bench with slatted seat and back on shaped iron ends. */
export function bench(g: Mesh, f: F) {
  g.contact(at(f, 0, 0, 0), 1.3, 0.55, Math.atan2(f.s, f.c), 0.55);
  g.m(0x7a5232, P.wood); for (let i = 0; i < 5; i++) g.box(f, 0, 0.42 + (i === 4 ? -0.02 : 0), -0.2 + i * 0.1, 1.8, 0.035, 0.08);
  for (let i = 0; i < 3; i++) g.beam(at(f, -0.9, 0.58 + i * 0.13, -0.27 - i * 0.03), at(f, 0.9, 0.58 + i * 0.13, -0.27 - i * 0.03), 0.035, 0.1);
  g.m(IRON, P.iron);
  for (const x of [-0.75, 0.75]) {
    const L: [number, number][][] = [[[0, 0.28], [0.4, 0.2], [0.4, -0.24], [0.95, -0.38]], [[0, -0.3], [0.4, -0.2]], [[0.4, 0.2], [0.62, 0.22], [0.66, 0.1], [0.64, -0.3]]];
    for (const l of L) for (let i = 0; i < l.length - 1; i++) g.beam(at(f, x, l[i][0], l[i][1]), at(f, x, l[i + 1][0], l[i + 1][1]), 0.05, 0.05, 3);
  }
}

/** Lidded street bin. */
export function bin(g: Mesh, p: V) {
  g.contact(p, 0.55);
  g.m(0x2f4a3a, P.lacquer).lathe(p, [[0.24, 0], [0.29, 0.85], [0.31, 0.88]], 10);
  g.m(0x26382e, P.lacquer).lathe(p, [[0.32, 0.88], [0.28, 0.98], [0.12, 1.04], [0, 1.04]], 10);
}

/** Air-conditioner condenser on brackets, with its pipe run. */
export function condenser(g: Mesh, f: F, x: number, y: number) {
  g.m(0xc4c0b4, P.iron).prism(f, x, y, 0.2, 0.85, 0.6, 0.32, 0.03, 0.75);
  g.m(0x2a2a2a, P.iron).disc(f, x - 0.1, y + 0.3, 0.365, 0.22, 10);
  g.m(0x555550, P.iron); for (const d of [-0.3, 0.3]) g.beam(at(f, x + d, y - 0.03, 0), at(f, x + d, y - 0.03, 0.36), 0.04, 0.04, 3);
  g.m(0xb0aa9c, P.iron).beam(at(f, x + 0.42, y + 0.15, 0.08), at(f, x + 0.7, y + 0.15, 0.08), 0.06, 0.06, 3);
  g.beam(at(f, x + 0.7, y + 0.15, 0.08), at(f, x + 0.7, 0.2, 0.08), 0.06, 0.06, 3);
}
