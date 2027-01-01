import type { LocalLightDesc } from '../../render/lighting/shared';
import { clearanceMask, type Track } from '../../sim/track';
import type { BakeFixture } from '../../world/trackside/types';
import { SIGN, at, frame, mix, P, up, v3, type F, type Mesh, type V } from './kit';
import { rng } from './props';
import type { Site } from './street';

/** What the festive and event layers hand back besides geometry. */
export interface Extras { lights: LocalLightDesc[]; fixtures: BakeFixture[]; count: Record<string, number> }
export const extras = (): Extras => ({ lights: [], fixtures: [], count: {} });
export const tally = (x: Extras, k: string, n = 1) => { x.count[k] = (x.count[k] ?? 0) + n; };
export const pos = (p: V) => ({ x: p[0], y: p[1], z: p[2] });

/** Pastel paper of the 2026 Mid-Autumn lanterns: peach, butter, blush, lilac, mint and cream. */
const PASTEL = [0xffb080, 0xffd888, 0xffb4bc, 0xc4a8f0, 0x9cdcc0, 0xfff0dc, 0xffc49a, 0xe8b4e8];
const MAGENTA = 0xb02868, WIRE = 0x1a1a1a;

const CAPSULE: [number, number][] = [[0.3, -1.3], [0.86, -0.95], [1, 0], [0.86, 0.95], [0.3, 1.3]];
const CAPSULE_HI: [number, number][] = [[0.3, -1.3], [0.72, -1.12], [0.94, -0.75], [1, -0.25], [1, 0.25], [0.94, 0.75], [0.72, 1.12], [0.3, 1.3]];
const GLOBE: [number, number][] = [[0.35, -0.85], [0.88, -0.5], [1, 0], [0.88, 0.5], [0.35, 0.85]];
const GLOBE_HI: [number, number][] = [[0.35, -0.85], [0.72, -0.68], [0.93, -0.38], [1, 0], [0.93, 0.38], [0.72, 0.68], [0.35, 0.85]];

/** Paper lantern centred on c, without a tassel. */
function paper(g: Mesh, c: V, r: number, hex: number, gain: number, rich: boolean, round = false, seed = 0) {
  const prof = round ? (rich ? GLOBE_HI : GLOBE) : rich ? CAPSULE_HI : CAPSULE;
  g.m(hex, P.paper, gain); g.seed = seed;
  g.shell(c, prof.map(([a, b]) => [a * r, b * r]), rich ? 10 : 6, seed * 6);
  if (rich) { const h = (round ? 0.85 : 1.3) * r; g.m(0x3a3430).shell(up(c, h - 0.02), [[r * 0.34, 0], [r * 0.3, 0.05]], 6); }
}

/** Sagging cable; returns the curve. */
export function cable(g: Mesh, a: V, b: V, sag: number, n = 8, w = 0.025) {
  const c = (t: number) => up(mix(a, b, t), -sag * 4 * t * (1 - t));
  g.m(WIRE);
  for (let i = 0; i < n; i++) g.beam(c(i / n), c((i + 1) / n), w, w, 3);
  return c;
}

/** Tiny bulb of a light string. */
export function bulb(g: Mesh, p: V, hex = 0xffe2b0, gain = 5, r = 0.035) {
  g.m(hex, P.glow, gain).shell(p, [[0, -r], [r, 0], [0, r]], 3);
}

/** Square festival post on a boxed ballast base. */
function post(g: Mesh, o: V, H: number, yaw: number, hex = MAGENTA) {
  const f = frame(o, yaw);
  g.contact(o, 1.0, 1.0, yaw, 0.7);
  g.m(hex, P.lacquer, 0.04).prism(f, 0, -0.3, 0, 0.9, 1.2, 0.9, 0.05, 0.6);
  g.m(hex, P.lacquer, 0.06, 0.9).box(f, 0, 0.9, 0, 0.26, H - 0.9, 0.26, 0.8, 1);
  return up(o, H - 0.15);
}

/** Galvanised road column that carries the Banda Street strings. */
function column(g: Mesh, o: V, H: number) {
  g.contact(o, 0.5);
  g.m(0x8a8e92, P.iron).shell(up(o, -0.3), [[0.16, 0], [0.13, 0.8], [0.1, 1.0], [0.07, H + 0.5]], 8);
  g.m(0x55585a, P.iron).shell(up(o, H - 0.25), [[0.1, 0], [0.1, 0.2]], 8);
  return up(o, H - 0.15);
}

/** One character from a four-cell atlas row, on a square centred at (x, y). */
function glyph(g: Mesh, f: F, x: number, y: number, z: number, size: number, row: number, k: number, em: number, face = 1) {
  g.sign(row, em);
  const n: V = [f.s * face, 0, f.c * face], h = size / 2;
  const q = (a: number, b: number) => g.vert(at(f, x + face * (a - 0.5) * size, y - h + b * size, z), n, (k + 0.08 + a * 0.84) / 4, 0.08 + b * 0.84);
  const i = q(0, 0); q(1, 0); q(1, 1); q(0, 1); g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/**
 * Mid-Autumn lanterns of September 2026: a dense canopy on magenta posts by the Kreta Ayer Square stage,
 * and zigzag strings of pastel lanterns across Banda Street. The authored stretch hangs its own.
 */
export function midAutumn(g: Mesh, track: Track, site: Site, x: Extras) {
  if (site.skip) return;
  const rich = site.rich, R = rng(919), mask = clearanceMask(track);
  const edge = (s: number, side: number, e: number, h = 0) => v3(track.pointAt(0, s, side * (track.sampleAt(0, s).halfWidth + e), h));
  const seat = (p: V): V => [p[0], site.ground(p[0], p[2], p[1]), p[2]];
  const clear = (p: V, r = 1) => mask.distance(p[0], p[2], 6) > r && !site.occupied(p[0], p[2]);
  const yawAt = (s: number) => track.sampleAt(0, s).heading;
  g.cover = 0; g.fill = 0.6;

  const hang = (c: (t: number) => V, span: number, pitch: number, drop: number, r: number, i: number, inset = 0.8) => {
    const n = Math.max(2, Math.floor((span - 2 * inset) / pitch));
    for (let k = 0; k <= n; k++) {
      const t = (inset + ((span - 2 * inset) * (k + (i % 2 ? 0.25 : 0) * (k < n ? 1 : 0))) / n) / span, p = c(t);
      const round = R() < 0.12, rr = r * (0.92 + R() * 0.16), d = drop * (0.7 + R() * 0.6), h = (round ? 0.85 : 1.3) * rr;
      if (rich && d > 0.1) g.m(WIRE).beam(p, up(p, -d), 0.012, 0.012, 3);
      paper(g, up(p, -d - h), rr, PASTEL[(k * 3 + i * 5 + Math.floor(R() * 2)) % PASTEL.length], 1.9 + R() * 0.5, rich, round, R());
      tally(x, 'midAutumnLanterns');
    }
  };
  const span = (a: V, b: V) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  // Canopy over the square beside the stage. The open ground in front of the stage is crossed by the route here.
  const H = 7.9, E = 3.6, S = [877, 888, 899];
  // The first post on the left stands further out, clear of the sightline to the arcade sign.
  const posts = S.map((s, i) => [1, -1].map((side) => post(g, seat(edge(s, side, i === 0 && side > 0 ? E + 2.5 : E)), H, yawAt(s))));
  const rails = [0, 1].map((j) => (u: number) => { const k = Math.min(1, Math.floor(u * 2)); return mix(posts[k][j], posts[k + 1][j], u * 2 - k); });
  for (let i = 0; i < 2; i++) for (const j of [0, 1]) {
    g.m(MAGENTA, P.lacquer, 0.06).beam(posts[i][j], posts[i + 1][j], 0.12, 0.16);
    // Fringe of fairy lights along the frame.
    const n = rich ? 26 : 12;
    for (let k = 0; k < n; k++) {
      const top = mix(posts[i][j], posts[i + 1][j], (k + 0.5) / n), len = 0.5 + 0.5 * Math.sin((k / n) * Math.PI) + R() * 0.3;
      if (rich) g.m(0x8a8478).beam(top, up(top, -len), 0.008, 0.008, 3);
      for (let d = 0.15; d < len; d += rich ? 0.22 : 0.4) bulb(g, up(top, -d));
    }
  }
  const rows = rich ? 18 : 14;
  for (let i = 0; i <= rows; i++) {
    const a = rails[0](i / rows), b = rails[1](i / rows);
    if (i % rows === 0 || i === rows >> 1) g.m(MAGENTA, P.lacquer, 0.06).beam(a, b, 0.12, 0.16);
    hang(cable(g, a, b, 0.4, rich ? 8 : 5, 0.018), span(a, b), rich ? 1.05 : 1.3, 0.12, 0.27, i, 1.0);
  }
  x.lights.push({ position: pos(v3(track.pointAt(0, 888, 0, 5.5))), preset: 'shop', color: 0xffd8c0, intensity: 26, range: 20 });
  x.fixtures.push({ position: v3(track.pointAt(0, 888, 0, 7)), target: v3(track.pointAt(0, 888, 0, 0)), lux: 0.9, range: 22, color: 0xffd8c0 });

  // Zigzag strings across Banda Street, between columns on either side.
  // They stop short of the arcade so its sign stays in view.
  const anchor = (s: number, side: number): V | null => {
    // Strings climb toward the arcade so its sign stays in view from the square.
    const h = 8.4 + Math.max(0, s - 906) * 0.06;
    for (const ds of [0, 2, -2, 4]) for (let e = 3.4; e < 16; e += 0.8) {
      const p = edge(s + ds, side, e);
      if (site.occupied(p[0], p[2])) return up(edge(s + ds, side, e - 0.2), h - 0.15);
      if (clear(p, 2.2) && (site.free?.(p[0], p[1], p[2], 0.6) ?? true)) return column(g, seat(p), h);
    }
    return null;
  };
  let prev: V | null = null, k = 0;
  for (let s = 906; s <= 941; s += 5.5, k++) {
    const p = anchor(s, k % 2 ? -1 : 1);
    if (!p) { prev = null; continue; }
    if (prev) {
      const L = span(prev, p);
      hang(cable(g, prev, p, Math.min(0.9, 0.35 + L * 0.018), rich ? 10 : 7), L, rich ? 0.56 : 0.6, 0.04, 0.25, k, 1.0);
      tally(x, 'bandaStrings');
      if (k % 2 === 0) {
        const m = mix(prev, p, 0.5);
        x.fixtures.push({ position: up(m, -1), target: [m[0], 4, m[2]], lux: 0.7, range: 20, color: 0xffdcc8 });
        if (k % 4 === 0 || rich) x.lights.push({ position: pos(up(m, -2.5)), preset: 'shop', color: 0xffdcc8, intensity: 20, range: 18 });
      }
    }
    prev = p;
  }
  g.fill = 0;
}

// South Bridge Road: `a` runs southwest from the corner of No. 199, `d` across toward the even side.
const SBL = Math.hypot(-113, 191), SFX = -113 / SBL, SFZ = 191 / SBL;
const sb = (a: number, d: number, y = 4): V => [-769.2 + SFX * a - SFZ * d, y, -48.1 + SFZ * a + SFX * d];

/** Backlit plaque hanging from a cable, readable from both directions. */
function plaque(g: Mesh, c: V, yaw: number, r: number, kind: number, k: number, rich: boolean) {
  const f = frame(c, yaw), n = rich ? 20 : 12;
  for (const face of [1, -1]) {
    if (kind === 0) {
      g.m(0x1c2c80, P.lacquer, 0.8).disc(f, 0, 0, face * 0.05, r * 1.12, n, face);
      glyph(g, f, 0, 0, face * 0.07, r * 1.4, SIGN.festive, k % 4, 1.3, face);
    } else if (kind === 1) {
      g.m(0xd82014, P.motif, 1.5);
      const nn: V = [f.s * face, 0, f.c * face], q = (u: number, v: number, px: number, py: number) => g.vert(at(f, px * r * 1.15, py * r * 1.15, face * 0.05), nn, u, v);
      const i = q(0, 0, 0, -1);
      if (face > 0) { q(1, 0, 1, 0); q(1, 1, 0, 1); q(0, 1, -1, 0); } else { q(1, 0, -1, 0); q(1, 1, 0, 1); q(0, 1, 1, 0); }
      g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    } else g.m(0xd82a14, P.motif, 1.5).disc(f, 0, 0, face * 0.05, r * 1.3, n, face);
  }
  if (kind !== 1) {
    const rr = r * (kind === 0 ? 1.12 : 1.3);
    g.m(0xc89030, P.glow, 0.8);
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2, P_ = (t: number, z: number) => at(f, Math.cos(t) * rr, Math.sin(t) * rr, z);
      g.quad(P_(t0, -0.05), P_(t1, -0.05), P_(t1, 0.05), P_(t0, 0.05), c);
    }
  }
}

/** Slim light-up pole for the narrow pavements of South Bridge Road. */
function pole(g: Mesh, o: V, H: number, yaw: number) {
  const f = frame(o, yaw);
  g.contact(o, 0.6, 0.6, yaw, 0.7);
  g.m(MAGENTA, P.lacquer, 0.08).prism(f, 0, -0.3, 0, 0.5, 1.0, 0.5, 0.04, 0.6);
  g.m(0x9a2058, P.lacquer, 0.06, 0.9).box(f, 0, 0.7, 0, 0.2, H - 0.7, 0.2, 0.8, 1);
  g.m(0xff6a50, P.glow, 2.2); for (const face of [1, -1]) g.panel(f, 0, 2.6, face * 0.105, 0.08, H - 3.2, face);
  return up(o, H - 0.15);
}

/**
 * Chinese New Year street light-up on South Bridge Road, after the 2024 and 2025 displays: magenta poles
 * at the kerb carrying rows of red lanterns and lit plaques. Rows sit between the lamps, side streets and
 * gantry of the authored stretch; where the pavement is too narrow the cable is fixed to the front.
 */
export function lightUp(g: Mesh, track: Track, site: Site, x: Extras) {
  const rich = site.rich, R = rng(2025), mask = clearanceMask(track), yaw = Math.atan2(-SFX, -SFZ), H = 9.3;
  const ROWS = [12, 25, 47, 58, 71, 87, 125, 139, 153, 179, 189, 237];
  g.cover = 0; g.fill = 0.6;
  ROWS.forEach((a, i) => {
    const ends = [1, -1].map((side) => {
      const d0 = side > 0 ? 2.4 : a > 165 ? 16.2 : 15.4;
      let wall = side > 0 ? 0.4 : 18;
      for (let o = 0; o < 5; o += 0.1) {
        const d = d0 - side * o, p = sb(a, d);
        if (site.occupied(p[0], p[2])) { wall = d + side * 0.1; break; }
        if (mask.distance(p[0], p[2], 5) > 0.6) { tally(x, 'lightUpPosts'); return pole(g, [p[0], site.ground(p[0], p[2], 4), p[2]], H, yaw); }
      }
      return sb(a, wall, 4 + H - 0.15);
    });
    const [p, q] = ends, c = cable(g, p, q, 0.4, 6, 0.03), L = Math.hypot(q[0] - p[0], q[2] - p[2]);
    tally(x, 'lightUpRows');
    const n = 7;
    for (let j = 0; j < n; j++) {
      const t = (1.2 + ((L - 2.4) * j) / (n - 1)) / L, top = c(t), mid = j === 3, alt = (j + i) % 2;
      const kind = mid ? (i % 2 ? 2 : 0) : j === 1 || j === 5 ? (i % 2 ? 0 : 1) : 3;
      const r = mid ? 0.95 : kind === 3 ? 0.55 : 0.62, drop = kind === 3 ? 0.75 + alt * 0.6 : 1.3, ctr = up(top, -drop);
      g.m(WIRE).beam(top, up(ctr, r * 0.8), 0.02, 0.02, 3);
      if (kind === 3) {
        paper(g, ctr, r, 0xe01c10, 2.0 + R() * 0.3, rich, true, 0.2);
        g.m(0xd8a040, P.glow, 0.8).shell(up(ctr, -0.95), [[0.08, 0], [0.03, 0.5]], 4);
      } else plaque(g, ctr, yaw, r, kind, i + j, rich);
    }
    if (i % 2 === 0) {
      const m = mix(p, q, 0.5);
      x.fixtures.push({ position: up(m, -2), target: [m[0], 4, m[2]], lux: 0.6, range: 22, color: 0xffb8a0 });
      if (i % 4 === 0) x.lights.push({ position: pos(up(m, -3)), preset: 'shop', color: 0xffb8a0, intensity: 22, range: 20 });
    }
  });
  g.fill = 0;
}
