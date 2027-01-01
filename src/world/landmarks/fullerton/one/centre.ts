// The elliptical drum over the passage, its curved soffit and the open ring above.
import type { Surface, Vec2 } from '../../_kit/kit';
import { AMBER, downlight, glowAt, ledLine, letters, louvre, strip, uplight, type Ctx } from './facade';
import { DRUM, L, drumAt, drumO, lerp } from './layout';
import { DOWN, UP, face, norm, type Mesh, type P } from './mesh';
import { ceilAt } from './shells';

const TAU = Math.PI * 2;
/** Evenly spaced samples of the drum outline, travelling with the outside on the right. */
function loop(n: number, inset = 0): Vec2[] {
  const N = 720, pts: Vec2[] = [], acc = [0];
  for (let i = 0; i <= N; i++) pts.push(drumAt((-i / N) * TAU, inset));
  for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const out: Vec2[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * acc[N];
    while (acc[k + 1] < t) k++;
    const u = (t - acc[k]) / (acc[k + 1] - acc[k] || 1);
    out.push([lerp(pts[k][0], pts[k + 1][0], u), lerp(pts[k][1], pts[k + 1][1], u)]);
  }
  return out;
}
const outN = (p: Vec2): P => norm([(p[0] - DRUM.s) / (DRUM.rs * DRUM.rs), 0, (p[1] - DRUM.o) / (DRUM.ro * DRUM.ro)]);
const P3 = (p: Vec2, y: number): P => [p[0], y, p[1]];

/** Smooth vertical band around a closed loop. */
const ringLine = (c: Ctx, r: Vec2[], y: number) => ledLine(c, [...r, r[0]].map((p) => P3(p, y)), (p) => outN([p[0], p[2]]));
function band(m: Mesh, s: Surface, r: Vec2[], y0: number, y1: number, inward = false, v0?: number) {
  const n = r.length, run = [0];
  for (let i = 1; i <= n; i++) run.push(run[i - 1] + Math.hypot(r[i % n][0] - r[i - 1][0], r[i % n][1] - r[i - 1][1]));
  m.patch(s, n, 1, (u, v) => P3(r[Math.round(u * n) % n], v ? y1 : y0), (p) => { const d = outN([p[0], p[2]]); return inward ? [-d[0], 0, -d[2]] : d; }, (p, u) => [run[Math.round(u * n)], p[1] - (v0 ?? 0)]);
}
function annulus(m: Mesh, s: Surface, a: Vec2[], b: Vec2[], y: number, down = false) {
  const n = a.length;
  m.patch(s, n, 1, (u, v) => P3((v ? b : a)[Math.round(u * n) % n], y), down ? DOWN : UP, (p) => [p[0], p[2]]);
}

// ---------- passage soffit ----------
export const SOFFIT = { w: -10.4, e: 16.8, mid: 10.5 };
/** Underside of the passage: two curved canopies rising to their lips, and a raised vault between. */
export function soffitY(o: number): number {
  if (o < -3.5) { const t = (o - -3.5) / (SOFFIT.w + 3.5); return 7.0 + 1.2 * t ** 1.8; }
  if (o > 6.5) { const t = (o - 6.5) / (SOFFIT.e - 6.5); return 6.7 + 1.7 * t ** 1.7; }
  return SOFFIT.mid;
}

const lipO = (x: number, sg: number) => (sg > 0 ? SOFFIT.e : SOFFIT.w) - sg * 1.6 * (x / (L.pass + 0.3)) ** 2;

/** Underside height at any point of the passage. */
export function soffitAt(x: number, o: number): number {
  if (o >= -3.5 && o <= 6.5) return SOFFIT.mid;
  const sg = o > 0 ? 1 : -1, a = sg > 0 ? 6.5 : -3.5, b = sg > 0 ? SOFFIT.e : SOFFIT.w;
  return soffitY(lerp(a, b, Math.min(1, (o - a) / (lipO(x, sg) - a))));
}

function soffit(c: Ctx) {
  const { m, M } = c, X = L.pass, n = m.pick(10, 5, 2);
  const wing = (a: number, b: number, lip: number, sg: number) => {
    const nx = m.pick(12, 6, 2), W2 = X + 0.3;
    // The lip bows outward in plan.
    const g = (u: number, v: number, dy = 0): P => { const x = lerp(-W2, W2, u); return [x, soffitY(lerp(a, b, v)) + dy, lerp(a, lipO(x, sg), v)]; };
    m.patch(M.belly, nx, n, g, DOWN, (p) => [p[0], p[2]]);
    const y = soffitY(b), top = y + lip;
    const out = (): P => [0, 0, sg];
    m.patch(M.fasciaLit, nx, 1, (u, v) => g(u, 1, v * lip), out());
    m.patch(M.fascia, nx, 1, (u, v) => { const p = g(u, 1, v * lip); return [p[0], p[1], p[2] - sg * 0.6]; }, [0, 0, -sg]);
    m.patch(M.fascia, nx, 1, (u, v) => { const p = g(u, 1, lip); return [p[0], p[1], p[2] - sg * 0.6 * v]; }, UP);
    ledLine(c, Array.from({ length: nx + 1 }, (_, i): P => { const p = g(i / nx, 1, 0.12); return [p[0], p[1], p[2] + sg * 0.04]; }), out);
    m.patch(M.deckTop, nx, 1, (u, v) => { const p = g(u, v); return [p[0], top - 0.1, p[2]]; }, UP);
    // Cheeks.
    for (const k of [0, 1]) m.patch(M.fascia, n, 1, (u, v) => { const p = g(k, u); return [p[0], v ? top : p[1], p[2]]; }, [k ? 1 : -1, 0, 0]);
    // Riser up to the vault.
    m.quad(M.belly, [-X, soffitY(a), a], [X, soffitY(a), a], [X, SOFFIT.mid, a], [-X, SOFFIT.mid, a], [0, 0, -sg]);
    const rows = Math.round(Math.abs(b - a) / 2.6);
    for (let i = 0; i < rows; i++) for (let k = -2; k <= 2; k++) {
      const t = (i + 0.5) / rows, p: P = [k * 3.4, soffitY(lerp(a, b, t)), lerp(a, lipO(k * 3.4, sg), t)];
      if ((i + k) % 2 === 0 || !m.near) downlight(c, p, { i: 0.6, reach: 5, range: 13, cone: 26, halo: 0.8, share: k === 0 && i === rows - 1 });
      else { m.disc(M.dark, [p[0], p[1] - 0.06, p[2]], 0.15, 8); m.with({ glow: 0.5 }, () => m.disc(M.lamp, [p[0], p[1] - 0.09, p[2]], 0.1, 8)); }
    }
  };
  wing(-3.5, SOFFIT.w, 0.55, -1);
  wing(6.5, SOFFIT.e, 0.6, 1);
  m.floor(M.soffit, -X, X, -3.5, 6.5, SOFFIT.mid, true);
  m.floor(M.deckTop, -X, X, -3.5, 6.5, DRUM.deck - 0.05);
  if (m.near) for (let o = -3; o < 6.3; o += 0.6) m.box(M.frame, -X, X, SOFFIT.mid - 0.18, SOFFIT.mid, o, o + 0.08, 'tsn');
  for (const x of [-6, 0, 6]) for (const o of [-1.5, 4.5]) downlight(c, [x, SOFFIT.mid - 0.2, o], { i: 0.6, reach: 6, range: 15, cone: 30, halo: 0.8 });

  // Slim link bridge across the vault, kept above the clearance.
  const y0 = 6.35, y1 = 6.85, o0 = 0.2, o1 = 2.8;
  m.box(M.fascia, -X, X, y0, y1, o0, o1, 'sn');
  m.floor(M.soffit, -X, X, o0, o1, y0 - 0.01, true);
  if (m.lod < 2) for (const o of [o0 + 0.05, o1 - 0.05]) {
    if (m.near) m.quad(M.rail, [-X, y1, o], [X, y1, o], [X, y1 + 1.05, o], [-X, y1 + 1.05, o], [0, 0, 1]);
    m.box(M.steel, -X, X, y1 + 1.05, y1 + 1.11, o - 0.04, o + 0.04, 'sn');
    if (m.near) for (let x = -X + 1.5; x < X; x += 1.9) m.box(M.steel, x - 0.03, x + 0.03, y1, y1 + 1.05, o - 0.03, o + 0.03, 'td');
  }
  if (m.near) for (const x of [-4.5, 4.5]) for (const o of [o0 + 0.2, o1 - 0.2]) m.tube(M.steel, [[x, y1, o], [x + Math.sign(x) * 4.6, SOFFIT.mid - 0.4, o]], 0.03, 4);
  for (let x = -7.5; x <= 7.5; x += 3) downlight(c, [x, y0 - 0.01, 1.5], { i: 0.7, reach: 4.5, range: 12, cone: 32, halo: 0 });

  // Paving.
  m.floor(M.pave, -X, X, -12.7, 20.5, L.floor);
  if (m.near) {
    for (const x of [-7.9, 7.9]) m.floor(M.granite, x - 0.2, x + 0.2, -12.7, 20.5, L.floor + 0.006);
    for (const o of [-12.7, 20.5]) m.quad(M.stone, [-X, -0.5, o], [X, -0.5, o], [X, L.floor, o], [-X, L.floor, o], [0, 0, Math.sign(o)]);
  }
}

/** Name letters: on the bay canopy lip and in front of the road-side glazing. */
function names(c: Ctx) {
  for (const sg of [1, -1]) {
    const y0 = soffitY(sg > 0 ? SOFFIT.e : SOFFIT.w) + (sg > 0 ? 0.62 : 0.75);
    const o = (s: number) => (sg > 0 ? lipO(s, 1) - 0.5 : drumO(s, -1) - 0.55);
    if (c.m.lod === 2) {
      // A broken bright band stands in for the name.
      for (let i = 0; i < 6; i++) { const a = -7 + i * 2.4, b = a + 1.9; c.m.with({ glow: 0.5 }, () => c.m.quad(c.M.letter, [a, y0 + 0.2, o(a)], [b, y0 + 0.2, o(b)], [b, y0 + 1.1, o(b)], [a, y0 + 1.1, o(a)], [0, 0, sg])); }
      continue;
    }
    const w = letters(c, 'ONE FULLERTON', 1.3, (u, y, d) => [sg * u, y0 + y, o(sg * u) + sg * d], 0.25, 0.06, 1.15);
    const pts: P[] = Array.from({ length: 9 }, (_, i) => { const s = lerp(-w / 2, w / 2, i / 8); return [s, y0 + 0.1, o(s) + sg * 0.5]; });
    strip(c, pts, 0.8, 1.2, [0, 1, -sg * 0.5]);
  }
}

function drum(c: Ctx) {
  const { m, M } = c, n = m.pick(64, 32, 16), R = loop(n), top = DRUM.deck;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = R[i], b = R[(i + 1) % n], f = face(a, b, 0, 0, run);
    run += f.L;
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const over = Math.abs(mid[0]) < L.pass + 0.5 || Math.min(Math.abs(a[0]), Math.abs(b[0])) < L.pass - 0.5;
    let y0 = over ? soffitAt(mid[0], mid[1]) + 0.3 : L.slab;
    if (over && Math.abs(mid[1] - 1.5) < 5.2) y0 = SOFFIT.mid;
    const hidden = ceilAt(mid[0], mid[1]);
    if (hidden) y0 = Math.max(y0, Math.min(hidden - 0.3, top - 0.5));
    // Glazing rows.
    const rows = [4.2, 5.4, 6.6, 7.8, 8.9, 9.9, top - 0.3];
    if (m.near) {
      for (let j = 0; j + 1 < rows.length; j++) {
        const ya = Math.max(y0, j === 0 ? Math.min(y0, rows[0]) : rows[j]), yb = rows[j + 1];
        if (yb <= ya + 0.02) continue;
        const sp = j === 0 || j === 4 || (j === 2 && mid[1] > DRUM.o);
        m.with({ phase: 0.15 }, () => m.rect(sp ? M.spandrel : M.glassDrum, f, 0, f.L, ya, yb));
        m.fbox(M.frame, f, 0, f.L, yb - 0.05, yb + 0.05, 0, 0.14, 'blr');
      }
      if (y0 < top - 0.4) m.fbox(M.frame, f, -0.05, 0.05, y0, top - 0.3, 0, 0.2, 'btd');
      if (y0 < top - 0.4 && !over) m.fbox(M.frame, f, 0, f.L, y0 - 0.05, y0 + 0.06, 0, 0.14, 'blr');
    } else m.with({ phase: 0.15 }, () => m.rect(M.glassDrum, f, 0, f.L, y0, top - 0.3));
  }
  // Parapet.
  const O = loop(n, -0.3), I = loop(n, 0.3);
  band(m, M.fasciaLit, O, top - 0.35, top + 0.35, false, top - 0.35);
  ringLine(c, loop(n, -0.34), top - 0.25);
  annulus(m, M.fascia, O, I, top + 0.35);
  annulus(m, M.fascia, O, R, top - 0.35, true);
  band(m, M.fascia, I, top, top + 0.35, true);
  m.cap(M.deckTop, I, top);
  if (m.near) {
    const G = loop(n, 0.1);
    band(m, M.rail, G, top + 0.35, top + 1.1);
    m.tube(M.steel, [...G, G[0]].map((p) => P3(p, top + 1.12)), 0.035, 4);
  }
}

function ring(c: Ctx) {
  const { m, M } = c, n = m.pick(64, 32, 16), y = DRUM.ring;
  const O = loop(n, -1.0), I = loop(n, 3.6), O2 = loop(n, -0.2);
  band(m, M.fasciaLit, O, y, y + 0.5, false, y);
  band(m, M.fascia, I, y + 0.05, y + 0.4, true);
  ringLine(c, loop(n, -1.04), y + 0.1);
  if (m.near) {
    // Solid rim with an open louvred field inside it.
    annulus(m, M.roof, O, O2, y + 0.5); annulus(m, M.soffit, O, O2, y, true);
    const I2 = loop(n, 3.2);
    annulus(m, M.roof, I2, I, y + 0.4); annulus(m, M.soffit, I2, I, y + 0.05, true);
    for (let k = 0; k < 9; k++) {
      const a = loop(n, -0.1 + k * 0.37), b = loop(n, 0.12 + k * 0.37);
      const tilt = (r: Vec2[], yy: number) => r.map((p) => P3(p, yy));
      const A = tilt(a, y + 0.12), B = tilt(b, y + 0.32);
      for (const [h, dy] of [[UP, 0], [DOWN, -0.01]] as [P, number][]) m.patch(M.frame, n, 1, (u, v) => { const p = (v ? B : A)[Math.round(u * n) % n]; return [p[0], p[1] + dy, p[2]]; }, h);
    }
    for (let i = 0; i < n; i++) m.beam(M.steel, P3(O2[i], y + 0.05), P3(I2[i], y + 0.05), 0.1, 0.25);
  } else { annulus(m, M.roof, O, I, y + 0.45); annulus(m, M.soffit, O, I, y + 0.05, true); }
  // Posts.
  const np = m.pick(32, 16, 8), Pp = loop(np, 1.6);
  Pp.forEach((p, i) => {
    m.post(M.steel, p[0], p[1], DRUM.deck, y + 0.1, m.pick(0.14, 0.18, 0.3), m.pick(8, 4, 3));
    if (m.near && i % 2 === 0) uplight(c, [p[0] + 0.3, DRUM.deck + 0.2, p[1]], [p[0], y, p[1]], 1.0, 2.5, 35);
  });
  // Plant rooms and lift overruns on the deck.
  const boxes: [number, number, number, number, number][] = [[-22, 1.5, 4, 5, 3.0], [27, 1.5, 4, 5, 3.0], [-8, -1.2, 6, 2.6, 3.0], [13, -1.2, 6, 2.6, 3.0], [20, 4, 4, 3.4, 2.8], [-15, 4, 4, 3.4, 2.8]];
  boxes.forEach(([x, z, w, d, h], i) => {
    if (m.lod === 2 && i > 1) return;
    const y0 = DRUM.deck;
    m.box(M.render, x - w / 2, x + w / 2, y0, y0 + h, z - d / 2, z + d / 2);
    if (m.near) {
      m.box(M.fascia, x - w / 2 - 0.1, x + w / 2 + 0.1, y0 + h, y0 + h + 0.15, z - d / 2 - 0.1, z + d / 2 + 0.1, '');
      louvre(c, face([x + w / 2, z - d / 2], [x - w / 2, z - d / 2]), 0.4, w - 0.4, y0 + 1.2, y0 + h - 0.4, 0.01, 0.2);
      louvre(c, face([x - w / 2, z + d / 2], [x + w / 2, z + d / 2]), 0.4, w - 0.4, y0 + 1.2, y0 + h - 0.4, 0.01, 0.2);
    }
  });
  // Shade sails over the roof terrace.
  if (m.lod < 2) for (const [x, z] of [[-6, 4.6], [2, 4.2], [10, 4.6]]) {
    const yy = DRUM.deck + 2.4, cs: P[] = [[x - 3, yy, z - 2.2], [x + 3, yy + 0.6, z - 2.2], [x + 3, yy, z + 2.2], [x - 3, yy + 0.6, z + 2.2]];
    for (const h of [UP, DOWN]) { m.poly(M.canvas, [cs[0], cs[1], cs[2]], h); m.poly(M.canvas, [cs[0], cs[2], cs[3]], h); }
    if (m.near) {
      for (const p of cs) m.post(M.steel, p[0], p[2], DRUM.deck, p[1] + 0.1, 0.06, 5);
      for (const dx of [-1.4, 1.4]) m.seat(x + dx, DRUM.deck, z, 0, 2);
      glowAt(c, [x, yy - 0.6, z], 1.2, 2.5, AMBER);
    }
  }
}

export function centre(c: Ctx) { soffit(c); drum(c); ring(c); names(c); }
