// One Raffles Link: blue curtain wall under a floating curved roof, the stone and glass annex on the east side,
// and the silver sun screen with curved ribs over an arched stone base on the west.
import { BACK, BOT, FRONT, LEFT, RIGHT, S, SIDES, TOPF, at, frame, local, xz, type C3, type Frame, type Kit, type V2, type V3 } from './kit';
import { LINK_E as f, L_BASE, L_EAVE, L_FLOOR, L_GLASS, L_HEAD, linkWest } from './plan';

const BLUE: C3 = [0.035, 0.07, 0.125], SILVER: C3 = [0.7, 0.71, 0.71], STONE: C3 = [0.46, 0.37, 0.27], RIM: C3 = [0.72, 0.72, 0.7];
const ROOF: C3 = [0.17, 0.185, 0.21], PALE: C3 = [0.26, 0.31, 0.38], FROST: C3 = [0.3, 0.36, 0.42], DARK: C3 = [0.05, 0.055, 0.06];
const LIT = 0.22;

const P = (s: number, h: number, d: number) => at(f, s, h, d);
const W = (s: number, d: number) => xz(f, s, d);
const D = (s: number, d: number, y = 0): V3 => [f.t[0] * s + f.n[0] * d, y, f.t[1] * s + f.n[1] * d];
const face = (a: V2, b: V2): Frame => frame(W(...a), W(...b));
const mix = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Corners of the body, anticlockwise seen from above with the outside on the right of each edge.
const SE: V2 = [0, 0], NE: V2 = [162.9, 0], N1: V2 = [162.8, -6.5], N2: V2 = [157, -7.8], NW: V2 = [160.5, linkWest(160.5)], SW: V2 = [30.4, linkWest(30.4)];
const S1: V2 = [23, -38], S2: V2 = [18, -39.5];

// The roof spans a quad a little outside the body.
const R0: V2 = [-2.6, 2], R1: V2 = [165, 2], R2: V2 = [162.5, linkWest(162.5) - 2], R3: V2 = [23, linkWest(23) - 2.2];
const RISE = 3.4, TH = 1.2;
/** Point on the roof: u along it from the south, v across from the east eave. */
function roofAt(u: number, v: number, dy = 0): V3 {
  const [s, d] = mix(mix(R0, R1, u), mix(R3, R2, u), v);
  const full = mix(R0, R1, u)[1] - mix(R3, R2, u)[1];
  return P(s, L_EAVE + RISE * (0.55 + 0.45 * (full / 58)) * (1 - (2 * v - 1) ** 2) + dy, d);
}
const width = (u: number) => { const a = mix(R0, R1, u), b = mix(R3, R2, u); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
/** Height inside the roof slab over a point of the plan. */
function under(x: number, z: number) {
  const [s, d] = local(f, x, z);
  let u = 0.5, v = 0.5;
  for (let i = 0; i < 4; i++) {
    const a = mix(R0, R3, v)[0], b = mix(R1, R2, v)[0];
    u = Math.min(1, Math.max(0, (s - a) / (b - a)));
    v = Math.min(1, Math.max(0, (R0[1] - d) / (R0[1] - mix(R3, R2, u)[1])));
  }
  return roofAt(u, v, -TH * 0.5)[1];
}
const underAt = (g: Frame, s: number, d: number) => under(...xz(g, s, d));
/** Wall whose head follows the roof. */
function toRoof(k: Kit, g: Frame, h0: number, d: number, n: number, ext = 0) {
  for (let i = 0; i < n; i++) {
    const a = -ext + ((g.len + 2 * ext) * i) / n, b = -ext + ((g.len + 2 * ext) * (i + 1)) / n, ha = underAt(g, a, d), hb = underAt(g, b, d);
    k.quad(at(g, a, h0, d), at(g, b, h0, d), at(g, b, hb, d), at(g, a, ha, d), [a, 0, b, (ha + hb) / 2 - h0]);
  }
}
/** u at which the east eave passes s. */
const uAt = (s: number) => (s - R0[0]) / (R1[0] - R0[0]);

function roof(k: Kit) {
  const nu = k.pick(10, 5, 3), nv = k.pick(10, 6, 4), rim = 2.8, len = R1[0] - R0[0];
  const patch = (u0: number, u1: number, v0: (u: number) => number, v1: (u: number) => number, a: number, b: number) =>
    k.grid(a, b, (i, j) => { const u = u0 + (u1 - u0) * i, v = v0(u) + (v1(u) - v0(u)) * j; return [roofAt(u, v), [u * len, v * width(u)]]; });
  const e = (u: number) => rim / width(u), w = (u: number) => 1 - rim / width(u), du = rim / len;
  k.use(S.roof, ROOF, 1.5);
  patch(du, 1 - du, e, w, nu, nv);
  // Pale rim all round.
  k.matte(RIM, 0.5, 0.01);
  patch(0, 1, () => 0, e, nu, 1); patch(0, 1, w, () => 1, nu, 1);
  patch(0, du, e, w, 1, nv); patch(1 - du, 1, e, w, 1, nv);
  const edge = (a: (t: number) => V3, b: (t: number) => V3, n: number, o: V3) => { for (let i = 0; i < n; i++) k.quad(b(i / n), b((i + 1) / n), a((i + 1) / n), a(i / n), null, o); };
  const top = (u: number, v: number) => roofAt(u, v), bot = (u: number, v: number) => roofAt(u, v, -TH);
  edge((t) => top(t, 0), (t) => bot(t, 0), nu, D(0, 1)); edge((t) => top(t, 1), (t) => bot(t, 1), nu, D(0, -1));
  edge((t) => top(0, t), (t) => bot(0, t), nv, D(-1, -0.5)); edge((t) => top(1, t), (t) => bot(1, t), nv, D(1, 0));
  // Soffit.
  k.matte([0.3, 0.31, 0.32], 0.8, 0.04, 0.7).grid(k.pick(6, 3, 1), k.pick(6, 4, 2), (u, v) => [roofAt(u, v, -TH), [u * len, v * 40]], [0, -1, 0]);

  // Five rows of plant across the roof.
  if (k.far) return;
  for (let i = 0; i < 5; i++) {
    const u = uAt(52 + i * 12), hw = 2.2 / len, n = k.pick(6, 4, 0);
    for (let j = 0; j < n; j++) {
      const v0 = 0.2 + (0.6 * j) / n, v1 = v0 + (0.6 / n) * 0.82;
      const a = roofAt(u - hw, v0, -0.3), b = roofAt(u + hw, v0, -0.3), c = roofAt(u + hw, v1, -0.3), d = roofAt(u - hw, v1, -0.3);
      const up = (p: V3): V3 => [p[0], p[1] + 1.2, p[2]];
      k.matte([0.4, 0.41, 0.42], 0.6).quad(up(a), up(b), up(c), up(d), null, [0, 1, 0]);
      k.use(S.louvre, [0.42, 0.43, 0.44], 0.6, 0.4);
      k.quad(a, d, up(d), up(a), null, D(-1, 0)); k.quad(b, c, up(c), up(b), null, D(1, 0));
      k.quad(a, b, up(b), up(a), null, D(0, 1)); k.quad(d, c, up(c), up(d), null, D(0, -1));
    }
  }
}

/** Curtain wall on one face, from the base to the head, with the open gap under the roof above it. */
function glass(k: Kit, g: Frame, seed: number, u0 = 0, top = L_GLASS) {
  k.use(S.curtain, BLUE, L_FLOOR, seed, LIT).rect(g, 0, L_BASE, g.len, top, 0, [u0, 0, u0 + g.len, top - L_BASE]);
  // Dark clerestory set back under the roof.
  const back = k.far ? 0 : -3;
  k.matte([0.1, 0.105, 0.11], 0.6, 0.02, 0.8);
  toRoof(k, g, top - 0.2, back, g.len > 100 ? 1 : Math.max(1, Math.round(g.len / k.pick(6, 10, 20))), k.far ? 0 : 1.5);
  if (!k.far) {
    k.matte([0.12, 0.13, 0.15], 0.6).flat(g, 0, back, g.len, 0, top);
    k.matte([0.4, 0.42, 0.44], 0.8);
    const n = Math.max(1, Math.round(g.len / 9));
    if (g.len > 8) for (let i = 0; i <= n; i++) { const s = 0.4 + ((g.len - 0.8) * i) / n; const pw = k.pick(0.25, 0.4, 0.4); k.box(g, s - pw, top, -1, s + pw, underAt(g, s, -0.75), -0.5, k.near ? SIDES : FRONT | LEFT | RIGHT); }
  }
}

function lobby(k: Kit, g: Frame) {
  const back = k.near ? -1.2 : 0;
  k.use(S.glaze, [1.05, 0.85, 0.6], 3, L_BASE - 1, 0.45, 0.8).rect(g, 0, -1, g.len, L_BASE - 1, back, [0, -1, g.len, L_BASE - 1]);
  k.use(S.stone, STONE, 0.9, 0.05).rect(g, 0, L_BASE - 1, g.len, L_BASE);
  if (k.near) {
    k.matte(STONE, 1, 0.1).flat(g, 0, back, g.len, 0, L_BASE - 1, undefined, true);
    for (let s = 0; s <= g.len - 0.8; s += 9) k.use(S.stone, STONE, 0.9, 0.08).box(g, s, -1, back, s + 0.8, L_BASE - 1, 0, FRONT | LEFT | RIGHT);
  }
}

function stair(k: Kit, g: Frame, s0: number, s1: number, h0: number, h1: number, out = 0.5) {
  k.use(S.stair, PALE, s1 - s0, L_FLOOR, 0.45).rect(g, s0, h0, s1, h1, out, [0, h0 - L_BASE, s1 - s0, h1 - L_BASE]);
  if (!k.far) k.matte([0.3, 0.33, 0.38], 0.8).box(g, s0, h0, 0, s1, h1, out, LEFT | RIGHT | TOPF | BOT);
}

function east(k: Kit) {
  const g = face(SE, NE);
  glass(k, g, 1); lobby(k, g);
  stair(k, g, 17.5, 23.5, L_BASE + 2, L_HEAD - 4);
  stair(k, g, 158.5, 161.5, L_BASE + 2, L_HEAD, 0.8);
  // Sloping grey band high on the glass, running down toward the annex.
  const a = 55, b = 140, lo = (s: number) => 31.5 - (s - a) * 0.055, hi = (s: number) => lo(s) + 4.2;
  k.use(S.louvre, [0.3, 0.3, 0.29], 0.8, 0.7).quad(at(g, a, lo(a), 0.3), at(g, b, lo(b), 0.3), at(g, b, hi(b), 0.3), at(g, a, hi(a), 0.3), [0, 0, b - a, 4.2]);
  if (!k.far) {
    k.matte([0.4, 0.39, 0.37], 0.8).quad(at(g, a, hi(a), 0.3), at(g, b, hi(b), 0.3), at(g, b, hi(b), 0), at(g, a, hi(a), 0), null, [0, 1, 0]);
    k.quad(at(g, a, lo(a), 0), at(g, a, lo(a), 0.3), at(g, a, hi(a), 0.3), at(g, a, hi(a), 0), null, D(-1, 0));
  }
}

function ends(k: Kit) {
  const s = face(S2, SE), s1 = face(S1, S2), s2 = face(SW, S1), n1 = face(NE, N1), n2 = face(N1, N2), n3 = face(N2, NW);
  glass(k, s, 2, 200); lobby(k, s);
  glass(k, s1, 3, 260); glass(k, s2, 3, 270); lobby(k, s1); lobby(k, s2);
  glass(k, n1, 4, 300); glass(k, n2, 4, 310); glass(k, n3, 4, 320); lobby(k, n1); lobby(k, n2); lobby(k, n3);
  stair(k, n1, 1.5, 5, L_BASE + 2, L_HEAD, 0.6);
  // Close the body under the roof.
  k.matte(DARK, 0.5).cap([SE, NE, N1, N2, NW, SW, S1, S2].map(([a, b]) => W(a, b)), L_GLASS - 0.2);
}

function west(k: Kit) {
  const g = face(NW, SW), L = g.len, nb = Math.round(L / 9), bw = L / nb;
  // Arched stone base.
  k.use(S.arch, STONE, bw, L_BASE, 0.7).rect(g, 0, -0.01, L, L_BASE, 0.6, [0, 0, L, L_BASE]);
  k.matte(STONE, 1, 0.12).box(g, 0, L_BASE - 0.3, -0.2, L, L_BASE + 0.15, 0.9, FRONT | TOPF);
  k.matte(STONE).box(g, 0, -1, -0.5, L, L_BASE - 0.3, 0.6, LEFT | RIGHT);
  // Sun screen.
  const d = k.near ? -0.8 : 0;
  k.use(S.screen, SILVER, bw, L_FLOOR, LIT).rect(g, 0, L_BASE, L, L_HEAD, d);
  if (k.near) {
    k.matte(SILVER, 0.8);
    for (let i = 0; i <= nb * 2; i++) { const s = Math.min(Math.max(i * bw * 0.5, 0.25), L - 0.25); k.box(g, s - 0.22, L_BASE, d, s + 0.22, L_HEAD, 0.6, FRONT | LEFT | RIGHT); }
    for (let i = 0; i < 5; i++) { const y = L_BASE + i * L_FLOOR; k.box(g, 0, y, d, L, y + 0.25, 0.4, FRONT | TOPF | BOT); k.box(g, 0, y + 2.7, d, L, y + 2.95, 0.4, FRONT | TOPF | BOT); }
    k.box(g, 0, L_BASE, d, L, L_HEAD, 0.6, LEFT | RIGHT);
  }
  // Set-back top floor.
  const back = k.far ? 0 : -3.5;
  k.use(S.curtain, [0.06, 0.1, 0.15], 6.6, 6, LIT * 0.55);
  toRoof(k, g, L_HEAD, back, 2);
  if (!k.far) {
    k.matte(SILVER, 0.8).box(g, 0, L_HEAD - 0.3, back, L, L_HEAD + 0.4, 0.8, FRONT | TOPF | LEFT | RIGHT);
    k.matte(DARK).box(g, 0, L_HEAD, back, L, L_EAVE - 0.5, 0, LEFT | RIGHT);
  }
  // Curved ribs carrying the eave.
  const n = k.pick(6, 4, 2), path: V2[] = [[0.4, L_HEAD]];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 0.5; path.push([-4.5 + 4.9 * Math.cos(a), L_HEAD + 2 + 3.6 * Math.sin(a)]); }
  k.matte(SILVER, 0.8, 0.02);
  for (let i = 0; i <= nb; i++) {
    if (k.far && i % 2) continue;
    k.rib(g, Math.min(Math.max(i * bw, 0.5), L - 0.5), path, k.pick(0.3, 0.45, 0.7), k.pick(0.8, 1, 1.1), k.near);
  }
}

function annex(k: Kit) {
  // Stone block widening toward the north, with a four-storey glazed box at its end.
  const top = 31, A: V2 = [98, 3.2], B: V2 = [128, 5.6], C: V2 = [152.5, 10.6], E: V2 = [154.6, 0], Z: V2 = [98, 0];
  const g = face(A, B), side = face(Z, A), end = face(C, E), h = face(B, C);
  k.use(S.stone, STONE, 0.9, 0.03);
  k.rect(g, 0, -1, g.len, top, 0, [0, -1, g.len, top]);
  k.rect(side, 0, -1, side.len, top, 0, [0, -1, side.len, top]);
  k.rect(end, 0, -1, end.len, top, 0, [0, -1, end.len, top]);
  k.rect(h, 0, -1, h.len, top, 0, [0, -1, h.len, top]);
  const ring = [Z, A, B, C, E].map(([s, d]) => W(s, d));
  k.use(S.roof, [0.3, 0.29, 0.27], 3).cap(ring, top - 0.6);
  if (!k.far) {
    // parapet
    for (const q of [side, g, h, end]) k.use(S.stone, STONE, 0.9, 0.03).box(q, 0, top - 0.6, -0.5, q.len, top, 0, BACK | TOPF);
  } else k.cap(ring, top);
  // Vertical slot and three slits.
  stair(k, g, 8, 11.5, 6, top - 3, 0.15);
  for (const y of [13, 18.5, 24]) {
    k.use(S.glaze, [1.05, 0.85, 0.6], 2, 1.3, 0.3, 0.8).rect(g, 15, y, 26, y + 1.3, 0.12);
    if (k.near) k.matte(STONE, 1, 0.05).box(g, 14.8, y - 0.2, 0, 26.2, y, 0.35, FRONT | TOPF);
  }
  // Glazed box.
  const y0 = 7.5, y1 = y0 + 4 * L_FLOOR, o = 1.6, fh = L_FLOOR;
  k.use(S.banded, FROST, fh, 8, LIT).rect(h, 0.8, y0, h.len - 0.4, y1, o);
  k.use(S.banded, FROST, fh, 9, LIT);
  k.quad(at(h, h.len - 0.4, y0, o), at(h, h.len - 0.4, y0, 0), at(h, h.len - 0.4, y1, 0), at(h, h.len - 0.4, y1, o));
  k.quad(at(h, 0.8, y0, 0), at(h, 0.8, y0, o), at(h, 0.8, y1, o), at(h, 0.8, y1, 0));
  k.rect(end, 0.6, y0, end.len - 0.6, y1, 0.15);
  k.matte([0.55, 0.56, 0.57], 0.8).box(h, 0.7, y1, 0, h.len - 0.3, y1 + 0.5, o + 0.1, FRONT | LEFT | RIGHT | TOPF);
  k.matte([0.2, 0.2, 0.2], 0.8, 0.1).box(h, 0.8, y0 - 0.4, 0, h.len - 0.4, y0, o, FRONT | LEFT | RIGHT | BOT);
  if (k.near) for (let i = 1; i < 4; i++) k.matte([0.45, 0.46, 0.47], 0.8).box(h, 0.8, y0 + i * fh + 1.6, o, h.len - 0.4, y0 + i * fh + 1.85, o + 0.35, FRONT | TOPF | BOT);
  // Lobby under the box.
  k.use(S.glaze, [1.05, 0.85, 0.6], 3, 5.5, 0.6, 0.8).rect(h, 1, -1, h.len - 1, 5.5, 0.12, [0, -1, h.len - 2, 5.5]);
  if (!k.far) k.chiller(h, 8, -6, 16, -3, top - 0.6, 2);
}

export function link(k: Kit) { east(k); ends(k); west(k); roof(k); annex(k); }
