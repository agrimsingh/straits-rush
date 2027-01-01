// Turns the road face of the Flyer car park into a viewing gallery.
import { I, M, S, Xf, type V } from '../../../lookdev/stretch/dress/geo';
import { ALU, LAMP, ballast, board, cloth, galv, paint, rail, rod, scaffold, stair, truss, type Yard } from './kit';
import { glazing } from './venue';

const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];

/** The car park's long face as the Flyer stretch builds it: frame on the face, +z toward the road. */
export interface Face { f: Xf; L: number; H: number; bays: number; core: number; up: number }

/** Finds the long face nearest `near` and repeats the bay layout of the stretch's car park. */
export function faceOf(parts: { footprint: [number, number][]; minY: number; maxY: number }[], near: V, back: V): Face | null {
  let best: Face | null = null, bd = 1e9;
  for (const part of parts) {
    const ring = part.footprint;
    let area = 0, longest = 0;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; longest = Math.max(longest, Math.hypot(b[0] - a[0], b[1] - a[1])); });
    if (longest < 100) continue;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 100) return;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, d = Math.hypot(mx - near[0], mz - near[2]);
      if (d >= bd) return;
      const k = area > 0 ? 1 : -1, f = Xf.facing([mx, part.minY, mz], (k * dz) / L, (-k * dx) / L), bays = Math.round(L / 8);
      bd = d;
      best = { f, L, H: part.maxY - part.minY, bays, core: Math.floor(bays * 0.62), up: (back[0] - mx) * f.x[0] + (back[2] - mz) * f.x[2] > 0 ? 1 : -1 };
    });
  }
  return best;
}

/** Bays whose middles lie within `reach` metres of the upstream end, skipping the stair core. */
function pick(F: Face, from: number, to: number) {
  const B = F.L / F.bays, out: { i: number; x0: number; x1: number }[] = [];
  for (let i = 0; i < F.bays; i++) {
    const x0 = -F.L / 2 + i * B, m = x0 + B / 2, along = F.L / 2 - F.up * m;
    if (i !== F.core && along > from && along < to) out.push({ i, x0, x1: x0 + B });
  }
  return out;
}

function fans(Y: Yard, F: Face, x0: number, x1: number, y: number, z: number, gap = 0.75) {
  const R = Y.rng;
  for (let x = x0; x < x1; x += gap * R.r(0.8, 1.35)) if (R.p(0.88)) Y.person(F.f, x, y, z + R.r(-0.12, 0.12), R.r(-0.3, 0.3) + F.up * 0.55, R.pick(POSES));
}

/** Printed banner hung square to the face, readable from up the track. */
function blade(Y: Yard, F: Face, x: number, y0: number, y1: number, z: number, brand: string) {
  const g = Y.g, w = (y1 - y0) * 0.32, key = 'f' + (brand.charCodeAt(1) % 6);
  g.f = F.f; galv(g);
  rod(g, [x, y1 + 0.05, z - 0.2], [x, y1 + 0.05, z + w + 0.1], 0.03); rod(g, [x, y0 - 0.05, z - 0.2], [x, y0 - 0.05, z + w + 0.1], 0.03);
  g.in(F.f.at(x, 0, z + w / 2, (F.up * Math.PI) / 2), () => {
    g.flat(0x23272d, 0.85).bx(-w / 2, y0, -0.03, w / 2, y1, -0.005);
    cloth(g, Y.img(key), -w / 2, y0, w / 2, y1, 0.01, { em: 0.14, sag: 0 });
  });
}

/** Two storeys of scaffold balcony on truss posts against the face, with fans on the decks and the roof. */
export function scaffoldGallery(Y: Yard, F: Face, from: number, to: number, brands: string[]) {
  const g = Y.g, f = F.f, Fl = F.H / 3, D = 2.3, bays = pick(F, from, to);
  const has = new Set(bays.map((b) => b.i));
  bays.forEach(({ i, x0, x1 }, n) => {
    const brand = brands[Math.floor(n / 3) % brands.length], m = (x0 + x1) / 2, first = !has.has(i - 1), last = !has.has(i + 1);
    g.f = f;
    for (const x of last ? [x0, x1] : [x0]) {
      ballast(g, x, 0, D - 0.3, 0.9, 0.5, 0.9);
      galv(g, ALU); truss(g, [x, 0.5, D - 0.3], [x, F.H + 0.4, D - 0.3], 0.45, 0.45, { bay: 1.0, faces: 2 });
      for (const y of [Fl, 2 * Fl, F.H]) g.bar([x, y - 0.2, 0], [x, y - 0.2, D], 0.12, 0.2);
    }
    // Ground bleacher.
    for (let r = 0; r < 2; r++) {
      const y = 0.9 + r * 0.5, z = D - 0.5 - r * 0.9;
      g.flat(0x5a5e63, 0.6).bx(x0 + 0.4, y - 0.08, z - 0.9, x1 - 0.4, y, z);
      g.flat(0x3a3e44, 0.7).panel(x0 + 0.4, r ? y - 0.5 : 0, x1 - 0.4, y - 0.08, z - 0.02, 0.6, 0.9);
      fans(Y, F, x0 + 0.8, x1 - 0.6, y, z - 0.4, 0.85);
    }
    for (const k of [1, 2]) {
      const y = k * Fl;
      g.m(M.timber, 0x7d6a52).bx(x0, y - 0.08, 0.1, x1, y, D);
      galv(g, ALU); truss(g, [x0, y - 0.5, D - 0.15], [x1, y - 0.5, D - 0.15], 0.3, 0.8, { bay: 1.2, faces: 2 });
      galv(g); rail(g, [x0, y, D - 0.02], [x1, y, D - 0.02], 1.1, false);
      if (first) rail(g, [x0, y, 0.1], [x0, y, D]);
      if (last) rail(g, [x1, y, 0.1], [x1, y, D]);
      // One board a bay, with the truss left showing either side.
      board(g, Y.img(brand), m - 2.1, y - 1.0, m + 2.1, y - 0.02, D + 0.1, 0.14);
      fans(Y, F, x0 + 0.6, x1 - 0.5, y, D - 0.5);
      fans(Y, F, x0 + 0.9, x1 - 0.6, y, 0.9, 1.8);
      g.f = f; g.glow(LAMP, 4).under(m - 1.5, D / 2 - 0.06, m + 1.5, D / 2 + 0.06, y - 0.1);
      Y.lamp(f.p(m, y + 2.2, D + 2.5), 18, 10);
    }
    // Canopy over the upper deck.
    galv(g, ALU); truss(g, [x0, F.H + 0.2, D - 0.3], [x1, F.H + 0.2, D - 0.3], 0.35, 0.4, { bay: 1.2, faces: 2 });
    g.m(S.cloth, 0x6f747a).quad2([x0, F.H + 0.45, D + 0.1], [x1, F.H + 0.45, D + 0.1], [x1, F.H + 1.1, -0.2], [x0, F.H + 1.1, -0.2]);
    g.glow(LAMP, 4).under(m - 1.5, D / 2 - 0.06, m + 1.5, D / 2 + 0.06, F.H + 0.6);
    if (n % 2 === 0) Y.head(f.at(m, F.H - 0.35, D, F.up * 0.6), 0.7, 0.8, 6);
    Y.lamp(f.p(m, 2.4, D + 2.5), 16, 9);
    // End scaffold and a blade banner where a run starts.
    for (const [end, x, s] of [[first, x0, -1], [last, x1, 1]] as const) {
      if (!end) continue;
      g.f = f; galv(g);
      for (const y of [0.2, Fl, 2 * Fl]) { rod(g, [x, y, 0.2], [x, y + Fl - 0.2, D - 0.3], 0.04); rod(g, [x, y, D - 0.3], [x, y + Fl - 0.2, 0.2], 0.04); }
      if (s === F.up) {
        g.in(f.at(x + s * 0.08, 0, D / 2, (s * Math.PI) / 2), () => {
          for (const k of [1, 2]) board(g, Y.img(brand), -D / 2 + 0.1, k * Fl - 0.8, D / 2 - 0.1, k * Fl - 0.1, 0.05, 0.14);
        });
        Y.lamp(f.p(x + s * 4, 5, D), 30, 12);
      }
    }
    if (n % 3 === 1) blade(Y, F, x0, 2 * Fl + 0.4, F.H - 0.2, D + 0.1, brand);
    g.f = f;
  });
  // Stair tower at the upstream end of the first run.
  const head = bays.reduce<{ x0: number; x1: number } | null>((a, b) => (!a || (b.x0 - a.x0) * F.up > 0 ? b : a), null);
  if (head) {
    const x = (F.up > 0 ? head.x1 : head.x0) + F.up * 1.8;
    g.f = f; galv(g, 0xa4a8ac); scaffold(g, x - 1.7, x + 1.7, 0.2, D, 0, 2 * Fl, 1.7, Fl / 2, 0.045);
    for (let k = 0; k < 4; k++) {
      const s = k % 2 ? 1 : -1;
      stair(g, x - s * 1.4, (k * Fl) / 2, x + s * 1.4, ((k + 1) * Fl) / 2, k % 2 ? 0.75 : 1.75, 0.9);
      g.flat(0x5a5e63).bx(x + s * 1.4 - 0.35, ((k + 1) * Fl) / 2 - 0.06, 0.2, x + s * 1.4 + 0.35, ((k + 1) * Fl) / 2, D);
    }
    Y.lamp(f.p(x + F.up * 3, 4, D + 2), 25, 10);
    Y.plot(f, x - 2, x + 2, -1, D + 1);
  }
  for (const b of bays) Y.plot(f, b.x0, b.x1, -1, D + 1);
  g.f = I;
}

/** Lit hospitality suites fitted into the upper decks, each with a balcony and a banded fascia. */
export function suiteGallery(Y: Yard, F: Face, from: number, to: number, brands: string[]) {
  const g = Y.g, f = F.f, Fl = F.H / 3, D = 1.7, bays = pick(F, from, to);
  bays.forEach(({ x0, x1 }, n) => {
    const brand = brands[Math.floor(n / 3) % brands.length], m = (x0 + x1) / 2, a = x0 + 0.35, b = x1 - 0.35;
    g.f = f;
    for (const k of [1, 2]) {
      const y = k * Fl;
      glazing(Y, a, b, y, y + Fl - 0.35, -0.7, 2.6, 2.0);
      paint(g, 0x8d8b85).bx(x0, y - 0.3, -0.3, x1, y + 0.05, D, 32, 0.8);
      paint(g, 0xc7a02a).panel(x0, y - 0.28, x1, y + 0.03, D + 0.012);
      g.glow(LAMP, 4).under(a + 0.8, D - 0.6, b - 0.8, D - 0.5, y - 0.31);
      galv(g, 0xc8cbce); rail(g, [x0 + 0.1, y, D - 0.08], [x1 - 0.1, y, D - 0.08], 1.05, false);
      fans(Y, F, a + 0.4, b - 0.3, y + 0.05, D - 0.55, 0.95);
      g.f = f; Y.lamp(f.p(m, y + 2.2, D + 2), 14, 9, 0xffe2c0);
    }
    // Ground floor: open team bays behind a low rail.
    glazing(Y, a, b, 0.2, Fl - 0.35, -2.2, 3.6, 1.3, [32, 4, 8]);
    Y.crew(f, m - 1.2, 0.05, -0.9, F.up * 0.5); Y.crew(f, m + 1.4, 0.05, -1.3, -F.up * 0.3);
    // Canopy and fascia at the roof line.
    g.f = f;
    paint(g, 0xa9a8a2).bx(x0, F.H - 0.3, -0.3, x1, F.H + 0.1, D + 0.2, 32, 0.85);
    g.glow(LAMP, 4).under(a + 0.8, D - 0.6, b - 0.8, D - 0.5, F.H - 0.31);
    paint(g, 0xa52a24).bx(x0, F.H - 0.35, D + 0.2, x1, F.H + 1.05, D + 0.4);
    cloth(g, Y.img(brand), m - 2.8, F.H - 0.3, m + 2.8, F.H + 1.0, D + 0.42, { em: 0.14, sag: 0 });
    for (const x of [x0 + 0.15, x1 - 0.15]) paint(g, 0x4b535c).bx(x - 0.12, 0, D - 0.3, x + 0.12, F.H - 0.3, D - 0.06, 12);
    if (n % 2 === 0) Y.head(f.at(m, F.H + 1.4, D + 0.2, F.up * 0.6), 0.7, 1.0, 6);
    if (n % 3 === 1) blade(Y, F, x0, 2 * Fl + 0.4, F.H - 0.5, D + 0.2, brand);
    Y.plot(f, x0, x1, -1, D + 1.5);
  });
  g.f = I;
}
