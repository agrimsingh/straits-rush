// Deck edges of the Esplanade and Bayfront bridges as seen from the carriageway: concrete barriers under
// twin tubular rails, planted beds, the outer railings and the paired Esplanade masts.
import { clamp, hash, lerp, segDist, smooth } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import { along as axisT, type Axis } from './axis';
import { along, runs, SG, thin, type Build } from './decks';
import { P, type Sta } from './model';
import { beam, block, mound, pipe, quad, ribbon, strut, type V3 } from './shape';
import { BARRIER, BOUG, COOL, LED, lit, PLAIN, SHRUB, WARM, WASH_CHANNEL } from './wash';

type Prof = [number, number, number][];
type Pool = (s: Sta) => number;

const wash = (b: Build) => b.ctx.mesh(WASH_CHANNEL);
export const upper = (b: Build) => b.ctx.quality === 'high' || b.ctx.quality === 'ultra';

/** The north end of Esplanade Bridge belongs to an integrator stretch and keeps its old edges. */
export const newEdges = (s: { x: number; z: number }) => segDist(s.x, s.z, 163, -786, 143, -648) > 64 && segDist(s.x, s.z, 274, -889, 163, -786) > 64;

/** Sweep a profile measured outward from the kerb and up from the carriageway. */
function sweep(m: MeshBuilder, r: Sta[], q: number, prof: Prof, pool: Pool, lift = 0) {
  const sg = SG[q], g = r.map(pool), at = (i: number, o: number, y: number) => P(r[i], sg * (r[i].side[q].k + o), y + lift * r[i].side[q].top);
  for (let k = 0; k + 1 < prof.length; k++) {
    const [a0, y0, o0] = prof[k], [a1, y1, o1] = prof[k + 1], f0 = 0.75 + 0.4 * clamp(y0, 0, 1), f1 = 0.75 + 0.4 * clamp(y1, 0, 1);
    ribbon(m, r, (i) => [at(i, a0, y0), at(i, a1, y1)], -sg * (y1 - y0), a1 - a0, o0, o1, k * 0.7, (i) => [g[i] * f0, g[i] * f1]);
  }
}
/** Flat-faced rail of width w and height h centred at (o, y). */
const flatRail = (m: MeshBuilder, r: Sta[], q: number, o: number, y: number, w: number, h: number, pool: Pool, full: boolean, lift = 0) =>
  sweep(m, r, q, full
    ? [[o + w / 2, y - h / 2, 0.6], [o - w / 2, y - h / 2, 0.6], [o - w / 2, y + h / 2, 1], [o + w / 2, y + h / 2, 1], [o + w / 2, y - h / 2, 0.8]]
    : [[o - w / 2, y - h / 2, 0.8], [o - w / 2, y + h / 2, 1], [o + w / 2, y + h / 2, 1], [o + w / 2, y - h / 2, 0.8]], pool, lift);

const each = (r: Sta[], q: number, step: number, fn: (s: Sta, k: number) => void) =>
  along(r, q, step, (s, _o, k, n) => { if (k < n) fn({ ...s, y: s.y - s.side[q].top }, k); });

const blocked = (b: Build, s: Sta, q: number, o: number) => {
  const c = b.ctx.clear, p = P(s, SG[q] * (s.side[q].k + o));
  return c.blocked('edges', p[0], p[2], 0.3, s.y, s.y + 1.2) || c.blocked('props', p[0], p[2], 0.3, s.y + 0.2, s.y + 1.2);
};

/** Move the kerb line outward past a race corridor. Null when too little room is left for `need` metres. */
function setBack(b: Build, s: Sta, q: number, need: number): Sta | null {
  if (b.ctx.clear.empty) return s;
  const sd = s.side[q], room = sd.o - sd.k;
  if (blocked(b, s, q, room)) return null;
  let o = 0.2;
  while (o < room && blocked(b, s, q, o)) o += 0.25;
  if (o === 0.2) return s;
  if (room - o < need) return null;
  const side = [...s.side] as Sta['side'];
  side[q] = { ...sd, k: sd.k + o };
  return { ...s, side };
}

/** Runs of the kerb strip that stay clear of the race, eased so the line does not kink. */
function kerbRuns(b: Build, r0: Sta[], q: number, need: number, fn: (r: Sta[]) => void) {
  const moved = r0.map((s) => setBack(b, s, q, need));
  const shift = moved.map((s, i) => (s ? s.side[q].k - r0[i].side[q].k : 0));
  const eased = moved.map((s, i) => {
    if (!s || b.ctx.clear.empty) return s ?? r0[i];
    let o = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(r0.length - 1, i + 3); j++) o = Math.max(o, shift[j] - 0.3 * Math.abs(i - j));
    o = Math.min(o, Math.max(shift[i], r0[i].side[q].o - r0[i].side[q].k - need));
    const side = [...s.side] as Sta['side'];
    side[q] = { ...s.side[q], k: r0[i].side[q].k + o };
    return { ...s, side };
  });
  runs(b.ctx, eased, (_s, _t, i) => !!moved[i] && !!moved[i + 1], (r) => { if (r[r.length - 1].s - r[0].s > 6) fn(r); });
}

/** Round rail of radius `rad` centred at (o, y). */
function tube(m: MeshBuilder, r: Sta[], q: number, o: number, y: number, rad: number, pool: Pool, n: number) {
  const prof: Prof = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2 - Math.PI / 2; prof.push([o - Math.cos(t) * rad, y + Math.sin(t) * rad, 0.8 + 0.2 * Math.sin(t)]); }
  sweep(m, r, q, prof, pool);
}

/** Solid pale concrete vehicle barrier carrying two tubular rails on short posts. */
function barrier(b: Build, r: Sta[], q: number, o: number, H: number, pool: Pool, tint: number, gain: number) {
  const w = wash(b), lod = b.lod, hi = upper(b), W = 0.45, sg = SG[q];
  lit(w, 'concrete', LED, BARRIER, tint, 0, gain);
  if (lod === 2) { sweep(w, r, q, [[o + 0.1, 0, 0.9], [o + 0.15, H + 0.2, 1], [o + W, 0, 0.9]], pool); return; }
  sweep(w, r, q, lod ? [[o + 0.04, -0.1, 0.85], [o + 0.14, H, 1], [o + W, H, 1], [o + W, -0.1, 0.85]]
    : [[o, -0.1, 0.78], [o + 0.02, 0.1, 0.85], [o + 0.1, 0.26, 0.98], [o + 0.15, H, 1], [o + W, H, 1], [o + W, -0.1, 0.85]], pool);
  for (const [s, f] of [[r[0], -1], [r[r.length - 1], 1]] as [Sta, number][]) {
    const k = s.side[q].k;
    w.glow = pool(s);
    quad(w, P(s, sg * (k + o), -0.1), P(s, sg * (k + o + W), -0.1), P(s, sg * (k + o + W), H), P(s, sg * (k + o + 0.15), H), s.dx * f, 0, s.dz * f);
  }
  w.glow = 0;
  const c = o + 0.27, rail: Pool = (s) => pool(s) * 0.8;
  lit(w, 'paintedMetal', LED, PLAIN, 0xdfe2e2);
  if (lod) { flatRail(w, r, q, c, H + 0.36, 0.14, 0.14, rail, false); return; }
  tube(w, r, q, c, H + 0.46, 0.065, rail, hi ? 8 : 5);
  tube(w, r, q, c, H + 0.22, 0.05, rail, hi ? 6 : 4);
  each(r, q, hi ? 2.4 : 3.2, (s) => {
    const p = P(s, sg * (s.side[q].k + c + 0.1));
    w.glow = rail(s);
    block(w, p[0], p[2], s.dx, s.dz, 0.06, 0.06, p[1] + H, p[1] + H + 0.48, 0);
    if (hi) block(w, p[0], p[2], s.dx, s.dz, 0.12, 0.11, p[1] + H, p[1] + H + 0.03, 1);
  });
}

/** Carry the barrier alone along stretches too narrow for the full edge. */
function fillGaps(b: Build, r0: Sta[], q: number, need: number, fn: (r: Sta[]) => void) {
  if (b.ctx.clear.empty) return;
  const gap = r0.map((s) => !setBack(b, s, q, need));
  if (!gap.some(Boolean)) return;
  runs(b.ctx, r0, (_s, _t, i) => gap[i] || gap[i + 1], (r) => kerbRuns(b, r, q, 0.55, fn));
}

/** A bed of flowering shrubs: a rounded mass with clumps breaking its outline. */
function bed(b: Build, r: Sta[], q: number, o0: number, o1: number, y: number, h: number, pool: Pool, finish: number) {
  const w = lit(wash(b), 'hedge', WARM, finish), mid = (o0 + o1) / 2, hw = (o1 - o0) / 2, hi = upper(b);
  sweep(w, r, q, [[o0, y, 0.55], [o0 + hw * 0.35, y + h * 0.6, 0.85], [mid, y + h * 0.8, 1], [o1 - hw * 0.35, y + h * 0.6, 0.85], [o1, y, 0.55]], pool);
  if (b.lod) return;
  const step = hi ? 1.3 : 1.8;
  each(r, q, step, (s) => {
    const id = Math.round(s.s * 3), j = hash(id, q), j2 = hash(id, q + 7), g = pool(s);
    const p = P(s, SG[q] * (s.side[q].k + mid + (j2 - 0.5) * hw * 0.4), y + h * 0.15);
    mound(w, p[0] + s.dx * step * 0.5, p[1], p[2] + s.dz * step * 0.5, s.dx, s.dz, step * 0.7, hw * (1 + 0.2 * j2), h * (0.75 + 0.5 * j), hi ? 6 : 5, j * 6, g, g * 1.25);
  });
}

/** Light from the masts over each pier. */
function mastPool(ax: Axis, k: number): Pool {
  return (s) => {
    const t = axisT(ax, s.x, s.z);
    let d = 99;
    for (const p of ax.piers) d = Math.min(d, Math.abs(t - p));
    return k * (0.3 + 0.7 * (1 - smooth(3, 16, d)));
  };
}

export function esplanadeEdge(b: Build, ax: Axis, r0: Sta[], q: number) {
  const w = wash(b), { lod } = b, hi = upper(b), sg = SG[q];
  const len = [hi ? 5 : 8, 25, 60][lod], tol = [0.05, 0.2, 0.6][lod];
  kerbRuns(b, r0, q, 2.2, (run) => {
    const r = thin(run, len, tol), top = r[0].side[q].top;
    barrier(b, r, q, 0.05, 0.55, mastPool(ax, 0.6), 0xffffff, 1.8);
    bed(b, r, q, 0.5, 1.75, top + 0.3, 0.65, mastPool(ax, 0.4), BOUG);
    if (lod === 2) return;
    // stone planter wall with a bench ledge facing the footway
    lit(w, 'graniteBuff', WARM, BARRIER, 0xfff0e6, 0, 1.35);
    sweep(w, r, q, lod || !hi
      ? [[1.7, top + 0.42, 1], [1.85, top + 0.42, 1], [1.85, top + 0.25, 0.9], [2.2, top + 0.25, 1], [2.2, top - 0.05, 0.6]]
      : [[1.7, top + 0.3, 0.8], [1.7, top + 0.42, 1], [1.85, top + 0.42, 1], [1.85, top + 0.26, 0.85], [2.2, top + 0.26, 1], [2.2, top + 0.18, 0.9], [2.05, top + 0.18, 0.5], [2.05, top - 0.05, 0.5]], mastPool(ax, 0.6));
  });
  fillGaps(b, r0, q, 2.2, (run) => barrier(b, thin(run, len, tol), q, 0.05, 0.55, mastPool(ax, 0.6), 0xffffff, 1.8));
  if (lod === 2) return;

  // outer railing: curved ribs carrying a round handrail and five thin bars
  const r = thin(r0, [10, 25][lod], [0.05, 0.2][lod]), H = 1.15, pool = mastPool(ax, 0.55);
  const x = (y: number) => 0.12 + 0.28 * (y / H) ** 2;
  const line = (y: number) => r.map((s) => P(s, sg * (s.side[q].o + x(y)), s.side[q].top + y));
  const outerSweep = (prof: Prof, pl: Pool) => sweep(w, r.map((s) => { const side = [...s.side] as Sta['side']; side[q] = { ...s.side[q], k: s.side[q].o }; return { ...s, side }; }), q, prof, pl, 1);
  lit(w, 'concrete', COOL, BARRIER, 0xffffff, 0, 1.4);
  outerSweep([[0, -0.1, 0.8], [0, 0.12, 1], [0.45, 0.12, 1], [0.45, -0.05, 0.9]], pool);
  lit(w, 'paintedMetal', WARM, PLAIN, 0xc8ccce, 0.4);
  pipe(w, line(H), () => (lod ? 0.08 : 0.055), lod ? 3 : hi ? 6 : 4);
  if (lod) return;
  for (const y of hi ? [0.3, 0.46, 0.62, 0.78, 0.94] : [0.32, 0.52, 0.72, 0.92]) outerSweep([[x(y), y - 0.025, 0.8], [x(y), y + 0.025, 1], [x(y) + 0.04, y, 0.9]], pool);
  along(r, q, hi ? 1.8 : 2.4, (s, o, k, n) => {
    if (k === n) return;
    const A = (y: number) => P(s, sg * (o + x(y)), y);
    w.glow = pool(s);
    strut(w, A(0.1), A(0.65), s.dx, s.dz, 0.035, 0.1, 0.03, 0.07, w.glow, w.glow, 0.8, 1);
    strut(w, A(0.65), A(H), s.dx, s.dz, 0.03, 0.07, 0.03, 0.05, w.glow, w.glow, 1, 1);
  });
}

export function bayfrontEdge(b: Build, r0: Sta[], q: number) {
  const w = wash(b), { lod } = b, hi = upper(b), sg = SG[q];
  if (lod === 2) return;
  const len = [hi ? 10 : 16, 25][lod], tol = [0.05, 0.2][lod], even: Pool = () => 0.35;
  kerbRuns(b, r0, q, 0.55, (run) => {
    const r = thin(run, len, tol);
    barrier(b, r, q, 0.02, 0.7, even, 0xf4f8ff, 1.9);
  });

  // outer edge: low trough of red-green shrubs under a slim railing
  const r = thin(r0, len, tol), mid = r0[r0.length >> 1].side[q], top = mid.top, shift = mid.o - mid.k;
  lit(w, 'concrete', WARM, BARRIER, 0xffffff, 0, 1.5);
  const warm: Pool = () => 0.4;
  sweep(w, r, q, [[shift - 0.5, top - 0.05, 0.7], [shift - 0.5, top + 0.3, 1], [shift - 0.4, top + 0.3, 1]], warm);
  sweep(w, r, q, [[shift + 0.35, top + 0.3, 1], [shift + 0.48, top + 0.3, 1], [shift + 0.48, -0.1, 0.9]], warm);
  bed(b, r, q, shift - 0.42, shift + 0.45, top + 0.25, 0.35, warm, SHRUB);
  lit(w, 'paintedMetal', LED, PLAIN, 0xc4c8ca, 0.3);
  flatRail(w, r, q, shift + 0.1, top + 1.15, 0.08, 0.07, even, false);
  if (lod) return;
  flatRail(w, r, q, shift + 0.1, top + 0.85, 0.04, 0.04, even, false);
  each(r, q, hi ? 2.2 : 4, (s) => { const p = P(s, sg * (s.side[q].k + shift + 0.1)); block(w, p[0], p[2], s.dx, s.dz, 0.04, 0.04, p[1] + top + 0.3, p[1] + top + 1.15, 0); });
}

/** Pair of crossing bowed masts. The short one carries flat blade luminaires below its tip. */
export function esplanadeMasts(b: Build, p: V3, ix: number, iz: number, dx: number, dz: number, i: number, head: (c: V3, ix: number, iz: number, light: number) => void) {
  const { lod, ctx } = b, w = wash(b), hi = upper(b);
  ctx.note?.({ target: 'lamps', kind: 'bridgeMast', x: p[0], y: p[1], z: p[2], heading: Math.atan2(-ix, -iz), height: 11 });
  ctx.light({ x: p[0] + ix * 3.5, y: p[1] + 10.5, z: p[2] + iz * 3.5, color: 0xffe8d2, intensity: 2, radius: 26, kind: 'street' });
  if (lod < 2) ctx.light({ x: p[0] - ix * 1.8, y: p[1] + 6.5, z: p[2] - iz * 1.8, color: 0xffc48c, intensity: 1, radius: 13, kind: 'arcade' });
  if (lod === 2) return;
  const at = (o: number, h: number, a = 0): V3 => [p[0] + ix * o + dx * a, p[1] + h, p[2] + iz * o + dz * a];
  const seg = lod ? 4 : hi ? 12 : 8;
  // each mast starts on the far side so the pair crosses low down
  const curve = (H: number, reach: number, sgn: number, a: number, t: number) => {
    const ang = t * 1.4;
    return at(sgn * (reach * (1 - Math.cos(ang)) / (1 - Math.cos(1.4)) - 0.35), H * Math.sin(ang) / Math.sin(1.4), a);
  };
  const mast = (H: number, reach: number, sgn: number, a: number, r0: number) => {
    const pts = Array.from({ length: seg + 1 }, (_, k) => curve(H, reach, sgn, a, k / seg));
    lit(w, 'paintedMetal', LED, PLAIN, 0xc2c8cc, 0.12);
    pipe(w, pts, (k) => lerp(r0, 0.05, k / seg) * (lod ? 1.6 : 1), lod ? 3 : hi ? 8 : 6);
    return pts;
  };
  const tall = mast(11, 4.2, 1, 0.25, 0.17), e = tall[seg];
  head([e[0] + ix * 0.3, e[1] - 0.02, e[2] + iz * 0.3], ix, iz, LED);
  mast(8.4, 2.6, -1, -0.25, 0.14);
  for (const t of lod ? [0.8] : [0.86, 0.7]) {
    const c = curve(8.4, 2.6, -1, -0.25, t);
    if (!lod) { lit(w, 'paintedMetal', LED, PLAIN, 0xc2c8cc, 0.12); beam(w, c, [c[0] - ix * 0.5, c[1], c[2] - iz * 0.5], 0.06, 0.06, 3); }
    head([c[0] - ix * 0.85, c[1], c[2] - iz * 0.85], -ix, -iz, WARM);
  }
  if (lod) return;

  // banner with an invented abstract print, hung from two brackets
  const c = curve(11, 4.2, 1, 0.25, 0.4);
  const q = (o: number, y: number, f = 0) => [c[0] + ix * o + dx * f, c[1] + y, c[2] + iz * o + dz * f];
  const [main, accent] = [[0xa82830, 0xd8a040], [0x2c4c9a, 0xd8a040], [0x8a3a80, 0xd86a90], [0x1f7a80, 0xd86a90]][i % 4];
  const patch = (tint: number, x0: number, x1: number, y0: number, y1: number, lift: number, slant = 0) => {
    lit(w, 'paint', LED, PLAIN, tint, 0.3);
    for (const f of SG) quad(w, q(x0, y0, f * lift), q(x1, y0 + slant, f * lift), q(x1, y1 + slant, f * lift), q(x0, y1, f * lift), dx * f, 0, dz * f);
  };
  patch(main, 0.28, 0.98, -0.85, 0.2, 0.01);
  patch(accent, 0.28, 0.98, 0.2, 1.0, 0.01);
  patch(0xe4e2dc, 0.28, 0.98, -1.2, -0.85, 0.01);
  patch(0xe4e2dc, 0.28, 0.98, 1.0, 1.2, 0.01);
  patch(0xe4e2dc, 0.28, 0.98, 0.35, 0.5, 0.02, 0.3);
  for (const y of hi ? [-0.2, -0.4, -0.6] : [-0.3]) patch(0xe4e2dc, 0.4, 0.86, y, y + 0.1, 0.02);
  lit(w, 'paintedMetal', LED, PLAIN, 0x8a8e90, 0.1);
  for (const y of [-1.22, 1.22]) beam(w, q(0, y), q(1.0, y), 0.04, 0.04, 3);
}
