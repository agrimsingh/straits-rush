// Spectator places moored apart along the bay course: scaffold stands, viewing decks and low bay boats.
import type { Ramp } from '../../../../sim/track';
import { M, S, Xf, cross, dot, scaleHex, sub, type G, type V } from '../../../lookdev/stretch/dress/geo';
import { ALU, GALV, banner, bollard, crate, fender, lace, lifebuoy, rail, type Build } from '../stunts-c/kit';
import { X } from '../stunts-c/material';
import type { Fix } from './flag';

const DECK = 0x8a8c8c, HULL = 0x3e454c, WHITE = 0xd6d4cc, SEAT = [0x3a5878, 0xa8925a, 0x8a4a40];
const BOARDS = [0, 6, 5, 3], FLAGS = [0xb04a38, 0xd6d4cc, 0xc8962e, 0x3e5a7c];
const board = (K: Build, i: number) => K.img('board', BOARDS[((i % 4) + 4) % 4]!);

function free(K: Build, s0: number, s1: number, side: number) {
  if ([...K.taken, ...K.kept].some(([a, b, sd]) => sd === side && s0 < b + 1 && s1 > a - 1)) return 0;
  let m = 99;
  for (let s = s0; s <= s1 + 0.01; s += Math.max(1, (s1 - s0) / 8)) m = Math.min(m, K.room(s, side));
  return m;
}

/** Frame at the centre of the near edge of a berth of L by D, turned toward oncoming drivers. */
function berth(K: Build, s: number, side: number, L: number, D: number, turn: number, off = 0, search = 9): Xf | null {
  const swing = Math.sin(turn) * L, len = L * Math.cos(turn) + D * Math.sin(turn) + 0.5, dep = D * Math.cos(turn) + swing;
  for (let k = 0; k <= search * 2; k += 3) {
    const c = s + (Math.floor(k / 3) % 2 ? 1 : -1) * Math.ceil(k / 6) * 3;
    if (free(K, c - len / 2, c + len / 2, side) - K.gap - off - 0.6 < dep) continue;
    K.taken.push([c - len / 2, c + len / 2, side]);
    K.begin(c);
    return K.side(c, side, K.gap + off).at(0, 0, -dep / 2, -K.fwd(side) * turn).at(0, 0, D / 2);
  }
  return null;
}
const done = (K: Build) => { K.g.f = K.fine.f = new Xf(); };

/** Steel barge with raked ends, fenders and a slatted deck. Returns deck height. */
function barge(K: Build, f: Xf, L: number, D: number, y = 0.7): number {
  const g = K.g, d = K.fine, h = L / 2, rk = 0.7;
  g.f = d.f = f;
  g.m(X.hull, HULL);
  g.quad([-h + rk, -0.4, 0], [h - rk, -0.4, 0], [h, y - 0.1, 0], [-h, y - 0.1, 0], 0.7);
  g.quad([h - rk, -0.4, -D], [-h + rk, -0.4, -D], [-h, y - 0.1, -D], [-h, y - 0.1, -D], 0.7);
  g.quad([h - rk, -0.4, 0], [h - rk, -0.4, -D], [h, y - 0.1, -D], [h, y - 0.1, 0], 0.7);
  g.quad([-h + rk, -0.4, -D], [-h + rk, -0.4, 0], [-h, y - 0.1, 0], [-h, y - 0.1, -D], 0.7);
  g.m(X.hull, 0x7a3a30).bx(-h + 0.3, -0.1, -D - 0.01, h - 0.3, 0.16, 0.01, 12);
  g.m(X.hull, 0x9a9ea2).bx(-h - 0.04, y - 0.2, -D - 0.04, h + 0.04, y - 0.01, 0.04, 8);
  g.m(S.rubber, 0x222224).tube([[-h + 0.1, y - 0.26, 0.05], [h - 0.1, y - 0.26, 0.05]], 0.07, 5);
  g.m(X.boards, DECK).quadW(f.p(-h, y, 0), f.p(h, y, 0), f.p(h, y, -D), f.p(-h, y, -D), 1, 1, [0, 0, 0, L, D, L, D, 0]);
  g.m(M.paint, 0xa89058).top(-h, -0.14, h, -0.05, y + 0.008);
  for (let x = -h + 1.3; x < h - 1; x += 2.6) fender(d, x, y - 0.42, 0.13, 0.26);
  for (const sx of [-1, 1]) { bollard(d, sx * (h - 0.45), y, -0.35); bollard(d, sx * (h - 0.45), y, -D + 0.4); }
  return y;
}

/** Small waving hand flag. */
function pennant(K: Build, x: number, y: number, z: number) {
  const g = K.g, w = K.rng.p(0.5) ? 0.55 : -0.55, ph = K.rng.r(0, 6);
  g.m(S.cloth, K.rng.pick(FLAGS)).grid(3, 1, (u, v) => [x + w * u, y + 0.2 + v * 0.32 - u * 0.08, z + 0.08 * u * Math.sin(u * 5 + ph)], 0.5, 0.3, true);
  K.fine.m(X.galv, GALV); lace(K.fine, [x, y - 0.1, z], [x, y + 0.52, z], 0.02);
}

function crowd(K: Build, f: Xf, x0: number, x1: number, y: number, z: number, yaw: number, gap = 0.75, fill = 0.9) {
  for (let x = x0; x <= x1;) {
    const n = 2 + K.rng.i(4);
    for (let k = 0; k < n && x <= x1; k++, x += gap * K.rng.r(0.8, 1.05)) {
      if (!K.rng.p(fill)) continue;
      const zz = z - K.rng.r(0, 0.3);
      K.person(f, x, y, zz, K.rng.pick(['cheer', 'clap', 'cheer', 'photo', 'cheer', 'watch']), { yaw: yaw + K.rng.r(-0.3, 0.3) });
      if (K.rng.p(0.1)) pennant(K, x + 0.3, y + 1.75, zz);
    }
    x += gap * K.rng.r(0.3, 1.2);
  }
}

/** Open scaffold stand on a barge, with a stair at one end and a low screen behind the top row. */
function stand(K: Build, s: number, side: number, L: number, rows: number, i: number, o: { off?: number; turn?: number; search?: number } = {}) {
  const dep = 0.85, rise = 0.45, y0 = 0.7, D = rows * dep + 1.9, fw = K.fwd(side);
  const f = berth(K, s, side, L, D, o.turn ?? 0.35, o.off ?? 0, o.search);
  if (!f) return false;
  const y = barge(K, f, L, D), g = K.g, d = K.fine, r = K.rng, yaw = -fw * 0.25;
  for (const sx of [-1, 1]) rail(g, [sx * (L / 2 - 0.1), -0.3], [sx * (L / 2 - 0.1), -D + 0.1], y, 1.0, ALU);
  rail(g, [-L / 2 + 0.1, -D + 0.1], [L / 2 - 0.1, -D + 0.1], y, 1.0, ALU);
  lifebuoy(d, -fw * (L / 2 - 0.7), y + 0.6, -0.25);
  // The stair climbs at the far end, so the near end shows the frame.
  const W = L - 3.2, h = W / 2, cx = -fw * 0.7, F = f.at(cx, y, -1.2), back = -rows * dep, top = y0 + (rows - 1) * rise;
  g.f = d.f = F;
  g.flat(0x1e2024, 1).bx(-h, 0, -0.1, h, y0 - 0.02, -0.04, 8, 0.6);
  const nb = Math.max(1, Math.round(W / 2.6)), bw = W / nb;
  for (let k = 0; k < nb; k++) g.board(board(K, i + (k % 2)), 0.3, 0xc8c8c8).panel(-h + k * bw + 0.04, 0.06, -h + (k + 1) * bw - 0.04, y0 - 0.04, 0);
  const aisles = W > 14 ? [-W / 6, W / 6] : [0], spans: [number, number][] = [];
  let a0 = -h + 0.15;
  for (const a of aisles) { spans.push([a0, a - 0.5]); a0 = a + 0.5; }
  spans.push([a0, h - 0.15]);
  for (let k = 0; k < rows; k++) {
    const yy = y0 + k * rise, zz = -k * dep;
    g.m(X.tread, 0x8e9296).bx(-h, yy - 0.06, zz - dep, h, yy, zz, 0);
    g.m(M['steel-dark'], 0x4e5156).panel(-h, yy - (k ? rise : 0.1), h, yy, zz, 0.5, 0.9);
    for (const a of aisles) g.m(X.tread, 0xa0a09a).bx(-0.5 + a, yy - rise / 2, zz - 0.1, a + 0.5, yy - rise / 2 + 0.04, zz + 0.3, 0);
    spans.forEach(([a, c], j) => {
      const col = SEAT[(j + i) % 3]!;
      g.m(X.poly, col).bx(a, yy + 0.4, zz - 0.7, c, yy + 0.45, zz - 0.3, 0);
      g.m(X.galv, 0x707478).bx(a, yy + 0.3, zz - 0.55, c, yy + 0.4, zz - 0.48, 4);
      const n = Math.floor((c - a) / 0.55);
      for (let q = 0; q < n; q++) {
        const sx = a + ((q + 0.5) * (c - a)) / n;
        d.m(X.poly, scaleHex(col, r.r(0.9, 1.05))).quad([sx - 0.22, yy + 0.45, zz - 0.68], [sx + 0.22, yy + 0.45, zz - 0.68], [sx + 0.2, yy + 0.8, zz - 0.78], [sx - 0.2, yy + 0.8, zz - 0.78], 0.7);
        if (!r.p(0.88)) continue;
        K.person(F, sx, yy, zz - 0.5, r.pick(['sitCheer', 'sit', 'sitCheer', 'sitCheer', 'sitphone']), { seat: 0.45, yaw });
        if (r.p(0.1)) pennant(K, sx + 0.3, yy + 1.3, zz - 0.35);
      }
    });
  }
  // Aisle handrails.
  d.m(X.galv, ALU);
  for (const a of aisles) { d.bar([a, y0 + 0.9, 0.1], [a, top + 0.9, back + dep], 0.04); d.bar([a, y0, 0.1], [a, y0 + 0.9, 0.1], 0.04); d.bar([a, top, back + dep], [a, top + 0.9, back + dep], 0.04); }
  // Exposed scaffold.
  g.m(X.galv, GALV);
  const nbay = Math.max(1, Math.round(W / 2.4));
  for (let b = 0; b <= nbay; b++) {
    const xx = -h + (W * b) / nbay;
    g.bar([xx, 0, back], [xx, top + 1.05, back], 0.07);
    g.bar([xx, y0 - 0.1, 0], [xx, top - 0.1, back], 0.08);
    if (b === 0 || b === nbay) {
      for (let k = 1; k < rows; k++) g.bar([xx, 0, -k * dep], [xx, y0 + k * rise, -k * dep], 0.06);
      g.bar([xx, 0.2, 0], [xx, 0.2, back], 0.06);
      g.bar([xx, 0, 0], [xx, y0 + 0.9, 0], 0.07);
      for (let k = 0; k < rows; k++) lace(g, [xx, 0.2, -k * dep], [xx, y0 + (k + 1) * rise - 0.1, -(k + 1) * dep], 0.05);
      g.bar([xx, y0 + 0.9, 0], [xx, top + 1.0, back + dep], 0.05); g.bar([xx, top + 1.0, back + dep], [xx, top + 1.0, back], 0.05);
      lace(g, [xx, y0 + 0.45, 0], [xx, top + 0.5, back + dep], 0.04);
    }
    if (b < nbay) { const x2 = xx + W / nbay; lace(g, [xx, 0.2, back], [x2, top, back], 0.05); lace(g, [x2, 0.2, back], [xx, top, back], 0.05); }
  }
  g.bar([-h, 0.2, back], [h, 0.2, back], 0.06);
  rail(g, [-h, -0.03], [h, -0.03], y0, 0.8, ALU);
  rail(g, [-h, back], [h, back], top, 1.05, ALU);
  const ns = Math.max(1, Math.round(W / 3.2));
  for (let k = 0; k < ns; k++) banner(g, board(K, i + 2), -h + (W * k) / ns + 0.06, top + 0.12, -h + (W * (k + 1)) / ns - 0.06, top + 0.85, back + 0.05, 0.03);
  // Stair up the far end to the front row.
  const sx = fw * (h + 0.6);
  g.m(X.tread, 0x9a9a90);
  for (let k = 1; k < 4; k++) g.box(sx, (y0 * k) / 4 - 0.04, 0.9 - k * 0.32, 1.0, 0.05, 0.34, 0);
  g.box(sx, y0 - 0.06, -0.45, 1.0, 0.06, 0.8, 0);
  g.m(X.galv, GALV);
  for (const e of [-0.5, 0.5]) { g.bar([sx + e, 0, 0.9], [sx + e, y0, -0.1], 0.05, 0.14); g.bar([sx + e, 0.9, 0.9], [sx + e, y0 + 0.9, -0.1], 0.04); g.bar([sx + e, 0, 0.9], [sx + e, 0.9, 0.9], 0.04); g.bar([sx + e, 0, -0.8], [sx + e, y0, -0.8], 0.05); }
  // A few onlookers on the front walkway.
  g.f = d.f = f;
  for (let k = 0; k < 3; k++) K.person(f, cx + r.r(-h + 1, h - 1), y, -0.55, r.pick(['cheer', 'photo', 'clap']), { yaw });
  K.person(f, cx + sx + fw * 0.9, y, -0.6, 'watch', { style: 'staff', yaw });
  done(K);
  return true;
}

/** Two-level viewing deck: standing spectators in front and a raised row behind. */
function deck(K: Build, s: number, side: number, L: number, i: number, o: { off?: number; turn?: number; search?: number } = {}) {
  const D = 3.8, fw = K.fwd(side), f = berth(K, s, side, L, D, o.turn ?? 0.25, o.off ?? 0, o.search);
  if (!f) return false;
  const y = barge(K, f, L, D, 0.6), g = K.g, d = K.fine, h = L / 2, yaw = -fw * 0.35, up = y + 0.6;
  rail(g, [-h + 0.1, -0.15], [h - 0.1, -0.15], y, 1.0, ALU);
  for (const sx of [-1, 1]) rail(g, [sx * (h - 0.1), -0.15], [sx * (h - 0.1), -D + 0.1], y, 1.0, ALU);
  const n = Math.max(1, Math.round(L / 3.2)), w = L / n;
  for (let k = 0; k < n; k += 2) banner(g, board(K, i + k / 2), -h + k * w + 0.3, y + 0.25, -h + (k + 1) * w - 0.3, y + 0.25 + (w - 0.6) / 4, -0.1, 0.03);
  lifebuoy(d, -h + w * 1.5, y + 0.6, -0.08);
  // Raised rear deck on legs.
  g.m(X.tread, 0x8e9296).bx(-h + 0.8, up - 0.08, -D + 0.2, h - 0.8, up, -2.0, 0);
  g.m(X.galv, GALV);
  const nl = Math.round(L / 2.5);
  for (let k = 0; k <= nl; k++) { const x = -h + 0.9 + ((L - 1.8) * k) / nl; for (const z of [-2.1, -D + 0.3]) g.bar([x, y, z], [x, up, z], 0.06); if (k < nl) lace(g, [x, y, -2.1], [x + (L - 1.8) / nl, up - 0.08, -2.1], 0.04); }
  g.flat(0x1e2024, 1).panel(-h + 0.8, y, h - 0.8, up - 0.08, -2.6, 0.5, 0.6);
  rail(g, [-h + 0.8, -2.05], [h - 0.8, -2.05], up, 0.95, ALU); rail(g, [-h + 0.8, -D + 0.25], [h - 0.8, -D + 0.25], up, 1.0, ALU);
  crowd(K, f, -h + 0.7, h - 0.7, y, -0.6, yaw);
  crowd(K, f, -h + 1.2, h - 1.2, up, -2.5, yaw, 0.75, 0.85);
  done(K);
  return true;
}

/** Marshal and camera platform on a short scaffold. */
function post(K: Build, s: number, side: number, i: number, search = 9) {
  const L = 6.5, D = 4, fw = K.fwd(side), f = berth(K, s, side, L, D, 0.2, 0, search);
  if (!f) return false;
  const y = barge(K, f, L, D, 0.6), g = K.g, d = K.fine, e = 1.4, H = 1.0;
  const F = f.at(-fw * 1.0, y, -D / 2, -fw * 0.3); g.f = d.f = F;
  g.m(X.galv, GALV);
  const C4: [number, number][] = [[-e, e], [e, e], [e, -e], [-e, -e]];
  C4.forEach(([x, z], k) => {
    const [x2, z2] = C4[(k + 1) % 4]!;
    g.bar([x, 0, z], [x, H + 1.05, z], 0.08);
    g.bar([x, 0.2, z], [x2, 0.2, z2], 0.06); lace(g, [x, 0.2, z], [x2, H - 0.1, z2], 0.05); lace(g, [x2, 0.2, z2], [x, H - 0.1, z], 0.05);
  });
  g.m(X.tread, 0x8e9296).bx(-e - 0.08, H - 0.08, -e - 0.08, e + 0.08, H, e + 0.08, 0);
  g.m(M.paint, 0xb8963e).bx(-e - 0.1, H, -e - 0.1, e + 0.1, H + 0.12, e + 0.1, 12);
  for (let k = 0; k < 4; k++) {
    const [x, z] = C4[k]!, [x2, z2] = C4[(k + 1) % 4]!;
    rail(g, [x, z], [x2, z2], H, 1.05, ALU);
    if (k !== 2) g.in(F.at(0, 0, 0, (k * Math.PI) / 2), () => banner(g, board(K, i), -1.2, H + 0.25, 1.2, H + 0.85, e + 0.05, 0.02));
  }
  d.m(X.galv, GALV);
  for (const sx of [-0.22, 0.22]) lace(d, [sx, 0, -e - 0.4], [sx, H + 0.9, -e - 0.1], 0.04);
  d.m(M['steel-dark'], 0x303236);
  for (let k = 0; k < 3; k++) { const a = k * 2.1; lace(d, [Math.cos(a) * 0.35 - 0.4, H, Math.sin(a) * 0.35 + 0.6], [-0.4, H + 1.3, 0.6], 0.03); }
  d.box(-0.4, H + 1.3, 0.6, 0.3, 0.34, 0.65, 0); d.m(S.rubber, 0x151515).box(-0.4, H + 1.36, 1.1, 0.22, 0.22, 0.35, 0);
  K.person(F, -0.4, H, 0.05, 'work', { style: 'staff', pinned: true });
  K.person(F, 0.6, H, 0.6, 'watch', { style: 'staff' });
  g.f = d.f = f;
  crate(d, fw * 1.9, y, -2.8, 1.1, 0.7, 0.6, 0x3a3e46); crate(d, fw * 2.0, y, -1.9, 0.8, 0.55, 0.6, 0x4a5460);
  K.person(f, fw * 1.6, y, -0.8, 'watch', { style: 'staff', yaw: -fw * 0.5 });
  rail(g, [-L / 2 + 0.1, -D + 0.1], [L / 2 - 0.1, -D + 0.1], y, 1.0, ALU);
  done(K);
  return true;
}

function skin(g: G, nu: number, nv: number, fn: (u: number, v: number) => V, out: V, su = 4, sv = 1) {
  const e = 0.02, n = cross(sub(fn(0.5 + e, 0.5), fn(0.5 - e, 0.5)), sub(fn(0.5, 0.5 + e), fn(0.5, 0.5 - e)));
  if (dot(n, out) >= 0) g.grid(nu, nv, fn, su, sv);
  else g.grid(nv, nu, (v, u) => fn(u, v), sv, su);
}
function face(g: G, a: V, b: V, c: V, d: V, out: V) {
  if (dot(cross(sub(b, a), sub(d, a)), out) < 0) g.quad(b, a, d, c); else g.quad(a, b, c, d);
}

const LIVERY: [number, number, number][] = [[0x7a3a2c, 0xc8923a, 0x9a4a36], [0x2e4a66, 0xd0ccc0, 0x3e5a7c], [0x3a5a50, 0xc8a04a, 0xcfc6b0]];

/** Low open-decked bay cruiser after the boats that work Marina Bay, with passengers along its rail. */
function boat(K: Build, s: number, side: number, L: number, i: number, o: { off?: number; turn?: number; search?: number; /** Raised deck over the far half. */ raised?: boolean } = {}) {
  const W = L * 0.3, hl = L / 2, hw = W / 2, fw = K.fwd(side);
  const b = berth(K, s, side, L, W, o.turn ?? 0.3, o.off ?? 0.5, o.search);
  if (!b) return false;
  const f = b.at(0, 0, -hw), g = K.g, d = K.fine, r = K.rng, [body, band, cloth] = LIVERY[i % 3]!;
  g.f = d.f = f;
  const half = (u: number) => { const t = Math.max(0, (u - 0.62) / 0.38), q = Math.min(1, u / 0.15); return hw * Math.max(0.04, Math.pow(Math.max(0, 1 - t * t), 0.6)) * (0.9 + 0.1 * q); };
  const top = (u: number) => 1.0 + 0.45 * Math.pow(Math.max(0, (u - 0.55) / 0.45), 2);
  const at = (u: number, v: number, sd: number, grow = 0): V => {
    const rake = Math.max(0, (u - 0.75) / 0.25) * (1 - v) * L * 0.08;
    return [-hl + L * u - rake, -0.4 + (top(u) + 0.4) * v, sd * (half(u) * (0.8 + 0.2 * Math.sqrt(v)) + grow)];
  };
  const edge = (v: number, sd: number, grow = 0, lift = 0, u0 = 0, u1 = 1): V[] => Array.from({ length: 15 }, (_, k) => { const p = at(u0 + ((u1 - u0) * k) / 14, v, sd, grow); p[1] += lift; return p; });
  for (const [v0, v1, c] of [[0, 0.36, 0x2a2c30], [0.36, 0.72, body], [0.72, 0.84, band], [0.84, 1, body]] as const) {
    g.m(X.hull, c);
    for (const sd of [-1, 1]) skin(g, 14, 1, (u, v) => at(u, v0 + (v1 - v0) * v, sd), [0, 0, sd], L, 0.5);
    face(g, at(0, v0, -1), at(0, v0, 1), at(0, v1, 1), at(0, v1, -1), [-1, 0, 0]);
  }
  g.m(X.boards, 0x8e7a62); skin(g, 14, 1, (u, w) => { const a = at(u, 0.95, 1); return [a[0], a[1], a[2] * (w * 2 - 1)]; }, [0, 1, 0], L, W);
  const y = -0.4 + 1.4 * 0.95;
  for (const sd of [-1, 1]) {
    g.m(X.beam, 0x6a4c36).tube(edge(1, sd, 0.02), 0.08, 5);
    g.m(X.galv, WHITE).tube(edge(1, sd, -0.08, 0.95, 0.02, 0.96), 0.04, 5);
    d.m(X.galv, WHITE).tube(edge(1, sd, -0.08, 0.5, 0.02, 0.96), 0.025, 4);
    for (let u = 0.03; u < 0.96; u += 0.07) { const p = at(u, 1, sd, -0.08); (Math.round(u / 0.07) % 2 ? d : g).m(X.galv, WHITE).rod(p, [p[0], p[1] + 0.95, p[2]], 0.03, 4); }
    // Planking lines, portholes and a rubbing strake.
    g.m(X.hull, scaleHex(body, 0.6));
    for (const v of [0.48, 0.6]) skin(g, 14, 1, (u, w) => at(u, v + w * 0.025, sd, 0.01), [0, 0, sd]);
    g.m(S.rubber, 0x222224).tube(edge(0.72, sd, 0.04), 0.06, 5);
    for (let k = 0; k < 7; k++) { const p = at(0.2 + k * 0.075, 0.54, sd, 0.02); d.in(f.at(p[0], p[1], p[2], sd > 0 ? 0 : Math.PI), () => { d.m(X.galv, 0xb0a080).disc(0, 0, 0, 0.13, 10); d.m(X.glass, 0xffffff, 0, 0.3).disc(0, 0, 0.01, 0.1, 10); }); }
    for (const u of [0.15, 0.35, 0.55, 0.72]) { const p = at(u, 0.6, sd, 0.1); d.in(f.at(p[0], p[1], p[2], sd > 0 ? 0 : Math.PI), () => fender(d, 0, 0, 0, 0.24)); }
  }
  rail(g, [-hl + 0.1, -hw * 0.85], [-hl + 0.1, hw * 0.85], y, 1.0, WHITE);
  // Wheelhouse forward.
  const wx = hl - L * 0.3, ww = hw * 0.5;
  g.m(X.gel, WHITE).bx(wx, y, -ww, wx + 1.8, y + 2.0, ww, 8, 0.8);
  g.m(X.glass, 0xffffff, 0, 0.4);
  g.panel(wx + 0.2, y + 1.0, wx + 1.6, y + 1.8, ww + 0.02); g.back(wx + 0.2, y + 1.0, wx + 1.6, y + 1.8, -ww - 0.02);
  face(g, [wx + 1.82, y + 1.0, ww - 0.15], [wx + 1.82, y + 1.0, -ww + 0.15], [wx + 1.82, y + 1.8, -ww + 0.15], [wx + 1.82, y + 1.8, ww - 0.15], [1, 0, 0]);
  g.m(X.gel, body).bx(wx - 0.15, y + 2.0, -ww - 0.15, wx + 2.05, y + 2.12, ww + 0.15, 0);
  d.m(X.galv, ALU).rod([wx + 0.6, y + 2.1, 0], [wx + 0.5, y + 3.0, 0], 0.03, 4);
  g.m(X.gel, band).bx(wx - 0.01, y + 0.6, -ww - 0.01, wx + 1.81, y + 0.8, ww + 0.01, 12);
  g.m(X.beam, 0x6a4c36);
  for (const x of [wx + 0.9]) for (const sd of [-1, 1]) g.box(x, y + 1.0, sd * (ww + 0.03), 0.08, 0.8, 0.04, 12);
  lifebuoy(d, wx + 0.9, y + 0.5, ww + 0.08);
  // Painted eye on the bow, as the bay's bumboats carry.
  for (const sd of [-1, 1]) { const p = at(0.9, 0.6, sd, 0.03); d.in(f.at(p[0], p[1], p[2], sd > 0 ? 0.9 : Math.PI - 0.9), () => { d.m(X.gel, WHITE).disc(0, 0, 0.02, 0.2, 12); d.m(X.gel, 0x1a1a1c).disc(0.04, 0, 0.03, 0.1, 10); }); }
  // A bench along the middle and a raised deck over the far half, so passengers show above one another.
  const x0 = -hl + 1.0, x1 = wx - 0.6, up = o.raised ? y + 0.55 : y;
  g.m(X.beam, 0x7a5a40).bx(x0 + 0.5, y + 0.38, 0.1, x1 - 0.5, y + 0.45, 0.55, 0);
  if (o.raised) {
    g.m(X.gel, WHITE).bx(x0 + 0.6, y, -hw + 0.5, x1 - 0.6, up, -0.3, 8, 0.8);
    g.m(X.gel, cloth).bx(x0 + 0.58, up - 0.16, -hw + 0.48, x1 - 0.58, up - 0.04, -0.28, 12);
    g.m(X.boards, 0x8e7a62).top(x0 + 0.6, -hw + 0.5, x1 - 0.6, -0.3, up + 0.01);
    rail(g, [x0 + 0.7, -0.38], [x1 - 0.7, -0.38], up, 0.9, WHITE);
  }
  for (const k of [0.25, 0.6]) lifebuoy(d, -hl + L * k, y + 0.6, hw - 0.02);
  // Ensign.
  d.m(X.galv, ALU).rod([-hl + 0.2, y, 0], [-hl - 0.1, y + 1.6, 0], 0.025, 4);
  d.m(S.cloth, 0xb8322c).quad2([-hl - 0.1, y + 1.35, 0], [-hl - 0.9, y + 1.28, 0.12], [-hl - 0.9, y + 1.53, 0.12], [-hl - 0.1, y + 1.6, 0]);
  d.m(S.cloth, 0xe0ded8).quad2([-hl - 0.05, y + 1.1, 0], [-hl - 0.9, y + 1.03, 0.12], [-hl - 0.9, y + 1.28, 0.12], [-hl - 0.1, y + 1.35, 0]);
  const yaw = -fw * 0.3;
  crowd(K, f, x0 - 0.4, x1, y, hw - 0.5, yaw, 0.7, 0.92);
  for (let x = x0 + 0.8; x < x1 - 0.8; x += 0.65) {
    if (r.p(0.75)) K.person(f, x, y, 0.32, r.pick(['sitCheer', 'sit', 'sitCheer']), { seat: 0.45, yaw });
  }
  crowd(K, f, x0 + 1.0, x1 - 1.0, up, o.raised ? -0.75 : -0.6, yaw, 0.7, 0.9);
  crowd(K, f, x0 + 1.4, x1 - 1.4, up, -hw + 1.0, yaw, 1.0, 0.7);
  K.person(f, wx + 2.6, y + 0.15, 0, 'watch', { style: 'staff', yaw });
  done(K);
  return true;
}

/** Lays out the spectator places of the bay course. */
export function bayVenue(K: Build, fix: Fix, ramps: Ramp[], water: { s0: number; s1: number }) {
  const boats = fix === 'cruise';
  K.gap = 2.8;
  K.baked = true;
  const e = water.s0;
  /** A main place and a lesser one, of whichever kind this build favours. */
  const main = (s: number, side: number, i: number, rows = 4) => (boats ? boat(K, s, side, 18, i, { raised: true }) : stand(K, s, side, 17, rows, i));
  const lesser = (s: number, side: number, i: number, off = 0) => (boats ? boat(K, s, side, 15, i, { off, turn: 0.4, raised: true }) : deck(K, s, side, 14, i, { off }));
  for (const [i, r] of ramps.entries()) {
    const near = r.offset >= 0 ? 1 : -1, far = -near, s0 = r.s - r.length;
    if (r.id === 'wake-a') {
      // The left side faces the empty southern shore; the right side faces the towers.
      lesser(s0 - 14, near, i + 1);
      post(K, s0 + 2, near, i);
      main(r.s + 14, near, i);
      stand(K, r.s + 37, near, 15, 3, i + 1, { off: 1.5, turn: 0.45 });
      lesser(r.s + 58, near, i + 2);
      if (boats) boat(K, r.s + 26, far, 13, i + 2, { off: 4, turn: 0.5 });
    } else {
      lesser(r.s - 8, far, i);
      post(K, r.s + 16, far, i + 1);
      main(r.s + 20, near, i);
      stand(K, r.s + 43, near, 15, 3, i + 2, { off: 1, turn: 0.45 });
      lesser(r.s + 64, near, i + 1);
      lesser(r.s + 44, far, i + 2, 2);
    }
  }
  lesser(e + 104, 1, 2);
  post(K, e + 110, -1, 3);
  // Between the ramps the places stay on the left, away from the Fullerton and the towers.
  main(e + 222, 1, 1, 3);
  lesser(e + 262, 1, 0, 3);
  main(e + 600, 1, 2, 3);
  lesser(e + 680, 1, 1, 2);
}
