// The Treasury: curved blue glass front in a silver and blue grid, twin silver drums and a stepped stone podium.
import { cleanRing, orient, pointInPoly, safeInset } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { cells, clad, edges, p2, paint, Plan, ROOF, skin, TUNE } from './kit';
import type { Kit } from './kit';

const FL = 3.9, BASE = 8.4, NF = 8, TOP = BASE + NF * FL;   // 39.6
const CROWN = TOP + 4.6, DRUM = 48, R = 4.5;
const COOL = '#dfe6f2';

const silver = clad('drum', '#b8bdc4', { metal: 0.35, bounce: 0.6, glow: 0.015, glowColor: COOL });
const blue = clad('blue', '#5470a4', { metal: 0.05, bounce: 0.6, glow: 0.015, glowColor: COOL });
const ledge: HeroSurface = paint('#5878b8', { metal: 0, rough: 0.5, bounce: 0.75, fill: 0.1, glow: 0.015, glowColor: COOL });
const soffit: HeroSurface = paint('#2a3650', { ao: 0.8, bounce: 0.4 });
const fin: HeroSurface = paint('#b4bac4', { metal: 0.15, rough: 0.45, bounce: 0.65, glow: 0.02, glowColor: COOL });
const stone = clad('stone', '#b4b5b4', { bounce: 0.55, glow: 0.015, glowColor: COOL });
const endwall = clad('stone', '#9c9fa3', { bounce: 0.55, glow: 0.015, glowColor: COOL });
const dark: HeroSurface = paint('#2c3440', { ao: 0.7 });
const gap: HeroSurface = paint('#46546c', { ao: 0.9, bounce: 0.5 });

const glass = (seed: number, w: number, h: number, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office-open', tint: '#3c4c66', lit: 0.8, litShare: 0.35, kelvin: 5200, depth: 8, seed, reflect: 0.9, blind: 0.08,
  cell: [w, h], bars: [3, 2], frameColor: '#1e2634', grade: { gain: 0.9, chroma: 0.3, steady: 0.7, bar: 0.08 }, ...o,
});
const farGrid = cells({ cell: [3.4, FL], frame: [0.14, 0.16], frameColor: '#6a7c9c', tint: '#34507e', reflect: 0.9, litShare: 0.35, kelvin: 5200 });
const grid = skin('tgrid', '#4a5c7c', 0.16, COOL, farGrid, 0.5);
const pod = skin('tpod', '#a8a8a4', 0.16, '#f0e6d8', cells({ cell: [6.4, 4.5], frame: [0.35, 0.3], frameColor: '#c0beb8', tint: '#33496c', litShare: 0.4 }), 0.5);

/** Flush curtain wall outside the grid, which mirrors more sky. */
const flush = (seed: number, w: number) => glass(seed, w, FL, { tint: '#44628a', bars: [3, 3], reflect: 1, blind: 0, grade: { gain: Math.min(1.95, TUNE.flush), chroma: 0.35, steady: 0.85, bar: 0.14 }, frameColor: '#34486a' });

/** One bay of the front: glass behind projecting blue ledges and a continuous silver fin. */
function bay(k: Kit, f: HeroFrame, i0: number, seed: number, h0: number, last = false) {
  const L = f.len, g0 = BASE + i0 * FL, dep = 0.6, fw = TUNE.fin;
  if (k.far) {
    if (i0 > 0) k.pane(f, 0, h0, L, g0, 0, glass(seed, L, FL));
    k.pane(f, 0, g0, L, TOP, 0, farGrid);
    return;
  }
  if (i0 > 0) {
    k.pane(f, 0, h0, L, g0, 0, flush(seed, L));
    k.use(ledge); k.slab(f, 0, L, -dep, 0, g0);
  }
  k.pane(f, 0, g0, L, TOP, -dep, glass(seed + 100, L, FL, { tint: '#3e5070', bars: [2, 3], reflect: 1, blind: 0.05, frameColor: '#26324a', grade: { gain: TUNE.grid, chroma: 0.32, steady: 0.8, bar: 0.12, recess: [0.5, 0] } }));
  k.use(ledge);
  for (let i = i0; i <= NF; i++) { const h = BASE + i * FL; k.box(f, -0.05, h - 0.32, -dep, L + 0.05, h + 0.32, 0.35, 1 | 16); }
  k.use(soffit);
  for (let i = i0; i <= NF; i++) { const h = BASE + i * FL; k.slab(f, -0.05, L + 0.05, -dep, 0.35, h - 0.32, true); }
  // shade thrown under each ledge
  for (let i = i0; i < NF; i++) { const h = BASE + (i + 1) * FL; k.rect(f, 0, h - 0.65, L, h - 0.32, -dep + 0.04); }
  k.use(fin);
  k.box(f, -fw, g0 - 0.35, -dep, fw, TOP + 0.35, 0.4, 1 | 4 | 8);
  if (last) k.box(f, L - fw, g0 - 0.35, -dep, L + fw, TOP + 0.35, 0.4, 1 | 4 | 8);
}

function drum(k: Kit, c: Vec2, face: number) {
  const seg = k.far ? 10 : k.near ? 32 : 20;
  const P = (a: number, r: number, h: number): Vec3 => [c[0] + Math.cos(a) * r, k.g + h, c[1] + Math.sin(a) * r];
  const Q = (a: number, r: number): Vec2 => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
  // glazed cut facing the entrance
  const half = 0.66, lo = BASE + 2, hi = TOP - 2.2;
  const arc = (a0: number, a1: number, h0: number, h1: number) => {
    const n = Math.max(2, Math.round(seg * (a1 - a0) / (Math.PI * 2))), pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = a1 - (a1 - a0) * i / n, nn: Vec3 = [Math.cos(a), 0, Math.sin(a)];
      pos.push(P(a, R, h0), P(a, R, h1)); nrm.push(nn, nn); uv.push([a * R, h0], [a * R, h1]);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
    }
    k.use(silver); k.m.raw(pos, nrm, uv, idx);
  };
  arc(0, Math.PI * 2, 0, lo);
  arc(face + half, face + Math.PI * 2 - half, lo, hi);
  arc(0, Math.PI * 2, hi, DRUM);
  // frame across the chord, seen from outside
  const f = frameOn(Q(face + half, R), Q(face - half, R));
  const dep = k.far ? 0 : 0.7;
  k.pane(f, 0, lo, f.len, hi, -dep, glass(7, f.len, FL, { bars: [4, 3], frameColor: '#2a3444', grade: { gain: 1.3 * TUNE.grid, chroma: 0.3, steady: 0.7, bar: 0.1 } }));
  if (!k.far) {
    k.use(fin); for (let i = 1; i < 4; i++) { const s = f.len * i / 4; k.rect(f, s - 0.2, lo, s + 0.2, hi, -dep + 0.3); }
    k.use(silver); k.cheek(f, 0, -dep, 0, lo, hi, 1); k.cheek(f, f.len, -dep, 0, lo, hi, -1);
    const seg2: Vec2[] = [p2(f, 0, -dep), p2(f, f.len, -dep)];
    for (let i = 0; i <= 8; i++) seg2.push(Q(face - half + 2 * half * i / 8, R));
    k.cap(seg2, lo); k.cap(seg2, hi, true);
  }
  const ring: Vec2[] = [];
  for (let i = 0; i < seg; i++) ring.push(Q(i / seg * Math.PI * 2, R));
  k.use(ROOF); k.cap(ring, DRUM);
}

/** Blue fascia on posts above the roof edge. */
function crown(k: Kit, f: HeroFrame, lift = 0) {
  const g = shiftIn(f);
  k.use(blue); k.box(g, -0.05, TOP + 1.3 + lift, -0.5, g.len + 0.05, CROWN + lift, 0, k.far ? 1 : 1 | 2 | 16 | 32);
  k.use(gap); k.rect(g, -0.1, TOP, g.len + 0.1, TOP + 1.3 + lift, k.far ? -0.3 : -1.0);
  if (k.far) return;
  k.use(fin); k.box(g, -0.2, TOP, -0.6, 0.2, TOP + 1.3 + lift, -0.2, 1 | 4 | 8);
}
const shiftIn = (f: HeroFrame): HeroFrame => ({ ...f, o: p2(f, 0, -1.5) });

export function treasury(k: Kit) {
  const main = k.b[2].parts[0], parts = k.b[1].parts;
  const P = new Plan(main.obb.c, main.obb.u[0] < 0 ? [-main.obb.u[0], -main.obb.u[1]] : main.obb.u);
  const drums = parts.filter((p) => p.top > 40).map((p) => P.local(p.obb.c)).sort((a, b) => a[0] - b[0]);
  const [dw, de] = drums;

  // front curve through the mapped corners
  const pts: Vec2[] = [[-58.7, 6.3], [-46, 10.4], [-27.9, 14.8], [dw[0], dw[1] + 0.5], [de[0], de[1] + 0.3], [42.9, 11.8], [61.6, 6.0]];
  const vAt = (u: number) => {
    for (let i = 0; i < pts.length - 1; i++) if (u <= pts[i + 1][0]) { const t = (u - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t; }
    return pts[pts.length - 1][1];
  };
  const run = (u0: number, u1: number, n: number, bulge = 0) => {
    const out: HeroFrame[] = [];
    const q = (i: number) => { const t = i / n, u = u0 + (u1 - u0) * t; return P.p(u, vAt(u) + bulge * Math.sin(t * Math.PI)); };
    for (let i = 0; i < n; i++) out.push(frameOn(q(i), q(i + 1)));
    return out;
  };

  // west wing: the grid steps down toward the drum over flush glass
  const nw = 12, west = run(-58.7, dw[0] - 2.5, nw);
  const stepAt = (i: number) => { const j = nw - 1 - i; return i < 2 ? NF : j < 4 ? 3 : j < 7 ? 5 : 6; };   // steps down toward the drum
  west.forEach((f, i) => {
    const i0 = stepAt(i);
    if (i0 === NF) {
      if (k.far) k.pane(f, 0, BASE, f.len, TOP, 0, flush(i, f.len));
      else {
        k.pane(f, 0, BASE, f.len, TOP - 1.5, 0, flush(i, f.len));
        k.use(ledge); k.rect(f, 0, TOP - 1.5, f.len, TOP);
        k.slab(f, 0, f.len, -1.5, 0, TOP);
      }
      return;
    }
    bay(k, f, i0, 10 + i, BASE);
    crown(k, f);
    if (k.far) return;
    const p = stepAt(i - 1);
    if (p > i0) {
      k.use(ledge); k.cheek(f, 0, -0.6, 0, BASE + i0 * FL, BASE + p * FL, 1);
      k.box(f, -0.3, BASE + i0 * FL - 0.35, -0.6, 0.3, BASE + p * FL, 0.45, 1 | 4 | 8);
    }
  });
  const mid = run(dw[0] + 2.5, de[0] - 2.5, 6, 1.2);
  mid.forEach((f, i) => { bay(k, f, 0, 40 + i, BASE); crown(k, f, 1.2 * Math.sin((i + 0.5) / 6 * Math.PI)); });
  const ne = 14, east = run(de[0] + 2.5, 61.6, ne);
  east.forEach((f, i) => {
    if (i >= ne - 1) { k.pane(f, 0, BASE, f.len, TOP, 0, glass(90 + i, f.len, FL, { bars: [3, 3] })); return; }
    bay(k, f, i < 3 ? 3 : i < 7 ? 4 : i < 10 ? 5 : 6, 60 + i, BASE, i === ne - 2);
    crown(k, f);
  });
  if (!k.far) { k.use(ledge); for (const [i, a, b] of [[3, 3, 4], [7, 4, 5], [10, 5, 6], [ne - 1, 6, NF]]) k.cheek(east[i], 0, -0.6, 0, BASE + a * FL, BASE + b * FL, -1); }

  // ends and rear
  const back: Vec2[] = [[61.6, 6.0], [60.7, -17.7], [-20.2, -17.7], [-26, -14.6], [-61.6, -14.4], [-58.7, 6.3]].map(([u, v]) => P.p(u, v));
  for (let i = 0; i < back.length - 1; i++) {
    const f = frameOn(back[i], back[i + 1]);
    if (i === back.length - 2) { k.use(endwall); k.rect(f, 0, 0, f.len, TOP + 1); k.box(f, 0, TOP, -1, f.len, TOP + 1, 0, 2 | 4 | 8 | 16); continue; }
    k.use(pod); k.fit(f, 0, 0, f.len, 18, 6.4);
    k.use(grid); k.fit(f, 0, 18, f.len, TOP, 4, 4);
    if (f.len > 20) crown(k, f);
  }
  const outline: Vec2[] = [P.p(-58.7, 6.3), P.p(-46, 10.4), P.p(-27.9, 14.8), P.p(dw[0], dw[1]), P.p(de[0], de[1]), P.p(42.9, 11.8), ...back.slice(0, 5)];
  k.use(ROOF); k.cap(outline, TOP);
  k.use(dark);
  // base of the front behind the wings
  for (const f of [...west, ...mid, ...east]) k.rect(f, 0, 0, f.len, BASE);
  k.block(safeInset(orient(outline), 7), TOP, TOP + 2.6, { mat: 'louvre', tint: '#8d9094', sculpt: 'louvre', bounce: 0.4 });

  // drums, cuts turned toward the entrance
  const ang = (du: number, dv: number) => { const x = P.u[0] * du + P.v[0] * dv, z = P.u[1] * du + P.v[1] * dv; return Math.atan2(z, x); };
  drum(k, P.p(dw[0], dw[1]), ang(0.35, 0.94));
  drum(k, P.p(de[0], de[1]), ang(-0.5, 0.87));

  // stepped stone wings
  const wings = parts.filter((p) => p.top <= 18.5);
  for (const w of wings) {
    const r = orient(cleanRing(w.poly, 0.6));
    for (const f of edges(r)) {
      const q = p2(f, f.len / 2, 1.0);
      if (pointInPoly(q[0], q[1], outline)) continue;
      const nb = wings.find((o) => o !== w && pointInPoly(q[0], q[1], o.poly));
      if (nb || f.len < 3) { k.use(stone); k.rect(f, 0, nb ? nb.top : 0, f.len, w.top); continue; }
      k.use(pod); k.fit(f, 0, 0, f.len, w.top, 6.4);
      if (!k.far) { k.use(stone); k.box(f, 0, w.top - 0.4, 0, f.len, w.top + 0.5, 0.3, 1 | 16 | 32); }
    }
    k.use(ROOF); k.cap(r, w.top);
  }
  // entrance canopy between the drums
  const e = frameOn(P.p(dw[0], dw[1] + 4), P.p(de[0], de[1] + 4));
  k.use(stone); k.box(e, 0, 6.5, -6, e.len, BASE, 2, 61);
  k.use(ledge); k.box(e, 0, 7.6, 2, e.len, 8.0, 2.1, 1);
  k.pane(e, 0, 0, e.len, 6.5, -2, { room: 'lobby', lit: 0.8, kelvin: 3200, cell: [5, 6.5], litShare: 1, tint: '#3a3836' });
}
