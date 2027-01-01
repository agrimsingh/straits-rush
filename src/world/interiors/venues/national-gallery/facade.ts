import type { Batch, Surf, V3 } from '../../kit/batch';
import { type Ctx, L_, lit, M, text } from './ctx';
import { archHole, archivolt, archPts, face, fluted, grid, mould, P, pane, rbox, reveal, S, turn, wall } from './geo';
import * as L from './layout';
import type { P2 } from './layout';

interface Gap { x: number; y: number; half: number; h: number; d: number; label: string }
const WINF = S(0xcfcac0, 0.5, P.plain), RECESS = S(0x8a857c, 0.8, P.plaster);

/** Glazed sash with glazing bars in a recess. */
function sash(c: Ctx, b: Batch, x: number, y: number, w: number, h: number, d: number, nx = 2, ny = 3, fr: Surf = WINF) {
  b.use(M.win); pane(b, x - w / 2, y, x + w / 2, y + h, -d, [0, 0, w, h]);
  b.use(fr); const t = 0.06, z0 = -d, z1 = -d + 0.07;
  b.box(x - w / 2, y, z0, x - w / 2 + t, y + h, z1, 'zx'); b.box(x + w / 2 - t, y, z0, x + w / 2, y + h, z1, 'zX');
  b.box(x - w / 2, y, z0, x + w / 2, y + t, z1, 'zy'); b.box(x - w / 2, y + h - t, z0, x + w / 2, y + h, z1, 'zY');
  if (!c.hi) return;
  for (let i = 1; i < nx; i++) { const u = x - w / 2 + (w * i) / nx; b.box(u - 0.025, y, z0, u + 0.025, y + h, z1 - 0.02, 'zyY'); }
  for (let i = 1; i < ny; i++) { const v = y + (h * i) / ny; b.box(x - w / 2, v - 0.02, z0, x + w / 2, v + 0.02, z1 - 0.02, 'zxX'); }
}

function window_(c: Ctx, b: Batch, x: number, y: number, w: number, h: number, o: { hood?: number; ny?: number; d?: number } = {}) {
  const d = o.d ?? 0.35, a = x - w / 2, e = x + w / 2;
  L_(b, lit(0.7), () => { b.use(RECESS); reveal(b, a, y, e, y + h, d); });
  sash(c, b, x, y, w, h, d, 2, o.ny ?? Math.max(1, Math.round(h / 0.8)));
  b.use(M.trim);
  const t = 0.16;
  b.box(a - t, y, 0, a, y + h, 0.06, 'zy'); b.box(e, y, 0, e + t, y + h, 0.06, 'zy'); b.box(a - t, y + h, 0, e + t, y + h + t, 0.06, 'z');
  rbox(b, a - t - 0.1, y - 0.14, 0, e + t + 0.1, y, 0.18, 0.02, true);
  if (o.hood === 1) {
    mould(b, a - 0.35, e + 0.35, [[0.1, y + h + 0.16], [0.1, y + h + 0.3], [0.3, y + h + 0.4], [0.3, y + h + 0.52], [0, y + h + 0.56]]);
    for (const s of [a - 0.28, e + 0.16]) b.box(s, y + h - 0.2, 0, s + 0.12, y + h + 0.16, 0.14, 'zY');
  } else if (o.hood === 2) {
    const yy = y + h + 0.3, hw = w / 2 + 0.4;
    b.box(a - 0.3, y + h + 0.16, 0, e + 0.3, yy, 0.22, 'z');
    b.extrude([[x - hw, yy], [x + hw, yy], [x, yy + 0.6]], 0, 0.26);
  }
}

function archWindow(c: Ctx, b: Batch, x: number, y: number, w: number, h: number) {
  const d = 0.4, r = w / 2, s = y + h - r;
  L_(b, lit(0.7), () => { b.use(M.rust); archHole(b, x, y, w, h, d); });
  b.use(M.win); b.poly(archPts(x, y, w, h), -d, (u, v) => [u - x + r, v - y]);
  b.use(WINF);
  b.box(x - r, s - 0.04, -d, x + r, s + 0.04, -d + 0.06, 'z');
  b.box(x - 0.03, y, -d, x + 0.03, y + h, -d + 0.06, 'z');
  if (c.hi) {
    for (let v = y + 0.7; v < s - 0.2; v += 0.7) b.box(x - r, v, -d, x + r, v + 0.04, -d + 0.05, 'z');
    for (const a of [0.8, 2.34]) b.beam([x, s, -d + 0.03], [x + Math.cos(a) * r, s + Math.sin(a) * r, -d + 0.03], 0.04);
  }
  b.use(M.trim); archivolt(b, x, s, r, 0.28, 0.08);
  b.extrude([[x - 0.14, y + h - 0.05], [x + 0.14, y + h - 0.05], [x + 0.2, y + h + 0.45], [x - 0.2, y + h + 0.45]], 0, 0.16);
  for (const q of [-1, 1]) b.box(x + q * (r + 0.14) - 0.18, s - 0.15, 0, x + q * (r + 0.14) + 0.18, s, 0.12, 'z');
  rbox(b, x - r - 0.25, y - 0.16, 0, x + r + 0.25, y, 0.2, 0.02, true);
}

/** Engaged Corinthian column. */
export function column(c: Ctx, b: Batch, x: number, y: number, z: number, r: number, h: number, half = true, shaft: Surf = M.trim, capital: Surf = M.trim) {
  const a0 = 0, a1 = half ? Math.PI : Math.PI * 2, seg = (half ? 10 : 18) / (c.hi ? 1 : 2) | 0;
  const bh = r * 0.8, ch = r * 2.3, sh = h - bh - ch;
  b.use(shaft);
  b.box(x - r * 1.35, y, half ? z : z - r * 1.35, x + r * 1.35, y + bh * 0.4, z + r * 1.35, half ? 'zy' : 'y');
  turn(b, x, z, [[r * 1.3, y + bh * 0.4], [r * 1.32, y + bh * 0.6], [r * 1.15, y + bh * 0.75], [r * 1.15, y + bh * 0.9], [r, y + bh]], a0, a1, seg);
  if (c.hi) fluted(b, x, y + bh, z, r, r * 0.86, sh, half ? 8 : 16, 3, a0, a1);
  else turn(b, x, z, [[r, y + bh], [r * 0.86, y + bh + sh]], a0, a1, seg);
  const cy = y + bh + sh, rc = r * 0.86;
  b.use(capital);
  turn(b, x, z, [[rc, cy], [rc * 1.1, cy + 0.05 * ch], [rc, cy + 0.1 * ch], [rc * 1.05, cy + 0.5 * ch], [rc * 1.4, cy + 0.85 * ch]], a0, a1, seg);
  b.box(x - r * 1.3, cy + ch * 0.85, half ? z : z - r * 1.3, x + r * 1.3, y + h, z + r * 1.3, half ? 'zY' : 'Y');
  if (!c.hi) return;
  // two tiers of acanthus leaves and corner volutes
  const n = half ? 5 : 8;
  for (let tier = 0; tier < 2; tier++) for (let i = 0; i < n; i++) {
    const a = a0 + ((i + 0.5 + tier * 0.5 * (half ? 0 : 1)) / n) * (a1 - a0), ca = Math.cos(a), sa = Math.sin(a);
    const y0 = cy + ch * (0.08 + tier * 0.28), lh = ch * 0.42, wd = (rc * Math.PI) / 8;
    grid(b, 2, 3, (u, v): V3 => {
      const out = rc + 0.02 + rc * (0.12 + 0.3 * v * v * v) + (1 - Math.abs(u - 0.5) * 2) * 0.05 * r, s = (u - 0.5) * 2 * wd * (1 - v * 0.6);
      return [x + ca * out - sa * s, y0 + lh * v - (v > 0.9 ? 0.05 * ch : 0), z + sa * out + ca * s];
    }, [ca, 0.2, sa]);
  }
  for (const a of half ? [0.5, Math.PI - 0.5] : [0.785, 2.356, 3.927, 5.498]) b.ball(x + Math.cos(a) * rc * 1.35, cy + ch * 0.74, z + Math.sin(a) * rc * 1.35, rc * 0.2, 1, 6);
}

/** Classical entablature. */
export function entablature(c: Ctx, b: Batch, x0: number, x1: number, y0: number, h: number, p: number) {
  const Y = (t: number) => y0 + h * t;
  b.use(M.trim);
  mould(b, x0, x1, [[0.12, y0], [0.12, Y(0.14)], [0.18, Y(0.14)], [0.18, Y(0.26)], [0.28, Y(0.3)], [0.2, Y(0.34)], [0.2, Y(0.58)], [0.36, Y(0.64)], [p * 0.9, Y(0.76)], [p * 0.9, Y(0.88)], [p, Y(0.95)], [p, y0 + h], [0, y0 + h]]);
  b.box(x0, y0 - 0.001, 0, x1, y0, 0.12, 'xXzZY');
  if (c.hi) for (let x = x0 + 0.4; x < x1 - 0.2; x += 0.8) b.box(x - 0.12, Y(0.62), 0.25, x + 0.12, Y(0.77), p * 0.8, 'zY');
}
const course = (b: Batch, x0: number, x1: number, y: number, h: number, p: number) => { b.use(M.trim); mould(b, x0, x1, [[p * 0.4, y], [p * 0.5, y + h * 0.4], [p, y + h * 0.6], [p, y + h], [0, y + h]]); };

/** Opening through a facade with a lit passage. */
function portal(c: Ctx, b: Batch, g: Gap) {
  const a = g.x - g.half, e = g.x + g.half;
  b.use(M.limeM); reveal(b, a, g.y, e, g.y + g.h, g.d, false);
  b.use(M.lime); face(b, [a, g.y, 0.02], [e, g.y, 0.02], [e, g.y, -g.d], [a, g.y, -g.d], [0, 1, 0]);
  b.use(M.lampS); face(b, [a + 0.3, g.y + g.h - 0.01, -g.d / 2 - 0.05], [e - 0.3, g.y + g.h - 0.01, -g.d / 2 - 0.05], [e - 0.3, g.y + g.h - 0.01, -g.d / 2 + 0.05], [a + 0.3, g.y + g.h - 0.01, -g.d / 2 + 0.05], [0, -1, 0]);
  b.use(M.lime);
  rbox(b, a - 0.45, g.y, -0.02, a, g.y + g.h + 0.75, 0.3, 0.03); rbox(b, e, g.y, -0.02, e + 0.45, g.y + g.h + 0.75, 0.3, 0.03);
  rbox(b, a, g.y + g.h, -0.02, e, g.y + g.h + 0.75, 0.3, 0.03, true);
  text(c, c.sign, g.label, g.x, g.y + g.h + 0.22, 0.31, 0.3, 0x2c2a28, { max: g.half * 2 });
}

/** Recessed, warmly lit lobby that stays closed. */
function lobby(c: Ctx, b: Batch, x: number, w: number, h: number, label?: string) {
  const d = 0.45, a = x - w / 2, e = x + w / 2;
  L_(b, lit(0.9, 0.9), () => { b.use(M.limeM); reveal(b, a, L.F0, e, h, d); });
  L_(b, lit(1, 1.1), () => { b.use(S(0xc8a878, 0.6, P.panel)); pane(b, a, L.F0, e, h, -d); });
  b.use(M.brass); b.box(x - 0.03, L.F0, -d, x + 0.03, h, -d + 0.05, 'z'); b.box(a, 2.5, -d, e, 2.56, -d + 0.05, 'z');
  for (const s of [-0.15, 0.15]) b.box(x + s - 0.02, 0.9, -d + 0.05, x + s + 0.02, 1.9, -d + 0.09);
  if (label) text(c, c.sign, label, x, h + 0.25, 0.02, 0.28, 0x2c2a28, { max: w + 1 });
}

const clear = (gaps: Gap[], x: number, y0: number, y1: number, hw: number) => !gaps.some((g) => Math.abs(g.x - x) < g.half + hw + 0.5 && y1 > g.y - 0.8 && y0 < g.y + g.h + 0.9);
const hole = (x: number, y: number, w: number, h: number) => [x - w / 2, y, x + w / 2, y + h];
const ghole = (g: Gap) => [g.x - g.half, g.y, g.x + g.half, g.y + g.h];

/** Clerestory glazing between the old parapet and the canopy. */
function clerestory(b: Batch, len: number, y: number) {
  b.use(S(0x9aa4aa, 0.2, P.day)); pane(b, 0, y, len, L.ROOF, -0.3);
  b.use(M.alu);
  for (let x = 0; x <= len; x += 2.4) b.box(x - 0.05, y, -0.3, x + 0.05, L.ROOF, -0.15, 'zyY');
  b.box(0, (y + L.ROOF) / 2, -0.3, len, (y + L.ROOF) / 2 + 0.08, -0.18, 'z');
}

/** Former City Hall: rusticated base, giant Corinthian order. */
function* cityHall(c: Ctx, len: number, gaps: Gap[], lobbies: [number, string][]) {
  const b = c.k.a, n = 11, p = len / n, base = 4.6, top = 17.2;
  const xs = Array.from({ length: n }, (_, i) => (i + 0.5) * p);
  const low: number[][] = [], mid: number[][] = gaps.map(ghole), todo: (() => void)[] = [];
  xs.forEach((x) => {
    const lb = lobbies.find(([u]) => Math.abs(u - x) < p / 2);
    if (lb) { low.push(hole(x, 0, 2.6, 3.3)); todo.push(() => lobby(c, b, x, 2.6, 3.3, lb[1])); }
    else { low.push(hole(x, 1.2, 2.0, 2.2)); todo.push(() => window_(c, b, x, 1.2, 2.0, 2.2, { ny: 2 })); }
    for (const [y, h, hood] of [[5.6, 2.8, 1], [10.0, 3.0, 0], [14.6, 2.0, 0]]) if (clear(gaps, x, y, y + h, 1.1)) { mid.push(hole(x, y, 1.8, h)); todo.push(() => window_(c, b, x, y, 1.8, h, { hood })); }
  });
  b.use(M.rust); wall(b, 0, len, 0, base, low);
  b.use(M.stone); wall(b, 0, len, base, top, mid);
  for (let i = 0; i < todo.length; i++) { todo[i](); if (i % 4 === 3) yield; }
  for (const g of gaps) portal(c, b, g);
  course(b, 0, len, base - 0.5, 0.5, 0.45);
  b.use(M.trimD); mould(b, 0, len, [[0.12, 0], [0.12, 0.6], [0, 0.7]], 0, false);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(len - 0.7, Math.max(0.7, i * p));
    if (!clear(gaps, x, base, top, 0.3)) continue;
    b.use(M.trim); rbox(b, x - 0.75, base, 0, x + 0.75, base + 0.5, 0.75, 0.03);
    column(c, b, x, base + 0.5, 0.02, 0.55, top - base - 0.5);
    b.use(S(0xffd8a8, 0.5, P.glow)); b.box(x - 0.2, base + 0.5, 0.62, x + 0.2, base + 0.56, 0.72, 'y');
    yield;
  }
  b.use(M.trim); b.box(0, top - 0.3, 0, len, top, 0.6, 'zY');
  b.push(0, 0, 0.45); entablature(c, b, 0, len, top, 2.2, 0.9); b.pop();
  b.use(M.stone); b.box(0, top + 2.2, -0.3, len, top + 3.6, 0.5, 'zy');
  b.use(M.trim); mould(b, 0, len, [[0.6, top + 3.6], [0.6, top + 3.8], [-0.3, top + 3.8]]);
  clerestory(b, len, top + 3.8);
}

/** Former Supreme Court: arched ground storey over rustication, pilastered upper floors. */
function* court(c: Ctx, len: number, gaps: Gap[], lobbies: [number, string][] = []) {
  const b = c.k.a, n = Math.max(1, Math.round(len / 4.6)), p = len / n, base = 8.2, top = 19.4;
  const low: number[][] = [], mid: number[][] = gaps.map(ghole), todo: (() => void)[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * p, lb = lobbies.find(([u]) => Math.abs(u - x) < p / 2);
    if (lb) { low.push(hole(x, 0, 2.4, 3.6)); todo.push(() => lobby(c, b, x, 2.4, 3.6, lb[1])); }
    else { low.push(hole(x, 1.3, 1.8, 4.0)); todo.push(() => archWindow(c, b, x, 1.3, 1.8, 4.0)); }
    low.push(hole(x, 6.3, 1.8, 0.8)); todo.push(() => window_(c, b, x, 6.3, 1.8, 0.8, { ny: 1, d: 0.25 }));
    for (const [y, h, hood] of [[9.9, 3.4, 2], [15.2, 2.8, 0]]) if (clear(gaps, x, y, y + h, 1.1)) { mid.push(hole(x, y, 1.7, h)); todo.push(() => window_(c, b, x, y, 1.7, h, { hood })); }
  }
  b.use(M.rust); wall(b, 0, len, 0, base, low);
  b.use(M.stone); wall(b, 0, len, base, top, mid);
  for (let i = 0; i < todo.length; i++) { todo[i](); if (i % 3 === 2) yield; }
  for (const g of gaps) portal(c, b, g);
  course(b, 0, len, base - 0.6, 0.6, 0.4);
  b.use(M.trimD); mould(b, 0, len, [[0.12, 0], [0.12, 0.7], [0, 0.8]], 0, false);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(len - 0.45, Math.max(0.45, i * p));
    if (!clear(gaps, x, base, top, 0.2)) continue;
    b.use(M.trim);
    b.box(x - 0.4, base, 0, x + 0.4, top, 0.18, 'zyY');
    b.box(x - 0.48, base, 0, x + 0.48, base + 0.6, 0.26, 'zy');
    b.box(x - 0.5, top - 0.5, 0, x + 0.5, top, 0.3, 'zY');
    b.use(S(0xffd8a8, 0.5, P.glow)); b.box(x - 0.15, base, 0.27, x + 0.15, base + 0.06, 0.37, 'y'); b.use(M.trim);
    if (c.hi) for (const o of [-0.2, 0, 0.2]) b.box(x + o - 0.04, base + 1, 0.18, x + o + 0.04, top - 0.9, 0.22, 'z');
  }
  entablature(c, b, 0, len, top, 1.8, 0.9);
  b.use(M.stone); b.box(0, top + 1.8, -0.3, len, top + 2.8, 0.1, 'zy');
  clerestory(b, len, top + 2.8);
}

export function* facades(c: Ctx) {
  const { XR, XL, XI, ZI0, ZI1, ZF, ZB, F1, F2 } = L;
  const run = function* (a: P2, e: P2, f: (len: number, u: (x: number, z: number) => number) => Generator<void>) {
    const dx = e[0] - a[0], dz = e[1] - a[1], len = Math.hypot(dx, dz);
    yield* c.k.steps(a[0], 0, a[1], Math.atan2(-dz, dx), f(len, (x, z) => ((x - a[0]) * dx + (z - a[1]) * dz) / len));
    yield;
  };
  const gap = (u: number, y: number, d: { half: number; h: number }, depth: number, label: string): Gap => ({ x: u, y, half: d.half, h: d.h, d: depth, label });
  // Local +Z must face the atrium: for direction (dx,dz) the normal is (-dz, dx).
  yield* run([XR, ZB], [XR, ZF], (len, u) => cityHall(c, len, [gap(u(XR, L.D_U3.z), F1, L.D_U3, 0.8, 'CITY HALL WING'), gap(u(XR, L.D_U4.z), F2, L.D_U4, 0.8, 'CITY HALL WING')], []));
  yield* run([XL, ZF], [XL, ZI1], (len) => court(c, len, []));
  yield* run([XL, ZI1], [XI, ZI1], (len) => court(c, len, []));
  yield* run([XI, ZI1], [XI, ZI0], (len, u) => court(c, len, [gap(u(XI, L.D_CORR.z), F1, L.D_CORR, 0.3, 'SUPREME COURT WING')], [[u(XI, -9.5), 'SUPREME COURT WING'], [u(XI, 4), 'GALLERIES']]));
  yield* run([XI, ZI0], [XL, ZI0], (len) => court(c, len, []));
  yield* run([XL, ZI0], [XL, ZB], (len) => court(c, len, []));
}
