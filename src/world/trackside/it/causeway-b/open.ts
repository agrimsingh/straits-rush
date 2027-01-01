// Spectators along the Flyer avenue without hiding it: inside the car park's own decks and in loose
// groups on the footway, so the trees, the car park and the Flyer terminal stay in view.
import { I, STRIDE, type G, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import type { Face } from './gallery';
import { Line, galv, type Yard } from './kit';

const COOL = 0xe4edff, WARM = 0xffc98a;
const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];

/** Lights what `draw` adds with an authored field in the current frame, in place of the bake. */
function lit(g: G, tint: V, field: (x: number, y: number, z: number) => number, draw: () => void) {
  const b = g.b, n0 = b.n, f = g.f;
  g.recv = 0; draw(); g.recv = 1;
  const a = b.a;
  for (let i = n0 * STRIDE; i < b.n * STRIDE; i += STRIDE) {
    const dx = a[i] - f.o[0], dy = a[i + 1] - f.o[1], dz = a[i + 2] - f.o[2];
    const k = field(dx * f.x[0] + dz * f.x[2], dy, dx * f.z[0] + dz * f.z[2]);
    a[i + 16] = tint[0] * k; a[i + 17] = tint[1] * k; a[i + 18] = tint[2] * k;
  }
}

/** Two fine steel rails over a parapet, as on the real car park decks. */
function capRail(g: G, x0: number, x1: number, y: number, h = 0.4) {
  const n = Math.max(2, Math.round((x1 - x0) / 1.9));
  galv(g, 0xa9adb1);
  for (let i = 0; i <= n; i++) { const x = x0 + 0.15 + ((x1 - x0 - 0.3) * i) / n; g.bx(x - 0.025, y, -0.14, x + 0.025, y + h, -0.09, 12); }
  for (const k of [0.5, 1]) g.bx(x0, y + h * k - 0.025, -0.14, x1, y + h * k + 0.025, -0.09, 3);
}

/** Small warm wall light on a column face. */
function sconce(Y: Yard, f: Xf, x: number, y: number) {
  const g = Y.g; g.f = f;
  g.flat(0x2a2c2f, 0.5).bx(x - 0.1, y - 0.16, 0.2, x + 0.1, y + 0.16, 0.34, 32);
  g.glow(WARM, 4).panel(x - 0.07, y - 0.11, x + 0.07, y + 0.11, 0.345);
  Y.glow(f.p(x, y, 0.5), 1.3, 0.3, WARM);
}

/** Loose groups of spectators along a deck edge, with gaps between them. */
function groups(Y: Yard, F: Face, x0: number, x1: number, y: number, z: number, busy: number, shade: number) {
  const R = Y.rng;
  for (let x = x0 + R.r(0, 1.2); x < x1 - 0.8;) {
    const n = 2 + R.i(5);
    for (let i = 0; i < n && x < x1; i++, x += R.r(0.6, 0.85)) {
      Y.person(F.f, x, y, z + R.r(-0.15, 0.1), R.r(-0.35, 0.35) + F.up * 0.5, R.pick(POSES), 'spectator', undefined, shade * R.r(0.85, 1.1));
      if (R.p(0.5 * busy)) Y.person(F.f, x + 0.3, y, z - R.r(0.7, 1.0), R.r(-0.4, 0.4) + F.up * 0.4, R.pick(POSES), 'spectator', undefined, shade * 0.7);
    }
    x += R.r(0.5, 2.0) / busy;
  }
}

/**
 * One deck bay lit by its ceiling tubes: pools of cool light on the soffit and the far wall,
 * cross beams and columns in front of them, and a painted band at waist height.
 */
function shell(Y: Yard, x0: number, x1: number, y: number, c: number, D: number, k: number, band: number) {
  const g = Y.g, m = (x0 + x1) / 2, tubes = [m - 2, m + 2];
  const field = (x: number, h: number, z: number) => {
    let e = 0;
    for (const t of tubes) for (const tz of [-1.2, -3.2]) {
      const dx = Math.max(0, Math.abs(x - t) - 1.0), dy = h - (c - 0.3), dz = z - tz;
      e += 1 / (1 + (dx * dx + dy * dy + dz * dz) / 2.2);
    }
    return k * (0.18 + e);
  };
  lit(g, [0.86, 0.94, 1], field, () => {
    g.flat(0xc4c6c8, 0.85).grid(8, 4, (u, v) => [x0 + (x1 - x0) * u, c - 0.02, D + (-0.3 - D) * v]);
    g.flat(0x707172, 0.8).top(x0, D, x1, -0.3, y + 0.04);
    // Cross beams read as depth from up the track.
    g.flat(0xa2a4a6, 0.85);
    for (const x of [x0, m]) g.bx(x - 0.18, c - 0.42, D, x + 0.18, c - 0.02, -0.3, 4 | 48, 0.8);
    for (const x of [x0, m]) {
      g.flat(0x8e9092, 0.85).bx(x - 0.25, y, -3.75, x + 0.25, c, -3.25, 12 | 32, 0.7);
      g.flat(band, 0.8).bx(x - 0.26, y + 0.8, -3.76, x + 0.26, y + 1.5, -3.24, 12 | 32);
    }
    g.flat(0x7d8084, 0.5).bx(x0, c - 0.62, D, x1, c - 0.5, D + 0.2, 4 | 3 | 32);
  });
  // The far side falls off into the depth of the deck.
  lit(g, [0.86, 0.94, 1], (x, h, z) => field(x, h, z) * (0.5 + 0.3 * ((h - y) / (c - y))), () => {
    g.flat(0xa6a8aa, 0.85).grid(8, 3, (u, v) => [x0 + (x1 - x0) * u, y + (c - y) * v, D]);
    g.flat(band, 0.8).grid(8, 1, (u, v) => [x0 + (x1 - x0) * u, y + 0.9 + 0.35 * v, D + 0.02]);
  });
  g.glow(COOL, 6);
  for (const t of tubes) for (const z of [-1.2, -3.2]) g.bx(t - 1.2, c - 0.16, z - 0.07, t + 1.2, c - 0.07, z + 0.07, 4);
  // Tubes further down the deck, seen past the columns.
  g.glow(COOL, 2.2);
  for (const t of tubes) g.panel(t - 1.0, c - 0.95, t + 1.0, c - 0.88, D + 0.03);
}

/**
 * Spectators on the car park's own open decks. The decks glow cool white as the real ones do at
 * night, and nothing stands in front of the parapets, so the tree row before them stays.
 * `busy` says how full a bay is by its metres from the upstream end; 0 leaves the bay untouched.
 */
export function deckGallery(Y: Yard, F: Face, busy: (along: number) => number) {
  const g = Y.g, f = F.f, R = Y.rng, Fl = F.H / 3, D = -4.6, B = F.L / F.bays;
  const bands = [0x9a7a48, 0x4f6f8c, 0x6c7c62];
  for (let i = 0; i < F.bays; i++) {
    if (i === F.core) continue;
    const x0 = -F.L / 2 + i * B, x1 = x0 + B, m = (x0 + x1) / 2, a = x0 + 0.3, b = x1 - 0.3, q = busy(F.L / 2 - F.up * m);
    if (q <= 0) continue;
    g.f = f;
    for (const k of [0, 1, 2]) {
      const y = k * Fl, c = y + Fl - 0.3;
      shell(Y, x0, x1, y, c, D, (k ? 6 : 3.2) * R.r(0.75, 1.1), bands[k]);
      sconce(Y, f, x0, y + 2.1);
      if (!k) {
        if (q > 0.5 && R.p(0.6)) Y.crew(f, m + R.r(-2, 2), y + 0.04, -1.2, F.up * R.r(-0.3, 0.6));
        continue;
      }
      capRail(g, a, b, y + 0.9);
      // A low standing step behind the parapet.
      g.fill = [2.2, 2.4, 2.7]; g.recv = 0.3;
      g.flat(0x5c6066, 0.7).bx(a + 0.1, y, -2.4, b - 0.1, y + 0.4, -0.35, 8, 0.7);
      g.fill = [0, 0, 0]; g.recv = 1;
      groups(Y, F, a + 0.4, b - 0.3, y + 0.4, -0.75, q, 0.72);
    }
    if (q > 0.5) {
      // Standing step on the roof deck behind its parapet, with a slim rail.
      const y = F.H + 0.6;
      g.flat(0x5a5e63, 0.7).bx(x0, F.H, -2.6, x1, y, -0.35, 8);
      galv(g, 0xb4b8bc);
      for (let x = x0 + 0.2; x < x1; x += 2.5) g.bx(x - 0.03, F.H + 1.0, -0.42, x + 0.03, y + 1.05, -0.36, 12);
      g.bx(x0, y + 1.02, -0.43, x1, y + 1.08, -0.35, 3); g.bx(x0, y + 0.78, -0.41, x1, y + 0.82, -0.37, 3);
      groups(Y, F, x0 + 0.4, x1 - 0.3, y, -0.8, q, 0.85);
    }
  }
  g.f = I;
}

/**
 * Loose groups of spectators standing on the footway, with open gaps between them so the hedge,
 * the trunks and the frontage behind show through. `busy` is about 1 for a full row.
 */
export function footway(Y: Yard, s0: number, s1: number, side: number, busy: number, foot: (s: number) => number, clear: (s: number) => boolean) {
  const R = Y.rng, up = Line.up(side);
  for (let s = s0 + R.r(0, 3); s < s1;) {
    const n = 3 + R.i(5);
    for (let i = 0; i < n && s < s1; i++, s += R.r(0.65, 0.9)) {
      if (!clear(s)) continue;
      const f = Y.L.face(s, side, 0), y = foot(s) - f.o[1];
      Y.person(f, R.r(-0.15, 0.15), y, -R.r(2.2, 2.7), R.r(-0.3, 0.3) + up * 0.45, R.pick(POSES));
      if (R.p(0.6 * busy)) Y.person(f, R.r(-0.2, 0.2), y, -R.r(3.1, 3.6), R.r(-0.35, 0.35) + up * 0.4, R.pick(POSES));
    }
    s += R.r(1.5, 4) / busy;
  }
}
