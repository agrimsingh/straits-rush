// Furnished ground-floor interiors behind clear glass.
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { ALL, BACK, BOT, bulb, coat, FIN, FRONT, inner, K, L0, LEDGE, LEFT, M, pill, RIGHT, rng, shrub, tiled, TOP, turned, xz } from './kit';

const SHELL = FIN | TOP;

export function shell(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface, sides = true) {
  const e = d - depth, P = (s: number, h: number, q: number) => k.p(f, s, h, q);
  k.use(wall).rect(f, s0, h0, s1, h1, e);
  if (sides) {
    k.m.quad(P(s0, h0, d), P(s0, h0, e), P(s0, h1, e), P(s0, h1, d));
    k.m.quad(P(s1, h0, e), P(s1, h0, d), P(s1, h1, d), P(s1, h1, e));
  }
  k.use(floor).m.quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, e), P(s0, h0, e));
  k.use(ceil).m.quad(P(s0, h1, e), P(s1, h1, e), P(s1, h1, d), P(s0, h1, d));
}

/** A frame turned by `a` radians about a point, for furniture that isn't squared up. */
const skew = (f: HeroFrame, s: number, d: number, a: number): HeroFrame => turned(xz(f, s, d), Math.atan2(f.t[1], f.t[0]) + a);
const GLASS: HeroSurface[] = [M.clear, { ...M.clear, rough: 0.1, tint: '#3c7880' }, { ...M.clear, rough: 0.07, tint: '#448084' }, { ...M.clear, rough: 0.09, frost: 0.03 }];

export function door(k: K, f: HeroFrame, c: number, h: number, d: number, w = 2.2) {
  k.use(M.frame);
  for (const s of [c - w / 2, c, c + w / 2]) k.box(f, s - 0.05, h, d - 0.05, s + 0.05, h + 2.7, d + 0.07, FIN);
  k.box(f, c - w / 2, h + 2.7, d - 0.05, c + w / 2, h + 2.85, d + 0.07, LEDGE).box(f, c - w / 2, h, d - 0.04, c + w / 2, h + 0.15, d + 0.06, FRONT | TOP);
  k.use(M.steel); for (const s of [-0.18, 0.18]) k.box(f, c + s - 0.025, h + 0.8, d + 0.1, c + s + 0.025, h + 1.9, d + 0.15, FIN);
  k.use({ mat: 'fabric', tint: '#3b3c3e' }).box(f, c - w / 2, h, d + 0.1, c + w / 2, h + 0.02, d + 1.3, TOP);
}

/** Nearly frameless glazing with slim mullions. */
export function glazing(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, pitch = 1.8, transom = 3.0) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), r = rng(`gl${Math.round(f.o[0] + s0)}`);
  for (let i = 0; i < n; i++) k.use(r.pick(GLASS)).rect(f, s0 + ((s1 - s0) * i) / n, h0, s0 + ((s1 - s0) * (i + 1)) / n, h1, d);
  // manifestation dots at eye level
  k.use(M.frost);
  for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.6) k.rect(f, s, h0 + 1.05, s + 0.25, h0 + 1.1, d + 0.01);
  k.use(M.frame);
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.box(f, s - 0.02, h0, d - 0.12, s + 0.02, h1, d + 0.03, FIN); }
  k.box(f, s0, h0, d - 0.06, s1, h0 + 0.1, d + 0.05, FRONT | TOP);
  if (h1 - h0 > transom + 0.8) k.box(f, s0, h0 + transom, d - 0.06, s1, h0 + transom + 0.07, d + 0.05, LEDGE);
}

const far = (k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, room: HeroRoom, kelvin: number, seed: number) =>
  k.pane(f, s0, h0, s1, h1, d, { room, tint: '#3e4c50', lit: 0.5, kelvin, reflect: 0.6, cell: [6, Math.min(6, h1 - h0)], litShare: 0.9, seed, bars: [3, 1], frameColor: '#3a3e43' });

function tableSet(k: K, v: number) {
  return k.mod('table' + v, (q) => {
    const top = inner(v === 1 ? 'marble' : 'timber', (['#6a5e52', '#a09e98', '#4c453e'] as Hex[])[v], { rough: 0.5 }), seat = inner('fabric', (['#564c44', '#48524e', '#625a4e'] as Hex[])[v]);
    const leg = inner('paint', '#2c2c2c');
    q.use(leg).cyl([0, 0], 0.04, 0, 0.72, 5, 0.04, false).cyl([0, 0], 0.25, 0, 0.03, 8);
    q.use(top).cyl([0, 0], 0.45, 0.72, 0.76, 10);
    for (const sg of [-1, 1]) {
      const x = 0, C = turned([sg * (0.72 + (sg > 0 ? 0.1 * v : 0)), sg * 0.08], sg * (0.18 + v * 0.12));
      q.use(seat).box(C, x - 0.22, 0.42, -0.22, x + 0.22, 0.48, 0.22, ALL).box(C, x + sg * 0.2 - 0.03, 0.48, -0.21, x + sg * 0.2 + 0.03, 0.88, 0.21, FIN | TOP | BACK);
      q.use(leg); for (const [a, b] of [[-0.18, -0.18], [0.18, 0.18], [-0.18, 0.18], [0.18, -0.18]]) q.box(C, x + a - 0.02, 0, b - 0.02, x + a + 0.02, 0.42, b + 0.02, LEFT | RIGHT | FRONT);
      // cup or plate
      q.use(inner('paint', '#b8b4ac')).cyl([sg * 0.2, 0.1 * sg], v === 2 ? 0.12 : 0.045, 0.76, v === 2 ? 0.78 : 0.86, 6);
    }
    q.use(leg).cyl([0, 0], 0.012, 2.5, 4.2, 3, 0.012, false);
    q.use(bulb('#ffe2c4', 0.9)).cyl([0, 0], 0.2, 2.25, 2.5, 8, 0.07);
  });
}

/** Ring of light following a plan outline, seen from below. */
export function cove(k: K, f: HeroFrame, x0: number, q0: number, x1: number, q1: number, r: number, h: number, w: number, s: HeroSurface) {
  const O = pill(x0, q0, x1, q1, r), I = pill(x0 + w, q0 + w, x1 - w, q1 - w, Math.max(0.05, r - w));
  k.use(s);
  for (let i = 0; i < O.length; i++) {
    const j = (i + 1) % O.length, P = (p: Vec2): Vec3 => k.p(f, p[0], h, p[1]);
    k.face([P(O[i]), P(O[j]), P(I[j]), P(I[i])], [0, -1, 0]);
  }
}

/** Café counter and seating inside the lobby. */
function cafe(k: K, f: HeroFrame, s0: number, s1: number, h0: number, d: number, e: number, seed: number) {
  const r = rng('cafe' + seed), c = (s0 + s1) / 2, bw = (s1 - s0) / 2 - 1;
  k.use(inner('timber', '#4c453e')).bev(f, c - bw, h0, e + 1.3, c + bw, h0 + 1.0, e + 2.0, FIN, 0.03);
  k.use(inner('marble', '#a8a49c', { rough: 0.35 })).box(f, c - bw - 0.05, h0 + 1.0, e + 1.25, c + bw + 0.05, h0 + 1.06, e + 2.1, SHELL | BOT);
  k.use(inner('steel-brushed', '#9a9c9e', { rough: 0.4 })).box(f, c - bw + 0.5, h0 + 1.06, e + 1.4, c - bw + 1.4, h0 + 1.5, e + 1.9, SHELL);
  k.use(inner('paint', '#7c766c', { glow: 0.12, glowColor: '#ffe0c4' })).rect(f, c - bw, h0 + 1.3, c + bw, h0 + 3.0, e + 0.35);
  for (let row = 0; row < 3; row++) {
    const h = h0 + 1.4 + row * 0.5;
    k.use(inner('timber', '#4a423b')).box(f, c - bw, h, e + 0.35, c + bw, h + 0.05, e + 0.7, LEDGE);
    for (let s = c - bw + 0.2; s < c + bw - 0.3; s += r.range(0.25, 0.5)) k.use(inner('paint', r.pick<Hex>(['#6a4038', '#44544a', '#9a8668', '#aaa498', '#4a5260']))).box(f, s, h + 0.05, e + 0.45, s + r.range(0.1, 0.2), h + r.range(0.25, 0.4), e + 0.6, SHELL);
  }
  const t = tableSet(k, 2);
  for (let q = d - 1.8; q > e + 3.2; q -= 2.4) for (let s = s0 + 1.6; s < s1 - 1.2; s += 2.7) k.place(t, skew(f, s + r.range(-0.15, 0.15), q, r.range(-0.3, 0.3)), 0, h0);
}

function sofa(k: K) {
  return k.mod('sofa', (q) => {
    const fab = inner('fabric', '#5a5650'), wood = inner('timber', '#4a3628');
    q.use(inner('fabric', '#6e6a64')).box(L0, -2.2, 0, -1.6, 2.2, 0.02, 1.6, TOP);
    q.use(fab).box(L0, -1.3, 0.12, -1.4, 1.3, 0.42, -0.6, ALL).box(L0, -1.3, 0.42, -1.4, 1.3, 0.85, -1.2, SHELL);
    for (const x of [-1.4, 1.2]) q.box(L0, x, 0.12, -1.4, x + 0.2, 0.62, -0.6, SHELL | BACK);
    q.use(inner('fabric', '#7c7062')); for (const x of [-1.5, 1.5]) q.box(L0, x - 0.38, 0.15, 0.1, x + 0.38, 0.45, 0.85, ALL).box(L0, x - 0.38, 0.45, 0.7, x + 0.38, 0.85, 0.88, SHELL | BACK);
    q.use(wood).cyl([0, 0.2], 0.5, 0.36, 0.42, 10).cyl([0, 0.2], 0.3, 0, 0.36, 8, 0.3, false);
    q.use(inner('fabric', '#8a8478')).box(turned([-0.7, -1.1], 0.3), -0.2, 0.42, -0.07, 0.2, 0.8, 0.07, SHELL).box(turned([0.8, -1.1], -0.2), -0.2, 0.42, -0.07, 0.2, 0.8, 0.07, SHELL);
    q.use(inner('paint', '#a09c94')).box(turned([0.1, 0.25], 0.5), -0.15, 0.42, -0.1, 0.15, 0.47, 0.1, SHELL);
  });
}

/** Frameless glass box with concentric light coves, beige stone over a dark base and a green marble floor. */
export function lobby(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, seed: number, withCafe = false) {
  const e = d - depth, c = (s0 + s1) / 2, Wd = s1 - s0, glow: Hex = '#f4f0e6';
  if (k.lod) { far(k, f, s0, s1, h0, h1, d, 'lobby', 4200, seed); return; }
  const beige = inner('limestone', '#8a8c84', { glow: 0.12, glowColor: '#ffe8cc', indoor: 0.48 }), darkStone = inner('granite-polished', '#26292a', { rough: 0.4 });
  shell(k, f, s0, s1, h0, h1, d, depth, beige, inner('marble', '#2c3834', { rough: 0.3 }), inner('plaster', '#8a8e8c', { indoor: 0.48 }), false);
  glazing(k, f, s0, s1, h0, h1, d, 2.0, 3.3); door(k, f, c - 1.3, h0, d, 2.4); door(k, f, c + 1.3, h0, d, 2.4);
  // glazed returns
  for (const [s, g] of [[s0, -1], [s1, 1]]) {
    const side: HeroFrame = { o: xz(f, s, g < 0 ? e : d), t: [f.n[0] * -g, f.n[1] * -g], n: [f.t[0] * g, f.t[1] * g], len: depth };
    // the outer part of each return is glazed; the rest closes against the core
    const gl = Math.min(4, depth), o = g < 0 ? depth - gl : 0;
    glazing(k, side, o, o + gl, h0, h1, 0, 2.0, 3.3);
    const w0 = g < 0 ? 0 : gl, w1 = w0 + depth - gl;
    k.use(darkStone).box(side, w0, h0, -0.3, w1, h1, 0, FRONT | BACK);
  }
  // concentric rounded coves
  const n = Math.max(1, Math.round(Wd / 18)), cw = Wd / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const m = 1 + j * 1.1, x = s0 + i * cw;
    cove(k, f, x + m, e + m, x + cw - m, d - m, 3 - j * 0.6, h1 - 0.05 - (2 - j) * 0.18, 0.2, { ...bulb(glow, 1.4), indoor: 0.8 });
  }
  // dark stone base with a pale inlay
  k.use(darkStone).box(f, s0 + 0.3, h0, e, s1 - 0.3, h0 + 3.8, e + 0.3, SHELL);
  k.use(inner('marble', '#8c8a84', { rough: 0.35 })).rect(f, s0 + 1, h0 + 0.9, s1 - 1, h0 + 1.05, e + 0.32);
  const c0 = withCafe ? s0 + 11 : s0;
  if (withCafe) {
    cafe(k, f, s0 + 0.5, c0, h0, d, e, seed);
    k.sign(f, s0 + 4, h0 + 3.4, s0 + 8, h0 + 4.0, e + 0.34, { text: 'Mellower', color: '#f0ece4', glow: 0.8, font: 'sans', weight: 600 });
  }
  // lift lobbies and gates
  const lifts = Math.max(1, Math.floor((s1 - c0) / 14));
  for (let i = 0; i < lifts; i++) {
    const x = c0 + ((s1 - c0) * (i + 0.5)) / lifts;
    k.use(inner('steel-brushed', '#a4a29e', { rough: 0.4 })); for (const o of [-1, 1]) k.rect(f, x + o - 0.65, h0, x + o + 0.65, h0 + 2.6, e + 0.34);
    if (depth > 8.5) for (let g = -2; g <= 2; g++) {
      k.use(inner('steel-brushed', '#9a9c9e', { rough: 0.4 })).bev(f, x + g * 1.1 - 0.1, h0, e + 2.0, x + g * 1.1 + 0.1, h0 + 1, e + 3.2, SHELL | BACK, 0.03);
      if (g < 2) k.use(M.frost).rect(f, x + g * 1.1 + 0.1, h0 + 0.4, x + g * 1.1 + 1.0, h0 + 1.2, e + 2.6);
    }
  }
  // white reception desk
  const rx = c + Math.min(6, Wd / 5), rq = d - depth * 0.4;
  k.use(inner('marble', '#a09e98', { rough: 0.35 })).plan(f, pill(rx - 2.4, rq - 0.45, rx + 2.4, rq + 0.45, 0.4, 2), h0, h0 + 1.1, { top: true });
  k.use(bulb(glow, 0.8)).rect(f, rx - 1.9, h0 + 0.05, rx + 1.9, h0 + 0.12, rq + 0.47);
  k.use(inner('paint', '#2a2b2d')); for (const o of [-0.9, 0.8]) k.box(f, rx + o - 0.28, h0 + 1.1, rq - 0.1, rx + o + 0.28, h0 + 1.48, rq - 0.05, SHELL);
  // dark stone piers just inside the glass
  k.use(darkStone);
  for (let s = c0 + 3; s < s1 - 3; s += 12) if (Math.abs(s - c) > 3.5) k.box(f, s - 0.8, h0, d - 2.2, s + 0.8, h1, d - 1.4, SHELL | BACK);
  for (let s = c0 + 6; s < s1 - 4; s += 12) if (Math.abs(s - c) > 3.5 && Math.abs(s - rx) > 4.5) k.place(sofa(k), f, s, h0, d - 3.4);
  for (const s of [c0 + 1.2, s1 - 1.2]) { k.use(inner('paint', '#3e3e40')).cyl(xz(f, s, d - 1.3), 0.45, h0, h0 + 0.7, 10); shrub(k, xz(f, s, d - 1.3), h0 + 0.6, 0.8, true); }
  for (let s = s0 + 5; s < s1 - 2; s += 10) k.light(k.p(f, s, h1 - 1.5, d - depth * 0.45), glow, 0.7, 15);
}

/** Exterior wall of mixed grey hexagonal tiles. */
export function hexWall(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number) {
  k.use(k.lod ? coat('#6a6c6e', 0.6, 0.05, { bounce: 0.45 }) : tiled('hexwall', '#7a7c7e', { bounce: 0.45, sculpt: { tile: 'hexwall', scale: 0.75 } })).rect(f, s0, h0, s1, h1, d);
}
