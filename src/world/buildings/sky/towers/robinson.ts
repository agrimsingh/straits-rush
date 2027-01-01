// The head of Robinson Road: 18 Robinson's faceted crystal over its planted gap, and AIA Tower's granite
// octagon under an open red pyramid.
import type { FacadeSpec } from '../../core/facade';
import { Rng, centroid, clamp, clipRing, lerp, mixHex, orient, pointInPoly, safeInset, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { FM_GLASS, FM_WALL } from '../../core/scans';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween } from '../../core/sink';
import type { Sink } from '../../core/sink';
import type { Hex, Part, Vec2, Vec3 } from '../../core/types';
import { calmSeed } from '../../kits/concrete/night';
import { Pen, S } from '../../kits/concrete/sites/pen';
import { buildBase, entrance, farLobby, lobbySlot } from '../../kits/glass/base';
import { glazing } from '../../kits/glass/character';
import { makeT } from '../../kits/glass/common';
import { LEAF, tuft } from '../../kits/glass/planting';
import { tower } from '../api';

const R18 = 'w424896147', AIA = 'w47345003';
const LIGHTS: Partial<FacadeSpec> = { zone: 1, floorRun: 1, tempMix: 0.6, cluster: 0.33, nightLayout: 'scattered' };
// Night light is placed by hand: pieces of glazing move to a fully lit twin of their facade and are shifted
// onto stretches of the shared light map that are lit end to end. Each table holds [cell, row] for one seed
// and layout (903 'runs', 19 'runs', 78 'clustered').
const ON: Partial<FacadeSpec> = { lit: 2, cluster: 0, floorRun: 1, zone: 1 };
const CELL = 1.3;
const RUNS: Vec2[] = [[6, 1], [45, 55], [72, 28], [99, 31], [51, 18], [75, 60], [3, 49], [30, 6]];
const DIM_RUNS: Vec2[] = [[52, 57], [117, 28], [6, 61], [36, 33], [105, 18], [36, 44]];
const WARM_RUNS: Vec2[] = [[103, 45], [41, 13], [56, 38]];
const POD_RUN: Vec2 = [27, 27];
const PAIRS: Vec2[] = [[0, 0], [39, 13], [63, 25], [75, 46], [27, 33], [120, 30], [6, 53], [66, 19], [93, 41], [39, 11]];
/** u and v shift that moves glazing starting at (u, floor k) onto a lit stretch, in whole bays. */
const onto = (c: Vec2, u: number, bay: number): [number, number] => [Math.round((c[0] * CELL - u) / bay) * bay, c[1]];

const LOOK = {
  // 18 Robinson
  fins: 'geo' as 'geo' | 'band' | 'mix',
  pitch: 1.6, finW: 0.7, fin: '#dcdcd8', finGlow: 0.14,
  glass: '#7c8694', f0: 0.62, nb: 0.1, dim: 0.2, spandrel: 0.22, spandrelCol: '#c0c6ce',
  darkF0: 0.38, darkDim: 0.35, darkFin: 0.85, shade: 0.7, shadeK: 0.7,
  emit: 0.65, warm: 0.1, treeGlow: 0.45, frameGlow: 0.4,
  cut: 1, rise: 8, soffit: '#5c544e', soffitGlow: 0.3, core: '#5e5c58',
  pod: '#3a4046', podF0: 0.28, podFin: '#6e747c', podGlow: 0.07, sign: 'red' as 'band' | 'red',
  // AIA Tower
  stone: '#bcaa9c', aiaGlass: '#4a6688', aiaF0: 0.18, aiaShare: 0.1, aiaEmit: 0.9, aiaGlow: 0.13, cells: 0, relief: 0.4, frame: 1, win: 0.7, winH: 0.7,
  red: '#a85242', redGlow: 0.05, reach: 3, proj: 2.8, turn: 0.6, roof: 'sq' as 'oct' | 'sq',
};
type Look = typeof LOOK;

export default tower({
  ids: [R18, AIA],
  build(ctx, base) {
    const L: Look = LOOK;
    if (ctx.b.id === R18) build18(ctx, base, L); else buildAia(ctx, base, L);
  },
});

// ---------- geometry ----------
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mix2 = (a: Vec2, b: Vec2, t: number): Vec2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const P3 = (q: Vec2, h: number): Vec3 => [q[0], h, q[1]];
const frames = (r: Vec2[], y: number) => r.map((q, i) => frameBetween(q, r[(i + 1) % r.length], y));

interface Face { pts: Vec3[]; n: Vec3; tag: string }

/** Convex prism over an oriented ring, heights above ground. */
function prism(r: Vec2[], h0: number, h1: number, tag: (i: number) => string): Face[] {
  const out: Face[] = r.map((a, i) => {
    const b = r[(i + 1) % r.length], f = frameBetween(a, b, 0);
    return { pts: [P3(a, h0), P3(b, h0), P3(b, h1), P3(a, h1)], n: [f.nx, 0, f.nz], tag: tag(i) };
  });
  out.push({ pts: r.map((q) => P3(q, h1)), n: [0, 1, 0], tag: 'top' }, { pts: r.slice().reverse().map((q) => P3(q, h0)), n: [0, -1, 0], tag: 'bottom' });
  return out;
}

/** Slice a convex solid with the plane through a, b, c, keeping the side `keep` lies on. */
function slice(faces: Face[], a: Vec3, b: Vec3, c: Vec3, keep: Vec3, tag: string): Face[] {
  let n = unit(cross(sub(b, a), sub(c, a)));
  if (dot(n, sub(keep, a)) > 0) n = [-n[0], -n[1], -n[2]];
  const d = dot(n, a), rim: Vec3[] = [], out: Face[] = [];
  const add = (p: Vec3) => { if (!rim.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.01)) rim.push(p); };
  for (const f of faces) {
    const pts: Vec3[] = [];
    for (let i = 0; i < f.pts.length; i++) {
      const p = f.pts[i], q = f.pts[(i + 1) % f.pts.length], dp = dot(n, p) - d, dq = dot(n, q) - d;
      if (dp <= 0) pts.push(p);
      if ((dp <= 0) !== (dq <= 0)) { const m = mix3(p, q, dp / (dp - dq)); pts.push(m); add(m); }
    }
    if (pts.length >= 3) out.push({ ...f, pts });
  }
  if (rim.length >= 3) {
    const m = rim.reduce<Vec3>((s, p) => [s[0] + p[0] / rim.length, s[1] + p[1] / rim.length, s[2] + p[2] / rim.length], [0, 0, 0]);
    const u = unit(sub(rim[0], m)), v = cross(n, u), ang = (p: Vec3) => Math.atan2(dot(sub(p, m), v), dot(sub(p, m), u));
    out.push({ pts: rim.sort((p, q) => ang(p) - ang(q)), n, tag });
  }
  return out;
}

/** A planar face in (along, height) coordinates, so storeys run level across tilted facets. */
class Facet {
  t: Vec3; o: Vec3; poly: Vec2[]; parts: Vec2[][]; s0: number; s1: number; h0: number; h1: number;
  constructor(public f: Face, public y: number, more: Face[] = []) {
    const n = f.n, l = Math.hypot(n[0], n[2]) || 1;
    this.t = [n[2] / l, 0, -n[0] / l]; this.o = f.pts[0];
    const all = [f, ...more].map((q) => q.pts.map((p): Vec2 => [dot(sub(p, this.o), this.t), p[1]])), raw = all.flat();
    const m = Math.min(...raw.map((q) => q[0]));
    this.o = [this.o[0] + this.t[0] * m, this.o[1], this.o[2] + this.t[2] * m];
    this.parts = all.map((q) => q.map((v): Vec2 => [v[0] - m, v[1]])); this.poly = this.parts[0];
    this.s0 = 0; this.s1 = Math.max(...this.poly.map((q) => q[0]));
    this.h0 = Math.min(...raw.map((q) => q[1])); this.h1 = Math.max(...raw.map((q) => q[1]));
  }
  /** World point at (s, h), pushed `d` off the face. */
  at(s: number, h: number, d = 0): Vec3 {
    const n = this.f.n, l = Math.hypot(n[0], n[2]) || 1, k = (-n[1] * (h - this.o[1])) / l;
    return [this.o[0] + this.t[0] * s + (n[0] / l) * k + n[0] * d, this.y + h + n[1] * d, this.o[2] + this.t[2] * s + (n[2] / l) * k + n[2] * d];
  }
  fill(g: Sink, poly: Vec2[], u0 = 0, v0 = 0, d = 0, ao = 1, ku = 1) {
    if (poly.length < 3) return;
    const n = this.f.n, b = g.vertexCount;
    for (const [s, h] of poly) { const p = this.at(s, h, d); g.vtx(p[0], p[1], p[2], n[0], n[1], n[2], s * ku + u0, h - v0, ao); }
    for (let i = 1; i + 1 < poly.length; i++) g.tri(b, b + i, b + i + 1);
  }
  band(h0: number, h1: number, poly = this.poly) { return clipRing(clipRing(poly, 0, h0, 0, 1), 0, h1, 0, -1); }
  /** Height range of `poly` at s. */
  span(s: number, poly = this.poly): [number, number] | null {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a[0] - s) * (b[0] - s) > 0 || a[0] === b[0]) continue;
      const h = lerp(a[1], b[1], (s - a[0]) / (b[0] - a[0])); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return hi - lo > 0.05 ? [lo, hi] : null;
  }
}

function flat(g: Sink, f: Face, y: number, ao = 1) {
  const b = g.vertexCount;
  for (const p of f.pts) g.vtx(p[0], y + p[1], p[2], f.n[0], f.n[1], f.n[2], p[0] - g.ox, p[2] - g.oz, ao);
  for (let i = 1; i + 1 < f.pts.length; i++) g.tri(b, b + i, b + i + 1);
}

/** Square-section strut between two world points. */
function strut(g: Sink, a: Vec3, b: Vec3, w0: number, w1 = w0, sides = 4) {
  const ax = unit(sub(b, a)), u = unit(Math.abs(ax[1]) > 0.95 ? cross(ax, [1, 0, 0]) : cross(ax, [0, 1, 0])), v = cross(ax, u);
  const ring = (c: Vec3, w: number) => Array.from({ length: sides }, (_, i): Vec3 => {
    const t = ((i + 0.5) / sides) * Math.PI * 2, x = Math.cos(t) * w, y = Math.sin(t) * w;
    return [c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y];
  });
  const A = ring(a, w0), B = ring(b, w1);
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; g.quad(A[i], A[j], B[j], B[i]); }
}

// ---------- 18 Robinson ----------
const FLOOR = 4.4, V0 = 62;
type Tone = 'main' | 'pale' | 'mid' | 'dark' | 'shade';

function build18(ctx: BuildCtx, base: () => void, L: Look) {
  const part = (id: string) => ctx.b.parts.find((q) => q.id === id);
  const shaft = part('w1566724027'), podium = part('w1566724028'), core = part('w1566724022'), ground = part('w1566724026');
  if (!shaft || !podium || !core || !ground || shaft.poly.length !== 6 || ctx.parts.some((q) => q !== ctx.b.parts[q.index])) return base();
  if (ctx.lod < 2) {
    const all = ctx.parts; ctx.parts = [ground];
    try { base(); } finally { ctx.parts = all; }
  }
  const P = new Pen(ctx, shaft, 0.1);
  ctx.hostFrom = undefined;
  crystal(P, shaft, L);
  gap(P, core, L);
  podium18(P, podium, ground, L);
}

function crystalFaces(r: Vec2[], k: number, rise: number): Face[] {
  const lo = 55, hi = lo + rise, nw = lo + rise * 0.25;
  const [A, B, C, D, E, F] = r, c = centroid(r), K = P3(c, 110);
  const tones: Tone[] = ['main', 'main', 'mid', 'mid', 'pale', 'pale'];
  const body = prism(r, 40, 200, (i) => `${tones[i]}:${i}`);
  // the soffit peaks under the south corner, so each half of the underside is cut on its own
  let w = slice(body, P3(B, 0), P3(F, 0), P3(B, 100), P3(A, 50), 'inner');
  let e = slice(body, P3(B, 0), P3(F, 0), P3(B, 100), P3(D, 50), 'inner');
  w = slice(w, P3(A, lo), P3(B, hi), P3(F, nw), K, 'soffit');
  e = slice(e, P3(B, hi), P3(F, nw), P3(C, hi - 2.5), K, 'soffit');
  // a point `d` metres behind corner q, measured square to the wall q->o
  const back = (q: Vec2, o: Vec2, d: number, h: number, sgn = 1): Vec3 => { const f = frameBetween(q, o, 0); return [q[0] - f.nx * d * k * sgn, h, q[1] - f.nz * d * k * sgn]; };
  const shape = (f: Face[]) => {
    // roof falling to the west
    f = slice(f, P3(B, 179), P3(D, 180), P3(A, 169), K, 'roof');
    f = slice(f, P3(B, 179), P3(D, 180), P3(C, 177), K, 'roof');
    // triangular folds at the south-west corner
    f = slice(f, P3(A, 80), P3(B, hi), back(A, B, 2.8, lo), K, 'dark:6');
    f = slice(f, P3(A, 130), P3(mix2(A, B, 0.9), 178), back(A, B, 3.2, 169), K, 'mid:7');
    f = slice(f, P3(C, 110), P3(mix2(C, B, 0.7), 62), back(C, B, 2.2, 61, -1), K, 'pale:8');
    // folds on the west and north faces
    f = slice(f, P3(F, 112), P3(mix2(F, A, 0.6), 54), back(F, A, 2.2, 56), K, 'mid:9');
    f = slice(f, P3(E, 124), P3(mix2(D, E, 0.35), 176), back(E, D, 2.4, 166, -1), K, 'pale:10');
    return f.filter((q) => q.tag !== 'inner' && area3(q.pts) > 0.5);
  };
  return [...shape(w), ...shape(e)];
}

function area3(p: Vec3[]) {
  let s: Vec3 = [0, 0, 0];
  for (let i = 1; i + 1 < p.length; i++) { const c = cross(sub(p[i], p[0]), sub(p[i + 1], p[0])); s = [s[0] + c[0], s[1] + c[1], s[2] + c[2]]; }
  return Math.hypot(s[0], s[1], s[2]) / 2;
}

function crystal(P: Pen, shaft: Part, L: Look) {
  const g = P.g, r = shaft.poly, faces = crystalFaces(r, L.cut, L.rise);
  const tone: Record<Tone, { f0: number; dim: number; nb: number; fin: number; glass: Hex; sp: Hex }> = {
    main: { f0: L.f0, dim: L.dim, nb: L.nb, fin: 1, glass: L.glass, sp: L.spandrelCol },
    pale: { f0: Math.min(0.7, L.f0 * 1.15), dim: L.dim, nb: L.nb * 0.5, fin: 1.15, glass: L.glass, sp: shadeHex(L.spandrelCol, 1.1) },
    mid: { f0: L.f0 * 0.7, dim: Math.min(1, L.dim + 0.2), nb: Math.max(L.nb, 0.45), fin: 0.85, glass: shadeHex(L.glass, 0.9), sp: shadeHex(L.spandrelCol, 0.8) },
    dark: { f0: L.darkF0, dim: L.darkDim, nb: 0.7, fin: L.darkFin, glass: '#4c5664', sp: '#6a7078' },
    shade: { f0: lerp(L.f0, L.darkF0, L.shadeK), dim: lerp(L.dim, L.darkDim, L.shadeK), nb: lerp(L.nb, 0.8, L.shadeK), fin: lerp(1, 0.85, L.shadeK), glass: mixHex(L.glass, '#46505e', L.shadeK), sp: mixHex(L.spandrelCol, '#5a6068', L.shadeK) },
  };
  const bands = L.fins !== 'geo' || P.far;
  const common: Partial<FacadeSpec> = { mat: 'metal', floor: FLOOR, recess: 0.03, split: [1, 1], frit: 0, blinds: 0.05, interior: 'office', lit: 0, emit: L.emit, warm: L.warm, wobble: 0.15, grime: 0.2, wear: 0.08, panelVar: 0.2, seed: calmSeed(18), continuous: true, ...LIGHTS };
  const slots = {} as Record<Tone, number>, lit = {} as Record<Tone, () => number>;
  for (const t of Object.keys(tone) as Tone[]) {
    const q = tone[t], gl = glazing(q.glass, q.f0, true);
    let spec: Partial<FacadeSpec>;
    if (bands) {
      const w = clamp((L.finW * q.fin) / L.pitch, 0.1, 0.7), col = t === 'dark' ? shadeHex(L.fin, 0.8) : L.fin;
      spec = { ...common, ...gl, pattern: 'grid', wall: col, trim: col, frame: col, frameW: 0, bay: L.pitch, win: [Math.max(0.64, 1 - w), 0.97], sill: 0.015, glassSpandrel: false, relief: 0, neighbours: q.nb, duskDim: q.dim, capDepth: 0 };
    } else {
      spec = { ...common, ...gl, pattern: 'mullion', freeSpandrel: true, wall: q.sp, trim: q.sp, frame: '#8a9098', frameW: 0.5, capDepth: 0.03, bay: L.pitch, win: [0.99, 1 - L.spandrel], sill: L.spandrel / 2, glassSpandrel: L.spandrel < 0.05, neighbours: q.nb, duskDim: q.dim };
    }
    slots[t] = P.spec(spec);
    let twin = -1;
    lit[t] = () => (twin < 0 ? (twin = P.spec({ ...spec, ...ON, nightLayout: 'runs', tempMix: 0.35 })) : twin);
  }
  const plan = floorPlan();
  const done = new Set<string>();
  for (const f of faces) {
    if (f.tag === 'soffit' || f.tag === 'bottom') { soffit(P, f, L); continue; }
    if (f.tag === 'roof' || f.tag === 'top') { P.use(S('metal', '#8a8e94', 'none')); flat(g, f, P.y); continue; }
    if (done.has(f.tag)) continue;
    done.add(f.tag);
    const [t, id] = f.tag.split(':') as [Tone, string], F = new Facet(f, P.y, faces.filter((q) => q !== f && q.tag === f.tag)), i = +id;
    const zones: [Tone, Vec2[]][] = [];
    for (const poly of F.parts) {
      // long diagonal change of fin density on the bay side; the lower street faces mirror the towers opposite
      const cut: [Tone, number, number] | null = i === 2 ? ['pale', 70, 160] : i === 3 ? ['pale', 150, 80] : L.shade <= 0 ? null : i === 0 ? ['shade', 70 + 8 * L.shade, 76 + 30 * L.shade] : i === 5 ? ['shade', 70 + 36 * L.shade, 78] : null;
      if (!cut) { zones.push([t, poly]); continue; }
      const nx = -(cut[2] - cut[1]), ny = F.s1;
      zones.push([cut[0], clipRing(poly, 0, cut[1], -nx, -ny)], [t, clipRing(poly, 0, cut[1], nx, ny)]);
    }
    const n = Math.max(1, Math.round(F.s1 / L.pitch)), st = F.s1 / n;
    for (const [z, poly] of zones) {
      if (poly.length < 3) continue;
      g.facade(slots[z]);
      const lo = Math.floor((Math.min(...poly.map((q) => q[1])) - V0) / FLOOR), hi = Math.ceil((Math.max(...poly.map((q) => q[1])) - V0) / FLOOR);
      if (bands && !P.far) {
        for (let k = lo; k < hi; k++) F.fill(g, F.band(V0 + k * FLOOR, V0 + (k + 1) * FLOOR, poly), i * 40 * L.pitch + ((k & 1) ? L.pitch / 2 : 0), V0, 0, 1, L.pitch / st);
        if (L.fins === 'mix') fins(P, F, poly, n, st, lo, hi, L, tone[z].fin * 0.6, z);
      } else {
        glaze(F, g, poly, slots[z], lit[z], plan, i, lo, hi, L.pitch, L.pitch / st);
        if (!P.far) fins(P, F, poly, n, st, lo, hi, L, tone[z].fin, z);
      }
    }
    if (!P.far) { P.use(S('paint', shadeHex(L.fin, 0.9), 'none', { glow: L.finGlow * 0.6 })); seams(P, F, 0.22); }
    if (i === 7 || i === 0) vents(P, F, L);
  }
}

interface Run { a: number; b: number; c: Vec2 }
// Lit tenant runs on each side of the shaft, about 20% of its glazing as in night photos from 2023-2026:
// [storey, from, to, kind]. Kind 0 bright, 1 dim, 2 warm.
const PLAN: [number, number, number, number][][] = [
  [[3, 0.3, 1, 0], [6, 0.45, 1, 1], [11, 0.15, 0.95, 0], [7, 0.7, 1, 0], [16, 0.3, 1, 0], [1, 0.25, 0.6, 1], [12, 0.4, 0.85, 1], [20, 0.2, 0.8, 1], [9, 0.72, 0.95, 2], [14, 0.1, 0.55, 0]],
  [[5, 0.1, 0.8, 0], [11, 0, 0.7, 1], [8, 0.4, 1, 0], [12, 0.2, 0.6, 2], [2, 0.3, 0.7, 1], [16, 0.1, 0.9, 0], [19, 0.5, 0.8, 1], [14, 0, 0.4, 0], [22, 0.3, 0.9, 1]],
  [[7, 0.2, 0.9, 0], [12, 0.4, 1, 1], [3, 0, 0.5, 1], [10, 0.1, 0.6, 0], [15, 0.3, 1, 0], [8, 0.6, 0.9, 2], [18, 0, 0.6, 1], [21, 0.4, 0.9, 0], [5, 0.5, 0.8, 0], [13, 0.5, 1, 0]],
];
function floorPlan(): Map<number, Run[]>[] {
  return PLAN.map((side, n) => {
    const plan = new Map<number, Run[]>();
    side.forEach(([k, a, b, kind], j) => {
      const T = kind === 0 ? RUNS : kind === 1 ? DIM_RUNS : WARM_RUNS, q = j + n * 3;
      // long runs break once, where a meeting room or core sits dark
      const gap = b - a > 0.5 ? lerp(a, b, 0.35 + 0.3 * ((q * 0.618) % 1)) : -1;
      const c = T[q % T.length], c2 = (kind === 0 ? DIM_RUNS : RUNS)[(q + 2) % 6];
      plan.set(k, gap < 0 ? [{ a, b, c }] : [{ a, b: gap, c }, { a: gap + 0.07, b, c: c2 }]);
    });
    return plan;
  });
}
// side of the shaft each facet belongs to, and the stretch of that side it covers
const ROUND: Record<number, [number, number, number]> = { 5: [0, 0, 0.65], 9: [0, 0, 0.4], 0: [0, 0.65, 1], 6: [0, 0.65, 0.85], 7: [0, 0.65, 1], 1: [1, 0, 0.6], 8: [1, 0.4, 0.6], 2: [1, 0.6, 1], 3: [2, 0, 0.9], 10: [2, 0.55, 0.9], 4: [2, 0.9, 1] };

/** Glazing of one zone, with the lit runs cut out onto their own slot. */
function glaze(F: Facet, g: Sink, poly: Vec2[], off: number, on: () => number, plan: Map<number, Run[]>[], i: number, lo: number, hi: number, bay: number, ku: number) {
  const [side, r0, r1] = ROUND[i] ?? [0, 0, 1], u0 = i * 64, snap = (s: number) => (Math.round((s * ku) / bay) * bay) / ku;
  const dark = (p: Vec2[]) => { if (p.length >= 3) { g.facade(off); F.fill(g, p, u0, V0, 0, 1, ku); } };
  let from = -1e3;
  for (let k = Math.max(lo, 0); k < hi; k++) {
    const spans: [number, number, Vec2][] = [];
    for (const q of plan[side].get(k) ?? []) {
      const a = clamp((q.a - r0) / (r1 - r0), 0, 1) * F.s1, b = clamp((q.b - r0) / (r1 - r0), 0, 1) * F.s1;
      if (b - a > 2.5) spans.push([a < 1 ? -1 : snap(a), b > F.s1 - 1 ? 1e3 : snap(b), q.c]);
    }
    if (!spans.length) continue;
    const h0 = V0 + k * FLOOR, h1 = h0 + FLOOR;
    dark(F.band(from, h0, poly));
    let rest = F.band(h0, h1, poly);
    for (const [a, b, c] of spans) {
      if (a > 0) { dark(clipRing(rest, a, 0, -1, 0)); rest = clipRing(rest, a, 0, 1, 0); }
      const piece = clipRing(rest, b, 0, -1, 0); rest = clipRing(rest, b, 0, 1, 0);
      if (piece.length < 3) continue;
      const [du, row] = onto(c, Math.max(a, 0) * ku + u0, bay);
      g.facade(on()); F.fill(g, piece, u0 + du, V0 - (row - k) * FLOOR, 0, 1, ku);
    }
    dark(rest); from = h1;
  }
  dark(F.band(from, 1e3, poly));
}

// Share of the concealed facade light each facet takes, so the folds stay apart after dark.
const FIN_LIGHT: Record<Tone, number> = { main: 1.2, pale: 1.6, mid: 0.7, dark: 0.4, shade: 0.5 };

/** One-storey tapered fins, shifted half a bay on every floor. */
function fins(P: Pen, F: Facet, poly: Vec2[], n: number, st: number, lo: number, hi: number, L: Look, k: number, z: Tone) {
  const g = P.g, w = (L.finW * k) / 2, col = z === 'dark' ? shadeHex(L.fin, 0.9) : L.fin, glow = L.finGlow * FIN_LIGHT[z];
  const N = F.f.n, d = 0.25;
  P.use(S('paint', col, 'none', { glow, rough: -0.2 }));
  const V = (s: number, h: number, o: number) => { const p = F.at(s, h, o); return g.vtx(p[0], p[1], p[2], N[0], N[1], N[2], s, h); };
  const flank = shadeHex(col, 0.72);
  for (let j = lo; j < hi; j++) {
    const h0 = V0 + j * FLOOR + 0.15, h1 = h0 + FLOOR - 0.3;
    for (let i = 0; i <= n; i++) {
      const s = (i + ((j & 1) ? 0 : 0.5)) * st;
      if (s < w || s > F.s1 - w) continue;
      const sp = F.span(s, poly); if (!sp) continue;
      const a = Math.max(h0, sp[0] + 0.2), b = Math.min(h1, sp[1] - 0.2);
      if (b - a < 1.2) continue;
      const top = w * lerp(1, 0.55, (b - h0) / FLOOR), bot = w * lerp(1, 0.55, (a - h0) / FLOOR);
      const v = V(s - bot, a, d); V(s + bot, a, d); V(s + top, b, d); V(s - top, b, d);
      g.tri(v, v + 1, v + 2); g.tri(v, v + 2, v + 3);
      if (P.near && N[2] > 0.5) {
        g.color(flank);
        g.quad(F.at(s - bot, a, 0), F.at(s - bot, a, d), F.at(s - top, b, d), F.at(s - top, b, 0));
        g.quad(F.at(s + bot, a, d), F.at(s + bot, a, 0), F.at(s + top, b, 0), F.at(s + top, b, d));
        g.color(col);
      }
    }
  }
}

/** Pale trim along every fold. */
function seams(P: Pen, F: Facet, w: number, d = 0.08) {
  for (const poly of F.parts) for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1) continue;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, m = mix2(a, b, 0.5);
    if (F.parts.some((q) => q !== poly && pointInPoly(m[0] - nx * 0.3, m[1] - ny * 0.3, q))) continue;
    F.fill(P.g, [a, b, [b[0] + nx * w, b[1] + ny * w], [a[0] + nx * w, a[1] + ny * w]], 0, 0, d);
  }
}

/** Open louvre slots of the sky garden under the crown. */
function vents(P: Pen, F: Facet, L: Look) {
  if (P.far) return;
  P.use(S('paint', '#23262a', 'none'));
  for (let h = V0 + 21 * FLOOR; h < 172; h += FLOOR) for (let s = 2; s < Math.min(F.s1 - 2, 14); s += L.pitch) {
    const sp = F.parts.map((q) => F.span(s, q)).find((q) => q); if (!sp || sp[0] > h + 0.6 || sp[1] < h + 3.4) continue;
    F.fill(P.g, [[s - 0.4, h + 0.6], [s + 0.4, h + 0.6], [s + 0.4, h + 3.4], [s - 0.4, h + 3.4]], 0, 0, 0.05);
  }
}

/** Metal-panelled underside, a little lighter toward its outer edge. */
function soffit(P: Pen, f: Face, L: Look) {
  const g = P.g, n = f.n, m = f.pts.reduce<Vec3>((s, p) => [s[0] + p[0] / f.pts.length, s[1] + p[1] / f.pts.length, s[2] + p[2] / f.pts.length], [0, 0, 0]);
  P.use(S('paint', L.soffit, 'none'));
  const V = (p: Vec3, k: number) => { g.glow(L.soffitGlow * k); g.color(shadeHex(L.soffit, 0.8 + 0.25 * k)); return g.vtx(p[0], P.y + p[1], p[2], n[0], n[1], n[2], p[0] - g.ox, p[2] - g.oz, 0.6 + 0.3 * k); };
  const c = V(m, 0.6), b = g.vertexCount;
  for (const p of f.pts) V(p, 1.1);
  for (let i = 0; i < f.pts.length; i++) g.tri(c, b + i, b + ((i + 1) % f.pts.length));
  g.glow(0);
  if (P.far) return;
  // panel joints
  P.use(S('paint', shadeHex(L.soffit, 0.7), 'none', { glow: L.soffitGlow * 0.5 }));
  const ring = f.pts.map((p): Vec2 => [p[0], p[2]]), d = dot(n, f.pts[0]);
  const on = (q: Vec2): Vec3 => [q[0] + n[0] * 0.05, P.y + (d - n[0] * q[0] - n[2] * q[1]) / n[1] + n[1] * 0.05, q[1] + n[2] * 0.05];
  for (let z = 106; z < 150 && P.near; z += 3) {
    const strip = clipRing(clipRing(ring, 0, z, 0, 1), 0, z + 0.25, 0, -1);
    for (let i = 1; i + 1 < strip.length; i++) g.face3(on(strip[0]), on(strip[i]), on(strip[i + 1]));
  }
}

function gap(P: Pen, core: Part, L: Look) {
  const g = P.g, y = P.y, c = centroid(core.poly);
  // the lift core stands back from the street corner, leaving the gap open
  const r = core.poly.map((q): Vec2 => [lerp(c[0], q[0], 0.75) + 0.5, lerp(c[1], q[1], 0.65) - 6]);
  P.use(S('concrete', L.core, 'concrete', { glow: 0.1 }));
  g.walls(r, y + 34, y + 64, 0, 1, 0.55);
  if (P.far) return;
  P.use(S('concrete', shadeHex(L.core, 0.7), 'none'));
  for (const f of frames(r, y)) for (let s = 2.4; s < f.len - 1; s += 2.4) g.rect(f, s - 0.1, 36, s + 0.1, 62, 0.05);
  // raking columns under the overhang
  P.use(S('concrete', shadeHex(L.core, 1.1), 'none', { glow: 0.15 }));
  const W = (x: number, h: number, z: number): Vec3 => [x, y + h, z], top = 55 + L.rise;
  strut(g, W(-268, 36, 136), W(-269.5, top, 144), 1.3, 1.1);
  strut(g, W(-267, 36, 135), W(-261.5, top - 1, 131), 1.1, 0.95);
  strut(g, W(-263, 37, 122), W(-259.5, top - 3, 117), 1.1, 0.95);
}

/** A loose crown of many small leaf masses on a forked trunk, uplit from below after dark. */
function tree(g: Sink, x: number, y: number, z: number, r: number, h: number, rng: Rng, near: boolean, glow: number) {
  g.surf({ mat: 'timber', color: '#3e362e', glow: glow * 0.5 }); g.cyl(x, y - 0.5, z, 0.2, h * 0.8, 5, 0.14, false);
  const n = near ? 22 : 4, a0 = rng.range(0, 6.28), tone = rng.int(0, 3);
  if (near) for (let i = 0; i < 3; i++) { const a = a0 + i * 2.1; g.beam([x, y + h * 0.6, z], [x + Math.cos(a) * r * 0.6, y + h, z + Math.sin(a) * r * 0.6], 0.1, 3); }
  g.surf({ mat: 'foliage', color: LEAF[tone], ao: 0.9 });
  for (let i = 0; i < n; i++) {
    const a = a0 + i * 2.4, t = i / n, o = r * (0.1 + 0.7 * Math.sqrt(t)), s = r * (near ? rng.range(0.26, 0.4) : rng.range(0.55, 0.7));
    g.color(mixHex(LEAF[Math.min(5, tone + rng.int(0, 2))], '#55584a', 0.45));
    g.glow(glow * (0.5 + 0.9 * t) * (0.7 + 0.6 * (((i * 0.618 + x) % 1 + 1) % 1)));
    g.blob(x + Math.cos(a) * o, y + h + r * (0.5 - 0.7 * t + rng.range(-0.3, 0.3)), z + Math.sin(a) * o, s, s * 0.75, s, near ? 6 : 5, 0.35, i + x);
  }
}

/** Night glow for plain geometry emitted since vertex v0. */
function glowFrom(g: Sink, v0: number, k: number) {
  const K = g.raw().kind;
  for (let v = v0; v < g.vertexCount; v++) K[v * 4 + 2] = Math.min(255, Math.round(k * 60));
}

/** Height of the podium roof, falling toward the south tip. */
const deck = (x: number, z: number) => 41 - clamp((z - 112) / 48, 0, 1) * 5.5 - clamp((x + 286) / 30, 0, 1) * 1.0;

function podium18(P: Pen, pod: Part, ground: Part, L: Look) {
  const g = P.g, y = P.y, r = pod.poly, c = centroid(r), K = P3(c, 20);
  let f = prism(r, 7.5, 50, (i) => `w${i}`);
  f = slice(f, [-286, deck(-286, 112), 112], [-286, deck(-286, 160), 160], [-256, deck(-256, 112), 112], K, 'deck');
  const A = r[0], B = r[1], N = r[r.length - 1];
  const inw = (q: Vec2, d: number) => mix2(q, c, d / Math.hypot(c[0] - q[0], c[1] - q[1]));
  // folded corner beside the tall window
  f = slice(f, P3(A, 14), P3(mix2(A, N, 0.45), 40), P3(inw(A, 3), 36), K, 'fold');
  f = slice(f, P3(B, 7.5), P3(mix2(B, r[2], 0.3), 40), P3(inw(B, 2.5), 36), K, 'fold2');
  const common: Partial<FacadeSpec> = { mat: 'metal', recess: 0.04, frit: 0, blinds: 0, interior: 'office', warm: 0.7, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.3, seed: calmSeed(19), neighbours: 0.5, duskDim: 0.15, glassSpandrel: true, ...LIGHTS };
  const skin = P.spec({ ...common, ...glazing(L.pod, L.podF0, true), pattern: 'fins', wall: '#2a2e32', trim: '#2a2e32', frame: L.podFin, bay: 1.6, floor: 5, win: [0.98, 0.95], sill: 0.02, capDepth: 0.5, lit: 0.2, emit: 0.4 });
  const fold = P.spec({ ...common, ...glazing(L.pod, L.podF0 * 1.6, true), pattern: 'fins', wall: '#2a2e32', trim: '#2a2e32', frame: shadeHex(L.podFin, 1.3), bay: 1.6, floor: 5, win: [0.98, 0.95], sill: 0.02, capDepth: 0.4, lit: 0.175, emit: 0.4, neighbours: 0.2 });
  const winS: Partial<FacadeSpec> = { ...common, ...glazing('#5a6670', 0.25, true), pattern: 'mullion', freeSpandrel: true, glassSpandrel: false, wall: '#8a8e92', trim: '#8a8e92', frame: '#7c8288', frameW: 1.4, bay: 3.6, split: [2, 2], floor: 7, win: [0.98, 0.78], sill: 0.11, lit: 0, emit: 0.4, neighbours: 0.3 };
  const win = P.spec(winS);
  for (const q of f) {
    if (q.tag === 'deck') { P.use(S('grass', '#3e4a30')); flat(g, q, y); continue; }
    if (q.tag === 'bottom') { P.use(S('paint', '#5a5c5e', 'none', { glow: 0.15 })); flat(g, q, y, 0.7); continue; }
    const F = new Facet(q, y);
    g.facade(q.tag === 'w0' ? win : q.tag.startsWith('fold') ? fold : skin);
    if (q.tag === 'w0') {
      // the lowest storey of the tall window stays lit
      const ku = (3 * 3.6) / F.s1;
      F.fill(g, F.band(14.5, 100), 0, 7.5, 0, 1, ku);
      g.facade(P.spec({ ...winS, ...ON, continuous: true, nightLayout: 'runs', tempMix: 0.3 }));
      F.fill(g, F.band(7.5, 14.5), onto(POD_RUN, 0, 3.6)[0], 7.5 - POD_RUN[1] * 7, 0, 1, ku);
    } else F.fill(g, F.poly, 0, 7.5);
    if (P.far) continue;
    P.use(S('paint', q.tag === 'w0' ? '#b4b8bc' : '#8a8e94', 'none', { glow: q.tag === 'w0' ? L.frameGlow : 0.08 }));
    const w = q.tag === 'w0' ? 0.7 : 0.2;
    seams(P, F, w, 0.12);
    if (q.tag !== 'w0' && F.s1 > 4) {
      const lit = q.tag.startsWith('fold');
      P.use(S('paint', lit ? shadeHex(L.podFin, 1.2) : L.podFin, 'none', { glow: L.podGlow * (lit ? 1.3 : 1) }));
      for (let s = 0.6; s < F.s1 - 0.3; s += P.near ? 1.3 : 2.6) {
        const sp = F.span(s); if (!sp) continue;
        const hw = P.near ? 0.12 : 0.24;
        F.fill(g, [[s - hw, sp[0]], [s + hw, sp[0]], [s + hw, sp[1]], [s - hw, sp[1]]], 0, 0, 0.1);
      }
    }
    if (q.tag === 'w0') {
      const fr = frameBetween(A, B, y), m = F.s1 / 2;
      if (L.sign === 'red') {
        P.use(S('paint', '#8e3034', 'none', { glow: 0.22 }));
        g.box(fr, m - 4, 22, 0.1, m + 4, 32, 0.4, F_FRONT | F_LEFT | F_RIGHT | F_BOTTOM);
        P.use(S('paint', '#dcd8d4', 'none', { glow: 0.35 }));
        const ring = (rr: number) => Array.from({ length: 16 }, (_, i): Vec2 => [m + rr * Math.cos((i / 16) * 6.2832), 28.2 + rr * Math.sin((i / 16) * 6.2832)]);
        g.shape(fr, ring(2.6), 0.45, [ring(1.4)]);
        P.letters(fr, m, 23.8, 6.5, 1.6, 0.46, 'Singlife', '#f4f0ec', 'bold', 1);
      } else {
        P.use(S('paint', '#5a4658', 'none', { glow: 0.1 }));
        g.rect(fr, 1.0, 22.6, F.s1 - 1.0, 25.6, 0.1);
      }
    }
  }
  if (P.far) { P.use(S('paint', '#3a3c3e', 'none')); g.walls(ground.poly, y - 3, y + 7.5); return; }
  // garden on the deck
  const rng = new Rng(1818);
  const trees: Vec2[] = [[-281.5, 149], [-277, 153], [-273, 147], [-279, 143], [-271, 140], [-281, 154], [-275, 142], [-268, 138], [-263, 133], [-282, 137], [-259, 125], [-257, 117], [-264, 108]];
  for (const [x, z] of trees) if (pointInPoly(x, z, r)) tree(g, x, y + deck(x, z), z, rng.range(3.4, 4.6), rng.range(4.5, 9), rng, P.near, L.treeGlow * (1 - 0.7 * ((((x * 7.31 + z * 3.17) % 1) + 1) % 1)));
  for (const fr of frames(r, y)) {
    if (fr.len < 8) continue;
    for (let s = 2; s < fr.len - 2; s += P.near ? 2.5 : 7) {
      const p = at(fr, s, 0, -3.2); const v0 = g.vertexCount; tuft(g, p[0], y + deck(p[0], p[2]) - 0.3, p[2], 1.8, 1, rng, 3); glowFrom(g, v0, 0.15);
    }
  }
}

// ---------- AIA Tower ----------
const AC: Vec2 = [-211.4, 112], AU: Vec2 = [0.5303, -0.8478], AV: Vec2 = [0.8478, 0.5303];
const loc = (u: number, v: number): Vec2 => [AC[0] + AU[0] * u + AV[0] * v, AC[1] + AU[1] * u + AV[1] * v];
const AF = 4.1, BASE = 30.5, SET = BASE + 11 * AF, MID = SET + 4 * AF, EAVE = MID + 3 * AF, APEX = 120;
// half-width of the upper square (turned 45 degrees) and distance to its chamfers
const SQ = 9.6, CH = 12.0;

type Edge18 = { kind: 'strip' | 'long' | 'bay' | 'pier' | 'side'; n: number };
interface Plan { r: Vec2[]; e: Edge18[] }

/** Walk the four chamfers in turn; `corner(k, f)` emits local points for chamfer k, where f(out, across) maps to (u, v). */
function around(emit: (k: number, f: (o: number, a: number) => Vec2, put: (p: Vec2, kind: Edge18['kind'], n?: number) => void) => void): Plan {
  const pts: Vec2[] = [], e: Edge18[] = [];
  const dirs: Vec2[] = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  dirs.forEach(([du, dv], k) => emit(k, (o, a) => loc(du * o + dv * a, dv * o - du * a), (p, kind, n = 0) => { pts.push(p); e.push({ kind, n }); }));
  if (orient(pts)[0] === pts[0]) return { r: pts, e };
  // reversing moves each edge's start to its far end
  const n = pts.length, r = pts.slice().reverse();
  return { r, e: r.map((_, i) => e[(n - 2 - i + n) % n]) };
}

const octagon = (sq: number, ch: number) => around((_, f, put) => { const h = sq * Math.SQRT2 - ch; put(f(ch, -h), 'strip', 2); put(f(ch, h), 'long', 5); });

/** Lower shaft: bays stand proud of the long faces between broad piers, leaving each chamfer recessed. */
function lowerPlan(L: Look): Plan {
  const ch = (k: number) => CH + (k % 2 === 0 ? L.reach : 0), out = (k: number) => ch(k) + (k % 2 === 0 ? L.proj : L.proj * 0.45), h = 3.1;
  return around((k, f, put) => {
    // the bay turns a little toward the end of the long axis
    const end = k % 2 === 0, A: Vec2 = [out(k), h], B: Vec2 = [h, out(k + 1)];
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]), p1 = (end ? 2.8 : 1.6) / len, p2 = (end ? 1.6 : 2.8) / len;
    let a = mix2(A, B, p1), b = mix2(A, B, 1 - p2);
    const t = L.turn * 2.2;
    if (end) { a = [a[0] - t * 0.3, a[1]]; b = [b[0] + t, b[1] - t * 0.4]; } else { b = [b[0], b[1] - t * 0.3]; a = [a[0] - t * 0.4, a[1] + t]; }
    const W = (q: Vec2) => f(q[0], q[1]), bay = Math.hypot(b[0] - a[0], b[1] - a[1]);
    put(f(ch(k), -h), 'strip', 2);
    put(f(ch(k), h), 'side');
    put(W(A), 'pier');
    put(W(a), 'bay', Math.max(2, Math.round(bay / 3.6)));
    put(W(b), 'pier');
    put(W(B), 'side');
  });
}

function buildAia(ctx: BuildCtx, base: () => void, L: Look) {
  const part = ctx.b.parts.find((q) => q.onGround);
  if (!part || ctx.parts.length !== ctx.b.parts.length || ctx.parts.some((q) => q !== ctx.b.parts[q.index])) return base();
  const G = ctx.plan.height || 6.5;
  if (ctx.lod < 2) {
    const t = makeT(ctx, part, 0.5, part.index);
    if (ctx.lod) { ctx.g.facade(farLobby(t)); ctx.g.walls(part.poly, ctx.skirtY, ctx.b.groundY + G, 9, 0.7, 0.6, ctx.b.groundY - 0.3); entrance(t); }
    else buildBase(t, lobbySlot(t));
  }
  const P = new Pen(ctx, part, 0.25), g = P.g, y = P.y;
  ctx.hostFrom = undefined;
  const stone = L.stone, trim = shadeHex(stone, 1.08);
  const common: Partial<FacadeSpec> = { pattern: 'punched', mat: 'granite', scan: 'granite', wall: stone, trim, frame: '#4a4642', frameW: 0.8, ...glazing(L.aiaGlass, L.aiaF0, false), floor: AF, win: [L.win, L.winH], sill: (1 - L.winH) * 0.55, recess: 0.1, relief: L.relief, split: [1, 1], interior: 'office', lit: 0, emit: L.aiaEmit, warm: 0.9, blinds: 0.15, wobble: 0.2, grime: 0.5, wear: 0.25, panelVar: 0.3, seed: calmSeed(78), frit: 0, neighbours: 0.3, continuous: true, ...LIGHTS };
  // a crown wash measured from far below lifts the whole shaft evenly
  if (L.aiaGlow > 0 && !L.frame) Object.assign(common, { glowMode: 'crown', glow: '#ffe6d2', glowK: L.aiaGlow, height: 2400, groundY: y - 2280 });
  const BAY = 2.6, win = P.spec({ ...common, bay: BAY }), sill = (1 - L.winH) * 0.55;
  // under a modelled lattice the glazing overfills each opening, so no stone shows through at grazing angles
  const cells: Partial<FacadeSpec> = L.cells ? { interior: 'civic', nightLayout: 'homes', lit: 0, warm: 0.5, emit: L.aiaEmit * 1.2 } : {};
  const underS: Partial<FacadeSpec> = L.frame && !P.far ? { ...common, ...cells, bay: BAY, win: [Math.min(0.94, L.win + 0.16), Math.min(0.94, L.winH + 0.12)], sill: Math.max(0.03, sill - 0.08), recess: 0, relief: 0 } : { ...common, bay: BAY };
  const under = P.spec(underS), on = P.spec({ ...underS, ...ON, nightLayout: 'clustered', tempMix: 0.3 });
  const lrng = new Rng(5), busy = Array.from({ length: 20 }, () => lrng.range(0.4, 1.6));
  /** Glazing with a few lit groups of windows, busier on some storeys. */
  const windows = (f: ReturnType<typeof frameBetween>, m: number, h0: number, h1: number, n: number, k: number, u0: number) => {
    const st = (f.len - 2 * m) / n, rows = Math.round((h1 - h0) / AF);
    let from = 0;
    let owed = lrng.range(0.2, 1.2);
    const off = (a: number, b: number, r0: number, r1: number) => { if (b - a > 1e-3 && r1 > r0) { g.facade(under); g.rect(f, a, h0 + r0 * AF, b, h0 + r1 * AF, 0, [u0, -BASE, k]); } };
    for (let r = 0; r < rows; r++) {
      const fl = Math.round((h0 - BASE) / AF) + r;
      owed += L.aiaShare * busy[fl % 20] * n * lrng.range(0.3, 1.7);
      const w = Math.min(n, lrng.chance(0.55) ? 2 : lrng.chance(0.7) ? 1 : 3), j = lrng.int(0, n - w), c = PAIRS[lrng.int(0, PAIRS.length - 1)];
      if (owed < w) continue;
      owed -= w;
      off(m, f.len - m, from, r);
      const a = m + j * st, b = a + w * st;
      off(m, a, r, r + 1); off(b, f.len - m, r, r + 1);
      g.facade(on); g.rect(f, a, h0 + r * AF, b, h0 + (r + 1) * AF, 0, [u0 + onto(c, u0 + a * k, BAY)[0], -BASE + (c[1] - fl) * AF, k]);
      from = r + 1;
    }
    off(m, f.len - m, from, rows);
  };
  const tall = P.spec({ ...common, pattern: 'grid', bay: 6, floor: 13, win: [0.9, 0.96], sill: 0.02, split: [3, 4], frame: '#c8c4bc', frameW: 2.2, recess: 0.1, lit: 0.4, emit: 0.6, warm: 0.8, glass: '#3e4a58', reflect: 1 });
  let face = 1;
  const plain = (k = 1) => P.use(S('granite', shadeHex(stone, k), 'granite', { glow: (L.frame ? L.aiaGlow : L.aiaGlow * 1.1) * face }));

  const tier = (pl: Plan, h0: number, h1: number, cap = true) => {
    frames(pl.r, y).forEach((f, i) => {
      const e = pl.e[i];
      face = 1 + 0.3 * (f.nx * -0.6 + f.nz * 0.8);
      if (e.n) {
        const m = e.kind === 'long' ? 0.35 : e.kind === 'strip' ? 0.5 : 0, k = (e.n * BAY) / (f.len - 2 * m);
        windows(f, m, h0, h1, e.n, k, i * 11 * BAY - m * k);
        if (m) { g.mode(FM_WALL); g.rect(f, 0, h0, m, h1); g.rect(f, f.len - m, h0, f.len, h1); g.mode(0); }
        if (L.frame && !P.far) {
          // stone lattice over the glazing, so dusk light lifts the granite alone
          plain(); const st = (f.len - 2 * m) / e.n, pw = (st * (1 - L.win)) / 2;
          g.rect(f, 0, h0, m + pw, h1, 0.05); g.rect(f, f.len - m - pw, h0, f.len, h1, 0.05);
          for (let j = 1; j < e.n; j++) g.rect(f, m + j * st - pw, h0, m + j * st + pw, h1, 0.05);
          for (let hh = h0; hh < h1 - 1; hh += AF) g.rect(f, m, Math.max(h0, hh - (1 - sill - L.winH) * AF), f.len - m, hh + sill * AF, 0.06);
          g.rect(f, m, h1 - (1 - sill - L.winH) * AF, f.len - m, h1, 0.06);
        }
      } else if (L.frame && !P.far) { plain(e.kind === 'side' ? 0.75 : 1.03); g.rect(f, 0, h0, f.len, h1); }
      else { g.facade(win); g.mode(FM_WALL); g.rect(f, 0, h0, f.len, h1, 0, undefined, e.kind === 'side' ? 0.7 : 1, e.kind === 'side' ? 0.7 : 1); g.mode(0); }
    });
    face = 1;
    cornice(P, pl.r, h1, trim, L);
    if (cap) { P.use(S('membrane', '#7a746c')); g.cap(pl.r, y + h1); }
  };

  const low = lowerPlan(L), mid = octagon(SQ + 0.5, CH + 0.5), top = octagon(SQ, CH);
  aiaBase(P, part, G, L, tall, win, plain);
  tier(low, BASE, SET);
  tier(mid, SET, MID);
  tier(top, MID, EAVE, false);
  // parapet
  plain(1.04); g.walls(top.r, y + EAVE, y + EAVE + 1.6);
  cornice(P, top.r, EAVE + 1.6, trim, L);
  P.use(S('membrane', '#6e6a66')); g.cap(top.r, y + EAVE + 1.6);
  pyramid(P, top.r, EAVE + 1.6, L);
}

function cornice(P: Pen, r: Vec2[], h: number, col: Hex, L: Look) {
  const g = P.g;
  P.use(S('granite', col, 'none', { glow: L.frame ? L.aiaGlow : L.aiaGlow * 1.1 }));
  if (P.far) { g.walls(safeInset(r, -0.3), P.y + h - 0.7, P.y + h); return; }
  g.sweep(r, P.y + h - 1.0, [[0, 0], [0.6, 0.3], [0.6, 1.0], [0, 1.0]]);
  P.use(S('granite', shadeHex(col, 0.45), 'none'));
  g.walls(safeInset(r, -0.05), P.y + h - 1.6, P.y + h - 1.0);
}

function aiaBase(P: Pen, part: Part, G: number, L: Look, tall: number, win: number, plain: (k?: number) => void) {
  const g = P.g, y = P.y, h0 = P.far ? -3 : G;
  // the base wraps the lower shaft; the rest of the mapped footprint stays a low deck
  const cu = CH + L.reach + L.proj + 0.5, cv = CH + L.proj * 0.5 + 0.3, sum = cu + 4.4;
  const pl = around((k, f, put) => {
    const c = k % 2 ? cv : cu, h = sum - c;
    put(f(c, -h), 'strip', k === 0 ? 1 : 0); put(f(c, h), 'long');
  });
  P.use(S('membrane', '#6e6a64')); g.cap(pl.r, y + BASE); if (!P.far) g.cap(part.poly, y + G);
  const side = P.spec({ pattern: 'vertical', mat: 'granite', scan: 'granite', wall: L.stone, trim: L.stone, frame: '#b8b4ac', frameW: 1.2, glass: '#3e4a58', reflect: 1, bay: 4.5, floor: 4.3, win: [0.6, 0.94], sill: 0.03, split: [2, 2], recess: 0.2, interior: 'office', lit: 0.3, emit: 0.5, warm: 0.7, blinds: 0, seed: calmSeed(79), ...LIGHTS });
  frames(pl.r, y).forEach((f, i) => {
    const len = f.len, du = f.nx * AU[0] + f.nz * AU[1], entry = pl.e[i].n === 1;
    plain(); g.rect(f, 0, h0, len, BASE);
    if (len < 5) return;
    if (entry) {
      const m = len / 2, w = Math.min(3.4, len / 2 - 1.2), a = 8.6, b = 20.6, k = 6 / (2 * w);
      g.facade(tall); g.rect(f, m - w, a, m + w, b, 0.06, [-(m - w) * k, -a, k]);
      // octagonal window
      const oct = (rr: number) => Array.from({ length: 8 }, (_, j): Vec2 => [m + rr * Math.cos(((j + 0.5) / 8) * 6.2832), 25.6 + rr * 1.1 * Math.sin(((j + 0.5) / 8) * 6.2832)]);
      g.facade(win); g.mode(FM_GLASS); g.shape(f, oct(2.7), 0.06); g.mode(0);
      if (!P.far) {
        plain(1.1); g.shape(f, oct(3.5), 0.1, [oct(2.7)]);
        g.box(f, 0, 21.2, 0, len, 21.7, 0.4, F_FRONT | F_BOTTOM | F_TOP);
        P.use(S('paint', '#c8c4bc', 'none'));
        for (const o of [-1, 1]) { g.rect(f, m + o - 0.1, 23, m + o + 0.1, 28.2, 0.12); g.rect(f, m - 2.4, 25.5 + o * 1.1, m + 2.4, 25.7 + o * 1.1, 0.12); }
      }
      P.use(S('paint', '#c8202e', 'none', { glow: 0.7 }));
      g.box(f, m - w - 0.3, 4.6, 0.05, m + w + 0.3, 8.4, 0.35, P.far ? F_FRONT : F_FRONT | F_LEFT | F_RIGHT | F_BOTTOM | F_TOP);
      if (!P.far) {
        P.use(S('paint', '#f4f0ec', 'none', { glow: 1 }));
        const c = (rr: number) => Array.from({ length: 14 }, (_, j): Vec2 => [m + rr * Math.cos((j / 14) * 6.2832), 6.5 + rr * Math.sin((j / 14) * 6.2832)]);
        g.shape(f, c(1.5), 0.4, [c(1.25)]);
        P.letters(f, m, 6.2, 2, 0.9, 0.42, 'AIA', '#ffffff', 'bold', 1.2);
      }
      return;
    }
    const m = 1.4, n = Math.max(1, Math.round((len - 2 * m) / 4.5)), k = (n * 4.5) / (len - 2 * m);
    g.facade(side); g.rect(f, m, 8.6, len - m, 8.6 + 3 * 4.3, 0.06, [-m * k, -8.6, k]);
    g.facade(win); const n2 = Math.max(1, Math.round((len - 2 * m) / 2.6)), k2 = (n2 * 2.6) / (len - 2 * m);
    g.rect(f, m, 24, len - m, 24 + AF, 0.06, [-m * k2, -24, k2]);
    if (!P.far && du < -0.5) {
      P.use(S('paint', '#b02838', 'none', { glow: 0.4 }));
      for (let j = 1; j < n; j++) { const s = m + (j * (len - 2 * m)) / n; g.box(f, s - 0.15, 9, 0.1, s + 0.15, 16, 1.2, F_FRONT | F_LEFT | F_RIGHT); }
    }
  });
  cornice(P, pl.r, BASE, shadeHex(L.stone, 1.08), L);
}

/** Open lattice of red steel over the roof. */
function pyramid(P: Pen, r: Vec2[], h: number, L: Look) {
  const g = P.g, y = P.y, apex: Vec3 = [AC[0], y + APEX, AC[1]];
  let ring = safeInset(r, 0.6);
  if (L.roof === 'sq') { const d = SQ * Math.SQRT2 - 1.2; ring = orient([loc(-d, 0), loc(0, d), loc(d, 0), loc(0, -d)]); }
  const red = S('paint', L.red, 'none', { glow: L.redGlow, rough: -0.1 });
  const E = ring.map((q): Vec3 => [q[0], y + h, q[1]]);
  if (P.far) {
    P.use(S('paint', mixHex(L.red, '#8a8088', 0.25), 'none', { glow: L.redGlow * 0.7 }));
    for (let i = 0; i < E.length; i++) g.face3(E[i], E[(i + 1) % E.length], apex);
    return;
  }
  P.use(S('louvre', '#5e5a58', 'none'));
  g.prism(safeInset(r, 4), y + h, y + h + 2.5);
  P.use(red);
  const sides = P.near ? 4 : 3, bar = (a: Vec3, b: Vec3, w: number) => strut(g, a, b, w, w, sides);
  for (let i = 0; i < E.length; i++) {
    const a = E[i], b = E[(i + 1) % E.length], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const Q = (s: number, t: number) => mix3(mix3(a, b, s), apex, t);
    strut(g, a, apex, 0.55, 0.3, sides);
    bar(Q(0, 0.02), Q(1, 0.02), 0.4);
    const rows = [0.02, 0.24, 0.45, 0.64, 0.8];
    for (let j = 1; j < rows.length; j++) bar(Q(0, rows[j]), Q(1, rows[j]), 0.24);
    const n = Math.max(1, Math.round(len / 3.4));
    for (let k = 1; k < n; k++) bar(Q(k / n, 0.02), Q(k / n, 0.8), 0.2);
    for (let j = 0; j + 1 < rows.length - (P.near ? 0 : 1); j++) for (let k = 0; k < n; k++) {
      const s0 = k / n, s1 = (k + 1) / n, flip = (j + k) % 2 === 0;
      bar(Q(flip ? s0 : s1, rows[j]), Q(flip ? s1 : s0, rows[j + 1]), 0.16);
    }
  }
  g.cyl(apex[0], apex[1] - 1.5, apex[2], 0.5, 2.5, 6, 0.1);
}
