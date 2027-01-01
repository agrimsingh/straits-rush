// Hardware of the air course and its landing: gates, lift fans, streamers, pontoons and buoys.
import { CLOTH, LAMP, METAL, PAINT, PLASTIC, PRINT, RUBBER, UP, Xf, add, cross, mul, norm, tone, type Pen, type V3 } from './geo';
import { ALU, BLACK, DARK, WHITE, cable, galv, steel } from './props';

const TAU = Math.PI * 2;
export interface Livery { col: number; lamp: number; skin: string; sign?: string; lead?: boolean; /** Angle around the ring at which its fittings hang, or null for none. */ hang?: number | null }

/** Pale painted steel, after the white structures around the bay. */
export const SHELL = 0xd9d8d2;
const shell = (g: Pen) => g.m(PAINT, SHELL, 0.5, 0.1);

/** Frame standing level at p with its front along (fx, fz). */
export const level = (p: V3, f: Xf) => { const z = norm([f.z[0], 0, f.z[2]]); return Xf.facing(p, z[0], z[2]); };

/** Aluminium truss stock, kept bright against the sky. */
export const bright = (g: Pen) => g.m(METAL, 0xc8cbce, 0.5, 0.35);

/** Ducted lift fan about local y: a shroud, a hub on stators and a rotor. */
export function fan(g: Pen, R: number, col: number, blades = 5) {
  const f = g.f, H = R * 0.4, seg = g.n(R > 2 ? 28 : 16, R > 2 ? 14 : 8), t = R * 0.12;
  g.m(PAINT, 0xc4c5c2, 0.5).lathe([[R, -H], [R + t, -H * 0.8], [R + t * 1.2, H * 0.4], [R + t, H], [R, H * 1.05]], 0, 0, 0, seg, { ao: (v) => 0.75 + 0.25 * v });
  g.m(PAINT, col, 0.5).lathe([[R + t * 1.25, 0], [R + t * 1.25, H * 0.4]], 0, 0, 0, seg);
  g.m(PAINT, 0x55585c, 0.6).grid(seg, 1, (u, v) => f.p(Math.sin(u * TAU) * R, (v - 0.5) * 2 * H, Math.cos(u * TAU) * R), { hint: f.z, wrap: true, ao: (_u, v) => 0.6 + 0.4 * v });
  g.m(METAL, 0x8a8e92, 0.4, 0.6).lathe([[R * 0.12, -H * 1.3], [R * 0.24, -H * 0.6], [R * 0.24, H * 0.3], [R * 0.14, H * 0.8], [0.01, H]], 0, 0, 0, g.n(10, 6));
  const n = g.hi ? blades : 3;
  g.m(PAINT, 0x3a3c40, 0.5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.3, c = Math.cos(a), s = Math.sin(a), w = R * 0.14;
    const P = (r: number, o: number, h: number) => f.p(c * r - s * o, h, s * r + c * o);
    g.quad2(P(R * 0.2, -w, -w * 0.4), P(R * 0.97, -w * 0.7, -w * 0.2), P(R * 0.97, w * 0.7, w * 0.2), P(R * 0.2, w, w * 0.4));
  }
  if (g.hi) {
    g.m(METAL, DARK, 0.5, 0.5);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; g.beam(f.p(0, -H * 0.7, 0), f.p(Math.cos(a) * R, -H * 0.7, Math.sin(a) * R), R * 0.06, R * 0.1); }
    // Guard wires over the intake.
    if (R > 2) for (const k of [0.45, 0.7]) g.tube(Array.from({ length: 20 }, (_, i) => f.p(Math.cos((i / 20) * TAU) * R * k, H * 0.9, Math.sin((i / 20) * TAU) * R * k)), 0.03, 3, false, true);
  }
}

/** Lift pod: a pair of ducted fans on a short spar with a battery body between them. */
export function carrier(g: Pen, k: number, col: number) {
  const f = g.f;
  g.m(PAINT, 0xcfcfca, 0.5).lathe([[0.2 * k, -0.9 * k], [0.6 * k, -0.6 * k], [0.7 * k, 0.2 * k]], 0, 0, 0, g.n(12, 6));
  g.m(PAINT, col, 0.5).lathe([[0.7 * k, 0.2 * k], [0.5 * k, 0.6 * k], [0.01, 0.75 * k]], 0, 0, 0, g.n(12, 6));
  g.m(PAINT, 0x3a3c40, 0.5).beam(f.p(0, 0, -1.2 * k), f.p(0, 0, 1.2 * k), 0.3 * k, 0.3 * k, f.x);
  for (const s of [-1, 1]) g.in(f.at(0, 0.1 * k, s * 2.1 * k), () => fan(g, 1.15 * k, col, 5));
  g.m(LAMP, 0x70c090).cbox(0, -1.1 * k, 0, 0.25 * k, 0.2 * k, 0.25 * k, 0, true);
}

/** Open-rotor lift unit: four arms with slim propellers around a streamlined body. */
export function rotorUnit(g: Pen, k: number, col: number) {
  const f = g.f;
  shell(g).lathe([[0.1 * k, -0.7 * k], [0.55 * k, -0.4 * k], [0.65 * k, 0.1 * k], [0.4 * k, 0.5 * k], [0.01, 0.6 * k]], 0, 0, 0, g.n(12, 6), { sz: 1.5 });
  g.m(PAINT, col, 0.5).lathe([[0.67 * k, -0.05 * k], [0.67 * k, 0.15 * k]], 0, 0, 0, g.n(12, 6), { sz: 1.5 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8, x = Math.sin(a) * 1.9 * k, z = Math.cos(a) * 1.9 * k;
    g.m(PAINT, 0x4a4d52, 0.5).rod(f.p(0, 0, 0), f.p(x, 0.15 * k, z), 0.09 * k, 4);
    g.m(METAL, 0x6a6d70, 0.5, 0.5).rod(f.p(x, 0, z), f.p(x, 0.4 * k, z), 0.18 * k, 6, true);
    g.m(PAINT, 0x8e9194, 0.6);
    const r = 1.05 * k, y = 0.45 * k;
    for (const b of g.hi ? [a, a + 1.57] : [a]) {
      const c = Math.cos(b) * r, s = Math.sin(b) * r, w = 0.12;
      g.quad2(f.p(x - c - s * w, y, z - s + c * w), f.p(x + c - s * w, y, z + s + c * w), f.p(x + c + s * w, y, z + s - c * w), f.p(x - c + s * w, y, z - s - c * w));
    }
    if (g.hi) g.m(PAINT, SHELL).tube(Array.from({ length: 14 }, (_, j) => f.p(x + Math.cos((j / 14) * TAU) * r * 1.08, y, z + Math.sin((j / 14) * TAU) * r * 1.08)), 0.04 * k, 3, false, true);
  }
}

/** Small marker drone. */
export function marker(g: Pen, k: number, col: number) {
  const f = g.f;
  g.m(PAINT, 0xcfcfcb, 0.5).cbox(0, -0.15 * k, 0, 0.6 * k, 0.3 * k, 0.8 * k, 0.06 * k, true);
  g.m(LAMP, col).cbox(0, -0.3 * k, 0, 0.25 * k, 0.15 * k, 0.25 * k, 0, true);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8, x = Math.sin(a) * 0.9 * k, z = Math.cos(a) * 0.9 * k;
    g.m(PAINT, BLACK).beam(f.p(0, 0, 0), f.p(x, 0.05 * k, z), 0.08 * k, 0.08 * k, undefined, false);
    g.m(PAINT, 0x55585c, 0.6).lathe([[0.45 * k, 0], [0.45 * k, 0.03 * k], [0.01, 0.03 * k]], x, 0.12 * k, z, g.n(8, 5));
  }
}

/** Fabric tail streaming from p along d. */
export function streamer(g: Pen, p: V3, d: V3, L: number, w: number, c1: number, c2: number, ph = 0) {
  const t = norm(d), s = norm(cross(Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP, t)), n = cross(t, s), K = g.n(12, 4);
  const at = (u: number, v: number): V3 => {
    const wave = Math.sin(u * 11 + ph) * w * 0.9 * u, hw = w * (0.5 - 0.3 * u);
    return add(add(add(p, t, L * u), n, wave), s, (v - 0.5) * 2 * hw);
  };
  const parts = 3;
  for (let i = 0; i < parts; i++) g.m(CLOTH, i % 2 ? c2 : c1).grid(Math.max(1, K / 2), 1, (u, v) => at((i + u) / parts, v), { both: true });
}

/** Windsock body only, streaming from c along d. */
export function sock(g: Pen, c: V3, d: V3, L: number, c1: number, c2 = WHITE) {
  const t = norm(d), s = norm(cross(Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP, t)), u = cross(t, s), R = L * 0.14;
  const at = (q: number, a: number): V3 => {
    const r = R * (1 - 0.55 * q) * (1 + 0.06 * Math.sin(a * 4 + q * 8) * q);
    return add(add(add(c, t, L * q), s, Math.cos(a) * r + 0.06 * L * Math.sin(q * 5) * q), u, Math.sin(a) * r);
  };
  for (let i = 0; i < 5; i++) g.m(CLOTH, i % 2 ? c2 : c1).grid(g.n(10, 6), 1, (a, v) => at((i + v) / 5, a * TAU), { wrap: true, both: true, ao: (_a, v) => 0.85 + 0.15 * v });
}

/** What hangs under a gate: its name plate on the first of a route, otherwise a ballast case. */
function under(g: Pen, top: number, L: Livery) {
  if (L.hang === null) return;
  if (L.hang !== undefined) {
    const a = L.hang, f = g.f, x = Math.cos(a) * (top + 1.2), y = Math.sin(a) * (top + 1.2), w = 4.4, h = w / 3.15;
    g.m(PAINT, DARK, 0.6).box(x - w / 2 - 0.08, y - h / 2 - 0.08, -0.12, x + w / 2 + 0.08, y + h / 2 + 0.08, 0.1, 0.03, true);
    g.sign(L.sign!, PRINT).panel(x - w / 2, y - h / 2, x + w / 2, y + h / 2, 0.12);
    g.m(PAINT, 0x8a8d90).panel(x - w / 2, y - h / 2, x + w / 2, y + h / 2, -0.14, true);
    for (const s of [-1, 1]) bright(g).rod(f.p(Math.cos(a + s * 0.2) * (top - 0.2), Math.sin(a + s * 0.2) * (top - 0.2), 0), f.p(x + s * w * 0.3, y, -0.02), 0.08, 4);
    return;
  }
  const f = g.f;
  if (!L.sign) {
    g.m(PAINT, 0x5a5d61, 0.6).cbox(0, -top - 0.8, 0, 1.6, 0.7, 0.9, 0.08, true);
    g.m(PAINT, L.col).cbox(0, -top - 0.55, 0, 1.64, 0.18, 0.94);
    return;
  }
  const w = 5, h = w / 3.15, y = -top - 0.5, y0 = y - h;
  g.m(PAINT, DARK, 0.6).box(-w / 2 - 0.08, y0 - 0.08, -0.12, w / 2 + 0.08, y + 0.08, 0.1, 0.03, true);
  g.sign(L.sign, PRINT).panel(-w / 2, y0, w / 2, y, 0.12);
  g.m(PAINT, 0x8a8d90).panel(-w / 2, y0, w / 2, y, -0.14, true);
  for (const s of [-1, 1]) { const a = -Math.PI / 2 + s * 0.35; bright(g).rod(f.p(Math.cos(a) * (top - 0.1), Math.sin(a) * (top - 0.1), 0), f.p(s * w * 0.4, y, 0), 0.07, 4); }
}

/** Small lamp in a housing on the face of a gate. */
function lamp(g: Pen, r: number, a: number, z: number, col: number) {
  const f = g.f, c = Math.cos(a) * r, s = Math.sin(a) * r, k = g.n(0.24, 0.38);
  if (g.hi) g.m(PAINT, DARK).rod(f.p(c, s, z - 0.25), f.p(c, s, z), k * 1.3, 8, true);
  g.m(LAMP, col).rod(f.p(c, s, z), f.p(c, s, z + 0.06), k, g.n(8, 4), true);
}

/** Printed sleeve following an arc of a gate, reading left to right. */
function sleeve(g: Pen, name: string, r0: number, r1: number, am: number, half: number, z: number) {
  const f = g.f, flip = Math.sin(am) > -0.1;
  const at = (u: number, v: number, dz = 0) => {
    const a = am + (flip ? 1 - 2 * u : 2 * u - 1) * half, r = r0 + (flip ? 1 - v : v) * (r1 - r0);
    return f.p(Math.cos(a) * r, Math.sin(a) * r, z + dz + 0.04 * Math.sin(u * Math.PI));
  };
  g.sign(name, CLOTH).grid(g.n(6, 3), 1, (u, v) => at(u, v), { hint: f.z });
  g.m(CLOTH, 0xb8b8b2).grid(g.n(5, 2), 1, (u, v) => at(u, v, -0.03), { hint: mul(f.z, -1) });
}

/**
 * Open gate in the local xy plane: a ring of box truss around a padded inner band. Fabric bays fill
 * the lower half and two short stretches at the shoulders; the rest stays open. Returns the outer radius.
 */
export function trussGate(g: Pen, R: number, L: Livery) {
  const f = g.f, N = g.n(48, 24), D = 1.25, Z = 0.55, r0 = R + 0.7;
  const at = (r: number, a: number, z: number) => f.p(Math.cos(a) * r, Math.sin(a) * r, z);
  const loop = (r: number, z: number) => Array.from({ length: N }, (_, i) => at(r, (i / N) * TAU, z));
  const rad = g.n(0.11, 0.2);
  bright(g);
  for (const [r, z] of [[r0, Z], [r0, -Z], [r0 + D, Z], [r0 + D, -Z]] as const) g.tube(loop(r, z), rad, g.n(6, 3), false, true);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, b = ((i + 1) / N) * TAU, o = i % 2;
    for (const z of g.hi ? [Z, -Z] : [Z]) g.rod(at(o ? r0 : r0 + D, a, z), at(o ? r0 + D : r0, b, z), rad * 0.55, 3);
    g.rod(at(r0 + D, a, o ? Z : -Z), at(r0 + D, b, o ? -Z : Z), rad * 0.5, 3);
    if (g.hi && i % 3 === 0) { g.rod(at(r0 + D, a, -Z), at(r0 + D, a, Z), rad * 0.6, 3); g.rod(at(r0, a, Z), at(r0 + D, a, Z), rad * 0.6, 3); }
  }
  const K = 12;
  for (let k = 0; k < K; k++) {
    const a0 = (k / K) * TAU + 0.015, a1 = ((k + 1) / K) * TAU - 0.015, am = (a0 + a1) / 2;
    // Padded band around the opening.
    g.m(PLASTIC, k % 3 === 1 ? SHELL : L.col, 0.6);
    g.grid(g.n(4, 2), g.n(8, 4), (u, v) => {
      const b = v * TAU, e = 0.9 + 0.1 * Math.sin(u * Math.PI) ** 0.3;
      return at(R + 0.4 + Math.cos(b) * 0.42 * e, a0 - 0.01 + (a1 - a0 + 0.02) * u, Math.sin(b) * 0.7 * e);
    }, { hint: f.d(-Math.cos(am), -Math.sin(am), 0), ao: (u) => 0.85 + 0.15 * Math.sin(u * Math.PI) });
    const lowHalf = k >= 6, named = L.lead && (k === 8 || k === 9);
    if ((lowHalf && !named) || k === 1 || k === 4) {
      // Fabric stretched on the back chords, seen through the lacing.
      g.m(CLOTH, k % 2 ? SHELL : L.col, 0.8).grid(g.n(4, 2), 1, (u, v) => at(r0 + 0.05 + v * (D - 0.1), a0 + (a1 - a0) * u, -Z + 0.1), { hint: f.z, both: true, ao: (u) => 0.85 + 0.15 * Math.sin(u * Math.PI) });
    }
    lamp(g, R + 0.4, am, 0.78, L.lamp);
  }
  if (L.lead) sleeve(g, L.skin, r0 + 0.02, r0 + D, -Math.PI / 2, 0.32, Z + 0.14);
  if (g.hi) {
    g.m(METAL, 0x6a6d70, 0.5, 0.5);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; g.beam(at(r0 - 0.1, a, Z + 0.05), at(r0 + D + 0.15, a, Z + 0.05), 0.2, 0.3, f.d(-Math.sin(a), Math.cos(a), 0)); }
  }
  const top = r0 + D;
  under(g, top, L);
  return top;
}

/**
 * Gate of two white steel tubes wound about a coloured core and tied with struts, in the manner of the
 * helix footbridge beside the bay. Returns the outer radius.
 */
export function sparGate(g: Pen, R: number, L: Livery) {
  const f = g.f, N = g.n(72, 36), turns = 6, r = R + 0.75, A = 0.75, c = R + 0.45;
  const at = (q: number, a: number, z: number) => f.p(Math.cos(a) * q, Math.sin(a) * q, z);
  const helix = (a: number, ph: number) => at(r + 0.35 + Math.cos(a * turns + ph) * A * 0.8, a, Math.sin(a * turns + ph) * A * 1.2);
  const loop = (fn: (a: number) => V3) => Array.from({ length: N }, (_, i) => fn((i / N) * TAU));
  // Core tube carrying the route colour.
  g.m(PAINT, L.col, 0.55).tube(loop((a) => at(c, a, 0)), g.n(0.45, 0.6), g.n(10, 5), false, true);
  shell(g);
  for (const ph of [0, Math.PI]) g.tube(loop((a) => helix(a, ph)), g.n(0.22, 0.32), g.n(8, 4), false, true);
  g.m(METAL, 0xb4b8bc, 0.5, 0.4);
  const M = g.n(36, 18);
  for (let i = 0; i < M; i++) {
    const a = (i / M) * TAU;
    g.rod(at(c, a, 0), helix(a, i % 2 ? 0 : Math.PI), g.n(0.06, 0.1), 3);
    if (g.hi && i % 3 === 0) g.rod(helix(a, 0), helix(a, Math.PI), 0.06, 3);
  }
  // Collars and lamps.
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU + 0.26;
    if (k % 3 === 0) shell(g).tube([0, 1, 2, 3].map((i) => at(c, a + (i - 1.5) * 0.07, 0)), g.n(0.49, 0.64), g.n(10, 5), true);
    lamp(g, c, a, 0.62, L.lamp);
  }
  if (L.lead) sleeve(g, L.skin, r - 0.3, r + 1.0, -Math.PI / 2, 0.3, A * 1.2 + 0.3);
  const top = r + 0.35 + A * 0.8;
  under(g, top, L);
  return top;
}

/** Tapered white steel mast from a to b. */
export function spar(g: Pen, a: V3, b: V3, r0: number, r1: number) {
  shell(g).rod(a, b, r0, g.n(10, 5), true, r1);
}

/** Floating pontoon: grey moulded floats under a grated deck with fenders. Deck top at `h`. */
export function pontoon(g: Pen, w: number, d: number, h = 0.7, col = 0x55595d) {
  const f = g.f, x = w / 2, z = d / 2;
  g.m(PLASTIC, col, 0.65).box(-x + 0.1, -0.5, -z + 0.1, x - 0.1, h - 0.15, z - 0.1, 0.05);
  if (g.hi) {
    g.m(PLASTIC, tone(col, 1.2), 0.65);
    for (let i = -x + 0.6; i < x; i += 1.2) for (const s of [-1, 1]) g.cbox(i, -0.3, s * (z - 0.08), 1.0, h, 0.12, 0.04);
    for (let i = -z + 0.6; i < z; i += 1.2) for (const s of [-1, 1]) g.cbox(s * (x - 0.08), -0.3, i, 0.12, h, 1.0, 0.04);
  }
  g.m(METAL, ALU, 0.5, 0.6).box(-x, h - 0.18, -z, x, h - 0.03, z);
  const n = g.hi ? Math.max(1, Math.round(d / 1.6)) : 1;
  g.sign('grating', PRINT, 0xffffff, 0.7);
  for (let i = 0; i < n; i++) {
    const z0 = z - 0.08 - ((d - 0.16) * i) / n, z1 = z0 - (d - 0.16) / n + 0.03;
    g.quad(f.p(-x + 0.08, h, z0), f.p(x - 0.08, h, z0), f.p(x - 0.08, h, z1), f.p(-x + 0.08, h, z1), UP);
  }
  if (g.hi) {
    g.m(RUBBER, 0x2a2a2c);
    for (let i = -x + 1; i < x; i += 2) g.rod(f.p(i, 0.05, z + 0.12), f.p(i, h - 0.1, z + 0.12), 0.14, 6, true);
    g.m(METAL, DARK); for (const i of [-1, 1]) for (const j of [-1, 1]) g.cbox(i * (x - 0.3), h, j * (z - 0.3), 0.3, 0.12, 0.12);
  }
}

/** Guard rail around a rectangle at height y. */
export function guard(g: Pen, w: number, d: number, y: number) {
  const f = g.f, C = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const;
  galv(g);
  for (let k = 0; k < 4; k++) {
    const [ax, az] = C[k]!, [bx, bz] = C[(k + 1) % 4]!, n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2));
    for (let i = 0; i < n; i++) g.rod(f.p(ax + ((bx - ax) * i) / n, y, az + ((bz - az) * i) / n), f.p(ax + ((bx - ax) * i) / n, y + 1.1, az + ((bz - az) * i) / n), 0.035, 4);
    for (const h of g.hi ? [0.55, 1.1] : [1.1]) g.rod(f.p(ax, y + h, az), f.p(bx, y + h, bz), 0.03, 4);
  }
}

/** Tapering lattice mast from y0 to y1. */
export function lattice(g: Pen, y0: number, y1: number, w0: number, w1: number, c1: number, c2 = WHITE) {
  const f = g.f, n = Math.max(2, Math.round((y1 - y0) / (g.hi ? 2.2 : 4.4)));
  const P = (i: number, k: number): V3 => { const t = i / n, w = (w0 + (w1 - w0) * t) / 2; return f.p((k === 0 || k === 3 ? -1 : 1) * w, y0 + (y1 - y0) * t, (k < 2 ? 1 : -1) * w); };
  const r = Math.max(0.05, w0 * 0.035) * g.n(1, 1.6);
  for (let i = 0; i < n; i++) {
    steel(g, Math.floor((i * 5) / n) % 2 ? c2 : c1);
    for (let k = 0; k < 4; k++) {
      g.rod(P(i, k), P(i + 1, k), r, g.n(5, 3));
      g.rod(P(i + 1, k), P(i + 1, (k + 1) % 4), r * 0.6, 3);
      g.rod(P(i, k), P(i + 1, (k + 1) % 4), r * 0.5, 3);
      if (g.hi) g.rod(P(i, (k + 1) % 4), P(i + 1, k), r * 0.5, 3);
    }
  }
}

/** Navigation buoy with a topmark and a lamp. */
export function buoy(g: Pen, k: number, col: number) {
  const f = g.f, seg = g.n(14, 8);
  g.m(PLASTIC, col, 0.6).lathe([[1.0 * k, -0.4], [1.05 * k, 0.5 * k], [0.9 * k, 0.8 * k], [0.4 * k, 0.95 * k]], 0, 0, 0, seg, { ao: (v) => 0.6 + 0.4 * v });
  g.m(RUBBER, 0x2e2f32).lathe([[1.1 * k, 0.15 * k], [1.1 * k, 0.35 * k]], 0, 0, 0, seg);
  steel(g, col);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; g.rod(f.p(Math.cos(a) * 0.45 * k, 0.9 * k, Math.sin(a) * 0.45 * k), f.p(Math.cos(a) * 0.18 * k, 2.8 * k, Math.sin(a) * 0.18 * k), 0.05 * k, 4); }
  g.m(PAINT, col).lathe([[0.42 * k, 1.5 * k], [0.3 * k, 2.5 * k]], 0, 0, 0, seg);
  g.m(PAINT, WHITE).lathe([[0.385 * k, 1.85 * k], [0.35 * k, 2.15 * k]], 0, 0, 0, seg);
  g.m(LAMP, 0xe8b860).lathe([[0.14 * k, 2.8 * k], [0.14 * k, 3.05 * k], [0.01, 3.15 * k]], 0, 0, 0, 6);
}

/** Plain cylindrical marker float. */
export function float(g: Pen, R: number, H: number, col: number) {
  const seg = g.n(14, 8);
  g.m(PLASTIC, col, 0.6).lathe([[R, -0.3], [R, H * 0.8], [R * 0.85, H * 0.95], [R * 0.3, H], [0.01, H]], 0, 0, 0, seg, { ao: (v) => 0.6 + 0.4 * v });
  g.m(PAINT, WHITE).lathe([[R * 1.02, H * 0.5], [R * 1.02, H * 0.68]], 0, 0, 0, seg);
  g.m(METAL, DARK).lathe([[0.06, 0], [0.06, 0.2], [0.01, 0.22]], 0, H, 0, 5);
}
