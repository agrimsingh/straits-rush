// Structures of Smith Street and Kreta Ayer Square, modelled from photographs.
import type { Cover } from '../sunshade';
import { M, S, Xf, type G, type V } from './geo';
import { aframe, lantern } from './props';
import { ledge, raised, surround } from './relief';
import type { Site } from './site';

const WHITE = 0xe4e4e2;
/** Smith Street centre line, from the lane at no. 8 toward Trengganu Street. Local -z runs down the street. */
export const AXIS = Xf.facing([-919.4, 4, 112.5], 94, 53.7);
export const COVER: [number, number] = [706, 790];
/** Extent of the glass roof in the frame of `AXIS`. */
export const ROOF = { h: 12.6, hw: 5.6, t0: 3, t1: 106 };

/** The glass of that roof as cover for the shared sun mask. The two parts overlap so no seam shows between them. */
export function roofCover(): Cover[] {
  const { h, hw, t0, t1 } = ROOF;
  const part = (x0: number, x1: number, a: number, b: number): Cover => {
    const [x, y, z] = AXIS.p((x0 + x1) / 2, h, -(a + b) / 2);
    return { x, y, z, ax: -AXIS.z[0], az: -AXIS.z[2], hw: (x1 - x0) / 2, hl: (b - a) / 2, block: 0.36 };
  };
  return [part(-hw, hw, t0, 72.5), part(-hw, 2.8, 71.5, t1)];
}

/** Square white column with recessed panels on every face. */
function column(g: G, x: number, z: number, y0: number, y1: number, w: number) {
  const h = w / 2;
  g.m(M.paint, WHITE).bx(x - h + 0.08, y0, z - h + 0.08, x + h - 0.08, y1, z + h - 0.08, 12);
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(x + a * (h - 0.11), y0, z + b * (h - 0.11), 0.22, y1 - y0, 0.22, 12);
  for (let y = y0 + 1.4; y < y1 - 0.5; y += 1.5) g.box(x, y, z, w, 0.22, w, 0);
}

/** White plinth with round openings sunk into each face. */
function plinth(g: G, x: number, z: number, w: number, n = 4) {
  const h = w / 2, d = 0.08, y0 = 0.5, y1 = 1.0, cell = w / n, r = Math.min(0.17, cell * 0.36), seg = g.q < 0.7 ? 8 : 12;
  g.m(M.paint, WHITE).bx(x - h, -0.2, z - h, x + h, y0, z + h, 12, 0.7);
  g.box(x, y1, z, w, 0.05, w, 4);
  g.box(x, 1.05, z, w + 0.12, 0.15, w + 0.12, 0);
  g.bx(x - h - 0.04, -0.2, z - h - 0.04, x + h + 0.04, 0.15, z + h + 0.04, 8, 0.6);
  for (let k = 0; k < 4; k++) g.in(g.f.at(x, 0, z, (k * Math.PI) / 2), () => {
    g.m(M.paint, 0x8c8c88).panel(-h, y0, h, y1, h - d, 0.5, 0.5);
    g.m(M.paint, WHITE);
    for (let i = 0; i < n; i++) {
      const cx = -h + cell * (i + 0.5), cy = (y0 + y1) / 2;
      const ring = (j: number, zz: number): V => { const a = (j / seg) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, zz]; };
      const edge = (j: number): V => { const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), m = Math.max(Math.abs(c), Math.abs(s)); return [cx + (c / m) * cell / 2, cy + (s / m) * (y1 - y0) / 2, h]; };
      for (let j = 0; j < seg; j++) {
        g.quad(ring(j, h), edge(j), edge(j + 1), ring(j + 1, h));
        g.quad(ring(j, h), ring(j + 1, h), ring(j + 1, h - d), ring(j, h - d), 0.7, 0.5);
      }
    }
  });
}

/** Kerb post carrying the roof frame, with the recessed panels of the real columns. */
function post(g: G, x: number, z: number, y0: number, y1: number) {
  const h = 0.2, c = 0.1;
  g.m(M.paint, 0xcfcfcc).bx(x - h + 0.06, y0, z - h + 0.06, x + h - 0.06, y1, z + h - 0.06, 12);
  g.m(M.paint, WHITE);
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(x + a * (h - c / 2), y0, z + b * (h - c / 2), c, y1 - y0, c, 12);
  for (let y = y0 + 1.2; y < y1 - 0.5; y += 1.4) g.box(x, y, z, h * 2 - 0.01, 0.14, h * 2 - 0.01, 0);
}

function led(site: Site, g: G, x: number, y: number, z: number, w: number, h: number) {
  g.in(g.f.at(x, y, z), () => {
    g.flat(0x1c1c1e, 0.5).bx(-w / 2, 0, -0.08, w / 2, h, 0.08);
    g.img(site.img('led', 0), 1.2, S.screen).panel(-w / 2 + 0.05, 0.05, w / 2 - 0.05, h - 0.05, 0.085);
    site.lamp(g.f.p(0, h / 2, 1.5), 0xffb090, 6, 7);
  });
}

/**
 * The 2014 glass roof over Smith Street. Its real columns stand on the centre line, which is the racing line here.
 * Stations over the track keep their umbrella head and upper shaft above the headroom and are carried by a slim
 * frame on kerb posts. The last station stands on the true axis where the track has turned away.
 */
export function glassRoof(site: Site) {
  const R = site.route, { h: H, hw: HW, t0, t1 } = ROOF, stations = [10, 38, 66, 99];
  const P = (x: number, y: number, t: number): V => [x, y, -t];
  const at = (t: number, layer: 'overhead' | 'glass' = 'overhead') => { const p = AXIS.p(0, 0, -t); site.at(R.loc(p[0], p[2]).s); const g = site.g(layer); g.f = AXIS; g.recv = 0.6; return g; };
  const step = site.hi ? 1.1 : 2.2;
  // Past no. 30 the opera house stands closer, so the north edge steps in.
  for (const [c, e, xe] of [[t0, 31, HW], [31, 59, HW], [59, 72, HW], [72, t1, 2.8]]) {
    const g = at((c + e) / 2);
    g.m(M.paint, WHITE);
    g.bx(-0.22, H - 0.5, -e, 0.22, H, -c); // spine
    for (const x of [-HW, -2.8, 2.8, HW]) if (x <= xe) g.bx(x - 0.07, H - 0.28, -e, x + 0.07, H, -c);
    for (let t = c; t < e - 0.01; t += step) g.bx(-HW, H - 0.1, -t - 0.03, xe, H, -t + 0.03, 3);
    if (site.hi) for (const x of [-4.2, -1.4, 1.4, 4.2]) if (x < xe) g.bx(x - 0.03, H - 0.1, -e, x + 0.03, H, -c, 48);
    const gl = at((c + e) / 2, 'glass'); gl.flat(0x6aa8d0); gl.ao = 0.36; gl.top(-HW, -e, xe, -c, H + 0.01);
  }
  stations.forEach((t, i) => {
    const g = at(t), last = i === stations.length - 1, top = H - 1.7, base = last ? 0 : 7.2, w = last ? 2.4 : 3.0;
    // Opaque centre panel, hung lower than the glass.
    g.m(M.panel, 0xc8c4bc).bx(-w, top - 0.15, -t - 3.6, w, top + 0.05, -t + 3.6);
    g.m(M.paint, WHITE);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.bar(P(sx * 0.5, 8.4, t + sz * 0.5), P(sx * w, top, t + sz * 3.6), 0.32, 0.4);
      g.bar(P(sx * w, top, t + sz * 3.6), P(sx * (last && sx > 0 ? 2.8 : 5.4), H - 0.2, t + sz * 6.8), 0.28, 0.36);
    }
    column(g, 0, -t, base, top, 1.3);
    for (const sx of [-1.6, 1.6]) g.glow(0xffe8d0, 8).under(sx - 0.3, -t - 0.3, sx + 0.3, -t + 0.3, top - 0.17);
    site.lamp(AXIS.p(0, 7.5, -t), 0xffe4c8, 30, 18);
    g.m(M.paint, WHITE);
    if (last) {
      plinth(g, 0, -t, 2.0);
      site.lamp(AXIS.p(0, 5, -t + 2.5), 0xffe4c8, 14, 10);
      led(site, g, 0, 1.3, -t + 0.75, 1.3, 2.8);
      g.in(AXIS.at(0, 0, -t, Math.PI), () => led(site, g, 0, 1.3, 0.75, 1.3, 2.8));
      return;
    }
    // The shaft stops above the headroom; a slim frame tight under the roof carries it to posts on the kerbs.
    g.bx(-0.65, base - 0.2, -t - 0.65, 0.65, base, -t + 0.65);
    const c = AXIS.p(0, 0, -t), l = R.loc(c[0], c[2]);
    const xl = R.edge(l.s, -1) + 0.9 + l.offset, xr = l.offset - R.edge(l.s, 1) - 0.9; // local +x is the driver's right
    g.bx(xr, H - 0.75, -t - 0.18, xl, H - 0.3, -t + 0.18);
    for (const x of [xl, xr]) {
      g.recv = 0.6;
      plinth(g, x, -t, 0.6, 1);
      post(g, x, -t, 1.2, H - 0.3);
      g.glow(0xffe0c0, 5).box(x, 1.2, -t + 0.25, 0.16, 0.06, 0.08);
      site.lamp(AXIS.p(x, 2.0, -t + 1.0), 0xffe0c0, 5, 6);
      g.bar(P(x, H - 3.2, t), P(x - Math.sign(x) * 2.6, H - 0.6, t), 0.2, 0.26);
      g.bar(P(x, H - 2.6, t), P(Math.sign(x) * HW, H - 0.2, t + 3), 0.16, 0.2);
      g.bar(P(x, H - 2.6, t), P(Math.sign(x) * HW, H - 0.2, t - 3), 0.16, 0.2);
    }
  });
  // Big slow fans under the glass.
  if (site.hi) for (const t of [26, 54, 84]) {
    const g = at(t); g.flat(0x2a2a2a, 0.5);
    g.rod(P(0, H - 0.5, t), P(0, H - 2.4, t), 0.05, 5);
    for (let k = 0; k < 6; k++) { const a = k * 1.047; g.bar(P(0, H - 2.4, t), P(Math.cos(a) * 3, H - 2.4, t + Math.sin(a) * 3), 0.25, 0.03); }
  }
}

/** White pedestal with the bronze hawker at the Smith and Trengganu corner. */
export function statue(site: Site, p: V) {
  site.at(site.route.loc(p[0], p[2]).s); const g = site.g('props'); g.f = Xf.facing(p, -0.87, -0.49);
  g.m(M.plaster, 0xe8e6e0).cbox(0, -0.2, 0, 1.1, 3.0, 1.1, 0.05, 0.7); g.box(0, 2.8, 0, 1.3, 0.2, 1.3, 0); g.box(0, 3.0, 0, 1.0, 0.5, 1.0);
  g.m(M.bronze, 0x3a342c).cyl(0, 3.5, 0, 0.16, 0.8, 8, 0.13); g.cyl(0, 4.3, 0, 0.15, 0.55, 8, 0.19); g.ball(0, 5.0, 0, 0.12, 8);
  g.rod([-0.7, 4.8, 0], [0.7, 4.8, 0], 0.025, 4);
  for (const x of [-0.62, 0.62]) { g.rod([x, 4.8, 0], [x, 4.2, 0], 0.01, 3); g.lathe(x, 3.95, 0, [[0.12, 0], [0.2, 0.25], [0, 0.25]], 8); }
}

const CHECK = [0x3464b8, 0xec9478, 0x4cc4a8, 0xeadc90];
/** Cladding panel: each colour has its own finish. */
const clad = (g: G, x0: number, y0: number, x1: number, y1: number, k: number, seed: number) => raised(g, x0, y0, x1, y1, 0.1, 0.16, k % 2 ? M.paint : M.panel, CHECK[k % 4], seed, k % 2 ? 0.62 : 0.4);

/** Chinatown Complex entrance on Kreta Ayer Square. Frame on the wall, +z out, +x to the viewer's right. */
export function complexFront(site: Site, wall: Xf, L: number) {
  site.at(872); const g = site.g('facade');
  const sh = 3, f = wall.at(-sh, 0, 0); g.f = f;
  const x0 = -L / 2 + sh, x1 = L / 2 + sh, TOP = 16.5, CAN = 9.2, D = 2.0;
  // Backing skin over the plain podium.
  g.m(M.paint, 0xd8c070).bx(x0, 0, -0.3, x1, TOP, 0.1, 32 | 8);
  g.m(M.concrete, 0xb0aca4).bx(x0, 12, -8, x1, TOP, -0.3, 16 | 8);
  g.m(M.paint, 0x8a4a40).bx(x0, TOP, -0.3, x1, TOP + 0.3, 0.25, 32);
  // Large chequered panels.
  const nx = Math.round(L / 3.8), pw = L / nx, ph = (TOP - CAN) / 4;
  for (let i = 0; i < nx; i++) for (let j = 0; j < 4; j++) clad(g, x0 + i * pw, CAN + j * ph, x0 + (i + 1) * pw, CAN + (j + 1) * ph, i + j * 2 + (j >> 1), i * 7 + j);
  ledge(g, x0, x1, CAN - 0.3, 0.1, 0.45, 0.3, M.concrete, 0xc8c4bc);
  // Plant on the roof.
  g.m(M.aluminium, 0x9a9c9c); for (const [x, w] of [[-14, 3], [-8, 2], [12, 4], [18, 2.4]]) g.box(x, TOP, -4, w, 1.3, 2);
  // Recessed hall.
  g.enc = 0.5;
  g.m(M.concrete, 0x5a5650).panel(-13, 0, 9, CAN, 0.16);
  g.m(S.room, 0xfff0e0, 1.8, 14.7).panel(-3.2, 1.0, 3.2, 3.6, 0.2);
  g.m(S.room, 0xffe8d0, 1.4, 44.6).panel(-12, 1.0, -5, 3.4, 0.2);
  g.m(S.roller, 0x8a8c8c).panel(-8.5, 1.0, -6.5, 3.2, 0.22);
  g.m(M.paint, 0xd8d4cc).bx(-13, 3.8, 0.1, -4.5, 5.0, 0.6, 32);
  g.m(M.paint, 0xa83a30).bx(-13, 5.0, 0.5, 9, 5.12, 0.6, 0); g.bx(-13, 5.9, 0.5, 9, 6.0, 0.6, 0);
  for (let x = -13; x < 9; x += site.hi ? 0.3 : 0.9) g.bx(x, 5.1, 0.52, x + 0.05, 5.9, 0.58, 12);
  g.m(M.paint, 0x8a3a30).bx(-11.5, 3.0, 0.1, -5, 3.8, 0.4, 32);
  g.flat(0x1e2430, 0.8).disc(-10, 1.9, 0.24, 0.9, 16); g.panel(-10.9, 1.0, -9.1, 1.9, 0.24);
  g.m(S.room, 0xffe8d0, 0.9, 45.7).panel(-12.5, 5.1, 8.5, 7.6, 0.2);
  g.m(M.paint, 0xd8c070).bx(-13, 7.4, 0.1, 9, CAN + 0.8, 0.5, 32);
  g.enc = 0;
  // Steps and terrace.
  g.m(M.granite, 0x9a9894).bx(-13, -0.2, 0, 9, 1.0, D, 32 | 8);
  for (let k = 0; k < 6; k++) g.bx(-11, -0.2, D, 4, 0.85 - k * 0.15, D + 0.35 * (k + 1), 32 | 8);
  g.metal(0xa0a0a0); for (const x of [-7, -2, 2.5]) { g.rod([x, 1.9, D], [x, 1.0, D + 2.1], 0.025, 4); g.rod([x, 0, D + 2.1], [x, 1.0, D + 2.1], 0.025, 4); }
  // Red columns and the gold-on-black sign.
  g.m(M.paint, 0xb83a30); for (const x of [-12.6, -4.4, 4.4]) g.cbox(x, 1.0, D - 0.3, 0.7, CAN - 0.6, 0.7, 0.04);
  g.flat(0x141414).bx(-3.6, 3.8, D - 0.6, 3.6, 5.4, D - 0.4);
  g.img(site.img('place', 0), 1.2, S.screen).panel(-3.5, 3.9, 3.5, 5.3, D - 0.39);
  // Wavy canopy with upturned tips.
  const wave = (u: number) => { const x = -14 + u * 24; return CAN + 0.7 * Math.cos((x / 8.8) * Math.PI * 2) + 1.6 * Math.pow(Math.max(0, Math.abs(u - 0.5) * 2 - 0.8) * 5, 2); };
  const n = site.hi ? 36 : 16, W = (u: number, z: number, dy = 0): V => [-14 + u * 24, wave(u) + dy, z];
  g.m(M.paint, 0x8a5a58).grid(n, 1, (u, v) => W(u, D + 1.0 - v * (D + 1.0)), 24, 3);
  g.m(M.paint, 0xd8c070).grid(n, 1, (u, v) => W(u, v * (D + 1.0), -0.5), 24, 3);
  g.m(M.paint, 0x8a5a58).grid(n, 1, (u, v) => W(u, D + 1.0, -0.6 + v * 0.65), 24, 0.6);
  g.m(M.paint, 0xe8e4dc);
  for (let i = 0; i < n; i++) g.bar(W(i / n, D + 1.03, i % 2 ? -0.1 : -0.5), W((i + 1) / n, D + 1.03, i % 2 ? -0.5 : -0.1), 0.06);
  g.m(M.paint, 0xd88a90).rod([-4.0, 1.0, D + 0.6], [-4.3, CAN + 2.2, D + 1.1], 0.14, 8);
  // Blue lattice frame with the round opening and the stacked characters.
  const bx = 4.9, bw = 6.4, bz = D + 1.2;
  g.m(M.paint, 0x2a55b0);
  g.bx(bx, CAN - 0.4, bz - 0.3, bx + bw + 1.6, CAN + 1.2, bz, 0);
  g.bx(bx + bw, 0, bz - 0.3, bx + bw + 1.6, CAN, bz, 8);
  for (let i = 0; i <= 3; i++) g.box(bx + (i * bw) / 3, 3.6, bz - 0.15, 0.28, CAN - 3.6, 0.3, 12);
  for (const y of [3.6, 5.3, 6.9]) g.bx(bx, y, bz - 0.3, bx + bw, y + 0.28, bz);
  g.m(M.paint, 0xc8c8c4).panel(bx, 3.8, bx + bw, 5.3, bz - 0.25);
  g.m(M.tile, 0xd8c070).bx(bx, 0, bz - 0.3, bx + bw, 3.6, bz - 0.05, 8);
  g.flat(0x3a3a40, 0.3).disc(bx + bw / 2, 1.7, bz - 0.03, 1.6, 24);
  g.m(M.paint, 0x2a55b0).tube(Array.from({ length: 25 }, (_, i) => [bx + bw / 2 + Math.cos((i / 24) * 6.2832) * 1.65, 1.7 + Math.sin((i / 24) * 6.2832) * 1.65, bz] as V), 0.14, 6);
  for (let i = 0; i < 5; i++) g.img(site.img('coin', i), 1.4, S.cut).panel(bx + bw + 0.1, CAN - 0.2 - i * 1.45, bx + bw + 1.5, CAN + 1.2 - i * 1.45, bz + 0.03);
  // Lower wings.
  g.m(M.concrete, 0xc8c4bc).panel(x0, 0, -13, CAN, 0.16); g.panel(9, 0, x1, CAN, 0.16);
  g.m(M.paint, 0xb83a30); for (let x = 15; x < x1 - 1; x += 5) g.box(x, 0, 0.4, 0.6, CAN, 0.6);
  for (let x = 15.5; x < x1 - 5; x += 5) { g.m(S.room, 0xfff0e0, 1.4, 18.7).panel(x, 0.3, x + 4, 3.2, 0.2); surround(g, x, 0.3, x + 4, 3.2, 0.16, 0.35, M.concrete, 0xc8c4bc, { w: 0.2, sill: true, bars: 2 }); }
  for (const x of [-9, 0, 7]) { g.glow(0xfff4e8, 8).bx(x - 1, CAN - 0.9, 1.0, x + 1, CAN - 0.85, 1.2, 4); site.lamp(f.p(x, 4, D + 2), 0xffe8d0, 45, 18); }
  for (const x of [-10, 4, 16]) site.lamp(f.p(x, 12, 6), 0xffe8d0, 60, 20);
  site.seed(900); const r = site.rng;
  for (let i = 0; i < 14; i++) site.person(f, r.r(-10, 4), D + r.r(2.6, 4.5), r.r(-3, 3), r.pick(['talk', 'phone', 'look', 'photo', 'wait']));
  for (let i = 0; i < 3; i++) site.person(f.at(0, 1.0, 0), r.r(-3, 3), 1.2, r.r(-1, 1), 'wait');
}

/** Chequered skin, wavy awning and raised shopfronts on the corner of the same podium. */
export function complexWing(site: Site, wall: Xf, L: number) {
  site.at(815); const g = site.g('facade'), f = wall.at(0, 0, 0.8); g.f = f;
  const h = L / 2, Y = 0.9, C = 5.0;
  g.m(M.concrete, 0xb8b4ac).bx(-h - 0.6, -0.3, -1.0, h + 0.6, 12.3, 0.1, 32 | 8);
  // Large panels in staggered rows.
  const rows = [2.0, 1.6, 2.0, 1.6]; let y = C;
  rows.forEach((rh, j) => {
    let x = -h, i = 0;
    while (x < h - 0.01) {
      const w = Math.min(h - x, [3.6, 2.6, 4.2, 3.0][(i + j * 3) % 4]);
      clad(g, x, y, x + w, y + rh, i + j * 3 + (j >> 1), i * 11 + j * 3);
      x += w; i++;
    }
    y += rh;
  });
  ledge(g, -h - 0.6, h + 0.6, y, 0.1, 0.4, 0.3, M.concrete, 0xb0aca4);
  // Raised walkway and steps.
  g.m(M.granite, 0x8e8c88).bx(-h, -0.2, 0, h, Y, 1.0, 32 | 8);
  for (let k = 0; k < 5; k++) g.bx(14, -0.2, 1.0, 17, Y - 0.15 * (k + 1), 1.0 + 0.3 * (k + 1), 32 | 8);
  g.m(M.paint, 0x2e5a40);
  for (const [a, b] of [[-h, 14]]) {
    g.bx(a, Y + 0.95, 0.92, b, Y + 1.0, 0.97); g.bx(a, Y + 0.15, 0.92, b, Y + 0.2, 0.97);
    for (let x = a; x <= b; x += site.hi ? 0.25 : 0.8) g.bx(x - 0.015, Y, 0.93, x + 0.015, Y + 0.95, 0.96, 12);
  }
  const n = 10, pw = L / n;
  for (let i = 0; i < n; i++) {
    const x = -h + i * pw;
    g.m(M.paint, 0xc0604a).cyl(x + 0.3, Y, 0.75, 0.25, C - Y, 10, 0.25, false);
    g.enc = 0.5;
    g.enc = 0; surround(g, x + 0.6, Y, x + pw - 0.15, Y + 2.8, 0.12, 0.22, M.concrete, 0xa8a49c, { w: 0.15, bars: i % 4 === 2 ? 0 : 1 }); g.enc = 0.5;
    if (i % 4 === 2) g.m(S.roller, 0x8a8c8c).panel(x + 0.5, Y, x + pw - 0.1, Y + 2.8, 0.14);
    else { g.m(S.room, 0xffe8d0, 1.3, 16 + (i % 4) + 0.7).panel(x + 0.5, Y, x + pw - 0.1, Y + 2.8, 0.14); g.in(f.at(0, Y, 0), () => {
        // Goods spill onto the walkway: luggage, hanging lanterns and a freestanding board.
        if (i % 3 === 0) for (let k = 0; k < 4; k++) { const c = [0x2a3a5a, 0x8a2a2a, 0x6a6e72, 0x3a6a6a][(i + k) % 4], hh = 0.55 + ((k + i) % 3) * 0.12; g.gloss(c).cbox(x + 1.0 + k * 0.55, 0, 0.5, 0.46, hh, 0.28, 0.04, 0.7); }
        else if (i % 3 === 1) aframe(site, g, x + 2.6, 0.6, 0.3, 3 + (i % 3));
        for (let k = 0; k < (site.hi ? 5 : 3); k++) lantern(g, x + 0.9 + k * (site.hi ? 0.5 : 0.9), 2.45 - (k % 2) * 0.3, 0.45, 0.17, k % 3 === 1 ? 0xe0a030 : 0xd8280e, 0, 1.4, false);
      }); }
    g.m(M.paint, i % 3 === 1 ? 0x6aa890 : 0x8a8680).panel(x, Y + 2.8, x + pw, C, 0.13);
    g.enc = 0;
    g.glow(0xfff4e8, 6).bx(x + 1, C - 0.75, 0.7, x + 2.4, C - 0.7, 0.8, 4);
    if (i % 2 === 0) site.lamp(f.p(x + pw, 3.6, 2.8), 0xffe8d0, 30, 13);
  }
  // Wavy sheet awning.
  const seg = site.hi ? 60 : 20, W = (u: number, z: number, dy = 0): V => [-h + u * L, C - 0.35 + 0.22 * Math.cos((u * L / pw) * Math.PI * 2) - z * 0.12 + dy, z];
  g.m(M.paint, 0xc8c8c4).grid(seg, 1, (u, v) => W(u, v * 1.5), L, 1.5, true);
  g.grid(seg, 1, (u, v) => W(u, 1.5, -0.12 + v * 0.14), L, 0.14);
  for (const x of [-10, 8]) site.lamp(f.p(x, 8, 6), 0xffe8d0, 40, 18);
}

/** Plain chequered return on a side wall of the podium. */
export function complexReturn(site: Site, f: Xf, L: number, top: number, near: number) {
  site.at(845); const g = site.g('facade'); g.f = f.at(0, 0, 0.85);
  const h = L / 2, nx = Math.round(L / 3.2), pw = L / nx, ny = Math.round((top - 4.5) / 1.9), ph = (top - 4.5) / ny;
  g.m(M.concrete, 0xb8b4ac).bx(-h - 0.6, -0.3, -1.0, h + 0.6, top + 0.1, 0.1, 32 | 8);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) clad(g, -h + i * pw, 4.5 + j * ph, -h + (i + 1) * pw, 4.5 + (j + 1) * ph, i + j * 2 + (j >> 1), i * 5 + j + near);
  ledge(g, -h, h, 4.1, 0.1, 0.6, 0.35, M.concrete, 0xb0aca4);
  for (let i = 0; i < nx; i++) surround(g, -h + i * pw + 0.4, 0.2, -h + (i + 1) * pw - 0.4, 3.2, 0.12, 0.35, M.concrete, 0xa8a49c, { w: 0.3, bars: i % 3 === 1 ? 0 : 1 });
  g.enc = 0.5;
  for (let i = 0; i < nx; i++) g.m(i % 3 === 1 ? S.roller : S.room, i % 3 === 1 ? 0x8a8c8c : 0xffe8d0, i % 3 === 1 ? 0 : 1.2, 16 + (i % 4) + 0.7).panel(-h + i * pw + 0.4, 0.2, -h + (i + 1) * pw - 0.4, 3.2, 0.14);
  g.enc = 0;
  site.lamp(f.p(near * (h - 6), 4, 4), 0xffe8d0, 30, 16); site.lamp(f.p(near * (h - 8), 10, 6), 0xffe8d0, 50, 20);
}

/** Kreta Ayer Square stage: red pergola, yellow columns, glass roof with lifted corners. */
export function stage(site: Site, f: Xf) {
  site.at(895); const g = site.g('facade'); g.f = f;
  const W = 5, D = 3.2, Y = 0.9, H = 5.6;
  g.m(M.granite, 0x5a5c5e).bx(-W, -0.2, -D, W, Y, D, 8); g.bx(-W, -0.2, D, W, 0.45, D + 0.4, 8 | 32);
  g.m(M.tile, 0xa85a48).top(-W + 0.05, -D + 0.05, W - 0.05, D - 0.05, Y + 0.01);
  g.m(M.plaster, 0xd8d0c8).bx(-2.8, Y, -D + 0.4, 2.8, 4.2, -D + 0.8, 8);
  g.flat(0x141414).bx(-2.4, 3.0, -D + 0.8, 2.4, 4.0, -D + 0.9, 32);
  g.img(site.img('place', 1), 1.2, S.screen).panel(-2.3, 3.05, 2.3, 3.95, -D + 0.91);
  for (const x of [-4.4, -3.4, 3.4, 4.4]) for (const z of [-2.6, 2.6]) {
    g.m(M.paint, 0xd8b030).cyl(x, Y + 0.2, z, 0.13, H - Y - 0.2, 8, 0.13, false);
    g.m(M.granite, 0x7a7670).cyl(x, Y, z, 0.22, 0.25, 8);
  }
  for (const sd of [-1, 1]) g.img(site.img('pillar', sd > 0 ? 1 : 0), 0.8).panel(sd * 3.9 - 0.24, 1.5, sd * 3.9 + 0.24, 5.3, 2.62);
  g.m(M.paint, 0x9a2a28); for (const z of [-2.6, 2.6]) g.bx(-4.6, H - 0.5, z - 0.15, 4.6, H - 0.1, z + 0.15); for (const x of [-3.4, 3.4]) g.bx(x - 0.15, H - 0.5, -2.8, x + 0.15, H - 0.1, 2.8);
  const lift = (x: number, z: number) => H + 0.5 + 0.9 * Math.pow(Math.max(0, Math.abs(x) / 6 - 0.6) * 2.5, 2) * (0.5 + Math.abs(z) / 8);
  g.m(M.paint, 0x9a2a28);
  for (const z of [-3.6, -2.6, 0, 2.6, 3.6]) g.tube(Array.from({ length: 9 }, (_, i) => { const x = -6 + i * 1.5; return [x, lift(x, z) - 0.1, z] as V; }), 0.09, 4);
  for (let x = -5.4; x <= 5.5; x += 1.35) g.bar([x, lift(x, 0) - 0.15, -4], [x, lift(x, 0) - 0.15, 4], 0.12, 0.28);
  g.m(M.paint, 0xd8c8a0); for (const x of [-3.9, 3.9]) g.bx(x - 0.7, H - 0.1, -3, x + 0.7, H, 3);
  const gl = site.g('glass'); gl.f = f; gl.flat(0x70a8a0); gl.ao = 0.3;
  gl.grid(12, 2, (u, v) => { const x = -6 + u * 12, z = 4 - v * 8; return [x, lift(x, z), z]; });
  site.lamp(f.p(0, 4.5, 1), 0xffe8d0, 30, 14);
}

/** Chinatown Visitor Centre, a single-storey pavilion. Frame on its front, body behind. */
export function visitorCentre(site: Site, f: Xf, L: number, D: number) {
  site.at(872); const g = site.g('facade'); g.f = f; const h = L / 2;
  g.m(M.brick, 0x8a5a48).bx(-h, -0.2, -D, h, 3.4, 0, 8 | 4, 0.7);
  g.m(M.paint, 0xa88a6a).bx(-h - 0.6, 3.4, -D - 0.6, h + 0.6, 4.5, 1.2);
  g.m(M.roof, 0x6a6660).top(-h, -D, h, 0.6, 4.52);
  g.img(site.img('place', 2), 1.0, S.screen).panel(-2.6, 3.45, 2.6, 4.45, 1.21);
  g.in(f.at(-h - 0.6, 0, -D / 2, -Math.PI / 2), () => g.img(site.img('place', 2), 1.0, S.screen).panel(-2.6, 3.45, 2.6, 4.45, 0.01));
  g.m(S.room, 0xfff0e0, 2.0, 12.7).panel(-h + 1, 0.1, h - 1, 3.0, 0.02);
  g.in(f.at(-h, 0, -D / 2, -Math.PI / 2), () => g.panel(-D / 2 + 1, 0.1, D / 2 - 1, 3.0, 0.02));
  surround(g, -h + 1, 0.1, h - 1, 3.0, 0, 0.3, M.brick, 0x8a5a48, { w: 0.3, bars: 6 });
  g.in(f.at(-h, 0, -D / 2, -Math.PI / 2), () => surround(g, -D / 2 + 1, 0.1, D / 2 - 1, 3.0, 0, 0.3, M.brick, 0x8a5a48, { w: 0.3, bars: 3 }));
  g.m(M.brick, 0x8a5a48); for (let x = -h + 0.4; x <= h; x += (L - 0.8) / 4) g.box(x, 0, 0.9, 0.5, 3.4, 0.5);
  g.m(M.paint, 0xa82a20).tube(Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * 1.6, 1.6 + Math.sin((i / 12) * Math.PI) * 1.4, 0.95] as V), 0.12, 6);
  site.lamp(f.p(0, 3, 2.5), 0xfff0e0, 20, 12); site.lamp(f.p(-h - 2, 3, -D / 2), 0xfff0e0, 14, 10);
}

/** Ground floor of 5 Banda Street: concrete piers, lit shopfronts and the coffee house at the corner. Frame on the front line, running toward -x. */
export function bandaFront(site: Site, f: Xf, L: number) {
  site.at(940); const g = site.g('facade'); g.f = f;
  const n = Math.round(L / 6.4), w = L / n;
  g.m(M.concrete, 0xb8b4ac).bx(-L, -0.2, -3.2, 0, 4.2, 1.0, 32 | 8);
  g.m(M.concrete, 0x9a9894).bx(-L, -0.2, 1.0, 0, 0.15, 2.4, 32 | 8);
  for (let i = 0; i < n; i++) {
    const x1 = -i * w, x0 = x1 - w, kind = i < 4 ? 0 : [1, 2, 1, 3, 2, 1][i % 6];
    g.m(M.concrete, 0xc4c0b8).box(x1 - 0.3, 0, 2.0, 0.6, 4.2, 0.6);
    g.enc = 0.5;
    if (kind === 2) g.m(S.roller, 0x8a8c8c).panel(x0 + 0.4, 0.15, x1 - 0.7, 3.0, 1.03);
    else if (kind === 3) g.m(M.paint, 0xa8483a).panel(x0 + 0.4, 0.15, x1 - 0.7, 3.0, 1.03);
    else g.m(S.room, 0xf4f8ff, kind === 0 ? 3.0 : 2.0, (kind === 0 ? 44 : 16) + (i % 4) + 0.7).panel(x0 + 0.4, 0.15, x1 - 0.7, 3.0, 1.03);
    g.enc = 0;
    surround(g, x0 + 0.4, 0.15, x1 - 0.7, 2.95, 1.0, 0.4, M.concrete, 0xaeaaa2, { w: 0.12, bars: kind < 2 ? 3 : 0 });
    g.m(M.paint, [0xe8e8e4, 0xd8c8a0, 0x8a4a40, 0x6a7a8a][i % 4]).bx(x0 + 0.3, 3.1, 1.0, x1 - 0.6, 3.9, i ? 1.3 : 1.1, 32);
    if (kind < 2) { g.glow(0xf4f8ff, 6).bx(x0 + 2, 3.95, 1.5, x1 - 2, 4.0, 1.6, 4); site.lamp(f.p((x0 + x1) / 2, 3, 4), 0xf0f4ff, kind === 0 ? 22 : 12, 12); }
  }
  g.m(M.concrete, 0xb8b4ac).bx(-L, 4.0, 1.0, 0, 4.4, 2.5, 32);
  g.img(site.img('place', 3), 1.2, S.screen).panel(-w + 0.6, 3.05, -0.8, 4.0, 1.12);
}
