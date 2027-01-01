// Structures that cross the track. Frames from Line.across: +z faces oncoming drivers, +x is their right.
import { I, M, S, type Xf } from '../../../lookdev/stretch/dress/geo';
import { ALU, LAMP, ballast, cloth, conc, galv, girder, ladder, mesh, paint, rail, rod, scaffold, signal, stair, truss, type Yard } from './kit';

const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];
const STEEL = 0x7d838a;

/** Row of printed panels across a span, on the front and the back. */
function banner(Y: Yard, f: Xf, x0: number, x1: number, y: number, h: number, z: number, brand: string) {
  const g = Y.g, n = Math.max(1, Math.round((x1 - x0) / (h * (brand[0] === 'g' ? 10 : 4)))), w = (x1 - x0) / n;
  for (const k of [0, 1]) g.in(k ? f.at(0, 0, 0, Math.PI) : f, () => {
    const a0 = k ? -x1 : x0;
    g.flat(0x1e2024, 0.6).bx(a0 - 0.06, y - 0.06, z - 0.1, a0 + (x1 - x0) + 0.06, y + h + 0.06, z - 0.03, 32);
    for (let i = 0; i < n; i++) cloth(g, Y.img(brand), a0 + i * w + 0.03, y, a0 + (i + 1) * w - 0.03, y + h, z, { em: k ? 0.06 : 0.12, sag: 0 });
  });
}

/** Ballasted foot with a padded sleeve. */
function foot(Y: Yard, x: number, lo: number, w: number, d: number) {
  const g = Y.g;
  conc(g, 0x8f8c85).cbox(x, lo - 1, 0, w + 0.6, 1.6, d + 0.6, 0.05, 0.65);
  paint(g, 0x4a4f55).bx(x - w / 2 - 0.1, lo + 0.6, -d / 2 - 0.1, x + w / 2 + 0.1, lo + 0.66, d / 2 + 0.1, 8);
}

/** Two-tier truss portal after the one on Raffles Avenue: lamps on the lower truss, a banner between. */
export function portal(Y: Yard, f: Xf, xl: number, xr: number, H: number, brand: string, o: { lo?: number; tier?: boolean } = {}) {
  const g = Y.g; g.f = f;
  const lo = o.lo ?? 0, tier = o.tier ?? true, top = H + (tier ? 3.0 : 0.6), x0 = -xl, x1 = xr;
  for (const x of [x0, x1]) {
    foot(Y, x, lo, 1.0, 1.0);
    galv(g, ALU); truss(g, [x, lo + 0.6, 0], [x, top + 0.3, 0], 0.8, 0.8, { bay: 0.9 });
    // Padded sleeve at the foot.
    g.m(S.cloth, 0xa8322a).bx(x - 0.5, lo + 0.66, -0.5, x + 0.5, lo + 2.6, 0.5, 8, 0.75);
    g.m(S.cloth, 0xc8c6c0).bx(x - 0.51, lo + 1.4, -0.51, x + 0.51, lo + 1.8, 0.51, 12);
    const k = x < 0 ? 1 : -1;
    galv(g, ALU); g.bar([x, H - 2.2, 0], [x + k * 2.2, H - 0.3, 0], 0.1);
    paint(g, 0x55595e).bx(x - 0.48, H - 0.5, -0.48, x + 0.48, H + 0.5, 0.48);
    if (tier) g.bx(x - 0.46, top - 0.4, -0.46, x + 0.46, top + 0.4, 0.46);
    galv(g); ladder(g, x, lo + 2.6, H - 0.5, -0.55);
    g.flat(0x151515, 0.8).tube([[x - k * 0.45, lo + 2.6, 0.2], [x - k * 0.47, H - 0.4, 0.2], [x + k * 0.5, H - 0.42, 0.2]], 0.05, 4);
    Y.lamp(f.p(x + k * 2, lo + 4, 4), 30, 11);
  }
  galv(g, ALU); truss(g, [x0 + 0.4, H, 0], [x1 - 0.4, H, 0], 0.7, 0.7, { bay: 0.9 });
  g.flat(0x151515, 0.8).tube([[x0 + 0.5, H - 0.42, 0.2], [x1 - 0.5, H - 0.42, 0.2]], 0.05, 4);
  if (tier) {
    galv(g, ALU); truss(g, [x0 + 0.4, top, 0], [x1 - 0.4, top, 0], 0.5, 0.5, { bay: 0.8, faces: 2 });
    const n = Math.max(2, Math.round((x1 - x0) / 6));
    for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; rod(g, [x, H + 0.35, 0], [x, top - 0.25, 0], 0.04); }
    banner(Y, f, x0 + 1.2, x1 - 1.2, H + 0.6, 1.9, 0.12, brand);
  } else banner(Y, f, x0 + 1.0, x1 - 1.0, H - 0.9, 1.8, 0.45, brand);
  // Lamps slung under the lower truss.
  const n = Math.max(3, Math.round((x1 - x0) / 3.6)), y = tier ? H - 0.35 : H - 0.95;
  for (let i = 0; i < n; i++) {
    const x = x0 + 2.5 + ((x1 - x0 - 5) * i) / (n - 1);
    g.f = f; galv(g, 0x55595d).bx(x - 0.03, y - 0.4, -0.03, x + 0.03, y, 0.03, 12);
    Y.head(f.at(x, y - 0.65, 0, 0.25), 0.75, 0.7, 6);
    if (i % 2 === 0) Y.lamp(f.p(x, H + 1.2, 3.5), 22, 9);
  }
  g.f = f;
  // PA cabinets and a CCTV dome.
  for (const x of [x0 + 1.4, x1 - 1.4]) {
    g.flat(0x1c1d20, 0.6).bx(x - 0.3, y - 1.1, -0.25, x + 0.3, y - 0.2, 0.25);
    g.m(M.perforated, 0x3a3c40).panel(x - 0.26, y - 1.05, x + 0.26, y - 0.25, 0.26);
    rod(g, [x, y - 0.2, 0], [x, y, 0], 0.03);
  }
  g.flat(0xd0d0d0).ball(x0 + 4.3, y - 0.25, 0.3, 0.16, 8); g.gloss(0x0c0c0e).ball(x0 + 4.3, y - 0.36, 0.3, 0.11, 8);
  g.in(f.at(x1 - 0.2, 0, 0.5), () => signal(g, 0, lo + 4.2, 0.12));
  g.f = I;
}

/** Temporary footbridge: a deep truss span on scaffold stair towers, with a printed parapet. */
export function footbridge(Y: Yard, f: Xf, xl: number, xr: number, H: number, brand: string, o: { lo?: number; roof?: boolean } = {}) {
  const g = Y.g, R = Y.rng; g.f = f;
  const lo = o.lo ?? 0, d = 1.3, x0 = -xl, x1 = xr, C = H + 2.6;
  for (const s of [-1, 1]) {
    const x = s < 0 ? x0 - 1.8 : x1 + 1.8;
    // Switchback stair tower.
    for (const a of [-1.8, 1.8]) for (const b of [-d, d]) ballast(g, x + a, lo - 0.2, b, 0.9, 0.5, 0.9);
    galv(g, 0xa4a8ac); scaffold(g, x - 1.8, x + 1.8, -d, d, lo + 0.2, C, 1.8, 2.0, 0.045);
    const fl = Math.max(2, Math.round((H - lo) / 2.2));
    for (let i = 0; i < fl; i++) {
      const k = i % 2 ? 1 : -1, ya = lo + ((H - lo) * i) / fl, yb = lo + ((H - lo) * (i + 1)) / fl;
      stair(g, x - k * 1.3, ya, x + k * 1.3, yb, i % 2 ? -0.6 : 0.6, 1.0);
      g.flat(0x5a5e63).bx(x + k * 1.3 - 0.5, yb - 0.06, -d, x + k * 1.3 + 0.5, yb, d);
    }
    g.m(M.timber, 0x7d6a52).bx(x - 1.8, H - 0.08, -d, x + 1.8, H, d);
    g.in(f.at(x, 0, d + 0.08), () => {
      g.flat(0x23272d, 0.85).panel(-1.8, lo + 0.3, 1.8, lo + 2.4, 0);
      cloth(g, Y.img('exit'), -0.7, H + 1.3, 0.7, H + 2.4, 0.02, { em: 0.15, sag: 0 });
      cloth(g, Y.img('f' + (brand.charCodeAt(1) % 6)), -0.75, lo + 2.7, 0.75, Math.min(H - 0.4, lo + 7.4), 0.02, { em: 0.12, sag: 0.03 });
    });
    g.glow(LAMP, 5).bx(x - 0.5, C - 0.1, -0.05, x + 0.5, C - 0.04, 0.05);
    Y.lamp(f.p(x, C - 0.5, 0), 10, 6); Y.lamp(f.p(x - s * 1.5, lo + 4, 4.5), 35, 12);
    // Bearing posts.
    const px = s < 0 ? x0 : x1;
    paint(g, STEEL); for (const z of [-d, d]) g.bx(px - 0.15, lo, z - 0.15, px + 0.15, C, z + 0.15, 12);
  }
  // Deep Warren trusses either side carry the deck.
  const n = Math.max(4, Math.round((x1 - x0) / 2.4));
  paint(g, 0xa9aeb3);
  for (const z of [-d, d]) girder(g, [x0, H - 0.9, z], [x1, H - 0.9, z], [x0, C, z], [x1, C, z], n, 0.24, 0.1);
  galv(g, 0x8e9296);
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; g.bx(x - 0.06, H - 0.3, -d, x + 0.06, H - 0.08, d, 48); g.bx(x - 0.05, C - 0.05, -d, x + 0.05, C + 0.05, d, 48); }
  g.m(M.timber, 0x7d6a52).bx(x0, H - 0.08, -d, x1, H, d);
  galv(g); rail(g, [x0, H, d - 0.15], [x1, H, d - 0.15], 1.1, false); rail(g, [x0, H, -d + 0.15], [x1, H, -d + 0.15], 1.1, false);
  banner(Y, f, x0 + 0.2, x1 - 0.2, H - 1.25, 1.5, d + 0.2, brand);
  mesh(Y, f, [x0, H + 0.25, d], [x1, H + 0.25, d], [x1, C, d], [x0, C, d]);
  if (o.roof !== false) {
    for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n, b = a + (x1 - x0) / n;
      g.m(M.corrugated, 0x8a9096).grid(1, 4, (u, v) => [a + (b - a) * u, C + 0.12 + 0.5 * Math.sin(v * Math.PI), d + 0.3 - v * (2 * d + 0.6)], 2.4, 3, true);
      if (i % 2 === 0) { g.glow(LAMP, 5).bx((a + b) / 2 - 0.6, C + 0.3, -0.05, (a + b) / 2 + 0.6, C + 0.36, 0.05); Y.lamp(f.p((a + b) / 2, C - 0.2, 0.6), 12, 7); }
    }
  }
  for (let x = x0 + 3; x < x1 - 2; x += 5) {
    g.f = f; g.glow(LAMP, 4).under(x - 0.6, -0.08, x + 0.6, 0.08, H - 0.32);
    Y.lamp(f.p(x, H - 1.5, 4), 26, 10);
  }
  g.f = f;
  for (let x = x0 + 1; x < x1 - 1; x += R.r(0.7, 1.6)) Y.person(f, x, H, d - R.r(0.45, 0.7), R.r(-0.35, 0.35), R.pick(POSES));
  g.f = I;
}
