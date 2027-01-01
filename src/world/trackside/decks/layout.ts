// Lays out bridges, flyovers and event circuits over the tarmac the rebuilt street leaves bare.
// Rows share the street layout's spacing and texture. Pure: no three.js.
import type { TrackSample } from '../contract';
import { Ctx, lateral, on, type PathInfo, type Style } from '../ctx';
import { E, P, clamp, lerp, smooth, type Geo } from '../geo';
import { ARROW, EDGE, STEP, TEXELS, type Layout, type Row, type Run } from '../street/layout';
import { D } from '../surface';
import { DEFAULTS, JOINT, KIND, LEGEND, knownStyle, owned, type DeckStyle } from './styles';

export interface Stretch { i0: number; i1: number; name: string; st: DeckStyle; lanes: number; laneW: number; joints: number[];
  /** Whether each end meets the rebuilt street. */
  meets: [boolean, boolean] }

export interface DeckRow {
  r: Stretch | null;
  w: number;
  hw: number;
  /** Distance from the corridor edge to the limit line, left and right. */
  inset: [number, number];
  /** Width of the flush kerb just outside the limit line. */
  kerb: [number, number];
  /** 0..1: how far the edge strip has opened into run-off. */
  runoff: [number, number];
  /** 0..1 presence of the edge treatment; 0 at a branch mouth. */
  side: [number, number];
  /** Sides where a dashed limit line carries across a branch mouth. */
  mouth: [boolean, boolean];
  /** Sides where the kerb is a raised chicane block. */
  block: [boolean, boolean];
  /** 0..1 presence of lane markings. */
  lanes: number;
  /** Sides where the kit or the track already paints or builds the edge. */
  taken: [boolean, boolean];
  /** Sides where a race feature leaves no room for the edge strip. */
  bare: [boolean, boolean];
  /** Sides with a raised kit kerb. */
  built: [boolean, boolean];
  joint: number;
  arrow: number;
  arrows: number;
  clear: [number, number][];
}

export interface Decks { rows: DeckRow[]; stretches: Stretch[]; zones: Zone[]; covered: number }

const NONE = -1e5, MIN = 24, KERB = 1.0;
/** Gap between the drain and the edge line. */
export const EDGE_GAP = 0.35;
/** How far lanes stretch where a deck widens. The shader repeats it. */
export const STRETCH = 1.3;
export const laneHalf = (r: Stretch, hw: number) => { const h = (r.lanes * r.laneW) / 2; return clamp(hw - r.st.margin - EDGE_GAP, h, h * STRETCH); };
const SIDES = [0, 1] as const;

export const eligible = (q: TrackSample, st: Style) =>
  q.solid && (on(st, 'barriers') || on(st, 'signs')) && (q.kind === 'road' || q.kind === 'deck' || q.kind === 'bridge')
  && (st.surface === 'asphalt' || st.surface === 'worn' || st.surface === 'deck') && on(st, 'surface') && on(st, 'markings')
  && st.theme.id !== 'garden' && st.theme.id !== 'heritage';

export interface Zone { s0: number; s1: number; d: number; hw: number; hard: boolean }

/** Race features that paint gives way to. `hard` ones also stop joints. */
function zones(ctx: Ctx): Zone[] {
  const t = ctx.track, out: Zone[] = [];
  const add = (s0: number, s1: number, d: number, hw: number, hard = true) => out.push({ s0: s0 - 2, s1: s1 + 2, d, hw: hw + 0.7, hard });
  for (const r of t.ramps ?? []) if (r.path === 0) add(r.s - r.length - 4, r.s + 2, r.offset, r.width / 2 + Math.max(r.bevelL ?? 0, r.bevelR ?? 0));
  for (const p of t.pads ?? []) if (p.path === 0) add(p.s - p.length / 2 - 1, p.s + p.length / 2 + 1, p.offset, p.width / 2);
  for (const b of t.boostStrips ?? []) if (b.path === 0) add(b.s0, b.s1, b.full ? 0 : b.offset, b.full ? 30 : b.width / 2);
  for (const r of t.rails ?? []) if (r.path === 0) add(r.s0, r.s1, r.offset, 0.6);
  for (const r of t.itemRows ?? []) if (r.path === 0 && r.boxes.length) {
    const o = r.boxes.map((b) => b.offset), lo = Math.min(...o), hi = Math.max(...o);
    add(r.s - 2, r.s + 1, (lo + hi) / 2, (hi - lo) / 2 + 0.8, false);
  }
  for (const h of t.hazards ?? []) if (h.path === 0) add(h.s - 43 - (h.motion?.travel ?? 0), h.s - 27, h.offset, Math.max(1.2, Math.min(3, h.radius)));
  // Arrows leading into boost cuts.
  for (const o of ctx.paths) {
    const b = o?.p.branch;
    if (b && b.parent === 0 && !b.hidden && !b.aiExclude && (b.kind === 'boost' || b.needsBoost > 0)) add(b.splitS - 28, b.splitS - 4, b.side * Math.max(0, ctx.sample(ctx.paths[0]!, b.splitS - 15).halfWidth - 3.2), 2);
  }
  for (const g of t.glides ?? []) if (g.path === 0) { const L = Math.min(80, g.landing1 - g.landing0); if (L > 20) add(g.landing0, g.landing0 + L, 0, 30); }
  return out;
}

/**
 * Depth of run-off the track itself painted along each side. Strips carry (d, s) in their uvs, either as
 * decals or as lit paint in the feature batch.
 */
function ownPaint(ctx: Ctx, pi: PathInfo, N: number): [Float32Array, Float32Array] {
  const out: [Float32Array, Float32Array] = [new Float32Array(N), new Float32Array(N)];
  const read = (g: Geo | undefined, mine: (v: number) => boolean) => {
    if (!g) return;
    for (let v = 0; v < g.count; v++) {
      if (!mine(v)) continue;
      const d = g.uv.a[v * 2]!, s = g.uv.a[v * 2 + 1]!, q = ctx.frameAt(pi, s);
      const p: [number, number, number] = [g.pos.a[v * 3]!, g.pos.a[v * 3 + 1]!, g.pos.a[v * 3 + 2]!];
      if (Math.hypot(p[0] - q.pos.x, p[2] - q.pos.z) > q.halfWidth + 4 || Math.abs(lateral(q, p) - d) > 0.5 || Math.abs(p[1] - Ctx.pt(q, d, ctx.lift)[1]) > 0.3) continue;
      const a = out[d > 0 ? 0 : 1], depth = q.halfWidth - Math.abs(d);
      for (let i = Math.max(0, Math.floor(s / STEP) - 2); i <= Math.min(N - 1, Math.ceil(s / STEP) + 2); i++) a[i] = Math.max(a[i]!, depth);
    }
  };
  for (const c of ctx.chunks.values()) {
    const dc = c.decal, f = c.feature;
    read(dc, (v) => dc!.m4.a[v * 4] === D.rect);
    read(f, (v) => f!.m4.a[v * 4 + 2] === P.rubber + 32 * E.always);
  }
  return out;
}

/** Spread peaks outward at `rate` per metre, then round them off. */
function ease(a: Float32Array, rate: number, blur = 4) {
  for (let i = 1; i < a.length; i++) a[i] = Math.max(a[i]!, a[i - 1]! - rate);
  for (let i = a.length - 2; i >= 0; i--) a[i] = Math.max(a[i]!, a[i + 1]! - rate);
  const o = a.slice();
  for (let i = 0; i < a.length; i++) {
    let sum = 0;
    for (let k = -blur; k <= blur; k++) sum += o[clamp(i + k, 0, a.length - 1)]!;
    a[i] = sum / (2 * blur + 1);
  }
  return a;
}

/** Ramp values up from zero inside each span. */
function taper(a: Float32Array, rate: number) {
  for (let i = 0; i < a.length; i++) a[i] = Math.min(a[i]!, (a[i - 1] ?? 0) + rate);
  for (let i = a.length - 1; i >= 0; i--) a[i] = Math.min(a[i]!, (a[i + 1] ?? 0) + rate);
}

function guess(pi: PathInfo, qs: TrackSample[]): DeckStyle {
  const q = qs[qs.length >> 1]!, st = pi.styles[q.index]!;
  const bent = qs.filter((x) => Math.abs(x.curvature) > 1 / 120).length / qs.length;
  const raised = q.kind !== 'road' && st.structure !== 'none' && st.structure !== 'embankment';
  if (raised && bent < 0.35) return DEFAULTS.bridge;
  if (st.theme.id === 'night-circuit' || (bent > 0.3 && st.theme.id !== 'river')) return raised ? DEFAULTS.circuit : { ...DEFAULTS.circuit, joint: JOINT.seam };
  return DEFAULTS.road;
}

/** Hide city paint under stretches that get their own. Runs before the kit builds its surface. */
export function coverCityPaint(ctx: Ctx, l: Layout) {
  const pi = ctx.paths[0]!, made = new Map<Style, Style>();
  pi.p.samples.forEach((q, i) => {
    const st = pi.styles[i]!;
    if (st.hidePaint !== undefined || l.rows[Math.round(q.s / STEP)]?.run || !eligible(q, st) || owned(ctx.track.id, q.s)) return;
    let n = made.get(st);
    if (!n) made.set(st, (n = { ...st, hidePaint: true }));
    pi.styles[i] = n;
  });
}

export function buildDecks(ctx: Ctx, l: Layout): Decks {
  const pi = ctx.paths[0]!, L = pi.p.length, N = l.rows.length;
  const Q = l.rows.map((_, i) => ctx.frameAt(pi, Math.min(L - 0.01, i * STEP)));
  const rows: DeckRow[] = Q.map((q) => ({ r: null, w: 0, hw: q.halfWidth, inset: [0, 0], kerb: [0, 0], runoff: [0, 0], side: [1, 1], mouth: [false, false], block: [false, false], lanes: 0, taken: [false, false], bare: [false, false], built: [false, false], joint: NONE, arrow: NONE, arrows: 0, clear: [] }));
  const key = Q.map((q, i) => (!l.rows[i]!.run && eligible(q, pi.styles[q.index]!) && !owned(ctx.track.id, q.s) ? `${q.style}|${q.kind}` : ''));
  // Absorb slivers into the stretch beside them.
  const spans: { k: string; a: number; b: number }[] = [];
  key.forEach((k, i) => { const p = spans[spans.length - 1]; if (p && p.k === k) p.b = i; else spans.push({ k, a: i, b: i }); });
  const merged: typeof spans = [];
  spans.forEach((sp, j) => {
    if (!sp.k) return;
    const p = merged[merged.length - 1], nx = spans[j + 1];
    const short = sp.b - sp.a < MIN;
    if (p && p.b === sp.a - 1 && (short || p.b - p.a < MIN)) { if (p.b - p.a < MIN) p.k = sp.k; p.b = sp.b; return; }
    if (!short || nx?.k) merged.push({ ...sp });
  });

  const zs = zones(ctx), paint = ownPaint(ctx, pi, N), stretches: Stretch[] = [], seen = new Map<string, number>();
  for (const sp of merged) {
    if (sp.b - sp.a < MIN) continue;
    const qs = Q.slice(sp.a, sp.b + 1), mid = qs[qs.length >> 1]!, name = sp.k.split('|')[0]!;
    const nth = seen.get(name) ?? 0, st = knownStyle(ctx.track.id, name, nth) ?? guess(pi, qs), prev = stretches[stretches.length - 1];
    // Neighbouring pieces of one circuit run on without a break.
    if (prev && prev.i1 === sp.a - 1 && prev.st.kind === KIND.circuit && st.kind === KIND.circuit) {
      if (sp.b - sp.a > prev.i1 - prev.i0) { prev.st = st; prev.name = name || mid.kind; }
      prev.i1 = sp.b; continue;
    }
    seen.set(name, nth + 1);
    stretches.push({ i0: sp.a, i1: sp.b, name: name || mid.kind, st, lanes: 0, laneW: 3.4, joints: [], meets: [false, false] });
  }
  for (const r of stretches) {
    for (let i = r.i0; i <= r.i1; i++) { rows[i]!.r = r; rows[i]!.w = 1; }
    r.meets = [!!l.rows[r.i0 - 1]?.run, !!l.rows[r.i1 + 1]?.run];
    fill(ctx, pi, r, rows, Q, zs, paint);
  }

  // Meet the rebuilt street at a joint; fade into anything else.
  const F = 10;
  for (const r of stretches) for (const dir of [-1, 1]) {
    const end = dir < 0 ? r.i0 : r.i1, nb = l.rows[end + dir];
    if (rows[end + dir]?.r) continue;
    if (nb?.run) {
      for (let k = 1; k <= 16; k++) { const o = l.rows[end + dir * k]; if (!o?.run) break; o.w = 1; }
      continue;
    }
    const q = Q[end + dir];
    // A deck that ends in the air or the water keeps its full finish.
    if (q && !q.solid) continue;
    for (let k = 0; k < F; k++) { const row = rows[end - dir * k]!; row.w = Math.min(row.w, smooth(0, F, k + 0.5)); }
  }
  return { rows, stretches, zones: zs, covered: rows.filter((r) => r.r).length * STEP };
}

function fill(ctx: Ctx, pi: PathInfo, r: Stretch, rows: DeckRow[], Q: TrackSample[], zs: Zone[], paint: [Float32Array, Float32Array]) {
  const { st } = r, n = r.i1 - r.i0 + 1, s0 = r.i0 * STEP, s1 = r.i1 * STEP;
  const q = (j: number) => Q[r.i0 + j]!, row = (j: number) => rows[r.i0 + j]!;
  const each = (a: number, b: number, f: (j: number, s: number) => void) => {
    for (let j = Math.max(0, Math.ceil((a - s0) / STEP)); j <= Math.min(n - 1, Math.floor((b - s0) / STEP)); j++) f(j, s0 + j * STEP);
  };
  const corners = pi.corners.filter((c) => c.s1 > s0 - 30 && c.s0 < s1 + 40 && c.turnDeg > 30 && c.radius < 120);
  const near = zs.filter((z) => z.s1 > s0 - 5 && z.s0 < s1 + 5);
  const laned = st.kind !== KIND.circuit;

  // Lane block sized to fill the narrowest part of the stretch, so the edge lines run beside the drain.
  const hws = Array.from({ length: n }, (_, j) => q(j).halfWidth).sort((a, b) => a - b);
  if (laned) {
    const avail = 2 * (hws[Math.floor(n * 0.1)]! - st.margin - EDGE_GAP);
    r.lanes = clamp(Math.ceil(avail / 4.0 - 0.05), 1, 6);
    r.laneW = Math.floor(clamp(avail / r.lanes, 3.0, 4.2) * 10 + 1e-6) / 10;
  }

  for (const k of SIDES) {
    const sg = k ? -1 : 1;
    const kit = new Float32Array(n), own = new Float32Array(n), run = new Float32Array(n), kerb = new Float32Array(n), shut = new Float32Array(n), hold = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const i = q(j).index, sty = pi.styles[i]!, sh = k ? q(j).shoulderR : q(j).shoulderL;
      const kw = sty.kerbs === 'city' ? 0.35 : 1.2;
      if ((k ? pi.kerbR[i] : pi.kerbL[i]) && sty.kerbs !== 'none' && on(sty, 'kerbs', sg) && sh < kw) kit[j] = kw + 0.15;
      own[j] = paint[k][r.i0 + j]!;
      const open = !!(k ? pi.openR[i] : pi.openL[i]);
      if (open || !on(sty, 'markings', sg)) shut[j] = 1;
      row(j).mouth[k] = open && !laned && on(sty, 'markings', sg);
      row(j).taken[k] = own[j]! > 0; row(j).built[k] = kit[j]! > 0;
    }
    for (const c of corners) {
      const len = c.s1 - c.s0;
      let painted = false;
      each(c.s0 - 10, c.s1 + 10, (j) => { if (own[j]! > 0) painted = true; });
      // A chicane: a short bend followed closely by one the other way.
      const chicane = len < 45 && corners.some((o) => o.dir !== c.dir && o.s1 - o.s0 < 45 && Math.min(Math.abs(o.s0 - c.s1), Math.abs(c.s0 - o.s1)) < 40);
      if (chicane) each(c.s0 - 5, c.s1 + 10, (j) => { row(j).block[k] = true; });
      if (c.dir === -sg && st.runoff > 0 && !painted && c.turnDeg > 40) {
        const deep = st.runoff * clamp(c.turnDeg / 90, 0.65, 1);
        each(c.s0 - 14, c.s1 + 16, (j) => { run[j] = Math.max(run[j]!, deep); });
        // A flush kerb divides the track from its run-off.
        each(c.s0 + len * 0.15, c.s1 + 4, (j) => { kerb[j] = KERB; });
      } else if (c.dir === sg && !laned) {
        // Apex kerb where the kit built none.
        each(c.s0 + len * 0.15, c.apex + len * 0.3, (j) => { kerb[j] = KERB; });
      }
    }
    // Keep run-off and flush kerbs off race features.
    const tight = new Float32Array(n);
    for (const z of near) each(z.s0 - 6, z.s1 + 6, (j) => {
      const gap = q(j).halfWidth - (sg * z.d + z.hw);
      if (gap < st.margin + st.runoff + KERB + 0.5) hold[j] = 1;
      if (gap < st.margin + st.strip + 0.3) tight[j] = 1;
    });
    for (let j = 0; j < n; j++) {
      if (hold[j] || shut[j] || own[j]! > 0 || j < 2 || j > n - 3) { run[j] = 0; kerb[j] = 0; }
      if (kit[j]! > 0) kerb[j] = 0;
    }
    // Drop stubs.
    for (const a of [run, kerb]) for (let j = 0; j < n; j++) {
      if (!a[j]) continue;
      let e = j; while (e + 1 < n && a[e + 1]) e++;
      if (e - j < (a === run ? 24 : 10)) a.fill(0, j, e + 1);
      j = e;
    }
    ease(shut, 0.15, 2);
    taper(run, 0.14);
    taper(kerb, 0.12);
    const need = ease(kit.slice(), 0.12, 3), follow = ease(own.slice(), 0.5, 1);
    for (let j = 0; j < n; j++) need[j] = Math.max(need[j]!, follow[j]!);
    const base = st.margin + st.strip;
    for (let j = 0; j < n; j++) {
      const w = row(j), side = 1 - shut[j]!;
      w.side[k] = side;
      w.bare[k] = tight[j]! > 0;
      w.kerb[k] = kerb[j]! * side;
      w.runoff[k] = st.runoff > 0 ? clamp(run[j]! / (st.runoff * 0.6), 0, 1) : 0;
      // The kerb takes its width out of the run-off behind it, so the limit line runs on smoothly.
      const mine = base + Math.max(run[j]!, kerb[j]! > 0 && run[j]! <= 0 ? kerb[j]! : 0);
      if (run[j]! > 0) w.kerb[k] = Math.min(w.kerb[k], Math.max(0, run[j]! + st.strip - 0.3));
      // Beside the track's own paint the limit line sits right on its edge.
      w.inset[k] = Math.min(q(j).halfWidth * 0.5, Math.max(mine, need[j]!));
    }
  }

  // Edge lines step in around kerbs; lanes give way where the track's own paint cuts into them.
  const off = new Float32Array(n), half = (r.lanes * r.laneW) / 2;
  for (let j = 0; j < n; j++) {
    const w = row(j), room = q(j).halfWidth - half;
    if (SIDES.some((k) => w.taken[k] && room - w.inset[k] < 0)) off[j] = 1;
  }
  ease(off, 0.2, 2);
  for (let j = 0; j < n; j++) row(j).lanes = laned ? 1 - off[j]! : 0;

  // Expansion joints at the abutments and evenly between, clear of race features.
  const free = (s: number, m: number) => !near.some((z) => z.hard && s > z.s0 - m && s < z.s1 + m);
  const count = Math.max(1, Math.round((s1 - s0) / st.span));
  for (let m = 0; m <= count; m++) {
    if (st.joint === JOINT.seam && (m === 0 || m === count)) continue;
    // Beside a rebuilt street the joint sits on the boundary, so the street's paint ends at it.
    const meets = (m === 0 && r.meets[0]) || (m === count && r.meets[1]);
    let s = meets ? (m === 0 ? s0 + 0.5 : s1 - 0.5) : clamp(lerp(s0, s1, m / count), s0 + 3, s1 - 3);
    if (meets && !free(s, 1)) continue;
    if (meets) { r.joints.push(s); continue; }
    if (!free(s, 3)) { const alt = [3, -3, 6, -6, 9, -9].map((o) => s + o).find((x) => x > s0 + 3 && x < s1 - 3 && free(x, 3)); if (alt === undefined) continue; s = alt; }
    if (r.joints.some((o) => Math.abs(o - s) < 12)) continue;
    r.joints.push(s);
  }
  r.joints.sort((a, b) => a - b);
  for (let j = 0; j < n; j++) {
    const s = s0 + j * STEP;
    for (const x of r.joints) if (Math.abs(x - s) < Math.abs(row(j).joint - s)) row(j).joint = x;
  }

  if (laned && r.lanes >= 2 && st.legend !== LEGEND.none) {
    let last = s0 - 60;
    for (let s = s0 + 16; s < s1 - 20; s += 2) {
      if (s - last < (st.legend === LEGEND.slow ? 160 : 110)) continue;
      let ok = !near.some((z) => s > z.s0 - 8 && s < z.s1 + 8) && r.joints.every((x) => Math.abs(x - s) > 7);
      each(s - 10, s + 10, (j) => { if (row(j).lanes < 1 || Math.abs(q(j).curvature) > 1 / 150) ok = false; });
      if (!ok) continue;
      last = s;
      let packed = 0; for (let m = 0; m < r.lanes; m++) packed += ARROW.through * 8 ** m;
      each(s - 6, s + 6, (j) => { row(j).arrow = s; row(j).arrows = packed; });
    }
  }

  for (const z of near) each(z.s0, z.s1, (j) => {
    const c = row(j).clear;
    if (c.length < 2) c.push([z.d, z.hw]);
    else { const o = c[1]!, lo = Math.min(o[0] - o[1], z.d - z.hw), hi = Math.max(o[0] + o[1], z.d + z.hw); c[1] = [(lo + hi) / 2, (hi - lo) / 2]; }
  });
}

/** Per-stretch constants, carried negated in texel 0.z. */
export function stretchCode(r: Stretch) {
  const { st } = r, white = (k: 0 | 1) => (st.edge[k] === EDGE.double ? 0 : 1);
  return st.kind + 4 * r.lanes + 32 * st.scheme + 128 * white(0) + 256 * white(1) + 512 * st.drain
    + 2048 * st.joint + 8192 * Math.round((r.laneW - 3) * 10) + 131072 * (st.legend === LEGEND.slow ? 1 : 0);
}

/**
 * Write deck rows into the free rows of the packed street layout. Texel 0 holds both insets, which the
 * street lookup already interpolates, and texel 4 holds what the lean shader needs. The full shader
 * also reads texels 3, 5 and 8.
 */
export function packDecks(d: Decks, out: Float32Array) {
  d.rows.forEach((w, i) => {
    const r = w.r; if (!r) return;
    const o = i * TEXELS * 4, s = i * STEP, half = laneHalf(r, w.hw), lw = (2 * half) / (r.lanes || 1), circuit = r.st.kind === KIND.circuit;
    const hit = (x: number) => w.clear.some(([c, hw]) => Math.abs(x - c) < hw);
    let fl = 0;
    for (const k of SIDES) {
      if (w.side[k] > 0.5) fl |= 1 << k;
      if (!w.taken[k] && !w.bare[k] && circuit) fl |= 4 << k;
      if (w.kerb[k] > 0.5) fl |= 16 << k;
      if (hit((k ? -1 : 1) * half)) fl |= 64 << k;
      if (w.mouth[k]) fl |= 8192 << k;
    }
    for (let m = 1; m < r.lanes; m++) if (hit(half - m * lw)) fl |= 128 << m;
    const a = d.rows[i - 1], b = d.rows[i + 1];
    const moves = (o: DeckRow) => o.lanes !== w.lanes || SIDES.some((k) => o.kerb[k] !== w.kerb[k] || o.side[k] !== w.side[k] || o.runoff[k] !== w.runoff[k]);
    if (a?.r === r && b?.r === r && (moves(a) || moves(b))) fl |= 32768;
    // One event per row: a joint, or a legend stored negated.
    const legend = w.arrows && Math.abs(w.arrow - s) < 4 && !w.clear.length;
    const ev = legend ? -w.arrow - 1 : w.joint > NONE && r.st.joint !== JOINT.none && Math.abs(w.joint - s) < 8 ? w.joint + 1 : 0;
    out.set([w.inset[0], w.inset[1], -stretchCode(r), w.w], o);
    // z is filled at runtime by followCuts().
    out.set([w.lanes > 0.5 ? 1 : 0, ev, 0, fl], o + 16);
    out.set([w.kerb[0], w.kerb[1], w.side[0], w.side[1]], o + 12);
    out.set([w.runoff[0], w.runoff[1], w.lanes, w.clear.length ? 1 : 0], o + 20);
    const c0 = w.clear[0] ?? [0, 0], c1 = w.clear[1] ?? [0, 0];
    out.set([c0[0], c0[1], c1[0], c1[1]], o + 32);
  });
}

/** Mirror centre cuts into texel 0, so the kit's own markings return without another fetch. */
export function syncCuts(d: Decks, out: Float32Array) {
  for (const r of d.stretches) for (let i = r.i0; i <= r.i1; i++) {
    const o = i * TEXELS * 4;
    out[o + 3] = out[o + 18]! & 1 ? 0 : d.rows[i]!.w;
  }
}

/** The street layout with stand-in rows for decks, so followCuts() reaches them too. */
export function cutView(l: Layout, d: Decks): Layout {
  const run = { groups: [{ n: 2, dir: 1, bus: 0, drop: 0 }], median: 0, laneW: 3 } as Run;
  return { ...l, rows: l.rows.map((r, i) => (d.rows[i]?.r ? ({ ...r, run, left: 3, laneW: 3 } as Row) : r)) };
}
