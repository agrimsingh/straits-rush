// Small fittings: furniture, fixtures, railings, doors and service clutter.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroModule, HeroSurface } from '../../api';
import type { Vec3 } from '../../../core/types';
import { art, litArt } from './glaze';
import { ALL, at, bbox, blades, BOX, cylAt, face, facePoly, hash, post, tube } from './kit';
import { M, S } from './look';

const L = LOCAL;

export function downlight(m: HeroMesh, p: Vec3, r = 0.13, s: HeroSurface = M.lamp) {
  m.use(s); facePoly(m, [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec3 => [p[0] + Math.cos(k * 0.7854) * r, p[1] - 0.02, p[2] + Math.sin(k * 0.7854) * r]), [0, -1, 0]);
}

/** Balustrade along a frame. */
export function railing(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d: number, h = 1.05, pitch = 0.3, surf: HeroSurface = M.rail) {
  m.use(surf);
  m.box(f, s0, y + h - 0.06, d - 0.035, s1, y + h, d + 0.035, 1 | 2 | 16 | 32);
  m.box(f, s0, y + 0.1, d - 0.02, s1, y + 0.15, d + 0.02, 1 | 2 | 16);
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, w = i % 6 === 0 ? 0.035 : 0.02; m.box(f, s - w, y, d - w, s + w, y + h - 0.06, d + w, 1 | 8 | 4); }
}

/** Double glass door. Without `glass` it frames an interior-mapped pane. */
export function doors(m: HeroMesh, f: HeroFrame, c: number, y: number, d: number, w = 2.0, h = 2.5, glass = true, fr: HeroSurface = M.frame) {
  m.use(fr);
  for (const k of [-1, 1]) m.box(f, c + k * w / 2 - 0.05, y, d - 0.06, c + k * w / 2 + 0.05, y + h, d + 0.07, 13);
  m.box(f, c - w / 2 - 0.05, y + h, d - 0.07, c + w / 2 + 0.05, y + h + 0.12, d + 0.08, BOX);
  m.box(f, c - 0.035, y, d - 0.03, c + 0.035, y + h, d + 0.05, 13);
  m.box(f, c - w / 2, y, d - 0.03, c + w / 2, y + 0.15, d + 0.05, 17);
  if (glass) { m.use(M.glass); m.rect(f, c - w / 2, y + 0.15, c + w / 2, y + h, d); }
  m.use(M.steel);
  for (const k of [-1, 1]) {
    const s = c + k * 0.14;
    tube(m, at(f, s, y + 0.8, d + 0.12), at(f, s, y + 1.7, d + 0.12), 0.018, 5, 0.018, true);
    for (const hh of [0.9, 1.6]) m.box(f, s - 0.012, y + hh, d, s + 0.012, y + hh + 0.025, d + 0.12, 13);
  }
}

/** Glazed screen with mullions and a transom. */
export function screen(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, pitch = 1.5, tr = 2.6, glass = true, fr: HeroSurface = M.frame) {
  if (s1 - s0 < 0.1) return;
  if (glass) { m.use(M.glass); m.rect(f, s0, y0, s1, y1, d); }
  m.use(fr);
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.box(f, s - 0.04, y0, d - 0.05, s + 0.04, y1, d + 0.06, 13); }
  if (y0 + tr < y1 - 0.2) m.box(f, s0, y0 + tr, d - 0.04, s1, y0 + tr + 0.08, d + 0.05, 49);
  m.box(f, s0, y0, d - 0.05, s1, y0 + 0.12, d + 0.06, 17);
  m.box(f, s0, y1 - 0.08, d - 0.05, s1, y1, d + 0.06, 33);
}

/** Stainless litter bin. */
export const binMod = (m: HeroMesh) => m.module('bin', (q) => {
  cylAt(q.use(M.steel), L, 0, 0, 0.24, 0.05, 0.85, 12, 0.24, false);
  cylAt(q.use(M.plantDark), L, 0, 0, 0.22, 0, 0.05, 12, 0.22, false);
  cylAt(q.use(M.plantDark), L, 0, 0, 0.2, 0.85, 0.98, 12, 0.2, false);
  cylAt(q.use(M.steel), L, 0, 0, 0.26, 0.98, 1.06, 12, 0.18);
});

/** Wall-mounted air-con condenser on brackets, with a pipe run. */
export const acMod = (m: HeroMesh) => m.module('ac', (q) => {
  q.use(M.plant); bbox(q, L, -0.45, 0, 0.08, 0.45, 0.62, 0.42, 0.03);
  q.use(M.acGrill);
  facePoly(q, Array.from({ length: 12 }, (_, i): Vec3 => [-0.1 + Math.cos(i * 0.5236) * 0.24, 0.31 + Math.sin(i * 0.5236) * 0.24, 0.43]), [0, 0, 1]);
  q.rect(L, 0.22, 0.1, 0.38, 0.52, 0.43);
  q.use(M.plantDark);
  for (const s of [-0.3, 0.3]) { q.box(L, s - 0.02, -0.04, 0, s + 0.02, 0, 0.45, 45); tube(q, [s, -0.35, 0.02], [s, -0.03, 0.4], 0.018, 4); }
  q.use(M.white); tube(q, [0.45, 0.2, 0.15], [0.7, 0.2, 0.06], 0.035, 5); tube(q, [0.7, 0.2, 0.06], [0.7, 1.6, 0.06], 0.035, 5);
});

/** CCTV camera on a wall arm. */
export const cctvMod = (m: HeroMesh) => m.module('cctv', (q) => {
  q.use(M.white); tube(q, [0, 0, 0], [0, 0, 0.25], 0.025, 5);
  tube(q, [0, -0.02, 0.18], [0.12, -0.12, 0.5], 0.06, 8, 0.06, true);
  q.use(M.vent); tube(q, [0.12, -0.12, 0.5], [0.125, -0.124, 0.512], 0.045, 8, 0.045, true);
});

/** Rainwater downpipe with brackets and a shoe. */
export function downpipe(m: HeroMesh, f: HeroFrame, s: number, y0: number, y1: number, d: number) {
  m.use(S('paint', '#a9aaa6', { wear: 0.5, rough: 0.6 }));
  cylAt(m, f, s, d + 0.12, 0.07, y0 + 0.25, y1, 8, 0.07, false);
  tube(m, at(f, s, y0 + 0.28, d + 0.12), at(f, s, y0 + 0.1, d + 0.3), 0.07, 8);
  m.use(M.plantDark);
  for (let y = y0 + 1; y < y1; y += 1.8) m.box(f, s - 0.1, y, d, s + 0.1, y + 0.05, d + 0.21, 61);
}

/** Meter cabinet with conduit. */
export function meter(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, top: number) {
  m.use(M.plant); bbox(m, f, s - 0.35, y, d, s + 0.35, y + 0.9, d + 0.22, 0.02);
  m.use(M.darkGlass); m.rect(f, s - 0.2, y + 0.5, s + 0.05, y + 0.7, d + 0.23);
  m.use(M.plantDark); m.rect(f, s + 0.22, y + 0.38, s + 0.26, y + 0.5, d + 0.23);
  m.use(M.steel); for (const o of [-0.15, 0.1]) cylAt(m, f, s + o, d + 0.06, 0.025, y + 0.9, top, 5, 0.025, false);
}

/** Wall vent grille. */
export function vent(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, w = 0.8, h = 0.5) {
  m.use(M.frameLite);
  m.box(f, s - w / 2 - 0.05, y - 0.05, d, s + w / 2 + 0.05, y, d + 0.07, 61); m.box(f, s - w / 2 - 0.05, y + h, d, s + w / 2 + 0.05, y + h + 0.05, d + 0.07, 61);
  for (const x of [s - w / 2 - 0.05, s + w / 2]) m.box(f, x, y, d, x + 0.05, y + h, d + 0.07, 13);
  m.use(M.void); m.rect(f, s - w / 2, y, s + w / 2, y + h, d + 0.01);
  m.use(M.bladeLite); blades(m, f, s - w / 2, y, s + w / 2, y + h, d + 0.06, 0.07, 0.045);
}

/** Free-standing utility cabinet. */
export function cabinet(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, w = 1.1, h = 1.5) {
  m.use(M.dust); m.box(f, s - w / 2 - 0.08, y - 0.3, d - 0.33, s + w / 2 + 0.08, y + 0.15, d + 0.33, 31);
  m.use(S('paint', '#b4b8b8', { wear: 0.5, rough: 0.6 })); post(m, f, s - w / 2, d - 0.25, s + w / 2, d + 0.25, y + 0.15, y + h, 0.03, true);
  m.box(f, s - w / 2 - 0.04, y + h, d - 0.29, s + w / 2 + 0.04, y + h + 0.06, d + 0.29, ALL);
  m.use(M.plantDark); m.rect(f, s - 0.01, y + 0.25, s + 0.01, y + h - 0.1, d + 0.26);
  m.use(S('paint', '#b89a50', { wear: 0.4 })); m.rect(f, s - 0.35, y + h - 0.45, s - 0.15, y + h - 0.25, d + 0.26);
}

/** Stainless handrail on posts with tensioned cables. */
export function cableRail(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d: number, h = 1.05) {
  m.use(M.steel);
  tube(m, at(f, s0, y + h, d), at(f, s1, y + h, d), 0.03, 6, 0.03, true);
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.box(f, s - 0.03, y, d - 0.03, s + 0.03, y + h, d + 0.03, 15); }
  for (let k = 1; k < 7; k++) m.box(f, s0, y + k * 0.14, d - 0.008, s1, y + k * 0.14 + 0.016, d + 0.008, 19);
}

function wheel(m: HeroMesh, x: number, r = 0.33) {
  const n = 12, P = (k: number, rr = r): Vec3 => [x + Math.cos((k / n) * 6.2832) * rr, r + Math.sin((k / n) * 6.2832) * rr, 0];
  m.use(S('paint', '#262626', { rough: 0.9 }));
  for (let k = 0; k < n; k++) tube(m, P(k), P(k + 1), 0.022, 3);
  m.use(M.steel);
  for (let k = 0; k < n; k += 2) tube(m, [x, r, 0], P(k), 0.006, 3);
}

/** Parked bicycle along s; variant 0 is a tandem. */
export const bikeMod = (m: HeroMesh, v: number) => m.module(`bike${v}`, (q) => {
  const len = v === 0 ? 1.8 : 1.05, a = -len / 2, b = len / 2;
  wheel(q, a); wheel(q, b);
  const seats = v === 0 ? [a + 0.45, a + 1.15] : [a + 0.45];
  q.use(S('paint', ['#a8c4b4', '#2e3034', '#7a3c38'][v], { rough: 0.35, metal: 0.3 }));
  const head: Vec3 = [b - 0.15, 0.85, 0];
  tube(q, [b, 0.33, 0], head, 0.02, 4);
  seats.forEach((x, i) => {
    const crank: Vec3 = [x + 0.12, 0.3, 0], top: Vec3 = [x, 0.82, 0], nx = i + 1 < seats.length ? seats[i + 1] : head[0];
    tube(q, crank, top, 0.02, 4); tube(q, top, [nx, 0.82, 0], 0.02, 4); tube(q, crank, [nx + 0.1, i + 1 < seats.length ? 0.4 : 0.75, 0], 0.022, 4);
    if (i === 0) { tube(q, [a, 0.33, 0], crank, 0.015, 3); tube(q, [a, 0.33, 0], top, 0.015, 3); } else tube(q, [seats[i - 1] + 0.12, 0.3, 0], crank, 0.02, 4);
  });
  q.use(S('paint', '#222222', { rough: 0.7 }));
  for (const x of seats) q.box(L, x - 0.12, 0.9, -0.07, x + 0.12, 0.95, 0.07, 63);
  tube(q, head, [b - 0.18, 1.02, 0], 0.015, 4); tube(q, [b - 0.22, 1.02, -0.28], [b - 0.22, 1.02, 0.28], 0.016, 4);
});

/** Stone bench. */
export const benchMod = (m: HeroMesh) => m.module('bench', (q) => {
  bbox(q.use(M.stair), L, -1.1, 0.36, -0.22, 1.1, 0.46, 0.22, 0.02, ALL);
  q.use(M.stairRiser); for (const x of [-0.95, 0.8]) q.box(L, x, 0, -0.18, x + 0.15, 0.36, 0.18, 15);
});

/** Feather flag on a pole. */
export const flagMod = (m: HeroMesh, tile: string) => m.module(tile, (q) => {
  q.use(M.plantDark); tube(q, [0, 0, 0], [0, 3.0, 0], 0.015, 4); cylAt(q, L, 0, 0, 0.2, 0, 0.06, 8);
  q.use(art(tile, { mat: 'fabric', rough: 0.9 }));
  q.quad([0.02, 0.7, 0.01], [0.52, 0.75, 0.06], [0.5, 2.75, 0.04], [0.02, 3.0, 0.01]);
  q.quad([0.52, 0.75, 0.05], [0.02, 0.7, 0], [0.02, 3.0, 0], [0.5, 2.75, 0.03]);
});

/** A-frame board. */
export const boardMod = (m: HeroMesh) => m.module('aboard', (q) => {
  for (const k of [1, -1]) {
    const P = (x: number, t: number, o = 0): Vec3 => [x * k, t, k * (0.25 * (1 - t) + o)];
    q.use(M.plantDark); q.quad(P(-0.32, 0), P(0.32, 0), P(0.32, 1), P(-0.32, 1)); q.quad(P(0.32, 0, -0.01), P(-0.32, 0, -0.01), P(-0.32, 1, -0.01), P(0.32, 1, -0.01));
    q.use(litArt('aboard', 0.1, '#ffe0b0', { rough: 0.7 })); q.quad(P(-0.28, 0.2, 0.01), P(0.28, 0.2, 0.01), P(0.28, 0.95, 0.01), P(-0.28, 0.95, 0.01));
  }
});

/** Potted shrub. */
export const potMod = (m: HeroMesh) => m.module('pot', (q) => {
  cylAt(q.use(S('terracotta-floor', '#9a6a50', { rough: 0.9, wear: 0.5 })), L, 0, 0, 0.2, 0, 0.45, 10, 0.28);
  q.use(S('foliage', '#4e6a3c', { rough: 0.9 }));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = 0.12 + hash(i, 3) * 0.14, y = 0.5 + hash(i, 4) * 0.5, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.16 + hash(i, 5) * 0.1;
    q.cyl(x, z, s * 0.5, y - s * 0.6, y, 6, s, false); q.cyl(x, z, s, y, y + s * 0.8, 6, 0.02, false);
  }
});
