// Low open seating and marshal posts moored beside the bay course, built with the set-piece kit.
import type { Ramp } from '../../../../sim/track';
import { M, S, Xf, scaleHex } from '../../../lookdev/stretch/dress/geo';
import { ALU, GALV, bollard, crate, fender, lace, lifebuoy, rail, type Build } from '../stunts-c/kit';
import { X } from '../stunts-c/material';
import type { Fix } from './flag';
import { bayVenue } from './venue';

const DECK = 0x8c8e8c, HULL = 0x4a5056, SEAT = [0x3e5a7c, 0xa8925a], BOARDS = [0, 6, 0, 7], FLAGS = [0xb04a38, 0xd6d4cc, 0xc8962e, 0x3e5a7c];
const board = (K: Build, i: number) => K.img('board', BOARDS[((i % 4) + 4) % 4]!);

/** Free depth outside the edge over a span. */
function free(K: Build, s0: number, s1: number, side: number) {
  if ([...K.taken, ...K.kept].some(([a, b, sd]) => sd === side && s0 < b + 1 && s1 > a - 1)) return 0;
  let m = 99;
  for (let s = s0; s <= s1 + 0.01; s += Math.max(1, (s1 - s0) / 8)) m = Math.min(m, K.room(s, side));
  return m;
}

function berth(K: Build, s: number, side: number, L: number, D: number, search = 12): Xf | null {
  for (let k = 0; k <= search * 2; k += 3) {
    const c = s + (Math.floor(k / 3) % 2 ? 1 : -1) * Math.ceil(k / 6) * 3;
    if (free(K, c - L / 2, c + L / 2, side) - K.gap - 0.6 < D) continue;
    K.taken.push([c - L / 2, c + L / 2, side]);
    K.begin(c);
    return K.side(c, side, K.gap);
  }
  return null;
}

/** Steel pontoon with raked ends, tyre fenders and a grey deck. Returns deck height. */
function barge(K: Build, f: Xf, L: number, D: number, y = 0.6): number {
  const g = K.g, d = K.fine, h = L / 2, rk = 0.6;
  g.f = d.f = f;
  g.m(X.hull, HULL);
  g.quad([-h + rk, -0.4, 0], [h - rk, -0.4, 0], [h, y - 0.1, 0], [-h, y - 0.1, 0], 0.7);
  g.quad([h - rk, -0.4, -D], [-h + rk, -0.4, -D], [-h, y - 0.1, -D], [h, y - 0.1, -D], 0.7);
  g.quad([h - rk, -0.4, 0], [h - rk, -0.4, -D], [h, y - 0.1, -D], [h, y - 0.1, 0], 0.7);
  g.quad([-h + rk, -0.4, -D], [-h + rk, -0.4, 0], [-h, y - 0.1, 0], [-h, y - 0.1, -D], 0.7);
  g.m(X.hull, 0x9a9ea2).bx(-h - 0.04, y - 0.18, -D - 0.04, h + 0.04, y - 0.01, 0.04, 8);
  g.m(S.rubber, 0x222224).tube([[-h + 0.1, y - 0.24, 0.04], [h - 0.1, y - 0.24, 0.04]], 0.06, 5);
  const n = Math.max(1, Math.round(L / 2.4)), w = L / n;
  for (let i = 0; i < n; i++) {
    g.m(X.deck, scaleHex(DECK, K.rng.r(0.92, 1.06))).top(-h + i * w + 0.015, -D, -h + (i + 1) * w - 0.015, 0, y);
    if (i) d.flat(0x2a2c2e, 1).top(-h + i * w - 0.03, -D, -h + i * w + 0.03, 0, y + 0.004);
  }
  g.m(M.paint, 0xa89058).top(-h, -0.14, h, -0.05, y + 0.008);
  for (let x = -h + 1.4; x < h - 1; x += 2.8) fender(d, x, y - 0.38, 0.12, 0.24);
  for (const sx of [-1, 1]) { bollard(d, sx * (h - 0.45), y, -0.35); bollard(d, sx * (h - 0.45), y, -D + 0.4); }
  return y;
}

function done(K: Build) { K.g.f = K.fine.f = new Xf(); }

/** Small hand flag held up in the crowd. */
function pennant(K: Build, x: number, y: number, z: number) {
  const g = K.g, a = K.rng.r(-0.25, 0.25), w = K.rng.p(0.5) ? 0.5 : -0.5;
  g.m(S.cloth, K.rng.pick(FLAGS)).quad2([x, y + 0.2, z], [x + w, y + 0.16 + a * 0.3, z + 0.1], [x + w, y + 0.48 + a * 0.3, z + 0.1], [x, y + 0.52, z]);
  K.fine.m(X.galv, GALV); lace(K.fine, [x, y - 0.1, z], [x, y + 0.52, z], 0.02);
}

/** Open raked seating on a pontoon, with only a rail behind the top row. */
function terrace(K: Build, s: number, side: number, L: number, rows: number, i: number, o: { fill?: number; search?: number; turn?: number } = {}) {
  const dep = 0.85, rise = 0.45, y0 = 0.6, D = rows * dep + 1.2;
  const turn = o.turn ?? 0.4, swing = Math.sin(turn) * L;
  const b = berth(K, s, side, L + 1, D + swing, o.search ?? 12);
  if (!b) return false;
  const f = b.at(0, 0, -swing / 2, -K.fwd(side) * turn), yaw = -K.fwd(side) * 0.2;
  const y = barge(K, f, L, D), g = K.g, d = K.fine, r = K.rng, h = L / 2 - 0.8, W = h * 2, z = -0.8, top = y0 + (rows - 1) * rise, back = -rows * dep;
  rail(g, [-L / 2 + 0.1, -0.3], [-L / 2 + 0.1, -D + 0.1], y, 1.0, ALU); rail(g, [L / 2 - 0.1, -0.3], [L / 2 - 0.1, -D + 0.1], y, 1.0, ALU);
  lifebuoy(d, -L / 2 + 0.6, y + 0.6, -0.2);
  const F = f.at(0, y, z); g.f = d.f = F;
  // Skirt with muted boards.
  g.flat(0x24262a, 1).bx(-h, 0, back, h, y0 - 0.02, -0.04, 8, 0.6);
  const nb = Math.max(1, Math.round(W / 2.6)), bw = W / nb;
  for (let k = 0; k < nb; k++) g.board(board(K, i + (k % 2)), 0.3, 0xc4c4c4).panel(-h + k * bw + 0.04, 0.05, -h + (k + 1) * bw - 0.04, y0 - 0.03, 0);
  const aisles = W > 18 ? [-W / 5, W / 5] : W > 8 ? [0] : [];
  const spans: [number, number][] = [];
  let a0 = -h + 0.15;
  for (const a of aisles) { spans.push([a0, a - 0.5]); a0 = a + 0.5; }
  spans.push([a0, h - 0.15]);
  for (let k = 0; k < rows; k++) {
    const yy = y0 + k * rise, zz = -k * dep;
    g.m(X.tread, 0x8e9296).top(-h, zz - dep, h, zz, yy);
    g.m(M['steel-dark'], 0x55585c).bx(-h, yy - (k ? rise : 0.08), back, h, yy, zz, 12, 0.55);
    for (const a of aisles) g.m(X.tread, 0xa0a09a).bx(a - 0.5, yy - rise / 2, zz - 0.1, a + 0.5, yy - rise / 2 + 0.04, zz + 0.3, 0);
    spans.forEach(([a, c], j) => {
      const col = SEAT[(j + i) % 2]!;
      g.m(X.poly, col).bx(a, yy + 0.4, zz - 0.7, c, yy + 0.45, zz - 0.3, 0);
      g.m(X.galv, 0x707478).bx(a, yy, zz - 0.54, c, yy + 0.4, zz - 0.5, 12, 0.5);
      const n = Math.floor((c - a) / 0.55);
      for (let q = 0; q < n; q++) {
        const sx = a + ((q + 0.5) * (c - a)) / n;
        d.m(X.poly, scaleHex(col, r.r(0.9, 1.05))).quad([sx - 0.22, yy + 0.45, zz - 0.68], [sx + 0.22, yy + 0.45, zz - 0.68], [sx + 0.2, yy + 0.8, zz - 0.78], [sx - 0.2, yy + 0.8, zz - 0.78], 0.7);
        if (!r.p(o.fill ?? 0.9)) continue;
        K.person(F, sx, yy, zz - 0.5, r.pick(['sitCheer', 'sit', 'sitCheer', 'sitCheer', 'sitphone']), { seat: 0.45, yaw });
        if (r.p(0.12)) pennant(K, sx + 0.3, yy + 1.3, zz - 0.35);
      }
    });
  }
  // Open rails all round.
  rail(g, [-h, -0.03], [h, -0.03], y0, 0.7, ALU);
  rail(g, [-h, back], [h, back], top, 1.0, ALU);
  g.m(X.galv, ALU);
  for (const x of [-h, h]) {
    g.bar([x, y0 + 0.7, 0], [x, top + 1.0, back], 0.05);
    lace(g, [x, y0 + 0.4, 0], [x, top + 0.5, back], 0.04);
    g.bar([x, top, back + dep], [x, y0 + 0.7 + (top + 0.3 - y0) * (1 - 1 / rows), back + dep], 0.05);
  }
  done(K);
  return true;
}

/** Standing spectators along an open pontoon. */
function gallery(K: Build, s: number, side: number, L: number, i: number, search = 12) {
  const D = 2.8, f = berth(K, s, side, L, D, search);
  if (!f) return false;
  const y = barge(K, f, L, D, 0.55), g = K.g, d = K.fine, h = L / 2, yaw = -K.fwd(side) * 0.4;
  rail(g, [-h + 0.1, -0.15], [h - 0.1, -0.15], y, 1.0, ALU);
  rail(g, [-h + 0.1, -D + 0.1], [h - 0.1, -D + 0.1], y, 1.0, ALU);
  for (const sx of [-1, 1]) rail(g, [sx * (h - 0.1), -0.15], [sx * (h - 0.1), -D + 0.1], y, 1.0, ALU);
  const n = Math.max(1, Math.round(L / 4)), w = L / n;
  for (let k = 0; k < n; k += 2) g.board(board(K, i + k), 0.3, 0xc4c4c4).panel(-h + k * w + 0.6, y + 0.2, -h + k * w + 3.0, y + 0.8, -0.11);
  lifebuoy(d, h - 1.2, y + 0.6, -0.08);
  for (let row = 0; row < 2; row++) for (let x = -h + 0.8 + row * 0.3; x < h - 0.7; x += K.rng.r(0.65, 1.0)) {
    if (!K.rng.p(row ? 0.7 : 0.92)) continue;
    K.person(f, x, y, -0.6 - row * 0.8 - K.rng.r(0, 0.2), K.rng.pick(['cheer', 'clap', 'cheer', 'photo', 'cheer']), { yaw });
    if (row && K.rng.p(0.15)) pennant(K, x + 0.3, y + 1.75, -1.3);
  }
  done(K);
  return true;
}

/** Marshal and camera post on a low deck. */
function post(K: Build, s: number, side: number, i: number, search = 12) {
  const L = 6, D = 3.6, f = berth(K, s, side, L, D, search);
  if (!f) return false;
  const y = barge(K, f, L, D, 0.55), g = K.g, d = K.fine, fw = K.fwd(side), e = 1.3, H = 0.6;
  const F = f.at(-fw * 1.0, y, -D / 2, -fw * 0.3); g.f = d.f = F;
  g.m(X.tread, 0x8e9296).bx(-e, H - 0.08, -e, e, H, e, 0);
  g.m(X.galv, GALV);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.bar([sx * e, 0, sz * e], [sx * e, H, sz * e], 0.07);
  g.flat(0x24262a, 1).bx(-e + 0.05, 0, -e + 0.05, e - 0.05, H - 0.08, e - 0.05, 12, 0.6);
  for (let k = 0; k < 4; k++) if (k !== 2) g.in(F.at(0, 0, 0, (k * Math.PI) / 2), () => g.board(board(K, i), 0.3, 0xc4c4c4).panel(-1.05, 0.03, 1.05, 0.52, e + 0.05));
  rail(g, [-e, e], [e, e], H, 1.0, ALU); rail(g, [e, e], [e, -e], H, 1.0, ALU); rail(g, [-e, -e], [-e, e], H, 1.0, ALU); rail(g, [e, -e], [-e, -e], H, 1.0, ALU);
  d.m(M['steel-dark'], 0x303236);
  for (let k = 0; k < 3; k++) { const a = k * 2.1; lace(d, [Math.cos(a) * 0.35 - 0.4, H, Math.sin(a) * 0.35 + 0.6], [-0.4, H + 1.3, 0.6], 0.03); }
  d.box(-0.4, H + 1.3, 0.6, 0.28, 0.32, 0.6, 0); d.m(S.rubber, 0x151515).box(-0.4, H + 1.36, 1.05, 0.2, 0.2, 0.3, 0);
  K.person(F, -0.4, H, 0.05, 'work', { style: 'staff', pinned: true });
  K.person(F, 0.6, H, 0.6, 'watch', { style: 'staff' });
  g.f = d.f = f;
  crate(d, fw * 1.6, y, -2.4, 1.1, 0.7, 0.6, 0x3a3e46); crate(d, fw * 1.7, y, -1.5, 0.8, 0.55, 0.6, 0x4a5460);
  K.person(f, fw * 1.4, y, -0.7, 'watch', { style: 'staff', yaw: -fw * 0.5 });
  rail(g, [-L / 2 + 0.1, -D + 0.1], [L / 2 - 0.1, -D + 0.1], y, 1.0, ALU);
  done(K);
  return true;
}

/** Lays out the seating of the bay course. */
export function baySeats(K: Build, fix: Fix, ramps: Ramp[], water: { s0: number; s1: number }) {
  if (fix === 'quay' || fix === 'cruise') return bayVenue(K, fix, ramps, water);
  const full = fix === 'harbour', rows = full ? 3 : 2;
  K.gap = full ? 2.6 : 2.4;
  K.baked = true;
  /** Short terraces in echelon, each turned toward oncoming drivers. */
  const bank = (s: number, side: number, n: number, i: number, L = 13) => {
    for (let k = 0; k < n; k++) terrace(K, s + k * (L + 2.5), side, L, rows, i + k, { search: 9 });
  };
  for (const [i, r] of ramps.entries()) {
    const near = r.offset >= 0 ? 1 : -1, far = -near, s0 = r.s - r.length;
    if (r.id === 'wake-a') {
      // The left side faces the empty southern shore; the right side faces the towers.
      post(K, s0 + 1, near, i);
      bank(r.s + 8, near, 4, i);
      gallery(K, s0 - 14, near, 18, i + 2);
      if (!full) gallery(K, r.s + 24, far, 16, i + 2, 10);
    } else {
      bank(r.s + 16, near, 4, i + 1);
      post(K, r.s + 18, far, i + 1);
      gallery(K, r.s - 8, far, 16, i, 14);
    }
  }
  gallery(K, water.s0 + 104, 1, 16, 2, 16);
  post(K, water.s0 + 110, -1, 3);
  const bends = K.t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.apex > water.s0 + 60 && c.apex < water.s1 - 40);
  // Seating between the ramps stays on the left, away from the Fullerton and the towers.
  bends.forEach((c, i) => { if (i === 0) bank(c.apex + 62, 1, full ? 1 : 2, 1); else if (i === 2) bank(c.apex + 42, 1, full ? 1 : 2, 2); });
}

/** Spans the earlier layout cleared of stock pontoons, which stay cleared: [s0, s1, side]. */
export const CLEARED: [number, number, number][] = [[3354, 3360, 1], [3354, 3360, -1], [3306, 3313, 1], [3320, 3338, 1], [3326, 3336, -1], [3286, 3302, 1], [3366, 3376, -1], [3341, 3350, -1], [3502, 3508, 1], [3502, 3508, -1], [3471, 3489, -1], [3474, 3484, 1], [3512, 3532, 1], [3171, 3177, -1], [3391, 3405, -1], [3568, 3574, 1], [3077, 3087, 1], [3089, 3095, -1]];
