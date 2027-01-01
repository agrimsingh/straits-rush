// The arcaded street fronts on Neil Road and Tanjong Pagar Road.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { OUTB } from './kit';
import type { Hole, Kit } from './kit';
import { BRICK_IN, FLOOR, IRON, JOINERY, LAMP, PIPE, PLINTH, RAIL, REVEAL, SOFFIT, TRIM, TRIM2, TRIM_IN, WARM, WHITE, bayBrick, glass, tile, trim } from './look';

export const FLOOR_H = 0.12, SPRING = 2.6, R = 1.0, STRING = 4.25, SILL = 4.9, HEAD = 7.3, WALL = 7.9, EAVE = 8.5;
export const THICK = 0.6, WALK = 2.6, DEPTH = 0.42;

export interface Bay { kind?: 'arch' | 'portal'; quoin?: boolean; urns?: boolean; curtain?: boolean; lit?: number; inner?: 'win' | 'door' | 'pair' }
export interface Front { f: HeroFrame; bays: Bay[]; pipes: number[]; seed: number; /** mitre factors at the left and right ends */ e0: number; e1: number; rich: boolean }

const xz = (p: Vec3): Vec2 => [p[0], p[2]];
const back = (k: Kit, f: HeroFrame, s1: number, len: number): HeroFrame => ({ o: xz(k.p(f, s1, 0, -THICK)), t: [-f.t[0], -f.t[1]], n: [-f.n[0], -f.n[1]], len });

/** Cast-iron Juliet railing in front of a panelled apron. */
export function railing(k: Kit, f: HeroFrame, a: number, e: number, y: number, d: number) {
  const h = 0.8;
  k.use(JOINERY); k.rect(f, a, y, e, y + h, d - 0.14);
  k.use(RAIL);
  k.box(f, a, y + h - 0.05, d - 0.03, e, y + h + 0.01, d + 0.04, 49);
  k.box(f, a, y + 0.06, d - 0.02, e, y + 0.11, d + 0.02, 17);
  const n = 9;
  for (let i = 1; i < n; i++) {
    const x = a + ((e - a) * i) / n;
    k.box(f, x - 0.018, y + 0.1, d - 0.015, x + 0.018, y + h - 0.05, d + 0.015, 13);
    k.shape(f, [[x, y + 0.3], [x + 0.045, y + 0.42], [x, y + 0.54], [x - 0.045, y + 0.42]], d + 0.02);
  }
}

/** Upper window with its surround, casements and Juliet railing. */
export function upperWindow(k: Kit, f: HeroFrame, c: number, b: Bay, seed: number, hw = 0.62) {
  const d = -DEPTH, a = c - hw, e = c + hw;
  k.use(REVEAL); k.reveal(f, a, SILL, e, HEAD, d, 0.1);
  k.pane(f, a, SILL + 0.8, e, HEAD, d, glass(seed, b.lit ?? 0, { room: 'hotel', blind: b.curtain ? 0 : 0.12 * (seed % 3), grade: { gain: 0.75, recess: [DEPTH, DEPTH] } }));
  if (b.curtain) {
    k.use({ mat: 'fabric', tint: '#4a7c8e', wear: 0.1, rough: 0.95, bounce: 0.6 });
    k.rect(f, a, 6.72, e, HEAD, d + 0.01);
    const n = 3 + (seed % 3);
    for (let i = 0; i < n; i++) k.box(f, a + i * 0.08, SILL + 0.8, d, a + i * 0.08 + 0.08, 6.68, d + 0.015 + (i % 2) * 0.015, 13);
  }
  k.use(JOINERY);
  const t = 0.08, dd = d + 0.07;
  k.box(f, a, SILL + 0.8, d, a + t, HEAD, dd, 9); k.box(f, e - t, SILL + 0.8, d, e, HEAD, dd, 5);
  k.box(f, a + t, HEAD - t, d, e - t, HEAD, dd, 33);
  k.box(f, a + t, 6.62, d, e - t, 6.74, dd + 0.03, 49);
  k.box(f, c - 0.05, SILL + 0.8, d, c + 0.05, 6.62, dd, 13);
  k.box(f, a + t, SILL + 0.8, d, e - t, SILL + 0.9, dd, 17);
  railing(k, f, a, e, SILL, d + 0.16);

  // surround in two steps
  k.use(trim(seed % 2 ? WHITE : '#ebe6dc', 0.05));
  const w = 0.22;
  if (b.quoin) {
    k.box(f, a - 0.16, SILL + 0.1, 0, a, HEAD, 0.1, 5); k.box(f, e, SILL + 0.1, 0, e + 0.16, HEAD, 0.1, 9);
    for (let i = 0; i < 4; i++) {
      const y0 = SILL + 0.35 + i * 0.55;
      k.ledge(f, a - 0.34, y0, 0, a - 0.1, y0 + 0.3, 0.11, 0.02); k.ledge(f, e + 0.1, y0, 0, e + 0.34, y0 + 0.3, 0.11, 0.02);
    }
    k.ledge(f, a - 0.38, HEAD, 0, e + 0.38, HEAD + 0.24, 0.12); k.ledge(f, a - 0.42, HEAD + 0.24, 0, e + 0.42, HEAD + 0.35, 0.24);
  } else {
    k.box(f, a - w, SILL + 0.1, 0, a, HEAD, 0.1, 5); k.box(f, e, SILL + 0.1, 0, e + w, HEAD, 0.1, 9);
    k.box(f, a - w - 0.07, SILL + 0.5, 0, a - w, HEAD, 0.05, 5); k.box(f, e + w, SILL + 0.5, 0, e + w + 0.07, HEAD, 0.05, 9);
    k.ledge(f, a - w - 0.1, HEAD, 0, e + w + 0.1, HEAD + 0.24, 0.12);
    k.ledge(f, a - w - 0.18, HEAD + 0.24, 0, e + w + 0.18, HEAD + 0.36, 0.26);
    for (const sg of [-1, 1]) {
      const x = c + sg * (hw + w);
      k.slab(f, [[x - sg * 0.02, SILL + 0.1], [x + sg * 0.18, SILL + 0.1], [x + sg * 0.16, SILL + 0.3], [x + sg * 0.06, SILL + 0.42], [x - sg * 0.02, SILL + 0.7]], 0, 0.12);
    }
  }
  if (b.quoin) k.slab(f, [[c - 0.13, HEAD - 0.06], [c + 0.13, HEAD - 0.06], [c + 0.2, HEAD + 0.42], [c - 0.2, HEAD + 0.42]], 0, 0.18);
  k.use(trim(WHITE, 0.16)); k.ledge(f, a - w - 0.22, SILL - 0.04, 0, e + w + 0.22, SILL + 0.1, 0.26);
  if (b.urns) for (const sg of [-1, 1]) urn(k, f, c + sg * 1.45);
}

function urn(k: Kit, f: HeroFrame, s: number) {
  k.use(trim(WHITE, 0.06));
  k.ledge(f, s - 0.32, 4.6, 0, s + 0.32, 4.82, 0.46);
  k.bevel(f, s - 0.25, 4.82, 0, s + 0.25, 5.45, 0.4, 0.04);
  k.ledge(f, s - 0.32, 5.45, 0, s + 0.32, 5.58, 0.46);
  const [x, z] = xz(k.p(f, s, 0, 0.22));
  k.shaft(x, z, [[0.14, 5.58], [0.14, 5.64], [0.06, 5.7], [0.08, 5.78], [0.18, 5.9], [0.2, 6.04], [0.16, 6.14], [0.19, 6.18], [0.18, 6.22], [0.1, 6.28], [0.04, 6.38], [0.06, 6.44], [0.01, 6.52]], 10);
}

function archBay(k: Kit, f: HeroFrame, s0: number, s1: number, i: number, rich: boolean, glow: number) {
  const c = (s0 + s1) / 2, map: Hole = [s0, 0, s1, 8], seg = rich ? 12 : 10;
  const M = (a: number, b: number, e: number, g: number) => k.mapped(f, [[a, b], [e, b], [e, g], [a, g]], 0, map);
  k.use(bayBrick(i, glow));
  M(s0, 0, c - R, STRING); M(c + R, 0, s1, STRING); k.spandrel(f, c, SPRING, R, STRING, 0, seg, map);
  k.use(TRIM_IN); k.soffit(f, c, SPRING, R, -THICK, 0, seg);
  k.use(BRICK_IN);
  k.quad(k.p(f, c - R, 0, 0), k.p(f, c - R, 0, -THICK), k.p(f, c - R, SPRING, -THICK), k.p(f, c - R, SPRING, 0));
  k.quad(k.p(f, c + R, 0, -THICK), k.p(f, c + R, 0, 0), k.p(f, c + R, SPRING, 0), k.p(f, c + R, SPRING, -THICK));
  const bk = back(k, f, s1, s1 - s0), m = (s1 - s0) / 2;
  k.rect(bk, 0, 0, m - R, 4.05); k.rect(bk, m + R, 0, s1 - s0, 4.05); k.spandrel(bk, m, SPRING, R, 4.05, 0, 6);
  // voussoirs
  k.use(trim(WHITE, 0.06));
  k.sweep(f, c, SPRING, 0, Math.PI, [[R, 0], [R, 0.06], [R + 0.14, 0.06], [R + 0.2, 0.1], [R + 0.3, 0.1], [R + 0.3, 0]], seg);
  const n = 11;
  for (let j = 1; j < n; j += 2) {
    if (j === 5) continue;
    const a0 = (Math.PI * (j + 0.05)) / n, a1 = (Math.PI * (j + 0.95)) / n;
    const P = (r: number, a: number): [number, number] => [c + Math.cos(a) * r, SPRING + Math.sin(a) * r];
    k.slab(f, [P(R + 0.03, a0), P(R + 0.4, a0), P(R + 0.4, (a0 + a1) / 2), P(R + 0.4, a1), P(R + 0.03, a1)], 0, 0.15);
  }
  k.slab(f, [[c - 0.12, SPRING + R - 0.04], [c + 0.12, SPRING + R - 0.04], [c + 0.18, STRING + 0.02], [c - 0.18, STRING + 0.02]], 0, 0.19);
  k.use(LAMP); k.box(f, s0 + 0.12, SPRING + 0.04, 0.03, s0 + 0.26, SPRING + 0.1, 0.14);
}

/** Impost and plinth of one pier, built in one piece across the joint between bays. */
function pier(k: Kit, f: HeroFrame, a: number, e: number, openL: boolean, openR: boolean) {
  const y = SPRING, L = (o: number) => (openL ? a - o : a), Rr = (o: number) => (openR ? e + o : e), ends = (openL ? 4 : 0) | (openR ? 8 : 0);
  // [outward offset, depth, height] from the foot of the necking to the top of the impost
  const prof: [number, number, number][] = [[0.02, 0, y - 0.42], [0.02, 0.06, y - 0.42], [0.02, 0.06, y - 0.26], [0.045, 0.1, y - 0.22], [0.045, 0.1, y - 0.15], [0.07, 0.16, y - 0.1], [0.07, 0.16, y + 0.03], [0.07, 0, y + 0.03]];
  for (let i = 0; i + 1 < prof.length; i++) {
    const [o0, d0, h0] = prof[i], [o1, d1, h1] = prof[i + 1];
    k.use(i >= 4 ? trim(WHITE, 0.14) : i >= 2 ? TRIM : trim('#e4dfd5'));
    k.quad(k.p(f, L(o0), h0, d0), k.p(f, Rr(o0), h0, d0), k.p(f, Rr(o1), h1, d1), k.p(f, L(o1), h1, d1));
    if (h1 - h0 < 1e-3) continue;
    if (openL) k.quad(k.p(f, L(o0), h0, -THICK), k.p(f, L(o0), h0, d0), k.p(f, L(o1), h1, d1), k.p(f, L(o1), h1, -THICK));
    if (openR) k.quad(k.p(f, Rr(o0), h0, d0), k.p(f, Rr(o0), h0, -THICK), k.p(f, Rr(o1), h1, -THICK), k.p(f, Rr(o1), h1, d1));
  }
  k.box(f, L(0.07), y - 0.42, -THICK - 0.04, Rr(0.07), y + 0.03, 0, 50);
  k.use(PLINTH); k.box(f, L(0.035), -0.4, -THICK - 0.05, Rr(0.035), 0.42, 0.06, 19 | ends);
}

function portalBay(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const c = (s0 + s1) / 2, hw = 1.05, top = 3.45;
  k.use(TRIM);
  k.courses(f, s0, 0.45, c - hw, top, 0.12); k.courses(f, c + hw, 0.45, s1, top, 0.12);
  k.box(f, s0, top, 0, s1, STRING, 0.1, 45);
  k.wall(f, s0, 0, s1, top, 0.07, [[c - hw, 0, c + hw, top]]);
  k.use(REVEAL); k.reveal(f, c - hw, FLOOR_H, c + hw, top, -THICK, 0.12);
  for (const [a, e] of [[s0, c - hw], [c + hw, s1]]) {
    k.use(trim(WHITE, 0.06)); k.ledge(f, a - 0.04, SPRING - 0.12, 0, e + 0.04, SPRING + 0.06, 0.22);
    k.use(PLINTH); k.ledge(f, a - 0.03, -0.4, 0, e + 0.03, 0.45, 0.18);
  }
  k.use(TRIM);
  k.ledge(f, c - 1.5, 3.6, 0.1, c + 1.5, 3.68, 0.2, 0.02); k.ledge(f, c - 1.5, 4.07, 0.1, c + 1.5, 4.15, 0.2, 0.02);
  k.use(tile('name', WHITE, { glow: 0.06, glowColor: WARM })); k.rect(f, c - 1.4, 3.7, c + 1.4, 4.05, 0.11);
  const bk = back(k, f, s1, s1 - s0), m = (s1 - s0) / 2;
  k.use(BRICK_IN); k.wall(bk, 0, 0, s1 - s0, 4.05, 0, [[m - hw, 0, m + hw, top]]);
}

/** Inner wall of the five-foot way. */
function innerBay(k: Kit, f: HeroFrame, s0: number, s1: number, b: Bay, seed: number) {
  const c = (s0 + s1) / 2, d = -WALK, kind = b.inner ?? 'win';
  const hw = kind === 'win' ? 0.72 : 0.95, y0 = kind === 'door' ? FLOOR_H : 0.85, y1 = 2.7, g = d - 0.25;
  const hole: Hole = [c - hw, y0, c + hw, y1 + hw];
  k.use(BRICK_IN); k.wall(f, s0, 0, s1, 4.05, d, [hole]); k.spandrel(f, c, y1, hw, y1 + hw, d, 8);
  k.use(REVEAL); k.reveal(f, c - hw, y0, c + hw, y1 + hw, g, d); k.soffit(f, c, y1, hw, g, d, 8);
  k.pane(f, c - hw, y0, c + hw, y1 + hw, g, glass(seed, b.lit ?? 0.5, { depth: 6, grade: { gain: 0.85 } }));
  k.use(TRIM_IN);
  k.arc(f, c, y1, hw, hw + 0.16, 0, Math.PI, d, d + 0.06, 8);
  k.box(f, c - hw - 0.16, y0, d, c - hw, y1, d + 0.06, 13); k.box(f, c + hw, y0, d, c + hw + 0.16, y1, d + 0.06, 13);
  if (kind !== 'door') k.box(f, c - hw - 0.22, y0 - 0.12, d, c + hw + 0.22, y0, d + 0.14, OUTB);
  k.use(JOINERY);
  const t = 0.08, dd = g + 0.06;
  k.box(f, c - hw, y0, g, c - hw + t, y1, dd, 9); k.box(f, c + hw - t, y0, g, c + hw, y1, dd, 5);
  k.box(f, c - hw, y0, g, c + hw, y0 + (kind === 'door' ? 0.3 : t), dd, 17);
  k.box(f, c - hw, y1 - 0.05, g, c + hw, y1 + 0.05, dd, 49);
  for (const o of kind === 'pair' ? [-0.32, 0.32] : [0]) k.box(f, c + o - 0.045, y0, g, c + o + 0.045, y1, dd, 13);
  k.box(f, c - 0.035, y1, g, c + 0.035, y1 + hw, dd, 13);
  k.arc(f, c, y1, hw - t, hw, 0, Math.PI, dd, dd, 8);
  // pilaster and cross beam
  k.use(TRIM_IN); k.box(f, s0, 0, d, s0 + 0.5, 4.0, d + 0.14, 9);
  k.box(f, s0 + 0.5, 0, d, kind === 'door' ? c - hw - 0.16 : s1, 0.35, d + 0.04, 17);
  if (kind === 'door') k.box(f, c + hw + 0.16, 0, d, s1, 0.35, d + 0.04, 17);
  k.box(f, s0 + 0.4, 3.55, d, s0 + 0.56, 3.75, d + 0.2, OUTB);
  k.box(f, s0, 3.75, d, s0 + 0.4, 4.0, -THICK, 44);
}

export function front(k: Kit, F: Front) {
  const { f, bays, rich } = F, n = bays.length, w = f.len / n;
  if (!k.near) { farFront(k, F); return; }
  bays.forEach((b, i) => {
    const s0 = i * w, s1 = s0 + w, c = s0 + w / 2, map: Hole = [s0, 0, s1, 8], glow = 0.16 + 0.05 * ((i * 7) % 3);
    if (b.kind === 'portal') portalBay(k, f, s0, s1); else archBay(k, f, s0, s1, i, rich, glow);
    k.use(bayBrick(i, glow));
    const M = (a: number, y: number, e: number, g: number) => k.mapped(f, [[a, y], [e, y], [e, g], [a, g]], 0, map);
    M(s0, 4.55, c - 0.62, WALL); M(c + 0.62, 4.55, s1, WALL); M(c - 0.62, 4.55, c + 0.62, SILL); M(c - 0.62, HEAD, c + 0.62, WALL);
    upperWindow(k, f, c, b, F.seed + i);
    innerBay(k, f, s0, s1, { ...b, lit: [0.45, 0.3, 0.55, 0.2, 0.4][(i + F.seed) % 5] }, F.seed + 50 + i);
    if (i % 2 === 0 || b.kind === 'portal') {
      const [x, z] = xz(k.p(f, c, 0, -1.6));
      k.use(IRON); k.cyl(x, z, 0.02, 3.75, 4.0, 4, 0.02, false);
      k.use(LAMP); k.blob([x, k.g + 3.65, z], 0.13, 0.13, 0.13, 8);
      k.light([x, k.g + 3.4, z], WARM, 0.45, 5);
    }
  });
  const arch = (i: number) => i >= 0 && i < n && bays[i].kind !== 'portal';
  for (let i = 0; i <= n; i++) {
    if (!arch(i - 1) && !arch(i)) continue;
    pier(k, f, arch(i - 1) ? (i - 0.5) * w + R : i * w, arch(i) ? (i + 0.5) * w - R : i * w, arch(i - 1), arch(i));
  }
  const strip = (d0: number, d1: number) => [xz(k.p(f, 0, 0, d0)), xz(k.p(f, f.len, 0, d0)), xz(k.p(f, f.len, 0, d1)), xz(k.p(f, 0, 0, d1))];
  k.use(FLOOR); k.cap(strip(0, -WALK), FLOOR_H);
  k.use(PLINTH); k.rect(f, 0, -0.4, f.len, FLOOR_H, -0.02);
  k.use(SOFFIT); k.cap(strip(-THICK, -WALK), 4.0, true);
  k.use(trim(WHITE, 0.03));
  k.mould(f, 0, f.len, [[0, STRING - 0.05], [0.1, STRING], [0.1, STRING + 0.1], [0.26, STRING + 0.18], [0.3, STRING + 0.22], [0.3, STRING + 0.34], [0.26, STRING + 0.38], [0, STRING + 0.4]], F.e0, F.e1);
  k.use(TRIM2); k.rect(f, 0, 7.42, f.len, WALL, 0.04); k.mould(f, 0, f.len, [[0, 7.38], [0.08, 7.4], [0.08, 7.46], [0.04, 7.48]]);
  k.use(trim(WHITE, 0.03));
  k.mould(f, 0, f.len, [[0, WALL - 0.04], [0.12, WALL + 0.02], [0.12, 8.14], [0.5, 8.18], [0.56, 8.24], [0.56, 8.36], [0.68, 8.43], [0.68, EAVE], [0, EAVE]], F.e0, F.e1);
  k.dentils(f, 0, f.len, 7.96, 8.16, 0.12, 0.26, rich ? 0.26 : 0.32);
  for (const i of F.pipes) {
    const s = i * w;
    k.use(PIPE);
    const pts: [number, number][] = [[0.1, 0.22], [4.1, 0.22], [4.3, 0.38], [4.62, 0.38], [4.8, 0.14], [7.45, 0.14]];
    for (let j = 0; j + 1 < pts.length; j++) k.rod(k.p(f, s, ...pts[j]), k.p(f, s, ...pts[j + 1]), 0.07, 6);
    k.ledge(f, s - 0.22, 7.5, 0, s + 0.22, 7.84, 0.34);
    k.box(f, s - 0.12, 7.4, 0, s + 0.12, 7.5, 0.24, OUTB);
    if (rich) for (const y of [1.3, 5.6, 6.7]) k.box(f, s - 0.09, y, y < 4 ? 0.13 : 0.05, s + 0.09, y + 0.08, y < 4 ? 0.31 : 0.23, 31);
  }
}

/** Coarse fronts. LOD1 keeps openings and ledges so the shadow proxy casts them. */
function farFront(k: Kit, { f, bays, e0, e1 }: Front) {
  const w = f.len / bays.length;
  if (k.far) {
    k.use({ mat: 'brick', tint: '#a08a7c' }); k.rect(f, 0, -0.4, f.len, EAVE);
    k.pane(f, 0, 0.2, f.len, 7.4, 0.05, { room: 'restaurant', lit: 0.4, kelvin: 2800, cell: [w, 3.6], litShare: 0.4, frame: [0.6, 0.4], frameColor: '#a8958a' });
    return;
  }
  const B: HeroSurface = { mat: 'brick', tint: '#8f6a58', glow: 0.04, glowColor: WARM }, T: HeroSurface = { mat: 'plaster', tint: WHITE, glow: 0.06, glowColor: WARM };
  bays.forEach((b, i) => {
    const s0 = i * w, s1 = s0 + w, c = s0 + w / 2, top = b.kind === 'portal' ? 3.45 : SPRING;
    k.use(B);
    k.rect(f, i ? c - w + R : s0, -0.4, c - R, 4.6); if (i === bays.length - 1) k.rect(f, c + R, -0.4, s1, 4.6);
    if (b.kind === 'portal') k.rect(f, c - R, top, c + R, 4.6); else k.spandrel(f, c, SPRING, R + 0.05, 4.6, 0, 5);
    k.rect(f, i ? c - w + 0.62 : s0, 4.6, c - 0.62, WALL); if (i === bays.length - 1) k.rect(f, c + 0.62, 4.6, s1, WALL);
    k.rect(f, c - 0.62, 4.6, c + 0.62, SILL); k.rect(f, c - 0.62, HEAD, c + 0.62, WALL);
    k.use(T);
    if (b.kind === 'portal') { k.rect(f, s0, 0, c - R, STRING, 0.1); k.rect(f, c + R, 0, s1, STRING, 0.1); k.rect(f, c - R, top, c + R, STRING, 0.1); }
    else { k.arc(f, c, SPRING, R, R + 0.36, 0, Math.PI, 0.05, 0.05, 5); k.soffit(f, c, SPRING, R + 0.05, -THICK, 0.05, 5); const joined = (j: number) => j >= 0 && j < bays.length && bays[j].kind !== 'portal';
      k.rect(f, joined(i - 1) ? c - w + R : s0, SPRING - 0.4, c - R, SPRING, 0.06); if (!joined(i + 1)) k.rect(f, c + R, SPRING - 0.4, s1, SPRING, 0.06); }
    k.quad(k.p(f, c - R, 0, 0), k.p(f, c - R, 0, -THICK), k.p(f, c - R, top, -THICK), k.p(f, c - R, top, 0));
    k.quad(k.p(f, c + R, 0, -THICK), k.p(f, c + R, 0, 0), k.p(f, c + R, top, 0), k.p(f, c + R, top, -THICK));
    k.reveal(f, c - 0.62, SILL, c + 0.62, HEAD, -DEPTH, 0.1);
    k.wall(f, c - 0.86, SILL + 0.1, c + 0.86, HEAD + 0.22, 0.1, [[c - 0.62, SILL + 0.1, c + 0.62, HEAD]]);
    k.box(f, c - 1.0, SILL - 0.02, 0, c + 1.0, SILL + 0.08, 0.24, 17); k.box(f, c - 0.96, HEAD, 0, c + 0.96, HEAD + 0.32, 0.22, 17);
    k.pane(f, c - 0.62, SILL, c + 0.62, HEAD, -DEPTH, glass(i, b.lit ?? 0, { room: 'hotel', bars: [2, 3], frame: [0, 0.33], frameColor: '#b9bcb8', grade: { gain: 0.75, bar: 0.1 } }));
    k.pane(f, c - 0.75, 0.8, c + 0.75, 3.2, -WALK + 0.05, glass(i + 50, 0.5, { bars: [2, 1], frameColor: WHITE }));
  });
  k.use({ mat: 'brick', tint: '#7a5a4a' }); k.rect(f, 0, 0, f.len, 4.0, -WALK);
  const strip = [xz(k.p(f, 0, 0, 0)), xz(k.p(f, f.len, 0, 0)), xz(k.p(f, f.len, 0, -WALK)), xz(k.p(f, 0, 0, -WALK))];
  k.use(FLOOR); k.cap(strip, FLOOR_H); k.use(SOFFIT); k.cap(strip, 4.0, true);
  k.use(T); k.rect(f, 0, 7.42, f.len, WALL, 0.04);
  k.mould(f, 0, f.len, [[0, STRING + 0.08], [0.26, STRING + 0.24], [0.26, STRING + 0.32], [0, STRING + 0.36]], e0, e1);
  k.mould(f, 0, f.len, [[0, 8.1], [0.5, 8.26], [0.62, 8.45], [0, 8.47]], e0, e1);
}
