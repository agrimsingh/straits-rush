// The forecourt on Upper Hokien Street: the round rendered drum, two vent hoods, the screened frontage with its ramp,
// steps and covered linkway, and the planted beds along the kerb. Below 3 m everything stays 3 m outside the edge of the race corridor.
import { Rng } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { F, nrm, sub } from './kit';
import type { Kit } from './kit';
import * as L from './look';
import { ARC, N, P, SOF, T, between, face, ring } from './plan';
import { hedge, ti } from './plants';
import type { Shrub } from './plants';

type SD = [number, number];
const G0 = 0.05; // foot of the forecourt
const RISE = 0.8; // floor of the raised walkway

const DRUMC = '#9a8d84';
const RENDER: HeroSurface = L.ph('drum', DRUMC, { mat: 'plaster', bounce: 0.55, age: 0.15, wear: 0.05 });
const RENDER_P: HeroSurface = L.pht('render', DRUMC, { mat: 'plaster', bounce: 0.55 });
const RENDER_IN: HeroSurface = L.pht('render', '#857a72', { mat: 'plaster', bounce: 0.4, ao: 0.85 });
const SLAT: HeroSurface = { mat: 'paint', tint: '#9a8272', rough: 0.6, metal: 0.05, detail: 0.1, bounce: 0.7 };
const SLAT_D: HeroSurface = { ...SLAT, tint: '#6e5c52', bounce: 0.5, ao: 0.9 };
const SLAT_E: HeroSurface = { ...SLAT, tint: '#3a302c', bounce: 0.3 };
const STRIP: HeroSurface = { mat: 'emissive', tint: '#f2e8d6', glow: 1.1, glowColor: L.LAMPW, fill: 1.0, bounce: 1 };
const VOID: HeroSurface = { mat: 'paint', tint: '#1c1a1a', rough: 0.9, detail: 0, bounce: 0.2 };
const RAIL: HeroSurface = { mat: 'steel-brushed', tint: '#a8a6a2', rough: 0.35, metal: 0.8, bounce: 0.4 };
const CONC: HeroSurface = L.pht('conc', '#8e8a86', { mat: 'concrete', bounce: 0.45 });
const TREAD: HeroSurface = L.ph('pave', '#8a8c90', { mat: 'granite', bounce: 0.5 });
const DADO: HeroSurface = L.pht('stone', '#3e3f44', { mat: 'granite', bounce: 0.4 });
const PALE: HeroSurface = L.pht('render', '#8a827a', { mat: 'plaster', bounce: 0.35 });
const SOFFIT: HeroSurface = L.pht('render', '#8a8680', { mat: 'plaster', bounce: 0.5 });
const POST: HeroSurface = { mat: 'paint', tint: '#80888f', rough: 0.5, metal: 0.3, detail: 0.15, bounce: 0.4 };
const GUTTER: HeroSurface = { mat: 'paint', tint: '#3c4046', rough: 0.5, metal: 0.3, detail: 0.1, bounce: 0.35 };
const SHEET: HeroSurface = L.ph('sheet', '#b8babc', { bounce: 1.0 });
const KERB: HeroSurface = L.pht('stone', '#56585e', { mat: 'granite', bounce: 0.4 });
const SOIL: HeroSurface = { mat: 'soil', tint: '#4a3c30', rough: 1, bounce: 0.3 };
const LAWN: HeroSurface = { mat: 'foliage', tint: '#4e6a34', rough: 0.95, bounce: 0.35 };

const at3 = (k: Kit, [s, d]: SD, h: number) => k.wp(P(s, d), h);
const capSD = (k: Kit, pts: SD[], h: number, down = false) => k.cap(ring(pts), h, down);

// ---------- drum ----------
export const DRUM: SD = [90.6, -4.2], DRUM_R = 5.6;
const DRUM_H = 8.6, RAD = Math.PI / 180;
/** Angles run from +s toward +d; seen from outside they fall from left to right. */
const onDrum = (a: number, r = DRUM_R): Vec2 => P(DRUM[0] + r * Math.cos(a * RAD), DRUM[1] + r * Math.sin(a * RAD));
const drumN = (a: number, k = 1): Vec3 => { const c = Math.cos(a * RAD) * k, s = Math.sin(a * RAD) * k; return [T[0] * c + N[0] * s, 0, T[1] * c + N[1] * s]; };
export const drumRing = (n = 16): Vec2[] => Array.from({ length: n }, (_, i) => onDrum((i * 360) / n));

function skin(k: Kit, a0: number, a1: number, h0: number, h1: number, r = DRUM_R, inward = false, whole = false) {
  if (a1 - a0 < 0.01 || h1 - h0 < 0.01) return;
  const n = Math.max(1, Math.ceil((a1 - a0) / (k.near ? 6 : 15))), A: Vec3[] = [], B: Vec3[] = [], Nn: Vec3[] = [], ua: Vec2[] = [], ub: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, q = onDrum(a, r), u = -a * RAD * r;
    A.push(k.wp(q, h0)); B.push(k.wp(q, h1)); Nn.push(drumN(a, inward ? -1 : 1)); ua.push([u, whole ? (h0 + 0.3) / 8.9 : h0]); ub.push([u, whole ? (h1 + 0.3) / 8.9 : h1]);
  }
  k.strip(A, B, Nn, ua, ub);
}
function sector(k: Kit, a0: number, a1: number, r0: number, r1: number, h: number, down = false) {
  const n = Math.max(1, Math.ceil((a1 - a0) / 8));
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
    k.quadT(k.wp(onDrum(a, r0), h), k.wp(onDrum(b, r0), h), k.wp(onDrum(b, r1), h), k.wp(onDrum(a, r1), h), [0, down ? -1 : 1, 0]);
  }
}
/** Radial face at angle a, facing toward growing (dir 1) or falling angles. */
function cheek(k: Kit, a: number, r0: number, r1: number, h0: number, h1: number, dir: 1 | -1) {
  k.quadT(k.wp(onDrum(a, r0), h0), k.wp(onDrum(a, r1), h0), k.wp(onDrum(a, r1), h1), k.wp(onDrum(a, r0), h1), drumN(a + 90 * dir));
}
/** Flat frame across a chord of the drum. */
const chord = (a0: number, a1: number, r: number) => F(onDrum(a1, r), onDrum(a0, r));

interface Opening { a0: number; a1: number; h0: number; h1: number; kind: 'open' | 'louvre' | 'deep' | 'door' | 'panel' | 'blocks' }
const OPENINGS: Opening[] = [
  { a0: 80, a1: 106, h0: 2.6, h1: 6.3, kind: 'open' },
  { a0: 49, a1: 74, h0: 2.6, h1: 6.3, kind: 'open' },
  { a0: 18, a1: 37, h0: 2.9, h1: 6.4, kind: 'louvre' },
  { a0: -11, a1: 11, h0: 2.8, h1: 6.4, kind: 'deep' },
  { a0: -38, a1: -21, h0: 2.9, h1: 6.4, kind: 'louvre' },
  { a0: -84, a1: -66, h0: 2.9, h1: 6.3, kind: 'blocks' },
  { a0: 80, a1: 106, h0: G0, h1: 2.1, kind: 'door' },
  { a0: -11, a1: 11, h0: 0.5, h1: 2.2, kind: 'panel' },
];

/** Louvre of separate angled blades in a framed recess. */
function louvre(k: Kit, { a0, a1, h0, h1, kind }: Opening) {
  const deep = kind === 'deep', r = DRUM_R - (deep ? 0.75 : 0.25), f = chord(a0, a1, r), w = f.len;
  k.use(VOID).rect(f, -0.1, h0, w + 0.1, h1, -0.22);
  k.use(RENDER_IN); cheek(k, a0, r - 0.3, DRUM_R, h0, h1, 1); cheek(k, a1, r - 0.3, DRUM_R, h0, h1, -1);
  sector(k, a0, a1, r - 0.3, DRUM_R, h0); sector(k, a0, a1, r - 0.3, DRUM_R, h1, true);
  const n = 18, p = (h1 - h0) / n, face = deep ? SLAT_D : SLAT;
  k.use(face);
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    k.quad(k.p(f, 0, y + 0.07, 0.03), k.p(f, w, y + 0.07, 0.03), k.p(f, w, y + p * 1.15, -0.1), k.p(f, 0, y + p * 1.15, -0.1));
  }
  k.use(SLAT_E);
  for (let i = 0; i < n; i++) { const y = h0 + i * p; k.rect(f, 0, y, w, y + 0.07, 0.03); k.flat(f, 0, w, -0.1, 0.03, y, true); }
  k.use(deep ? SLAT_E : SLAT_D);
  k.box(f, w / 2 - 0.04, h0, -0.15, w / 2 + 0.04, h1, 0.07, 13);
  for (const x of [0.04, w - 0.04]) k.box(f, x - 0.05, h0, -0.15, x + 0.05, h1, 0.06, 13);
  k.box(f, 0, h0, -0.15, w, h0 + 0.08, 0.06, 17); k.box(f, 0, h1 - 0.08, -0.15, w, h1, 0.06, 33);
  k.box(f, 0, (h0 + h1) / 2 - 0.03, -0.15, w, (h0 + h1) / 2 + 0.03, 0.05, 49);
}

function recess(k: Kit, o: Opening, depth: number) {
  const r = DRUM_R - depth, f = chord(o.a0, o.a1, r);
  k.use(RENDER_IN); cheek(k, o.a0, r, DRUM_R, o.h0, o.h1, 1); cheek(k, o.a1, r, DRUM_R, o.h0, o.h1, -1);
  sector(k, o.a0, o.a1, r, DRUM_R, o.h0); sector(k, o.a0, o.a1, r, DRUM_R, o.h1, true);
  return f;
}

function drum(k: Kit) {
  const c = P(...DRUM);
  if (!k.near) {
    if (k.far) k.use({ mat: 'plaster', tint: DRUMC, rough: 0.85, bounce: 0.3 }).cyl(c[0], c[1], DRUM_R, -0.3, DRUM_H, 10);
    else { k.use(RENDER); skin(k, -180, 180, -0.3, DRUM_H, DRUM_R, false, true); k.use(L.ROOF).cap(drumRing(20), DRUM_H); }
    if (!k.far) for (const o of OPENINGS) if (o.kind !== 'panel') { const f = chord(o.a0, o.a1, DRUM_R + 0.2); k.use(L.paint('#5a504c')).rect(f, 0.1, o.h0, f.len - 0.1, o.h1); }
    return;
  }
  // skin around the openings
  const cuts = [...new Set([-180, 180, ...OPENINGS.flatMap((o) => [o.a0, o.a1])])].sort((a, b) => a - b);
  k.use(RENDER);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1]; let y = -0.3;
    for (const o of OPENINGS.filter((q) => q.a0 <= a && q.a1 >= b).sort((p, q) => p.h0 - q.h0)) { skin(k, a, b, y, o.h0, DRUM_R, false, true); y = o.h1; }
    skin(k, a, b, y, DRUM_H, DRUM_R, false, true);
  }
  // roof behind a low parapet
  k.use(RENDER_P);
  skin(k, -180, 180, DRUM_H - 0.5, DRUM_H, DRUM_R - 0.3, true);
  sector(k, -180, 180, DRUM_R - 0.3, DRUM_R, DRUM_H);
  k.use(L.ROOF).cap(drumRing(40), DRUM_H - 0.5);

  // gallery behind the two open bays
  const g0 = 46, g1 = 110, gr = 3.3, y0 = 2.6, y1 = 6.3;
  k.use(RENDER_IN);
  skin(k, g0, g1, y0, y1, gr);
  cheek(k, g0, gr, DRUM_R - 0.35, y0, y1, 1); cheek(k, g1, gr, DRUM_R - 0.35, y0, y1, -1);
  for (const [a, b] of [[g0, 49], [74, 80], [106, g1]]) skin(k, a, b, y0, 6.3, DRUM_R - 0.35, true);
  k.use(SOFFIT); sector(k, g0, g1, gr, DRUM_R, 6.3, true);
  k.use(TREAD); sector(k, g0, g1, gr, DRUM_R, y0);
  k.use(RENDER_IN);
  for (const o of OPENINGS.filter((q) => q.kind === 'open')) { cheek(k, o.a0, DRUM_R - 0.35, DRUM_R, o.h0, o.h1, 1); cheek(k, o.a1, DRUM_R - 0.35, DRUM_R, o.h0, o.h1, -1); }
  // service doors with notices
  for (const [a, b] of [[52, 72], [82, 104]]) {
    const f = chord(a, b, gr + 0.25);
    k.use(RENDER_IN).box(f, 0, y0, -0.3, f.len, y0 + 2.3, 0, 28);
    k.use(L.ph('door', '#6a5c52', { bounce: 0.5 })).rect(f, 0, y0, f.len, y0 + 2.3, 0);
    k.use(L.LAMP); sector(k, (a + b) / 2 - 3, (a + b) / 2 + 3, 4.3, 4.5, 6.28, true);
    k.light(k.wp(onDrum((a + b) / 2, 4.5), 5.6), L.LAMPW, 0.8, 6);
  }
  // railings
  k.use(RAIL);
  for (const [a, b] of [[50, 61], [62, 73], [81, 92.5], [93.5, 105]]) {
    const rr = DRUM_R - 0.25, pt = (t: number, h: number) => k.wp(onDrum(a + (b - a) * t, rr), y0 + h);
    for (const h of [0.45, 0.75, 1.05]) for (let i = 0; i < 3; i++) k.rod(pt(i / 3, h), pt((i + 1) / 3, h), 0.03, 5);
    for (const t of [0, 0.5, 1]) k.rod(pt(t, 0), pt(t, 1.05), 0.03, 5);
  }
  for (const o of OPENINGS) {
    if (o.kind === 'louvre' || o.kind === 'deep') louvre(k, o);
    else if (o.kind === 'panel') { const f = recess(k, o, 0.2); k.use(RENDER_P).rect(f, -0.05, o.h0, f.len + 0.05, o.h1); }
    else if (o.kind === 'blocks') { const f = recess(k, o, 0.3); k.use(L.ph('blocks', '#6f7f7c', { bounce: 0.5 })).rect(f, 0, o.h0, f.len, o.h1); }
    else if (o.kind === 'door') {
      const f = recess(k, o, o.h0 > 1 ? 0.6 : 1.4);
      k.use(L.ph('door', '#5a4e48', { bounce: 0.5 })).rect(f, 0, o.h0, f.len, o.h1);
      k.light(k.p(f, f.len / 2, 1.9, 0.8), L.LAMPW, 0.6, 5);
    }
  }
  // floodlight on the flank
  const f = chord(112, 116, DRUM_R);
  k.use(L.FRAME).box(f, 0, 3.6, -0.05, f.len, 3.85, 0.2, 63);
}

/** Curved hood of segmented sheet steel over a ventilation shaft, its mouth turned down along `f`. */
function hood(k: Kit, f: HeroFrame) {
  const R = 0.72, y = 1.8, B = 0.66, seg = k.near ? 24 : 8, bend = k.near ? 12 : 3;
  const path: [number, number, number][] = [[0, -0.5, 0], [y, -0.5, 0]];
  for (let i = 1; i <= bend; i++) { const a = (i / bend) * 2.25; path.push([y + Math.sin(a) * B, -0.5 + (1 - Math.cos(a)) * B, a]); }
  const ringAt = (j: number, r: number, t0 = 0) => {
    const [h, d, a] = path[j], out: { p: Vec3; n: Vec3 }[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2 + t0, x = Math.cos(t), w = Math.sin(t);
      const nh = Math.sin(a) * w, nd = -Math.cos(a) * w;
      out.push({ p: k.p(f, x * r, h + nh * r, d + nd * r), n: nrm([f.t[0] * x + f.n[0] * nd, nh, f.t[1] * x + f.n[1] * nd]) });
    }
    return out;
  };
  const sweep = (r: number, j0: number, sign: number, j1 = path.length - 1, cut = 0) => {
    for (let j = j0; j < j1; j++) {
      const A = ringAt(j, r), C = ringAt(j + 1, r), uv = A.map((_, i) => [i * 0.3, j] as Vec2);
      const M = A.map((q, i) => [q.p[0] + (C[i].p[0] - q.p[0]) * cut, q.p[1] + (C[i].p[1] - q.p[1]) * cut, q.p[2] + (C[i].p[2] - q.p[2]) * cut] as Vec3);
      k.strip(M, C.map((q) => q.p), A.map((q) => [q.n[0] * sign, q.n[1] * sign, q.n[2] * sign] as Vec3), uv, uv.map(([u, v]) => [u, v + 1] as Vec2));
    }
  };
  k.use({ mat: 'paint', tint: '#c4c7ca', rough: 0.4, metal: 0.25, detail: 0.1, bounce: 0.6, fill: 0.12, weather: 0.3 });
  sweep(R, 0, 1);
  if (k.near) {
    k.use({ mat: 'paint', tint: '#8e9296', rough: 0.45, metal: 0.3, detail: 0.1, bounce: 0.5 });
    for (let j = 2; j < path.length - 1; j += 3) sweep(R + 0.012, j, 1, j + 1, 0.8);
    sweep(R + 0.02, path.length - 2, 1, path.length - 1, 0.6);
    k.use(L.paint('#7a7a7c', { bounce: 0.7 }));
    sweep(R - 0.03, 5, -1);
  }
  k.use(L.paint('#4a4848', { bounce: 0.6 })).polyT(ringAt(k.near ? 7 : path.length - 1, R - 0.02).slice(0, seg).map((q) => q.p), [f.n[0], 0, f.n[1]]);
}

// ---------- screened frontage ----------
/** Line of the ground-floor wall under the first five bays. */
const WALL: SD[] = [[80.5, -3.4], [80.5, -7], [86, -10.5], [90.5, -15.5], [92.2, -21.5], [92.6, -30], [92.2, -38.6], [96.6, -40.2]];

const LOBBY = L.lit('lobby', 0.4, { tint: '#24262a', bounce: 0.6, fill: 0.3, glowColor: '#ffe2c0' });
const BAR: HeroSurface = { mat: 'paint', tint: '#2e2c2c', rough: 0.5, metal: 0.3, detail: 0.05, bounce: 0.35 };

/** Dim glazing over a granite dado. */
function screen(k: Kit, f: HeroFrame, a: number, b: number, y: number, seed: number, full = false) {
  const dado = full ? y : y + 1.15, back = k.near ? -0.35 : 0;
  if (!full) k.use(DADO).box(f, a, -0.3, -0.4, b, dado, 0.06, 17);
  else if (k.near) k.use(DADO).box(f, a, -0.3, -0.4, b, y + 0.1, 0.02, 17);
  k.use(LOBBY).uvq(f, a, dado, b, SOF, back, seed * 2.3, 0, seed * 2.3 + b - a, 1);
  if (!k.near) return;
  k.use(VOID); k.jamb(f, a, dado, SOF, back, 0, 1); k.jamb(f, b, dado, SOF, back, 0, -1);
  k.use(BAR);
  const n = Math.max(1, Math.round((b - a) / 1.6));
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; k.box(f, x - 0.045, dado, back, x + 0.045, SOF, back + 0.12, 13); }
  for (const h of [dado, y + 2.5, SOF - 0.12]) k.box(f, a, h, back, b, h + 0.08, back + 0.1, 49);
}
function pier(k: Kit, f: HeroFrame, a: number, b: number, y: number, dado = true) {
  if (dado) k.use(DADO).box(f, a, -0.3, -0.3, b, y + 1.25, 0.12, 29);
  k.use(PALE).box(f, a, dado ? y + 1.25 : -0.3, -0.3, b, SOF, dado ? 0.08 : 0.12, 13);
}

function frontage(k: Kit) {
  const fs = WALL.slice(1).map((p, i) => between(WALL[i], p));
  if (k.far) { k.use(L.SHADE); for (let i = 0; i < 5; i++) { const f = between(ARC[i], ARC[i + 1]); k.rect(f, 0, 0, f.len, SOF, -0.3); } return; }
  k.use(SOFFIT); capSD(k, [...WALL, [97.0, -39.3], [97.6, -30], [96.9, -20.6], [93.7, -12.3], [85.5, -5.4]], SOF + 0.02, true);
  fs.forEach((f, i) => {
    const w = f.len, y = i >= 3 ? RISE : G0;
    if (i === 0) { k.use(PALE).rect(f, 0, -0.3, w, SOF); return; }
    if (i === 6) { screen(k, f, 0, w, RISE, 46); return; }
    if (i <= 2) {
      // screened bays behind the drum
      screen(k, f, 0, w, y, 40 + i, true);
      return;
    }
    if (i === 5) { entrance(k, f); return; }
    if (i === 3) { screen(k, f, 0, w - 1.0, y, 43, true); pier(k, f, w - 1.0, w, y, false); return; }
    screen(k, f, 0, w * 0.5, y, 44); pier(k, f, w * 0.5, w * 0.5 + 1.2, y, false); screen(k, f, w * 0.5 + 1.2, w, y, 45);
  });
  if (k.near) for (let d = -17; d > -39; d -= 3.2) {
    const s = d > -21 ? 93.2 : 94.2;
    k.use(STRIP); capSD(k, [[s, d], [s + 1.0, d], [s + 1.0, d - 0.12], [s, d - 0.12]], SOF - 0.03, true);
  }
}

/** Side entrance: a dim opening beside a run of glazing, with a lobby beyond. */
function entrance(k: Kit, f: HeroFrame) {
  const w = f.len, a = 2.6, b = 6.2;
  screen(k, f, 0, a, RISE, 47); screen(k, f, b, w, RISE, 48);
  const lobby = { room: 'lobby' as const, tint: '#34383a' as const, lit: 0.6, kelvin: 3200, depth: 8, seed: 14, reflect: 0.3, bars: [3, 1] as [number, number], frameColor: '#33353a' as const, see: 0.35, grade: { gain: 0.6 } };
  if (!k.near) { k.pane(f, a, RISE, b, SOF, 0, lobby); return; }
  const back = -2.2;
  k.use(L.inside('marble', '#6a665f', { rough: 0.35, indoor: 0.5 })).flat(f, a, b, back, 0, RISE);
  k.use(L.inside('plaster', '#3e3c3a', { indoor: 0.4 })).flat(f, a, b, back, 0, SOF - 0.3, true);
  k.jamb(f, a, RISE, SOF, back, 0, 1); k.jamb(f, b, RISE, SOF, back, 0, -1);
  k.use(BAR).box(f, a, SOF - 0.5, -0.2, b, SOF, 0.06, 33);
  k.pane(f, a, RISE, b, SOF - 0.3, back, lobby);
  k.use({ mat: 'glass-clear', tint: '#3a4446', transmit: '#8a9290' }).rect(f, a, RISE, b, SOF - 0.5, -0.3);
  k.use(BAR); for (let i = 0; i <= 3; i++) { const x = a + ((b - a) * i) / 3; k.box(f, x - 0.05, RISE, -0.35, x + 0.05, SOF - 0.5, -0.22, 13); }
  k.box(f, a, RISE + 2.5, -0.35, b, RISE + 2.6, -0.22, 49);
  k.use({ mat: 'emissive', tint: '#efe6d6', glow: 1.1, glowColor: L.LAMPW, indoor: 1 });
  for (const d of [-1.2]) k.flat(f, a + 1, b - 1, d - 0.08, d + 0.08, SOF - 0.32, true);
  k.light(k.p(f, (a + b) / 2, 3.4, -1.2), L.LAMPW, 1.0, 7);
}

// ---------- ramp, steps and linkway ----------
function rail(k: Kit, a: Vec3, b: Vec3, rails = [0.55, 0.95], pitch = 1.8) {
  if (!k.near) return;
  k.use(RAIL);
  const up = (p: Vec3, h: number): Vec3 => [p[0], p[1] + h, p[2]], n = Math.max(1, Math.round(Math.hypot(...sub(b, a)) / pitch));
  for (const h of rails) k.rod(up(a, h), up(b, h), 0.028, 5);
  for (let i = 0; i <= n; i++) { const t = i / n, p: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; k.rod(p, up(p, rails[rails.length - 1]), 0.028, 5); }
}
/** Sloping slab between two stations along d. */
function ramp(k: Kit, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number) {
  k.use(TREAD).quadT(at3(k, [s0, d0], h0), at3(k, [s1, d0], h0), at3(k, [s1, d1], h1), at3(k, [s0, d1], h1), [0, 1, 0]);
  k.use(CONC);
  for (const [s, sg] of [[s0, -1], [s1, 1]]) k.quadT(at3(k, [s, d0], -0.3), at3(k, [s, d1], -0.3), at3(k, [s, d1], h1), at3(k, [s, d0], h0), [T[0] * sg, 0, T[1] * sg]);
}

const R0 = -22.5, R1 = -34.5, R2 = -39.2, S0 = 94.9, S1 = 96.6;

function walkway(k: Kit) {
  if (k.far) return;
  // raised walk along the wall
  const deck: SD[] = [[92.0, -21.5], [S0, -21.5], [S0, R2 + 3.6], [96.6, R2 + 3.6], [96.6, R2], [S0, R2], [92.0, R2]];
  k.use(CONC).prism(ring(deck), -0.3, RISE - 0.01, false);
  k.use(TREAD); capSD(k, deck, RISE);
  ramp(k, S0, S1, R0, R1, G0, RISE);
  // steps down to the crossing
  const st = 4;
  k.use(TREAD);
  for (let i = 0; i < st - 1; i++) k.prism(ring([[96.6, R1 - 1.1], [96.6 + 0.36 * (st - 1 - i), R1 - 1.1], [96.6 + 0.36 * (st - 1 - i), R2], [96.6, R2]]), -0.3, G0 + ((RISE - G0) * (i + 1)) / st);
  // landing steps at the far end of the deck
  for (let i = 0; i < st - 1; i++) k.prism(ring([[92.8, -21.5 + 0.36 * (st - 1 - i)], [94.6, -21.5 + 0.36 * (st - 1 - i)], [94.6, -21.5], [92.8, -21.5]]), -0.3, G0 + ((RISE - G0) * (i + 1)) / st);
  rail(k, at3(k, [S1 - 0.08, R0], G0), at3(k, [S1 - 0.08, R1], RISE), [0.3, 0.6, 0.95]);
  rail(k, at3(k, [S0 + 0.08, R0 - 1], G0 + 0.05), at3(k, [S0 + 0.08, R1 + 1.5], RISE - 0.07));
  rail(k, at3(k, [S0 - 0.08, -21.6], RISE), at3(k, [S0 - 0.08, R0 - 1], RISE));
  for (const d of [R1 - 1.2, R2 + 0.1]) rail(k, at3(k, [96.5, d], RISE), at3(k, [97.7, d], G0 + 0.1));
  rail(k, at3(k, [94.9, R2 + 0.08], RISE), at3(k, [96.5, R2 + 0.08], RISE));
}

/** Shallow pitched steel canopy on round posts. s runs along its length, d across. */
function canopy(k: Kit, f: HeroFrame, d0: number, d1: number, h: number, posts: number[], inset = 0.5, rise = 0.4) {
  const w = f.len, mid = (d0 + d1) / 2, at = (d: number) => h + rise * (1 - Math.abs(d - mid) / (mid - d0));
  const slope = (a: number, b: number, up: number, x0 = 0, x1 = w) => k.quadT(k.p(f, x0, at(a) + up, a), k.p(f, x1, at(a) + up, a), k.p(f, x1, at(b) + up, b), k.p(f, x0, at(b) + up, b), [0, up ? 1 : -1, 0]);
  k.use(SHEET); slope(d0, mid, 0); slope(mid, d1, 0);
  k.use(L.BAND); slope(d0, mid, 0.06); slope(mid, d1, 0.06);
  if (k.far) return;
  k.use(GUTTER).box(f, 0, h - 0.14, d1 - 0.1, w, h + 0.08, d1 + 0.04, k.near ? 63 : 35);
  const pd = d1 - inset, top = at(pd);
  const post = (x: number, d: number) => { const q = k.p(f, x, 0, d); k.use(POST).cyl(q[0], q[2], 0.09, G0, at(d) - 0.1, k.near ? 10 : 4, 0.09, false); };
  for (const x of posts) post(x, pd);
  if (!k.near) return;
  k.use(GUTTER).box(f, 0, h - 0.14, d0, w, h + 0.08, d0 + 0.12, 63);
  const beam = (x: number, t: number, dp: number) => {
    for (const [a, b] of [[d0, mid], [mid, d1]]) {
      for (const sg of [-1, 1]) k.quadT(k.p(f, x + sg * t, at(a) - dp, a), k.p(f, x + sg * t, at(b) - dp, b), k.p(f, x + sg * t, at(b) + 0.06, b), k.p(f, x + sg * t, at(a) + 0.06, a), [f.t[0] * sg, 0, f.t[1] * sg]);
      k.quadT(k.p(f, x - t, at(a) - dp, a), k.p(f, x + t, at(a) - dp, a), k.p(f, x + t, at(b) - dp, b), k.p(f, x - t, at(b) - dp, b), [0, -1, 0]);
    }
  };
  k.use(GUTTER); beam(0, 0.05, 0.14); beam(w, 0.05, 0.14);
  k.use(POST);
  const n = Math.max(1, Math.round(w / 2));
  for (let i = 1; i < n; i++) beam((w * i) / n, 0.04, 0.12);
  for (const d of [d0 + (d1 - d0) * 0.25, mid]) k.box(f, 0, at(d) - 0.1, d - 0.04, w, at(d), d + 0.04, 35);
  if (posts.length) k.box(f, 0, top - 0.3, pd - 0.07, w, top - 0.1, pd + 0.07, 63);
  k.use(STRIP);
  for (let x = 1.5; x < w - 1; x += 4) k.flat(f, x, x + 1.1, mid + 0.5, mid + 0.62, at(mid + 0.62) - 0.03, true);
}

function linkway(k: Kit) {
  // a roof between the frontage and the roofed walkway that already stands on the footway
  canopy(k, face(98.4, -20.5, 98.4, -33.5), -5.4, 0.6, 3.6, [], 0, 0.3);
  // over the steps, under the canopy across the crossing
  canopy(k, face(98.6, -33.5, 98.6, R2 - 0.4), -5.6, 0.4, 3.75, [0.6, 5.6], 0.6, 0.25);
}

// ---------- beds ----------
/** Fills a strip between an inner and an outer edge, sampled along its length. */
interface Bed { a: SD[]; b: SD[]; kind: Shrub; tall?: number; kerb?: number; lawn?: number; lean?: boolean }
const lerp = (a: SD, b: SD, t: number): SD => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function along(line: SD[], t: number): SD {
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1])), tot = seg.reduce((x, y) => x + y, 0);
  let r = t * tot;
  for (let i = 0; i < seg.length; i++) { if (r <= seg[i] || i === seg.length - 1) return lerp(line[i], line[i + 1], Math.min(1, r / seg[i])); r -= seg[i]; }
  return line[0];
}
const length = (line: SD[]) => line.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);

function bed(k: Kit, B: Bed, r: Rng) {
  if (k.far) return;
  const outline = [...B.a, ...B.b.slice().reverse()], top = G0 + 0.15 + (B.kerb ?? 0.08), tall = B.tall ?? 1;
  k.use(B.kerb ? KERB : CONC).prism(ring(outline), -0.3, top, false);
  k.use(B.lawn ? LAWN : SOIL); capSD(k, outline, top);
  const len = length(B.a), inner = 1 - (B.lawn ?? 0);
  const A = along(B.a, 0.5), C = along(B.b, 0.5), w = Math.hypot(C[0] - A[0], C[1] - A[1]) * inner;
  const at = (t: number, u: number) => P(...lerp(along(B.a, t), along(B.b, t), 0.04 + u * (inner - 0.06)));
  hedge(k, B.kind, at, len, w, top - 0.03, 1.15 * tall, r, B.lean);
}
function tiRow(k: Kit, line: SD[], r: Rng, pitch = 1.1, sc = 1, h = G0 + 0.3, lean = false) {
  if (!k.near) return;
  const n = Math.max(1, Math.round(length(line) / pitch));
  for (let i = 0; i <= n; i++) { const [s, d] = along(line, i / n); ti(k, P(s + r.range(-0.2, 0.2), d + r.range(-0.2, 0.2)), h, r, sc * 1.25, lean); }
}

const BEDS: Bed[] = [
  // planter against the drum
  { a: [[95.6, 0.4], [97.4, -3.6]], b: [[97.8, 1.4], [99.2, -2.8]], kind: 'red', tall: 0.5, kerb: 0.55 },
  // kerbside bed from beside the drum to the ramp
  { a: [[97.8, -5], [97.6, -12], [96.2, -21]], b: [[100.2, -5], [99.9, -12], [99.4, -21]], kind: 'red', tall: 1.0 },
  { a: [[95.0, -14], [95.0, -20.5]], b: [[97.6, -14], [96.6, -20.5]], kind: 'red', tall: 0.9 },
  // green hedge beside the ramp
  { a: [[97.0, -21], [97.0, -34.6]], b: [[99.4, -21], [98.8, -34.6]], kind: 'green', tall: 0.95 },
  // deep red bed in front of the shops
  { a: [[97.6, -41], [95.6, -45.5], [92.8, -50.6], [88.6, -54.6], [82, -57.2]], b: [[98.6, -41], [98.8, -48], [100.4, -54], [102.0, -58.2], [82, -60.2]], kind: 'red', tall: 0.95, lean: true },
  // planter by the lane
  { a: [[76, -2.6], [80, -2.8]], b: [[76, -0.6], [80, -0.8]], kind: 'green', tall: 0.6, kerb: 0.5 },
];

function beds(k: Kit) {
  const r = new Rng(2023);
  for (const B of BEDS) bed(k, B, r);
  tiRow(k, [[96.6, 0.6], [98.0, -3.0]], r, 0.7, 0.7, G0 + 0.7);
  tiRow(k, [[98.4, -5.8], [98.5, -9]], r, 1.0, 0.9);
  tiRow(k, [[98.6, -10.5], [98.5, -14]], r, 1.2, 0.85);
  tiRow(k, [[97.8, -15], [96.8, -20.5]], r, 1.0, 1.05);
  tiRow(k, [[95.6, -14.5], [95.6, -20]], r, 1.3, 1.05);
  tiRow(k, BEDS[4].a.slice(1).map(([s, d]) => [s + 0.5, d - 0.5] as SD), r, 1.3, 1.05, G0 + 0.3, true);
  tiRow(k, [[98.0, -49], [98.2, -54], [95, -57]], r, 1.6, 1.0, G0 + 0.3, true);
}

export function forecourt(k: Kit) {
  drum(k); frontage(k); walkway(k); linkway(k);
  if (!k.far) {
    hood(k, face(95.8, -10.2, 96.75, -10.5)); hood(k, face(96.0, -12.3, 96.95, -12.6));
  }
  beds(k);
}
