// CapitaSpring and Samsung Hub, the Market Street towers seen from the river basin.
// Plans, storey heights, openings and tones were fitted to posed photographs.
import type { FacadeSpec } from '../../core/facade';
import { Rng, bearingOf, clamp, inset, lerp, safeInset, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_BACK, F_BOTTOM, F_FRONT, F_TOP, at, frameBetween } from '../../core/sink';
import type { FontFace, Frame } from '../../core/sink';
import type { Hex, Part, Vec2, Vec3 } from '../../core/types';
import { glazing } from '../../kits/concrete/character';
import { BOX, Pen, S, TH, TV, noise, ringIn } from '../../kits/concrete/sites/pen';
import { cluster } from '../../kits/glass/planting';
import { estimateAspect } from '../../text/measure';
import { tower } from '../api';

const SPRING = 'w694047464', SAMSUNG = 'w146335667';

const TUNE = {
  // CapitaSpring
  fin: '#8e9ab0', side: 0.95, glass: '#46557a', f0: 0.17, nb: 0.5, pitch: 2.6, duty: 0.24, deep: 0.3, finGlow: 0, bend: 1.2, cGlow: 0.4, cLamp: 2.5,
  g0: 80, g1: 110, open: 0.5, gFin: 0.22, gCol: '#5e6c86', gPitch: 1.9, gMod: 8.5, back: 6, terra: '#946a5c', core: '#2c3444', leaf: '#3a4a3a', gGlow: 0.1, lamp: 1.6,
  lou: '#7c889c', sign: 2.2, violet: 3, lit: 0.55, emit: 1, warm: 0.35, home: 0.4,
  // fins drawn by the facade shader beyond the near range
  kWin: 0.66, kRec: 0.8, kBay: 3.0, kWall: '#7c8498', kF0: 0.15, key: 0.2, oRec: 0.45, oWin: 0.66, rBay: 3.0, rWin: 0.66, rRec: 0.8, rK: 1.0, kFloor: 9.6,
  // Samsung Hub
  sWhite: '#e2e4e6', sGlass: '#3c5a78', sF0: 0.2, sCrown: '#34506e', sCrownF0: 0.24, sGlow: 0.05, sLit: 0.6,
};
type Tune = typeof TUNE;

const roof = S('concrete', '#7c7c78', 'concrete');

/** Facade strip with whole bays from `s0`, shifted `off` bays so that neighbours light differently. */
function strip(P: Pen, f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d: number, vBase: number, off = 0, lo = 1, hi = lo) {
  const w = s1 - s0; if (w < 0.05 || h1 - h0 < 0.05) return;
  const k = (Math.max(1, Math.round(w / bay)) * bay) / w;
  P.g.facade(slot); P.g.rect(f, s0, h0, s1, h1, d, [off * bay - s0 * k, -vBase, k], lo, hi);
}

/** Wall rectangle whose night glow runs from g0 at the foot to g1 at the head. */
function lit(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, g0: number, g1: number, a0 = 1, a1 = a0) {
  const g = P.g, A = at(f, s0, 0, d), B = at(f, s1, 0, d);
  g.glow(g0);
  const i = g.vtx(A[0], f.y + h0, A[2], f.nx, 0, f.nz, s0, h0, a0);
  g.vtx(B[0], f.y + h0, B[2], f.nx, 0, f.nz, s1, h0, a0);
  g.glow(g1);
  g.vtx(B[0], f.y + h1, B[2], f.nx, 0, f.nz, s1, h1, a1);
  g.vtx(A[0], f.y + h1, A[2], f.nx, 0, f.nz, s0, h1, a1);
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}

/** Cut-out lettering centred at (c, h), at most w wide and maxH tall. */
function mark(P: Pen, f: Frame, c: number, h: number, w: number, maxH: number, d: number, text: string, fg: Hex, glow: number, face: FontFace = 'bold') {
  const k = estimateAspect(text, undefined, face), hh = Math.min(maxH, w / k), ww = hh * k;
  P.g.sign(f, c - ww / 2, h - hh / 2, c + ww / 2, h + hh / 2, d, { text, fg, face, cutout: true, glow, far: !P.near });
  return ww;
}

/** Heavy block capitals, three columns by five rows, that stay legible as a wordmark from across the bay. */
const BLOCKS: Record<string, string> = {
  J: '..#..#..##.####', P: '####.#####..#..', M: '#.########.##.#', O: '####.##.##.####', R: '####.###.#.##.#', G: '####..#.##.####', A: '####.#####.##.#', N: '##.#.##.##.##.#', '.': '.............#.',
};
function wordmark(P: Pen, f: Frame, c: number, h: number, w: number, maxH: number, d: number, text: string, fg: Hex, glow: number) {
  if (P.near) { mark(P, f, c, h, w, maxH, d, text, fg, glow); return; }
  const chars = [...text.toUpperCase()], adv = (ch: string) => (ch === '.' ? 2 : 4), cols = chars.reduce((n, ch) => n + adv(ch), -1);
  const u = Math.min(w / cols, maxH / 5), v = Math.min(maxH / 5, u * 1.5);
  P.use(S('paint', fg, 'paint', { glow }));
  let x = c - (cols * u) / 2;
  for (const ch of chars) {
    const b = BLOCKS[ch] ?? '';
    for (let r = 0; r < 5; r++) for (let i = 0; i < 3; i++) {
      if (b[r * 3 + i] !== '#') continue;
      let j = i; while (j < 2 && b[r * 3 + j + 1] === '#') j++;
      const y = h + (1.5 - r) * v, o = ch === '.' ? u : 0;
      P.rect(f, x + i * u - o, y, x + (j + 1) * u - o, y + v, d);
      i = j;
    }
    x += adv(ch) * u;
  }
}

/** Draw some of this context's parts with the usual kit. */
function keep(ctx: BuildCtx, base: () => void, parts: Part[], roofs = false) {
  const all = ctx.parts, add = ctx.addRoof;
  ctx.parts = parts; if (!roofs) ctx.addRoof = () => {};
  try { base(); } finally { ctx.parts = all; ctx.addRoof = add; }
}

const ringFrames = (r: Vec2[], y: number) => r.map((a, i) => frameBetween(a, r[(i + 1) % r.length], y));

const CURTAIN: Partial<FacadeSpec> = {
  pattern: 'mullion', mat: 'metal', wall: '#2a3038', trim: '#2a3038', frame: '#2a3038', frameW: 0.5, capDepth: 0, bay: 3, floor: 4.2,
  win: [0.98, 0.96], sill: 0.02, recess: 0.05, glassSpandrel: true, frit: 0, blinds: 0.03, wobble: 0.25, panelVar: 0.15, grime: 0.2, wear: 0.05,
  interior: 'office', lit: 0.8, emit: 1, warm: 0.35, tempMix: 0.25, cluster: 0.9, zone: 5, floorRun: 1, nightLayout: 'clustered',
};

// ---------------------------------------------------------------- CapitaSpring

/** Floor plate of the published plan, placed by fitting four posed photographs. */
const PLAN: Vec2[] = [[-362.42, -104.17], [-328.39, -62.47], [-308.24, -78.91], [-304.83, -116.64], [-321.74, -137.36]];
const FOOT = 28.8, RES = 44, OFF = 115, FL = 4.8, TOPF = OFF + 29 * FL, DECK = 269, CROWN = 280;
/** Crown openings per face: [share of the width, half width in metres]. Faces 0 and 4 were measured. */
const EYES: [number, number][][] = [
  [[0.17, 2.6], [0.43, 2.6], [0.56, 2.3], [0.82, 2.6]],
  [[0.3, 2.5], [0.72, 2.5]],
  [[0.2, 2.6], [0.52, 2.6], [0.8, 2.4]],
  [[0.28, 2.5], [0.7, 2.5]],
  [[0.17, 2.8], [0.5, 2.7], [0.63, 2.2], [0.9, 2.6]],
];

interface Eye { c: number; w: number; h0: number; h1: number; l: number; r: number; b?: number }

/** Where a fin resting at `s` runs at height `h` once the openings have parted the screen. */
function parted(eyes: Eye[], s: number, h: number): number {
  for (const e of eyes) {
    if (h <= e.h0 || h >= e.h1 || s < e.l || s > e.r) continue;
    const t = (h - e.h0) / (e.h1 - e.h0), k = Math.pow(Math.sin(Math.PI * Math.pow(t, e.b ?? 1)), 1.1);
    const half = s < e.c ? e.c - e.l : e.r - e.c, u = Math.abs(s - e.c), w = Math.min(e.w, half * 0.85) * k;
    return e.c + (s < e.c ? -1 : 1) * (w + (u / half) * (half - w));
  }
  return s;
}

function spring(ctx: BuildCtx, base: () => void, T: Tune) {
  const pod = ctx.parts.find((q) => q.onGround), shaft = ctx.parts.find((q) => !q.onGround && q.top > 200);
  if (!shaft) { base(); return; }
  if (pod) keep(ctx, base, [{ ...pod, covered: [PLAN] }], true);
  const P = new Pen(ctx, shaft, 0.08), g = P.g, rng = new Rng(88);
  const G0 = T.g0, G1 = T.g1;
  const pitch0 = P.near ? 1.5 : T.pitch, deep = pitch0 * T.deep, hw = (pitch0 * T.duty) / 2;
  const finS = S('paint', T.fin, 'paint', { glow: T.finGlow, rough: -0.3 });
  const side0 = shadeHex(T.fin, T.side);
  const glass: Partial<FacadeSpec> = { ...CURTAIN, ...glazing(T.glass, T.f0, true), wall: '#27303c', frame: '#2c3440', frameW: 0.4, bay: 3, floor: FL, neighbours: T.nb, lit: T.lit, emit: T.emit, warm: T.warm, seed: 253, gradient: 0.2 };
  // beyond the near range the shader draws the fins, filtered, with reveals that close up at a slant
  const drawn = !P.near;
  const farSkin: Partial<FacadeSpec> = drawn ? { pattern: 'vertical', mat: 'paint', wall: T.kWall, trim: T.kWall, frame: T.kWall, frameW: 0, win: [T.kWin, 1], sill: 0, recess: T.kRec, relief: 1, glassSpandrel: false, bay: T.kBay, floor: T.kFloor, ...glazing(T.glass, T.kF0, false) } : {};
  const bay = drawn ? T.kBay : 3;
  // each face takes the cluster's shared key light; the slanted north-east face keeps its glazing open
  const keyK = (f: Frame) => Math.exp(T.key * Math.cos(((bearingOf(f.nx, f.nz) - 35) * Math.PI) / 180));
  const officeOn = (f: Frame, k: number) => {
    if (!drawn) return P.spec(glass);
    const c = shadeHex(T.kWall, Math.sqrt(keyK(f)));
    return P.spec({ ...glass, ...farSkin, wall: c, trim: c, frame: c, ...glazing(T.glass, T.kF0 * keyK(f), false), ...(k === 3 ? { recess: T.oRec, win: [T.oWin, 1] as [number, number] } : {}) });
  };
  const home = P.spec({ ...glass, floor: (G0 - RES) / 10, interior: 'hotel', lit: T.home, warm: 0.6, emit: 1, cluster: 0.4, zone: 2, nightLayout: 'clustered', blinds: 0.2, ...farSkin, ...(drawn ? { floor: (G0 - RES) / 5, bay: T.rBay, win: [T.rWin, 1], recess: T.rRec, wall: shadeHex(T.kWall, T.rK), trim: shadeHex(T.kWall, T.rK) } : {}) });
  const plant = P.spec({ ...glass, lit: 0, ...farSkin });
  const louvre = P.spec({ ...glass, pattern: 'grid', mat: 'paint', wall: T.lou, trim: T.lou, frame: T.lou, frameW: 0, bay: 2.4, floor: 1.6, win: [0.5, 0.5], sill: 0.25, recess: 0.05, glassSpandrel: false, lit: 0, ...glazing(T.glass, 0.12, false) });
  const leafS = (k: number) => S('foliage', shadeHex(T.leaf, k), 'foliage', { glow: T.gGlow * 0.6 });

  const inner = inset(PLAN, deep), core = safeInset(PLAN, T.back);
  const F = ringFrames(PLAN, P.y), I = ringFrames(inner, P.y), C = ringFrames(core, P.y);

  /** One fin following [s, h] points, bottom to top. */
  const fin = (f: Frame, pts: Vec2[], w = hw, d = deep, sides = true, col = T.fin) => {
    const n = pts.length;
    const face = (sa: number, da: number, sb: number, db: number, nx: number, nz: number, col: Hex, a0: number, a1: number) => {
      g.color(col);
      const v0 = g.vertexCount;
      for (let i = 0; i < n; i++) {
        const [s, h] = pts[i], x = f.x + f.tx * s, z = f.z + f.tz * s;
        g.vtx(x + f.tx * sa + f.nx * da, f.y + h, z + f.tz * sa + f.nz * da, nx, 0, nz, 0, h, a0);
        g.vtx(x + f.tx * sb + f.nx * db, f.y + h, z + f.tz * sb + f.nz * db, nx, 0, nz, 0.6, h, a1);
        if (i) { const q = v0 + i * 2 - 2; g.tri(q, q + 1, q + 3); g.tri(q, q + 3, q + 2); }
      }
    };
    face(-w, 0, w, 0, f.nx, f.nz, col, 1, 1);
    if (!sides) return;
    // flanks lean their shading toward the wall, so each face keeps one tone
    const q = 1 / Math.hypot(1, T.bend), bx = f.nx * T.bend * q, bz = f.nz * T.bend * q, sideC = col === T.fin ? side0 : shadeHex(col, T.side);
    face(-w, -d, -w, 0, bx - f.tx * q, bz - f.tz * q, sideC, 0.85, 1);
    face(w, 0, w, -d, bx + f.tx * q, bz + f.tz * q, sideC, 1, 0.85);
  };
  const screen = (f: Frame, n: number, h0: number, h1: number, eyes: Eye[], seg: number, glow = T.finGlow) => {
    const p = f.len / n;
    P.use({ ...finS, glow });
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * p, e = eyes.find((q) => s >= q.l && s <= q.r);
      const pts: Vec2[] = [[s, h0]];
      if (e) for (let j = 0; j <= seg; j++) { const h = lerp(e.h0, e.h1, j / seg); if (h > h0 + 0.01 && h < h1 - 0.01) pts.push([parted(eyes, s, h), h]); }
      pts.push([s, h1]);
      fin(f, pts);
    }
  };
  /** Panel over [0, L] x [h0, h1] pierced by lens openings, all spanning the same heights. `flip` faces it inward. */
  const pierced = (f: Frame, h0: number, h1: number, eyes: Eye[], d: number, n: number, flip = false) => {
    const Q = (a: Vec2, b: Vec2, c: Vec2, e: Vec2) => {
      const v = (p: Vec2): Vec3 => [p[0], p[1], d];
      if (flip) P.quad(f, v(b), v(a), v(e), v(c)); else P.quad(f, v(a), v(b), v(c), v(e));
    };
    const e0 = eyes[0].h0, e1 = eyes[0].h1, L = f.len;
    const edge = (e: Eye | undefined, t: number, side: number) => (e ? e.c + side * e.w * Math.pow(Math.sin(Math.PI * t), 0.8) : side > 0 ? 0 : L);
    if (e0 > h0) Q([0, h0], [L, h0], [L, e0], [0, e0]);
    if (e1 < h1) Q([0, e1], [L, e1], [L, h1], [0, h1]);
    for (let i = 0; i <= eyes.length; i++) for (let j = 0; j < n; j++) {
      const t0 = j / n, t1 = (j + 1) / n, y0 = lerp(e0, e1, t0), y1 = lerp(e0, e1, t1), A = eyes[i - 1], B = eyes[i];
      Q([edge(A, t0, 1), y0], [edge(B, t0, -1), y0], [edge(B, t1, -1), y1], [edge(A, t1, 1), y1]);
    }
  };
  const spread = (L: number, list: Omit<Eye, 'l' | 'r'>[]): Eye[] => list.map((e, i) => ({ ...e, l: i ? (list[i - 1].c + e.c) / 2 : Math.max(0.5, e.c - e.w * 2.2), r: i + 1 < list.length ? (list[i + 1].c + e.c) / 2 : Math.min(L - 0.5, e.c + e.w * 2.2) }));

  // decks and soffits
  P.use(S('concrete', '#8a8c8e', 'concrete')); g.cap(inner, P.y + G0); g.cap(inner, P.y + RES, [], true);
  P.use(S('paint', '#3c4454', 'paint', { glow: T.gGlow })); g.cap(inner, P.y + G1, [], true);
  P.use(S('grass', '#5a7040')); g.cap(inner, P.y + DECK);

  F.forEach((f, k) => {
    const L = f.len, n = Math.round(L / pitch0), w = I[k], wl = w.len;
    // glazed shaft
    strip(P, w, home, drawn ? T.rBay : bay, 0, RES, wl, G0, 0, RES, k * 7);
    strip(P, w, officeOn(f, k), bay, 0, OFF, wl, TOPF, 0, OFF, k * 7);
    strip(P, w, louvre, 2.4, 0, G1, wl, OFF, 0, G1, 0, 0.95);
    strip(P, w, plant, bay, 0, TOPF, wl, DECK, 0, TOPF);
    // stepped louvre panels under the crown
    if (!P.far) {
      const cells = Math.round(wl / 4.5), cw = wl / cells;
      for (let i = 0; i < cells; i++) {
        const a = TOPF + 1.5 + Math.floor(noise(i, k, 3) * 3) * 2.4, b = Math.min(DECK, a + 4.8 + Math.floor(noise(i, k, 5) * 3) * 2.4);
        strip(P, w, louvre, 2.4, i * cw, a, (i + 1) * cw, b, 0.06, TOPF);
      }
    } else strip(P, w, louvre, 2.4, 0, TOPF + 4, wl, DECK, 0.06, TOPF);

    // garden openings, alternately high and low
    const m = Math.max(3, Math.round(L / T.gMod)), mw = L / m, H = G1 - G0;
    const eyes = spread(L, Array.from({ length: m }, (_, i) => {
      const hi = (i + k) % 2 === 0, j = noise(i, k, 1) * 0.12;
      return { c: (i + 0.5 + (noise(i, k, 4) - 0.5) * 0.1) * mw, w: ((mw * T.open) / 2) * (0.9 + 0.2 * noise(i, k, 2)), h0: G0 + H * (hi ? 0.12 + j : -0.2), h1: G0 + H * (hi ? 1.2 : 0.8 + j), b: hi ? 1.1 : 0.92 };
    }));
    const top = spread(L, EYES[k].map(([u, r]) => ({ c: u * L, w: r * 1.15, h0: DECK + 0.3, h1: CROWN - 1 })));

    // inside the garden
    const c = C[k], cl = c.len;
    const walk = (s: number, j: number) => G0 + H * (0.2 + j * 0.3) + (s / L - 0.5) * 3 * (k % 2 ? -1 : 1);
    if (P.far) {
      P.use(S('paint', T.core, 'paint', { glow: T.gGlow })); P.rect(f, 0, G0, L, G1, -2, 0.8, 0.6);
      P.use(S('paint', T.terra, 'paint', { glow: T.gGlow * 2 }));
      for (let j = 0; j < 3; j++) P.quad(f, [0, walk(0, j), -1.8], [L, walk(L, j), -1.8], [L, walk(L, j) + 1.8, -1.8], [0, walk(0, j) + 1.8, -1.8]);
      P.use(S('paint', shadeHex(T.gCol, 0.9), 'paint')); pierced(f, G0, G1, eyes.map((e) => ({ ...e, h0: G0 + 2, h1: G1 - 2 })), 0, 4);
      P.use({ ...finS, glow: T.cGlow }); pierced(f, DECK, CROWN, top, 0, 4);
      P.use(S('paint', shadeHex(T.fin, 0.7), 'paint', { glow: T.cGlow })); pierced(f, DECK, CROWN, top, -0.3, 4, true);
      P.use(S('paint', shadeHex(T.fin, 0.6), 'paint')); P.rect(f, 0, FOOT, L, RES, -1);
      return;
    }
    P.use(S('paint', T.core, 'paint')); lit(P, c, -0.5, G0, cl + 0.5, G1, 0, T.gGlow * 1.6, T.gGlow * 0.6, 0.85, 0.65);
    // glazed lift lobbies and planting on the core
    const cols = Math.max(2, Math.round(cl / 6)), cw = cl / cols;
    for (let i = 0; i < cols; i++) for (let j = 0; j < 3; j++) {
      const x = i * cw, y = G0 + j * (H / 3), r = noise(i, j, k + 30);
      if (r < 0.45) { P.use(leafS(0.8 + r)); P.rect(c, x + 0.5, y, x + cw - 0.5, y + H / 3 * (0.5 + r), 0.1, 0.75, 0.9); }
      else if (r > 0.75) { P.use(S('paint', shadeHex(T.core, 1.3), 'paint', { glow: T.gGlow * 3 })); P.rect(c, x + 1, y + 2, x + cw - 1, y + 6, 0.1, 0.8, 0.7); }
    }
    // spiralling walks with terracotta edges
    for (let j = 0; j < 3; j++) {
      const segs = P.near ? 8 : 4, a0 = 2 + L * 0.15 * noise(j, k, 11), a1 = L - 2 - L * 0.15 * noise(j, k, 12);
      const dd = (s: number) => -2 - 1.5 * (0.5 + 0.5 * Math.sin(s * 0.18 + j * 2 + k));
      for (let i = 0; i < segs; i++) {
        const s0 = lerp(a0, a1, i / segs), s1 = lerp(a0, a1, (i + 1) / segs), y0 = walk(s0, j), y1 = walk(s1, j), d0 = dd(s0), d1 = dd(s1), th = 1.5;
        P.use(S('paint', T.terra, 'paint', { glow: T.gGlow * 2.2 }));
        P.quad(f, [s0, y0, d0], [s1, y1, d1], [s1, y1 + th, d1], [s0, y0 + th, d0]);
        P.use(S('paint', '#4c4e56', 'paint', { glow: T.gGlow * 2 }));
        P.quad(f, [s0, y0, d0 - 2], [s1, y1, d1 - 2], [s1, y1, d1], [s0, y0, d0], [0.6, 0.6, 0.9, 0.9]);
        P.use(leafS(1));
        const step = P.near ? 1.8 : 3.5;
        for (let s = s0 + step / 2; s < s1; s += step) {
          const y = lerp(y0, y1, (s - s0) / (s1 - s0)) + th;
          g.color(shadeHex(T.leaf, rng.range(0.8, 1.3)));
          if (rng.chance(0.75)) cluster(g, f, s, y + 0.5, dd(s) - 0.5, step * 0.55, rng.range(1, 2.2), rng);
        }
        if (noise(i, j, k) < 0.7) { g.light('#ffd9a8', T.lamp); const s = (s0 + s1) / 2, y = (y0 + y1) / 2; P.rect(f, s - 0.5, y + th + 0.2, s + 0.5, y + th + 1.2, dd(s) + 0.1); }
      }
    }
    // the fin screen parts around the openings
    const gn = Math.round(L / (P.near ? 1.5 : T.gPitch)), gp = L / gn, seg = P.near ? 10 : 7, bw = P.near ? 0.17 : T.gFin;
    P.use({ ...finS, glow: T.gGlow });
    for (let i = 0; i < gn; i++) {
      const s = (i + 0.5) * gp, pts: Vec2[] = [];
      for (let j = 0; j <= seg; j++) { const h = lerp(G0, G1, j / seg); pts.push([clamp(parted(eyes, s, h), 0.25, L - 0.25), h]); }
      fin(f, pts, bw, deep * 0.8, true, T.gCol);
    }
    if (!drawn) { screen(f, n, RES, G0, [], 0); screen(f, n, G1, TOPF, [], 0); }
    screen(f, n, DECK, CROWN, top, P.near ? 8 : 5, T.cGlow);
    if (!drawn) screen(f, n, TOPF, DECK, [], 0, T.cGlow * 0.6);
    // backing that closes the screen between the openings, seen from both sides
    P.use(S('paint', shadeHex(T.fin, 0.75), 'paint', { glow: T.cGlow * 0.7 })); pierced(f, DECK, CROWN, top, -deep, 5);
    P.use(S('paint', shadeHex(T.fin, 0.65), 'paint', { glow: T.cGlow })); pierced(f, DECK, CROWN, top, -deep - 0.05, 5, true);
    const fm = Math.max(2, Math.round(L / 14)), foot = spread(L, Array.from({ length: fm }, (_, i) => ({ c: ((i + 0.5) * L) / fm, w: 4, h0: FOOT - 14, h1: RES - 1 })));
    if (P.near) screen(f, n, FOOT, RES, foot, 6); else screen(f, Math.round(n / 2), FOOT, RES, foot, 3);
    P.use(finS); P.trim(f, 0, CROWN - 0.5, -deep, L, CROWN, 0.02, TH);
    // trees on the roof deck and lamps along its edge
    for (const e of top) {
      g.light(k === 1 || (k === 2 && e.c < L / 3) ? '#9a60ff' : '#ffe2c0', T.cLamp);
      P.rect(f, e.c - e.w * 0.9, DECK + 3, e.c + e.w * 0.9, DECK + 5.2, -2);
    }
    for (const e of top) {
      const q = at(f, e.c + e.w * 0.8, DECK, -3.5);
      P.use(leafS(1.1)); g.blob(q[0], q[1] + 2.6, q[2], 2.2, 2.6, 2.2, P.near ? 8 : 5, 0.2, e.c);
    }
  });

  // core through the open base
  P.use(S('concrete', '#6a6c70', 'concrete', { glow: 0.1 })); g.walls(safeInset(PLAN, 9), P.y + FOOT - 1, P.y + RES);

  // rooftop pavilion inside the crown
  const pav = safeInset(PLAN, 10);
  for (const w of ringFrames(pav, P.y)) {
    const n = Math.max(2, Math.round(w.len / 4)), u = w.len / n;
    for (let i = 0; i < n; i++) {
      g.light('#ffe6c8', T.cLamp * (0.8 + 0.8 * noise(i, w.len))); P.rect(w, i * u + 0.3, DECK + 1, (i + 1) * u - 0.3, DECK + 6);
    }
    P.use(S('paint', '#4a5058', 'paint')); P.rect(w, 0, DECK, w.len, DECK + 6.5, -0.1);
  }
  P.use(roof); g.cap(pav, P.y + DECK + 6.5);
  // violet wash inside the south end of the crown
  if (T.violet > 0) {
    const v = F[1];
    g.light('#8a48ff', T.violet);
    P.rect(v, 5, DECK + 1, 12, DECK + 8, -7);
  }
  // aviation lights
  g.light('#ff2a1a', 3);
  for (const [x, z] of inset(PLAN, 0.6)) g.block(x, P.y + CROWN - 0.2, z, 1.1, 1.1, 1.1);

  // signs
  const nf = F[4], sw = nf.len * 0.48, sc = nf.len * 0.32;
  const ww = mark(P, nf, sc, 263, sw, 8, 0.35, 'CapitaLand', '#e4f0ff', T.sign, 'condensed');
  P.use(S('paint', '#e4f0ff', 'paint', { glow: Math.min(4, T.sign) }));
  const N = 8, sw0 = (t: number) => 257 + 2.4 * Math.sin(t * 2.1), sw1 = (t: number) => sw0(t) - 0.3 - 0.9 * Math.sin(t * Math.PI), sx = (t: number) => sc - ww / 2 + ww * t;
  for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N; P.quad(nf, [sx(a), sw1(a), 0.3], [sx(b), sw1(b), 0.3], [sx(b), sw0(b), 0.3], [sx(a), sw0(a), 0.3]); }
  wordmark(P, F[2], F[2].len * 0.4, 262.5, F[2].len * 0.62, 5.5, 0.35, 'J.P.Morgan', '#dfe6f0', T.sign);
  wordmark(P, F[3], F[3].len * 0.5, 262.5, F[3].len * 0.8, 5.5, 0.35, 'J.P.Morgan', '#dfe6f0', T.sign);
}

// ---------------------------------------------------------------- Samsung Hub

function samsung(ctx: BuildCtx, base: () => void, T: Tune) {
  const pod = ctx.parts.find((q) => q.onGround);
  if (!pod) { base(); return; }
  const POD = 27;
  const low: Part = { ...pod, top: POD, y1: ctx.b.groundY + POD, p: { ...pod.p, floors: 6, floor: (POD - pod.p.gf) / 5, roofline: 'flat', roofH: 0, top: 'none' } };
  if (ctx.lod < 2) keep(ctx, base, [low]);
  const P = new Pen(ctx, pod, 0.15), g = P.g;
  if (P.far) { P.use(S('paint', '#b8bcc0', 'paint')); g.prism(pod.poly, P.y - 3, P.y + POD); }
  // frame on the south-west face: s runs south-east, the shaft extends to d = -D (north-east)
  const o = pod.obb, W = 40, D = 34, cu = 6, cv = -2;
  const pt = (u: number, v: number): Vec2 => [o.c[0] + o.u[0] * u + o.v[0] * v, o.c[1] + o.u[1] * u + o.v[1] * v];
  const f = frameBetween(pt(cu + W / 2, cv - D / 2), pt(cu - W / 2, cv - D / 2), P.y);
  const F = 4.2, B0 = POD - 1.8, TOP = B0 + 20 * F, CR = 130;
  const white = S('paint', T.sWhite, 'panel', { glow: T.sGlow });
  const spec: Partial<FacadeSpec> = { ...CURTAIN, ...glazing(T.sGlass, T.sF0, true), wall: '#2c3a4a', frame: '#8a96a4', frameW: 1, bay: 3, floor: F, win: [0.98, 0.8], split: [2, 1], lit: T.sLit, seed: 738, neighbours: 0.5, blinds: 0.1 };
  const glass = P.spec(spec);
  const farGrid = P.spec({ ...spec, pattern: 'grid', mat: 'paint', wall: T.sWhite, trim: T.sWhite, bay: 9.6, floor: F * 2, win: [0.84, 0.84], sill: 0.08, split: [3, 2], glassSpandrel: false, ...glazing(T.sGlass, T.sF0, false) });
  const farBand = P.spec({ ...spec, pattern: 'ribbon', mat: 'paint', wall: T.sWhite, trim: T.sWhite, bay: 6, win: [0.98, 0.7], sill: 0.15, glassSpandrel: false, ...glazing(T.sGlass, T.sF0, false) });
  const crown = P.spec({ ...spec, ...glazing(T.sCrown, T.sCrownF0, true), wall: '#26364a', frame: '#3a4a5e', frameW: 0.6, bay: 1.5, win: [0.98, 0.95], lit: 0.15, split: [1, 1] });

  const gridFace = (w: Frame, s0: number, s1: number, seed: number) => {
    if (P.far) { strip(P, w, farGrid, 9.6, s0, B0, s1, TOP, 0, B0, seed); return; }
    strip(P, w, glass, 3, s0, B0, s1, TOP, -0.8, B0, seed, 0.9);
    const n = Math.max(1, Math.round((s1 - s0) / 9.6)), u = (s1 - s0) / n;
    P.use(white);
    for (let i = 0; i <= n; i++) { const x = clamp(s0 + i * u, s0 + 0.7, s1 - 0.7); P.trim(w, x - 0.7, B0, -0.8, x + 0.7, TOP, 0, TV); }
    for (let j = 0; j <= 10; j++) { const y = Math.min(TOP - 0.6, B0 + j * 2 * F); P.trim(w, s0, y - 0.6, -0.8, s1, y + 0.6, -0.02, TH); }
  };
  const bandFace = (w: Frame, s0: number, s1: number, seed: number) => {
    if (P.far) { strip(P, w, farBand, 6, s0, B0, s1, TOP, 0, B0, seed); return; }
    strip(P, w, glass, 3, s0, B0, s1, TOP, -0.3, B0, seed);
    P.use(white);
    for (let j = 0; j < 20; j++) {
      const y = B0 + j * F;
      if (P.near) { P.trim(w, s0, y - 0.5, -0.3, s1, y - 0.1, 0, TH); P.trim(w, s0, y + 0.2, -0.3, s1, y + 0.6, 0, TH); }
      else P.trim(w, s0, y - 0.5, -0.3, s1, y + 0.5, 0, F_FRONT | F_BOTTOM);
    }
  };
  const nw = P.sub(f, [0, -D], [0, 0]), ne = P.sub(f, [W, -D], [0, -D]), se = P.sub(f, [W, 0], [W, -D]);
  gridFace(f, 3, W, 0); gridFace(se, 0, D, 10);
  bandFace(nw, 0, D, 20); bandFace(ne, 0, W, 30);
  P.use(roof); g.cap(ringIn(f, 0, -D, W, 0), P.y + TOP);
  // proud frame on the lower north-east face
  P.use(white);
  const fh = B0 + 12 * F;
  P.trim(ne, 6, fh - 2, -0.3, W - 8, fh, 1.2, BOX); P.trim(ne, 6, B0, -0.3, 8, fh, 1.2, TV); P.trim(ne, W - 10, B0, -0.3, W - 8, fh, 1.2, TV);
  // glass crown over the north-east half, falling toward the north-west
  const c0 = 2, c1 = W, cd = -D + 16, hiAt = (s: number) => lerp(CR - 5, CR, (s - c0) / (c1 - c0));
  const wall = (a: Vec2, b: Vec2, ha: number, hb: number) => {
    const w = P.sub(f, a, b); g.facade(crown);
    const A = at(w, 0, 0), B = at(w, w.len, 0);
    const i = g.vtx(A[0], P.y + TOP, A[2], w.nx, 0, w.nz, 0, 0); g.vtx(B[0], P.y + TOP, B[2], w.nx, 0, w.nz, w.len, 0);
    g.vtx(B[0], P.y + hb, B[2], w.nx, 0, w.nz, w.len, hb - TOP); g.vtx(A[0], P.y + ha, A[2], w.nx, 0, w.nz, 0, ha - TOP);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  };
  wall([c0, cd], [c1, cd], hiAt(c0), CR); wall([c1, cd], [c1, -D], CR, CR); wall([c1, -D], [c0, -D], CR, hiAt(c0)); wall([c0, -D], [c0, cd], hiAt(c0), hiAt(c0));
  P.use(roof); P.quad(f, [c0, hiAt(c0), cd], [c1, CR, cd], [c1, CR, -D], [c0, hiAt(c0), -D]);
  // louvred plant behind the grid
  P.use(S('louvre', '#a8acb0', 'louvre')); g.prism(ringIn(f, 6, cd, W - 3, -4), P.y + TOP, P.y + TOP + 6);
  // blade and mast at the west corner
  P.use(white);
  g.box(f, 0, B0, -5, 3, CR + 4, 0.6, TV | F_TOP | F_BACK);
  g.box(f, 0.4, CR + 4, -4, 2.6, CR + 16, -0.6, TV | F_TOP | F_BACK);
  const m = at(f, 1.5, 0, -2.3);
  g.cyl(m[0], P.y + CR + 16, m[2], 1.0, 172 - CR - 16, 6, 0.25);
  if (!P.far) { P.use(S('paint', '#3a4450', 'paint')); P.rect(f, 1.1, TOP, 1.9, CR + 2, 0.65); }
  g.light('#ff2a1a', 2.5); g.block(m[0], P.y + 171.5, m[2], 0.8, 0.8, 0.8);
}

export default tower({
  ids: [SPRING, SAMSUNG],
  build(ctx, base) {
    const [x, z] = ctx.b.src.c;
    // only the mapped buildings these models were fitted to
    if (Math.hypot(x + 330, z + 60) > 150) base();
    else if (ctx.b.id === SPRING) spring(ctx, base, TUNE);
    else samsung(ctx, base, TUNE);
  },
});
