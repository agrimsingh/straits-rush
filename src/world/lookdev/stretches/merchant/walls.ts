import { Rng, cross, norm, scaleHex, sub, type G, type Rect, type V, type Xf } from '../../stretch/dress/geo';
import { K } from './material';

/** Front-facing panel whose uv is its position in the frame, so patterns run on across pieces. */
function face(g: G, x0: number, y0: number, x1: number, y1: number, z: number, ao0 = 1, ao1 = 1) {
  const i = g.v(x0, y0, z, 0, 0, 1, x0, y0, ao0); g.v(x1, y0, z, 0, 0, 1, x1, y0, ao0); g.v(x1, y1, z, 0, 0, 1, x1, y1, ao1); g.v(x0, y1, z, 0, 0, 1, x0, y1, ao1);
  g.quadIdx(i, i + 1, i + 2, i + 3);
}

/** Field of pyramidal cladding panels. Each facet carries a little of its own shading so the relief reads in shade. */
function facets(g: G, x0: number, y0: number, x1: number, y1: number, z: number, pitch: number, rng: Rng) {
  const nx = Math.max(1, Math.round((x1 - x0) / pitch)), ny = Math.max(1, Math.round((y1 - y0) / pitch)), w = (x1 - x0) / nx, h = (y1 - y0) / ny, d = 0.2 * Math.min(w, h);
  const tri = (a: V, b: V, c: V, k: number) => {
    const n = norm(cross(sub(b, a), sub(c, a))), i = g.v(a[0], a[1], a[2], n[0], n[1], n[2], a[0], a[1], 0.9 * k);
    g.v(b[0], b[1], b[2], n[0], n[1], n[2], b[0], b[1], 0.9 * k); g.v(c[0], c[1], c[2], n[0], n[1], n[2], c[0], c[1], 1);
    g.b.tri(i, i + 1, i + 2);
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = x0 + i * w, b = a + w, c = y0 + j * h, e = c + h, m: V = [a + w / 2, c + h / 2, z + d], t = rng.r(0.95, 1.02);
    g.m(K.coat, scaleHex(0xc6c9cd, t), 0, 0.45); tri([a, c, z], [b, c, z], m, 0.9);
    g.m(K.coat, scaleHex(0xd8dadd, t), 0, 0.45); tri([b, c, z], [b, e, z], m, 1);
    g.m(K.coat, scaleHex(0xf0f1f2, t), 0, 0.45); tri([b, e, z], [a, e, z], m, 1);
    g.m(K.coat, scaleHex(0xe4e6e8, t), 0, 0.45); tri([a, e, z], [a, c, z], m, 1);
  }
}

/** Band of teal glazing set back behind the cladding, with modelled mullions. */
function glazing(g: G, x0: number, y0: number, x1: number, y1: number, z: number, dep: number, rng: Rng) {
  const k = z - dep;
  g.m(K.coat, 0xb4b7ba, 0, 0.5);
  g.quad([x0, y0, z], [x0, y0, k], [x0, y1, k], [x0, y1, z], 0.7, 0.6); g.quad([x1, y0, k], [x1, y0, z], [x1, y1, z], [x1, y1, k], 0.7, 0.6);
  g.under(x0, k, x1, z, y1, 0.4); g.top(x0, k, x1, z, y0, 0.9);
  const n = Math.max(1, Math.round((x1 - x0) / 1.6)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, lean = rng.r(-0.03, 0.03);
    g.m(K.teal, scaleHex(0x5f9e9a, rng.r(0.85, 1.05)), 0, rng.next());
    g.quad([a, y0, k], [a + w, y0, k + lean], [a + w, y1, k + lean + 0.02], [a, y1, k + 0.02], 1, 0.6);
  }
  g.m(K.metal, 0x56625f, 0, 0.5);
  for (let i = 0; i <= n; i++) g.bx(x0 + i * w - 0.05, y0, k, x0 + i * w + 0.05, y1, k + 0.16, 32 | 12);
  g.bx(x0, y0 + (y1 - y0) * 0.72, k, x1, y0 + (y1 - y0) * 0.72 + 0.08, k + 0.14, 32 | 3);
}

/** One face of Havelock II's podium: faceted skin around a recessed glass band. */
export function cladFace(g: G, x0: number, x1: number, y0: number, y1: number, z: number, inset: number, rich: boolean, seed: number) {
  const rng = new Rng(seed), p = rich ? 0.6 : 0.75, a = x0 + inset, b = x1 - inset, c = y0 + 2.0, d = y1 - 2.2;
  facets(g, x0, y0, x1, c, z, p, rng); facets(g, x0, d, x1, y1, z, p, rng);
  facets(g, x0, c, a, d, z, p, rng); facets(g, b, c, x1, d, z, p, rng);
  glazing(g, a, c, b, d, z, 0.6, rng);
  g.m(K.coat, 0xd0d2d4, 0, 0.5); g.bx(x0 - 0.05, y1, z - 0.6, x1 + 0.05, y1 + 0.25, z + 0.1, 32);
}

/** Ground floor under the podium: shopfronts between pale piers. */
export function shopBase(g: G, x0: number, x1: number, h: number, z: number, seed: number) {
  const rng = new Rng(seed), n = Math.max(1, Math.round((x1 - x0) / 6)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w;
    g.m(K.glass, i % 3 === 1 ? 0x4a5a58 : 0x5a6e6c, 0, 0.7); g.panel(a + 0.4, 0.2, a + w - 0.4, h - 0.7, z, 0.9, 0.5);
    g.m(K.metal, 0x34383a, 0, 0.5); for (let q = 1; q < 4; q++) g.bx(a + (q * w) / 4 - 0.04, 0.2, z, a + (q * w) / 4 + 0.04, h - 0.7, z + 0.1, 32 | 12);
    g.m(K.coat, rng.pick([0x8a3a30, 0x3a4a5a, 0xb8b4aa, 0x4a6a50]), 0, 0.5); g.bx(a + 0.6, h - 0.65, z, a + w - 0.6, h - 0.15, z + 0.15, 32);
  }
  g.m(K.concrete, 0xc8c6c0, 0, 0.7);
  for (let i = 0; i <= n; i++) g.bx(x0 + i * w - 0.4, -0.5, z - 0.2, x0 + i * w + 0.4, h, z + 0.5, 12, 0.7);
  g.bx(x0, h - 0.7, z - 0.2, x1, h, z + 0.02, 4);
  g.bx(x0, -0.5, z - 0.2, x1, 0.2, z + 0.2, 8);
}

/** Matte tiled slope from eave (a, b) up to ridge (d, c), with u along the eave. */
export function roofSlope(g: G, a: V, b: V, c: V, d: V, hex = 0x55595a) {
  const n = norm(cross(sub(b, a), sub(d, a))), w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  g.m(K.roof, hex, 0, 1);
  const i = g.v(a[0], a[1], a[2], n[0], n[1], n[2], 0, 0); g.v(b[0], b[1], b[2], n[0], n[1], n[2], w, 0); g.v(c[0], c[1], c[2], n[0], n[1], n[2], w, h); g.v(d[0], d[1], d[2], n[0], n[1], n[2], 0, h);
  g.quadIdx(i, i + 1, i + 2, i + 3);
  const lo = (p: V): V => [p[0], p[1] - 0.12, p[2]];
  g.m(K.timber, 0x2a201c, 0, 0.9); g.quad(lo(b), lo(a), lo(d), lo(c), 0.5, 0.4); g.quad(lo(a), lo(b), b, a, 0.6, 0.6);
}

/** Covered walkway on dark timber posts under a ribbed tile roof, along +x of the current frame. */
export function tiledWalk(g: G, L: number, w: number, h: number, rich: boolean) {
  const n = Math.max(1, Math.round(L / 2.4)), hw = w / 2, rise = 0.8, e = hw + 0.4;
  const post = (i: number) => 0.2 + ((L - 0.4) * i) / n;
  g.m(K.concrete, 0xa8a49c, 0, 0.7); g.bx(0, -0.5, -hw - 0.1, L, 0.2, hw + 0.1, 8, 0.7);
  g.m(K.timber, 0x3a2a22, 0, 0.7);
  for (let i = 0; i <= n; i++) {
    const x = post(i);
    for (const z of [-hw + 0.15, hw - 0.15]) g.box(x, 0.2, z, 0.24, h - 0.2, 0.24, 12, 0.7);
    g.bx(x - 0.08, h - 0.25, -hw, x + 0.08, h, hw);
  }
  for (const z of [-hw + 0.15, hw - 0.15]) g.bx(0, h - 0.32, z - 0.1, L, h, z + 0.1);
  g.bx(-0.3, h - 0.12, e - 0.1, L + 0.3, h, e);
  g.m(K.concrete, 0x6a6660, 0, 0.7);
  for (let i = 0; i <= n; i++) for (const z of [-hw + 0.15, hw - 0.15]) g.box(post(i), 0.2, z, 0.34, 0.25, 0.34);
  // Low stainless railings between the posts on the road side, leaving the last bay open.
  g.m(K.metal, 0xb0b4b6, 0, 0.5);
  const rz = hw - 0.15;
  for (let i = 0; i < n - 1; i++) {
    const a = post(i) + 0.3, b = post(i + 1) - 0.3;
    g.bx(a, 1.1, rz - 0.025, b, 1.15, rz + 0.025); g.bx(a, 0.35, rz - 0.02, b, 0.39, rz + 0.02);
    for (const x of [a, b]) g.bx(x - 0.025, 0.2, rz - 0.025, x + 0.025, 1.15, rz + 0.025, 12);
    for (let x = a + 0.25; x < b - 0.1; x += rich ? 0.2 : 0.3) { g.panel(x - 0.015, 0.39, x + 0.015, 1.1, rz); g.back(x - 0.015, 0.39, x + 0.015, 1.1, rz); }
  }
  for (const sd of [-1, 1]) {
    const A: V = [-0.3, h, sd * e], B: V = [L + 0.3, h, sd * e], C: V = [L + 0.3, h + rise, 0], D: V = [-0.3, h + rise, 0];
    if (sd > 0) roofSlope(g, A, B, C, D, 0x5a625c); else roofSlope(g, B, A, D, C, 0x5a625c);
    // Tile rolls down the slope, with glazed green ends.
    const step = rich ? 0.3 : 0.4;
    for (let x = -0.2; x < L + 0.25; x += step) {
      const y0 = h + 0.02, y1 = h + rise + 0.02, z0 = sd * e, r = 0.1;
      const q = (o0: number, u0: number, o1: number, u1: number) => (sd > 0 ? g.quad([x + o0, y0 + u0, z0], [x + o1, y0 + u1, z0], [x + o1, y1 + u1, 0], [x + o0, y1 + u0, 0]) : g.quad([x + o1, y0 + u1, z0], [x + o0, y0 + u0, z0], [x + o0, y1 + u0, 0], [x + o1, y1 + u1, 0]));
      g.m(K.roof, 0x5c625c, 0, 0); q(-r, 0, 0, 0.09); g.m(K.roof, 0x474c48, 0, 0); q(0, 0.09, r, 0);
      if (sd > 0) { g.m(K.flat, 0x3e5a48, 0, 0.8); g.panel(x - 0.09, h - 0.08, x + 0.09, h + 0.08, e + 0.01); }
    }
  }
  // Closed gable ends.
  g.m(K.timber, 0x2e221c, 0, 0.9);
  g.tri([L, h, e - 0.3], [L, h, -e + 0.3], [L, h + rise - 0.1, 0]); g.tri([0, h, -e + 0.3], [0, h, e - 0.3], [0, h + rise - 0.1, 0]);
  g.m(K.roof, 0x6e6a5c, 0, 0); g.bx(-0.35, h + rise - 0.05, -0.14, L + 0.35, h + rise + 0.16, 0.14);
  // Small floodlight on the ridge.
  const fx = L * 0.62, fy = h + rise + 0.16;
  g.m(K.flat, 0x222426, 0, 0.8); g.bx(fx - 0.02, fy, -0.02, fx + 0.02, fy + 0.25, 0.02, 12); g.bx(fx - 0.16, fy + 0.22, -0.06, fx + 0.16, fy + 0.46, 0.06);
  g.m(K.lamp, 0xfff0d8, 2); g.back(fx - 0.13, fy + 0.25, fx + 0.13, fy + 0.43, -0.07);
}

const lobe = (u: number) => {
  const a = Math.abs(u);
  return a < 0.32 ? 1 - (a / 0.32) ** 2 * 0.22 : a < 0.68 ? 0.74 - ((a - 0.5) / 0.18) ** 2 * 0.18 : 0.52 - ((a - 0.84) / 0.16) ** 2 * 0.2;
};

/** Gable wall drawn as one surface from the ground to its scalloped crest, with a raised gold moulding. `under` is the height shaded by a canopy before it. */
export function gableWall(g: G, half: number, h: number, rise: number, rich: boolean, crestOnly = false, under = 0) {
  const n = rich ? 48 : 32, base = crestOnly ? h - 0.5 : -0.5, top = (u: number) => h + 0.8 + lobe(u) * (rise + 0.8);
  g.m(K.lime, 0xe4e3de, 0, 1);
  for (let i = 0; i < n; i++) {
    const u0 = -1 + (2 * i) / n, u1 = -1 + (2 * (i + 1)) / n, a = u0 * half, b = u1 * half, ya = top(u0), yb = top(u1);
    const v = (x: number, y: number, ao: number, s = 1) => g.v(x, y, s > 0 ? 0 : -0.5, 0, 0, s, x, y, ao);
    const lo = crestOnly ? 1 : 0.6, mid = crestOnly ? base : under || 1.5;
    if (!crestOnly) {
      g.m(K.lime, 0xe4e3de, 0, under ? 0.62 : 1);
      g.quadIdx(v(a, base, lo), v(b, base, lo), v(b, mid, 1), v(a, mid, 1));
      g.m(K.lime, 0xe4e3de, 0, 1);
    }
    g.quadIdx(v(a, mid, 1), v(b, mid, 1), v(b, yb - 1.0, 1), v(a, ya - 1.0, 1));
    g.quadIdx(v(a, ya - 1.0, 1), v(b, yb - 1.0, 1), v(b, yb, 0.7), v(a, ya, 0.7));
    g.quadIdx(v(b, Math.max(base, h - 1), 1, -1), v(a, Math.max(base, h - 1), 1, -1), v(a, ya, 1, -1), v(b, yb, 1, -1));
  }
  for (const s of [-1, 1]) { const x = s * half, y = top(s); if (s > 0) g.quad([x, base, 0], [x, base, -0.5], [x, y, -0.5], [x, y, 0]); else g.quad([x, base, -0.5], [x, base, 0], [x, y, 0], [x, y, -0.5]); }
  for (let i = 0; i < n; i++) {
    const u0 = -1 + (2 * i) / n, u1 = -1 + (2 * (i + 1)) / n, a = u0 * half, b = u1 * half, ya = top(u0), yb = top(u1);
    const band = (o0: number, o1: number, z: number) => { g.quad([a, ya + o0, z], [b, yb + o0, z], [b, yb + o1, z], [a, ya + o1, z]); g.quad([a, ya + o0, 0], [b, yb + o0, 0], [b, yb + o0, z], [a, ya + o0, z], 0.5, 0.5); };
    g.m(K.flat, 0x4a4c4c, 0, 1); band(-0.05, 0.22, 0.22); g.quad([a, ya + 0.22, 0.22], [b, yb + 0.22, 0.22], [b, yb + 0.22, -0.7], [a, ya + 0.22, -0.7]);
    g.m(K.gilt, 0xc09a40, 0, 0.35); band(-0.32, -0.08, 0.14);
    g.m(K.flat, 0x3a2e22, 0, 0.7); band(-0.42, -0.32, 0.08);
    g.m(K.gilt, 0xb08a3c, 0, 0.35); band(-0.54, -0.42, 0.1);
  }
  // Scroll finials at the shoulders.
  g.m(K.gilt, 0xb08a3c, 0, 0.35);
  for (const s of [-1, 1]) for (const u of [0.7, 0.97]) g.box(s * u * half, top(u) + 0.15, -0.2, 0.3, 0.5, 0.3);
}

/** Plastered wall face with continuous uv. */
export function limeWall(g: G, x0: number, y0: number, x1: number, y1: number, z: number) {
  g.m(K.lime, 0xe4e3de, 0, 1);
  if (y0 < 1) { face(g, x0, y0, x1, 1.5, z, 0.6, 1); y0 = 1.5; }
  face(g, x0, y0, x1, y1 - 0.8, z); face(g, x0, y1 - 0.8, x1, y1, z, 1, 0.7);
}

/** Entrance front of the gate hall, centred on x = 0: a deep porch on stone columns under a tiled eave. */
export function gateFront(g: G, half: number, h: number, plaque: Rect, rich: boolean) {
  const P = 2.6, o = half - 1.3;
  limeWall(g, -half, -0.5, -o, h, 0); limeWall(g, o, -0.5, half, h, 0);
  g.m(K.lime, 0xd8d6d0, 0, 1);
  g.quad([-o, -0.5, 0], [-o, -0.5, -P], [-o, h, -P], [-o, h, 0], 0.6, 0.6); g.quad([o, -0.5, -P], [o, -0.5, 0], [o, h, 0], [o, h, -P], 0.6, 0.6);
  g.panel(-o, -0.5, o, h, -P, 0.6, 0.55);
  g.m(K.timber, 0x2e2420, 0, 0.7); g.under(-o, -P, o, 0, h - 0.4, 0.5);
  g.m(K.concrete, 0x5a5856, 0, 0.7); g.bx(-o, -0.5, -P, o, 0.35, 0.2, 8); g.bx(-2.4, -0.5, 0.2, 2.4, 0.17, 0.6, 8);
  // Plinths at the feet of the end walls.
  for (const s of [-1, 1]) g.m(K.lime, 0xdcdad4, 0, 1).bx(s * (half - 0.65) - 0.75, -0.5, -0.2, s * (half - 0.65) + 0.75, 1.2, 0.15, 8, 0.7);
  // Doors, plaque and side openings.
  g.m(K.timber, 0x2a201c, 0, 0.7); g.bx(-1.5, 0.35, -P, 1.5, 3.9, -P + 0.08, 32);
  g.m(K.timber, 0x3e302a, 0, 0.7);
  for (const s of [-1, 1]) for (let j = 0; j < 3; j++) g.bx(s * 0.75 - 0.5, 0.7 + j * 1.05, -P + 0.08, s * 0.75 + 0.5, 1.5 + j * 1.05, -P + 0.14, 32);
  g.m(K.concrete, 0x6e6c68, 0, 0.7); g.bx(-1.9, 0.35, -P, -1.5, 4.2, -P + 0.3, 32); g.bx(1.5, 0.35, -P, 1.9, 4.2, -P + 0.3, 32); g.bx(-1.9, 3.9, -P, 1.9, 4.2, -P + 0.3, 32);
  g.m(K.flat, 0x1a1614, 0, 0.6); g.bx(-2.3, 4.3, -P, 2.3, 5.5, -P + 0.15, 32);
  g.img(plaque, 0.3, K.sign); g.panel(-2.2, 4.38, 2.2, 5.42, -P + 0.17);
  for (const s of [-1, 1]) for (const y of [1.6, 4.6]) {
    const x = s * (o - 1.3);
    g.m(K.timber, 0x2e2420, 0, 0.7); g.panel(x - 0.6, y, x + 0.6, y + 0.9, -P + 0.03);
    g.m(K.lime, 0xcfcfc8, 0, 1); g.bx(x - 0.72, y - 0.12, -P, x + 0.72, y, -P + 0.18, 32); g.bx(x - 0.72, y + 0.9, -P, x + 0.72, y + 1.02, -P + 0.18, 32);
  }
  // Stone columns and beams.
  for (const s of [-1, 1]) {
    const x = s * 2.3;
    g.m(K.concrete, 0x77756f, 0, 0.7); g.box(x, 0.35, -0.5, 0.8, 0.6, 0.8, 8, 0.7); g.cyl(x, 0.95, -0.5, 0.3, h - 1.6, 12, 0.27, false);
    g.m(K.flat, 0xb02a20, 0.15, 0.6); g.ball(s * (o - 1.3), 4.0, -0.9, 0.6, 12, 0.7);
    g.m(K.flat, 0x222222, 0, 0.7); g.bx(s * (o - 1.3) - 0.02, 4.4, -0.92, s * (o - 1.3) + 0.02, h - 0.4, -0.88, 12);
  }
  g.m(K.timber, 0x3a2c26, 0, 0.7); g.bx(-o, h - 0.8, -0.75, o, h - 0.3, -0.25);
  // Deep tiled roof over the porch, with tile rolls.
  const r0 = -o - 0.5, r1 = o + 0.5, ey = h - 0.5, ez = 1.3, ty = h + 2.3, tz = -4.2;
  roofSlope(g, [r0, ey, ez], [r1, ey, ez], [r1, ty, tz], [r0, ty, tz]);
  for (let x = r0 + 0.15; x < r1 - 0.1; x += rich ? 0.32 : 0.48) {
    g.m(K.roof, 0x56595b, 0, 0); g.quad([x - 0.1, ey, ez + 0.05], [x, ey + 0.1, ez + 0.05], [x, ty + 0.1, tz], [x - 0.1, ty, tz]);
    g.m(K.roof, 0x424547, 0, 0); g.quad([x, ey + 0.1, ez + 0.05], [x + 0.1, ey, ez + 0.05], [x + 0.1, ty, tz], [x, ty + 0.1, tz]);
  }
  g.m(K.roof, 0x3e4042, 0, 0); g.bx(r0, ty - 0.15, tz - 0.25, r1, ty + 0.18, tz + 0.1);
}

/** Cladding of the Central box: a jointed skin inside a raised edge trim, sized to read from across the junction. */
export function cladBox(g: G, f: Xf, w: number, y0: number, y1: number) {
  g.in(f, () => {
    // uv in whole panels, so the grid meets the corners.
    const u = Math.max(1, Math.round(w / 1.4)) * 1.4, v = Math.max(1, Math.round((y1 - y0) / 1.8)) * 1.8;
    g.m(K.jointed, 0xdfe2e3, 0, 0.6);
    const i = g.v(0, y0, 0, 0, 0, 1, 0, 0); g.v(w, y0, 0, 0, 0, 1, u, 0); g.v(w, y1, 0, 0, 0, 1, u, v); g.v(0, y1, 0, 0, 0, 1, 0, v);
    g.quadIdx(i, i + 1, i + 2, i + 3);
    g.m(K.coat, 0xd6d9da, 0, 0.55);
    g.bx(-0.12, y1 - 0.25, -0.3, w + 0.12, y1 + 0.15, 0.12, 32 | 8); g.bx(-0.12, y0 - 0.1, -0.3, w + 0.12, y0 + 0.25, 0.12, 32);
  });
}
