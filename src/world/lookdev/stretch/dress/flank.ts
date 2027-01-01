// Finished side elevations for the corner shophouses on Trengganu Street: arched windows set in deep
// reveals, pilasters and mouldings, and an awning over tables on the pavement.
import { M, S, scaleHex, type G, type V, type Xf } from './geo';
import { aframe, awning, chair, table } from './props';
import type { Site } from './site';

const WOOD = 0x3a2c24;
export interface FlankStyle { wall: number; trim: number; shut: number; awn: number; seed: number; pilaster?: number }
const CORNICE: [number, number][] = [[0, 0], [0.06, 0], [0.06, 0.08], [0.14, 0.14], [0.22, 0.17], [0.22, 0.28], [0, 0.32]];
const BAND: [number, number][] = [[0, 0], [0.06, 0.02], [0.1, 0.08], [0.1, 0.16], [0, 0.2]];
type Hole = [number, number, number, number];

function skin(g: G, x0: number, x1: number, y0: number, y1: number, z: number, holes: Hole[]) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
    let y = y0;
    for (const h of [...holes.filter((q) => q[0] < m && q[1] > m).sort((p, q) => p[2] - q[2]), [0, 0, y1, y1]]) {
      const n = Math.ceil((h[2] - y) / 1.4 - 1e-3);
      for (let k = 0; k < n; k++) {
        const ya = y + ((h[2] - y) * k) / n, yb = y + ((h[2] - y) * (k + 1)) / n, ao = (v: number) => 0.7 + 0.3 * Math.min(1, Math.max(0, v) / 1.2);
        g.quadW(g.f.p(a, ya, z), g.f.p(b, ya, z), g.f.p(b, yb, z), g.f.p(a, yb, z), ao(ya), ao(yb), [a, ya, b, ya, b, yb, a, yb]);
      }
      y = Math.max(y, h[3]);
    }
  }
}

/** Reveals, spandrels and a moulded surround for an opening whose face is at `z` and back at `z - d`. */
function opening(g: G, [a, b, s0, s1]: Hole, z: number, d: number, rise: number, { wall: WALL, trim: TRIM }: FlankStyle) {
  const cx = (a + b) / 2, r = (b - a) / 2, spring = s1 - rise, n = g.q < 0.7 ? 8 : 12;
  g.m(M.plaster, scaleHex(WALL, 0.92));
  g.quad([a, s0, z], [a, s0, z - d], [a, spring, z - d], [a, spring, z], 0.75, 0.75);
  g.quad([b, s0, z - d], [b, s0, z], [b, spring, z], [b, spring, z - d], 0.75, 0.75);
  const P = (i: number, k: number, zz: number): V => { const t = Math.PI - (i / n) * Math.PI; return [cx + Math.cos(t) * (r + k), spring + Math.sin(t) * (rise + k), zz]; };
  for (let i = 0; i < n; i++) {
    const p = P(i, 0, z), q = P(i + 1, 0, z);
    g.m(M.plaster, WALL).quad(p, q, [q[0], s1, z], [p[0], s1, z]);
    g.quad(P(i, 0, z - d), P(i + 1, 0, z - d), q, p, 0.55, 0.7);
    g.m(M.plaster, TRIM);
    g.quad(P(i, 0, z + 0.07), P(i + 1, 0, z + 0.07), P(i + 1, 0.14, z + 0.07), P(i, 0.14, z + 0.07));
    g.quad(P(i, 0.14, z + 0.07), P(i + 1, 0.14, z + 0.07), P(i + 1, 0.14, z), P(i, 0.14, z));
    g.quad(P(i, 0, z), P(i + 1, 0, z), P(i + 1, 0, z + 0.07), P(i, 0, z + 0.07), 0.8, 0.8);
  }
  g.bx(cx - 0.09, s1 - 0.04, z, cx + 0.09, s1 + 0.24, z + 0.11, 32);
  g.bx(a - 0.14, s0, z, a, spring, z + 0.06, 32 | 8); g.bx(b, s0, z, b + 0.14, spring, z + 0.06, 32 | 8);
  for (const x of [a - 0.07, b + 0.07]) g.bx(x - 0.11, spring - 0.1, z, x + 0.11, spring + 0.02, z + 0.1, 32);
}

function leaf(g: G, w: number, h: number, SHUT: number) {
  g.m(S.shutter, SHUT).bx(0, 0, -0.02, w, h, 0.02);
  g.m(M['timber-painted'], scaleHex(SHUT, 0.85));
  g.bx(0, 0, -0.035, 0.06, h, 0.035); g.bx(w - 0.06, 0, -0.035, w, h, 0.035);
  for (const y of [0, h * 0.47, h - 0.08]) g.bx(0.06, y, -0.035, w - 0.06, y + 0.08, 0.035, 3);
}

/**
 * `f` sits on the middle of the shell wall with +z outward. The wall runs from -L to L and the street corner is at
 * `corner` * L. `room(x)` is the free pavement in front at x.
 */
export function flank(site: Site, f: Xf, L: number, GF: number, FH: number, floors: number, sign: number, room: (x: number) => number, st: FlankStyle, corner = 1) {
  site.seed(st.seed); const r = site.rng;
  const { wall: WALL, trim: TRIM, shut: SHUT } = st, top = GF + FH * floors;
  const g = site.g('facade'); g.f = f;
  const Z = 0.3, D = 0.28, B = Z - D;
  const n = Math.max(3, Math.round((2 * L) / 2.2)), bay = (2 * L) / n, cx = (i: number) => -L + bay * (i + 0.5);

  const up: Hole[] = [];
  for (let fl = 0; fl < floors; fl++) for (let i = 0; i < n; i++) up.push([cx(i) - 0.5, cx(i) + 0.5, GF + fl * FH + 0.85, GF + (fl + 1) * FH - 0.6]);
  const doors = new Set([1, n - 2]);
  const low: Hole[] = Array.from({ length: n }, (_, i) => (doors.has(i) ? [cx(i) - 0.65, cx(i) + 0.65, 0.15, 2.95] : [cx(i) - 0.55, cx(i) + 0.55, 0.85, 2.95]));
  g.m(M.plaster, WALL);
  skin(g, -L, L, -0.3, GF, Z, low); skin(g, -L, L, GF, top, Z, up);
  // Close the ends of the added skin.
  g.bx(-L, -0.3, 0, L, top, Z, 16 | 32 | 8);

  up.forEach((h, i) => {
    const [a, b, s0, s1] = h, rise = 0.5, lh = s1 - s0 - rise, c = (a + b) / 2, y0 = s0 - 0.85;
    opening(g, h, Z, D, rise, st);
    g.m(S.room, 0xffd0a0, i % 4 === 1 ? 1.6 : 0.05, 40 + (i % 4) + r.r(0.05, 0.95)).panel(a, s0, b, s1, B);
    g.m(M['timber-painted'], WOOD);
    g.bx(c - 0.03, s0, B, c + 0.03, s1, B + 0.06, 32); g.bx(a, s0 + lh - 0.05, B, b, s0 + lh + 0.02, B + 0.06, 32);
    if (i % 3 === 2) {
      g.in(f.at(a, s0, Z - 0.12), () => leaf(g, 0.5, lh, SHUT)); g.in(f.at(c, s0, Z - 0.12), () => leaf(g, 0.5, lh, SHUT));
    } else {
      const ang = r.r(2.3, 2.9);
      g.in(f.at(a - 0.02, s0, Z + 0.1, -ang), () => leaf(g, 0.5, lh, SHUT));
      g.in(f.at(b + 0.02, s0, Z + 0.1, Math.PI + ang), () => leaf(g, 0.5, lh, SHUT));
    }
    g.m(M.plaster, TRIM).bx(a - 0.22, s0 - 0.12, B, b + 0.22, s0, Z + 0.16, 32);
    // Moulded panel under the sill.
    g.bx(a - 0.05, y0 + 0.36, Z, b + 0.05, y0 + 0.42, Z + 0.04, 32); g.bx(a - 0.05, y0 + 0.6, Z, b + 0.05, y0 + 0.66, Z + 0.04, 32);
    g.bx(a - 0.05, y0 + 0.42, Z, a + 0.01, y0 + 0.6, Z + 0.04, 32); g.bx(b - 0.01, y0 + 0.42, Z, b + 0.05, y0 + 0.6, Z + 0.04, 32);
    g.m(M.plaster, scaleHex(WALL, 0.9)).panel(a + 0.01, y0 + 0.42, b - 0.01, y0 + 0.6, Z + 0.01);
  });

  low.forEach((h, i) => {
    const [a, b, s0, s1] = h, rise = 0.3, c = (a + b) / 2;
    opening(g, h, Z, D, rise, st);
    g.m(S.room, 0xffd8b0, 2.6, 44 + (i % 4) + 0.55 + i * 0.07).panel(a, s0, b, s1, B);
    g.m(M['timber-painted'], WOOD);
    g.bx(c - 0.04, s0, B, c + 0.04, s1, B + 0.07, 32);
    g.bx(a, s1 - rise - 0.05, B, b, s1 - rise + 0.03, B + 0.07, 32);
    for (const x of [a, b - 0.07]) g.bx(x, s0, B, x + 0.07, s1 - rise, B + 0.07, 32);
    if (doors.has(i)) {
      g.bx(a, s0, B, b, s0 + 0.8, B + 0.06, 32);
      g.m(M.granite, 0x8a8680).bx(a - 0.2, -0.2, B, b + 0.2, s0, Z + 0.35, 32 | 8);
      site.lamp(f.p(c, 2.4, 1.2), 0xffd8b0, 14, 8, f.z);
    } else {
      g.bx(a, s0 + 0.9, B, b, s0 + 0.95, B + 0.06, 32);
      g.m(M.plaster, TRIM).bx(a - 0.2, s0 - 0.1, B, b + 0.2, s0, Z + 0.14, 32);
      site.lamp(f.p(c, 2.0, 1.0), 0xffd8b0, 6, 6, f.z);
    }
  });

  // Plinth, pilasters, string courses and cornice.
  g.m(M.granite, 0x8e8a82);
  for (let i = 0; i < n; i++) if (!doors.has(i)) g.bx(-L + i * bay, -0.3, Z, -L + (i + 1) * bay, 0.45, Z + 0.05, 32 | 8, 0.7);
  for (let i = 0; i <= n; i++) {
    if (i % 2 && i !== n) continue;
    const x = Math.max(-L + 0.2, Math.min(L - 0.2, -L + i * bay));
    g.m(M.plaster, st.pilaster ?? TRIM);
    g.bx(x - 0.2, 0.45, Z, x + 0.2, top - 0.3, Z + 0.12, 32 | 8 | 4, 0.8);
    g.bx(x - 0.26, top - 0.62, Z, x + 0.26, top - 0.42, Z + 0.18, 32);
    g.bx(x - 0.25, GF - 0.4, Z, x + 0.25, GF - 0.22, Z + 0.17, 32);
  }
  g.m(M.plaster, TRIM).mould(-L, L, GF - 0.2, Z, CORNICE);
  for (let fl = 1; fl < floors; fl++) g.mould(-L, L, GF + fl * FH - 0.2, Z, CORNICE);
  g.mould(-L, L, GF + 0.12, Z, BAND);
  g.mould(-L, L, top - 0.32, Z, CORNICE);
  // Downpipe and a run of conduit.
  const px = -corner * (L - 0.55);
  g.flat(0xcfc8b8, 0.6).rod([px, 0, Z + 0.2], [px, top - 0.3, Z + 0.2], 0.05, 6);
  g.flat(0x2a2a2a).tube([[-L, GF - 0.3, Z + 0.2], [0, GF - 0.34, Z + 0.2], [L, GF - 0.3, Z + 0.2]], 0.015, 3);

  // Sign over the awning, near the corner.
  const s = site.g('signs'); s.f = f;
  const sx = corner * (L - 2.6);
  s.flat(0x3a3430, 0.5).bx(sx - 1.5, 3.47, Z + 0.12, sx + 1.5, 4.0, Z + 0.24, 32);
  s.img(site.img('sign', sign), 1.2, S.screen).panel(sx - 1.47, 3.5, sx + 1.47, 3.97, Z + 0.245);
  for (const i of doors) { g.glow(0xffd0a0, 4).box(cx(i), GF + 0.3, Z + 0.2, 0.2, 0.1, 0.14); site.lamp(f.p(cx(i), GF + 0.8, 1.8), 0xffc890, 8, 8); }

  // Awning over tables on the pavement.
  const p = site.g('props'); p.f = f.at(0, 0.06, Z);
  const depth = Math.max(0.7, Math.min(1.7, Math.min(room(-L), room(L)) - 0.8));
  awning(site, p, -L + 0.5, L - 0.5, 3.32, 0.14, depth, st.awn, false);
  for (let i = 0; i < n; i++) {
    const x = cx(i), free = room(x) - Z;
    if (doors.has(i)) { if (free > 2.4 && i === 1) aframe(site, p, x, 0.9, 0.6, 1); continue; }
    if (free < 3.4) continue;
    const z = 1.0;
    table(site, p, x, z, false);
    for (const sd of [-1, 1]) {
      const yaw = (-sd * Math.PI) / 2 + r.r(-0.2, 0.2);
      chair(p, x + sd * 0.7, z, yaw, 0x2e2e30, true);
      if (r.p(0.6)) site.person(p.f, x + sd * 0.7, z, yaw, r.pick(['eat', 'drink', 'sit']), { seat: 0.45, style: 'tourist' });
    }
    site.blob(p.f, x, z, 1.6, 0.9, 0.35);
  }
}
