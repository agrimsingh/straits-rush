import { stuntLane, stuntRail, stuntRamp, stuntWall } from './it/stunts';
import { moduleRamp, moduleWall } from './it/stunts2';
import { rampHeight, rampProfile } from '../../sim/track';
import { wallStations } from './barriers';
import type { Hazard, Ramp } from './contract';
import { Ctx, on, type PathInfo } from './ctx';
import { E, Frame, Geo, P, UP, add, cross, extrude, len, lerp, lin, mat, norm, sub, v3, type Mat, type V3 } from './geo';
import { heroRailPost, heroPadFrame, heroRamp, heroRampPost } from './hero';
import { chaseOn, RAIL_MARK, railBeacon } from './chase';
import { mineRail, recordOf } from './it/circuit-b/record';
import { alu, buoy, seatedBuoy, dark, glow, hazardM, orange, pool, rubber, tyreStack, white } from './props';
import { boat } from './scenery';
import { normalOf, runs, strip } from './surface';
import { SIGNALS } from './themes';
import { builtPad, builtRail, builtRamp } from './it/stunts-d';
import { moreCut, morePad } from './it/stunts-d2';
import type { WaterMarkerStyle } from './types';
import { crossingBoat, isBoat, levelOf, lookOf, mooredHazard, rampFloats, waterLane, waterOn, type Crossing } from './water';

const boostGlow = mat(SIGNALS.boost, { glow: 1.2, mode: E.boostGlow });
const glideGlow = mat(SIGNALS.glide, { glow: 1.2, mode: E.boostGlow });
const travGlow = mat(SIGNALS.traverse, { glow: 1.2, mode: E.boostGlow });
const rideGlow = mat(SIGNALS.traverse, { glow: 0.8, mode: E.boostGlow });
const warnGlow = mat(SIGNALS.caution, { glow: 2, mode: E.blink });
const Z4 = [0, 0, 0, 0];
const laneM = mat(SIGNALS.boost, { glow: 0.7, mode: E.pulse, rough: 0.3 });
const heroLaneM = mat(0x5fb8aa, { pat: P.lanePaint, glow: 0.4, rough: 0.7 });
const calmLaneM = mat(0x5fb8aa, { glow: 0.4, mode: E.pulse, rough: 0.6 });

const allowed = (ctx: Ctx, pi: PathInfo, s: number, side = 0) => on(ctx.style(pi, s), 'features', side);

/** Whether any part of [a, b] is shown. */
function anyAllowed(ctx: Ctx, pi: PathInfo, a: number, b: number) {
  for (let s = a; s < b; s += pi.p.spacing) if (allowed(ctx, pi, s)) return true;
  return allowed(ctx, pi, b);
}

/** Parts of [a, b] outside suppressed stretches. */
function spans(ctx: Ctx, pi: PathInfo, a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  for (let s = a; s < b; s += pi.p.spacing) {
    const e = Math.min(b, s + pi.p.spacing), last = out[out.length - 1];
    if (!allowed(ctx, pi, (s + e) / 2)) continue;
    if (last && last[1] === s) last[1] = e; else out.push([s, e]);
  }
  return out;
}

/** Index ranges [first, last] of an evenly spaced polyline outside suppressed stretches. */
function pieces(ctx: Ctx, pi: PathInfo, s0: number, s1: number, n: number, side = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0, open = false; i < n; i++) {
    if (!allowed(ctx, pi, lerp(s0, s1, i / (n - 1)), side)) { open = false; continue; }
    if (open) out[out.length - 1]![1] = i; else { out.push([i, i]); open = true; }
  }
  return out.filter(([i, j]) => j > i);
}

/** Draped rectangle with u across (0 at centre) and v along. */
function drape(ctx: Ctx, g: Geo, pi: PathInfo, s0: number, s1: number, d: number, hw: number | ((s: number) => number), m: Mat, h: number | ((u: number) => number) = 0, v0 = 0) {
  const rows = Math.max(1, Math.ceil((s1 - s0) / 2)), base = g.count;
  for (let r = 0; r <= rows; r++) {
    const u = r / rows, s = lerp(s0, s1, u), q = ctx.frameAt(pi, s), n = normalOf(q);
    const w = typeof hw === 'number' ? hw : hw(s), y = ctx.lift + 0.025 + (typeof h === 'number' ? h : h(u));
    if (g.ext[0]) g.ext = [w, g.ext[1], g.ext[2], g.ext[3]];
    for (const x of [-w, w]) g.vert(Ctx.pt(q, d - x, y), n, x, v0 + s - s0, m);
  }
  g.ext = [0, 0, 0, 0];
  strip(g, base, rows + 1, 2);
}
function panel(ctx: Ctx, g: Geo, pi: PathInfo, s0: number, s1: number, d: number, hw: number | ((s: number) => number), pat: number, k = 1, h: number | ((u: number) => number) = 0) {
  g.ext = [1, k, 0, 0];
  drape(ctx, g, pi, s0, s1, d, hw, mat(0xffffff, { pat }), h);
}

/** Eased skirt down one open side of a ramp, following the simulated surface, with its share of the lip face. */
function rampSkirt(ctx: Ctx, g: Geo, pi: PathInfo, r: Ramp, s0: number, s1: number, sg: number, bevel: number, top: Mat, face: Mat) {
  const rows = Math.max(1, Math.ceil((s1 - s0) / 2)), cols = 4, base = g.count, hw = r.width / 2;
  const at = (u: number, c: number): V3 => {
    const x = sg * (hw + (bevel * c) / cols);
    // Tuck the outer edge into the road.
    return ctx.pt(pi, lerp(s0, s1, u), r.offset + x, ctx.lift + 0.025 * (1 - c / cols) + rampHeight(r, u, x));
  };
  const P3 = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, c) => at(i / rows, c)));
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
    const c = sg > 0 ? cols - k : k, row = P3[i]!;
    const along = sub(P3[Math.min(rows, i + 1)]![c]!, P3[Math.max(0, i - 1)]![c]!), across = sub(row[Math.min(cols, c + 1)]!, row[Math.max(0, c - 1)]!);
    const n = norm(cross(across, along));
    g.vert(row[c]!, n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, -sg * (hw + (bevel * c) / cols), ((s1 - s0) * i) / rows, top);
  }
  strip(g, base, rows + 1, cols + 1);
  const lip = P3[rows]!, foot = ctx.pt(pi, s1, r.offset, -0.3)[1];
  for (let c = 0; c < cols; c++) g.quad2([lip[c]![0], foot, lip[c]![2]], [lip[c + 1]![0], foot, lip[c + 1]![2]], lip[c + 1]!, lip[c]!, face);
}

function ramp(ctx: Ctx, pi: PathInfo, r: Ramp) { if (!builtRamp(ctx, pi, r, () => stockRamp(ctx, pi, r))) stockRamp(ctx, pi, r); }
function stockRamp(ctx: Ctx, pi: PathInfo, r: Ramp) {
  const ht = ctx.theme.id === 'night-circuit' && r.height > 0.05 && ctx.sample(pi, r.s - 0.5).kind !== 'water' ? ctx.heroOn(pi, r.s - 0.5) : -1;
  const g = ht >= 0 ? ctx.lod(ht).far : ctx.at(pi, r.s - 1, 'feature');
  const q = ctx.frameAt(pi, r.s - 0.5);
  const full = r.width >= q.halfWidth * 2 - 0.5;
  const hw = full ? q.halfWidth : r.width / 2, d = full ? 0 : r.offset;
  const s0 = r.s - r.length, s1 = r.s - 0.02;
  const water = q.kind === 'water';
  const edge = r.glide ? glideGlow : r.boost ? boostGlow : r.auto ? travGlow : warnGlow;
  const rise = (u: number) => (r.height > 0 ? rampProfile(r.height, u) : 0);
  if (ht >= 0) {
    const bars = r.glide || r.boost || r.auto ? mat(r.glide ? SIGNALS.glide : r.boost ? SIGNALS.boost : SIGNALS.traverse, { glow: 0.22, mode: E.boostGlow }) : mat(0xa88c4c, { pat: P.plate, rough: 0.85 });
    ctx.lod(ht).add((n) => heroRamp(n, (u, x, h) => ctx.pt(pi, lerp(s0, s1, u), d + x, ctx.lift + 0.025 + rise(u) + h), (u, x, h) => ctx.pt(pi, lerp(s0, s1, u), d + x, h), hw, r.length, r.height, full ? 0 : r.bevelL ?? 0, full ? 0 : r.bevelR ?? 0, (u, x) => rampHeight(r, u, x), bars));
    if (full) for (const sg of [-1, 1]) { const base = ctx.pt(pi, s1, sg * (Ctx.edge(q, sg) + 0.4)); const foot = ctx.onTrack(base[0], base[1], base[2], -1) ? base[1] : Math.min(base[1], ctx.base(base[0], base[2], base[1], q.kind)); ctx.lod(ht).add((n) => heroRampPost(n, base, foot, r.height + 2.6)); }
  }
  const y = r.height > 0.05;
  const deck = water ? mat(0x3b4650, { pat: P.foam, rough: 0.6 }) : mat(0x5d6168, { pat: P.grating, metal: 0.5, rough: 0.5 });
  if (y || !(r.glide || r.boost)) {
    drape(ctx, g, pi, s0, s1, d, hw, deck, rise);
    // Narrow inset strips and chevron bars; the deck panels stay visible.
    const bars = r.glide || r.boost || r.auto ? edge : mat(0xb89a50, { pat: P.paint });
    const cols = Math.max(1, Math.round(hw / 3)), cw = (hw * 2) / cols;
    for (let c = 0; c < cols; c++) for (let k = 1; k <= 3; k++) {
      const u = k * 0.24, s = lerp(s0, s1, u), wv = Math.min(cw * 0.36, 2.2), cx = d - hw + cw * (c + 0.5);
      const P3 = (x: number, ds: number): V3 => ctx.pt(pi, s + ds, cx - x, ctx.lift + 0.06 + rise(Math.min(1, (s + ds - s0) / r.length)));
      for (const sg of [-1, 1]) g.quad(sg > 0 ? P3(0, 0.6) : P3(-wv, -0.5), sg > 0 ? P3(wv, -0.5) : P3(0, 0.6), sg > 0 ? P3(wv, -0.2) : P3(0, 0.9), sg > 0 ? P3(0, 0.9) : P3(-wv, -0.2), bars);
    }
  } else panel(ctx, g, pi, s0, s1, d, hw, r.glide ? P.glide : P.boost, 1, rise);
  for (const sg of [-1, 1]) drape(ctx, g, pi, s0, s1, d + sg * (hw - 0.12), 0.07, r.glide || r.boost || r.auto ? edge : mat(0xb89a50, { pat: P.paint }), (u) => rise(u) + 0.01);
  const floats = y && water && waterOn();
  if (floats) {
    const bev = [-1, 1].map((sg): [number, number] => [sg, full ? 0 : (sg > 0 ? r.bevelL : r.bevelR) ?? 0]);
    rampFloats(g, ctx.at(pi, s0, 'decal'), (u, x, h) => ctx.pt(pi, lerp(s0, s1, u), d + x, h), (u) => rise(u) + ctx.lift, hw, s1 - s0, r.height + ctx.lift, bev.filter((b) => !b[1]).map((b) => b[0]), bev.filter((b) => b[1] > 0), levelOf(ctx));
  }
  if (y) {
    const N = Math.max(3, Math.min(6, Math.round(r.length / 1.8)));
    const frame = water ? mat(0x4a6274, { rough: 0.65 }) : alu;
    for (const sg of [-1, 1]) {
      const bevel = full ? 0 : (sg > 0 ? r.bevelL : r.bevelR) ?? 0;
      if (bevel > 0) { rampSkirt(ctx, g, pi, r, s0, s1, sg, bevel, deck, water ? frame : dark); continue; }
      const X = d + sg * hw, top: V3[] = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N, s = lerp(s0, s1, u), a = ctx.pt(pi, s, X, 0.04), b = ctx.pt(pi, s, X, rise(u) + ctx.lift);
        top.push(b);
        if (i === 0) continue;
        const u0 = (i - 1) / N, sP = lerp(s0, s1, u0), a0 = ctx.pt(pi, sP, X, 0.04), b0 = top[i - 1]!;
        if (floats) continue;
        if (water) g.quad2(add(a0, UP, -0.3), add(a, UP, -0.3), b, b0, frame);
        else {
          // Open truss side.
          g.tube(a0, a, 0.06, 0.06, frame, 4);
          g.tube(a, b, 0.05, 0.05, frame, 4);
          g.tube(i % 2 ? a0 : b0, i % 2 ? b : a, 0.04, 0.04, frame, 3);
          g.quad2(add(b0, UP, -0.1), add(b, UP, -0.1), add(b, UP, 0.03), add(b0, UP, 0.03), mat(0xb09048, { pat: P.hazard, c2: 0x151515 }), [u0 * r.length * 3, 0, u * r.length * 3, 0, u * r.length * 3, 0.4, u0 * r.length * 3, 0.4]);
        }
      }
      if (!water) { g.sweepTube(top, 0.06, frame, 4); g.quad2(ctx.pt(pi, s0, X - sg * 0.6, 0), ctx.pt(pi, s1, X - sg * 0.6, 0), ctx.pt(pi, s1, X - sg * 0.6, r.height), ctx.pt(pi, s0, X - sg * 0.6, 0.05), dark); }
    }
    const H = r.height + ctx.lift;
    if (!floats) g.quad2(ctx.pt(pi, s1, d + hw, -0.3), ctx.pt(pi, s1, d - hw, -0.3), ctx.pt(pi, s1, d - hw, H), ctx.pt(pi, s1, d + hw, H), water ? frame : dark);
    if (!water) for (let x = -hw; x < hw - 0.1; x += (2 * hw) / Math.ceil(hw / 1.5)) {
      const w = (2 * hw) / Math.ceil(hw / 1.5);
      g.tube(ctx.pt(pi, s1 + 0.05, d + x, 0.05), ctx.pt(pi, s1 + 0.05, d + x + w, H - 0.05), 0.05, 0.05, alu, 3);
      g.tube(ctx.pt(pi, s1 + 0.05, d + x, 0), ctx.pt(pi, s1 + 0.05, d + x, H), 0.06, 0.06, alu, 4);
    }
  }
  // Marker posts flanking the lip with a small lamp each.
  for (const sg of [-1, 1]) {
    if (!full || (water && ctx.theme.id === 'night-circuit')) break;
    const base = ctx.pt(pi, s1, sg * (Ctx.edge(q, sg) + 0.4));
    const foot = ctx.onTrack(base[0], base[1], base[2], -1) ? base : [base[0], Math.min(base[1], ctx.base(base[0], base[2], base[1], q.kind)), base[2]] as V3;
    g.tube(foot, add(base, UP, r.height + 2.6), 0.08, 0.08, alu, 6);
    g.tube(add(base, UP, r.height + 2.2), add(base, UP, r.height + 2.7), 0.13, 0.13, edge, 6, true);
  }
  ctx.count('ramps');
}

function ring(g: Geo, fx: Geo, c: V3, dir: V3, R: number, col: number, glowM: Mat, thick = 0.28, drones = true, shell: Mat = dark) {
  const f = Frame.along(c, dir);
  const at = (r: number, a: number, z = 0): V3 => f.p(Math.cos(a) * r, Math.sin(a) * r, z);
  const N = 24;
  const loop = (r: number, z = 0) => Array.from({ length: N + 1 }, (_, i) => at(r, (i / N) * Math.PI * 2, z));
  g.sweepTube(loop(R + thick * 1.2), thick, shell, 5);
  g.sweepTube(loop(R), thick * 0.45, glowM, 4);
  if (drones) for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, p = at(R + 0.9, a);
    g.tube(at(R + thick, a), p, 0.12, 0.12, alu, 4);
    const df = Frame.at(p, 0);
    g.box(df, 0, 0, 0, 0.6, 0.3, 0.6, white, true);
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      g.beam(df, [0, 0, 0], [x! * 0.6, 0.05, z! * 0.6], 0.05, dark, 3);
      g.tube(df.p(x! * 0.6, 0.1, z! * 0.6), df.p(x! * 0.6, 0.13, z! * 0.6), 0.35, 0.35, rubber, 5, true);
    }
    g.box(df, 0, -0.2, 0, 0.15, 0.1, 0.15, glowM, true);
  }
  // Halo.
  const cc = lin(col), m = [3, 0.5, R, 0];
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const k = fx.raw(at(R - 1.4, a0), dir, -1, 1, cc, m, Z4);
    fx.raw(at(R + 1.6, a0), dir, 1, 1, cc, m, Z4); fx.raw(at(R + 1.6, a1), dir, 1, 1, cc, m, Z4); fx.raw(at(R - 1.4, a1), dir, -1, 1, cc, m, Z4);
    fx.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
}

/** Painted chevrons leading into a boost cut, with a lit post on each side of its mouth. */
function cutEntrance(ctx: Ctx, pi: PathInfo) {
  const b = pi.p.branch!;
  if (b.hidden || b.aiExclude || !(b.kind === 'boost' || b.needsBoost > 0)) return;
  const par = ctx.path(b.parent), s0 = Math.max(6, b.commitS);
  const q0 = ctx.sample(pi, s0);
  if (!q0.solid || q0.kind === 'water' || !allowed(ctx, pi, s0)) return;
  const g = ctx.at(pi, s0, 'feature'), th = 0.22;
  const chevron = (path: PathInfo, s: number, c: number, w: number) => {
    const n = normalOf(ctx.frameAt(path, s));
    g.ext = [0, th, 0, 0];
    for (const sg of [-1, 1]) {
      const base = g.count;
      for (let i = 0; i <= 4; i++) {
        const x = (sg * w * i) / 4, back = -Math.abs(x) * 0.7, [f0, fB] = sg > 0 ? [-th, th] : [th, -th];
        for (const o of [f0, fB]) g.vert(ctx.pt(path, s + back + o, c - x, ctx.lift + 0.035), n, x, o, heroLaneM);
      }
      for (let i = 0; i < 4; i++) { const k = base + i * 2; g.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    }
    g.ext = [0, 0, 0, 0];
  };
  for (let i = 0; i < 3; i++) {
    const s = b.splitS - 24 + i * 9;
    if ((!par.p.closed && s < 2) || !allowed(ctx, par, s)) continue;
    const q = ctx.sample(par, s);
    if (q.solid && q.kind !== 'water') chevron(par, s, b.side * Math.max(0, q.halfWidth - 3.2), 1.5);
  }
  for (let i = 0; i < 2; i++) {
    const s = s0 + i * 7, q = ctx.sample(pi, s);
    if (q.solid && allowed(ctx, pi, s)) chevron(pi, s, 0, Math.min(2, q.halfWidth * 0.6));
  }
  // The first place where both sides of the cut stand clear of the parent.
  for (let s = s0; s < Math.min(pi.p.length * 0.5, s0 + 40); s += 2.5) {
    const q = ctx.frameAt(pi, s), posts = [1, -1].map((sd) => Ctx.pt(q, sd * (Ctx.edge(q, sd) + 0.5)));
    if (!q.solid || !posts.every((p) => ctx.clear(p, 0.4, q))) continue;
    const lamp = mat(0x7cc4b8, { glow: 1.1, mode: E.boostGlow });
    moreCut(ctx, pi, () => posts.forEach((p, i) => {
      if (!allowed(ctx, pi, s, i ? -1 : 1) || !on(ctx.style(pi, s), 'markers', i ? -1 : 1)) return;
      g.tube(add(p, UP, -0.5), add(p, UP, 2.6), 0.09, 0.08, dark, 6, true);
      g.tube(add(p, UP, 1.5), add(p, UP, 2.5), 0.11, 0.11, lamp, 6, true);
      g.tube(add(p, UP, 1.1), add(p, UP, 1.3), 0.1, 0.1, white, 6);
      ctx.mark(p, 0.4, 'sign');
    }));
    break;
  }
  ctx.count('cutMarks');
}

export interface Mover { h: Hazard; geo: Geo; heading: number; boat?: Crossing }

export function buildFeatures(ctx: Ctx): Mover[] {
  const t = ctx.track;
  const ramps = t.ramps ?? [];
  for (const r of ramps) { const pi = ctx.path(r.path), ok = allowed(ctx, pi, r.s - 1); if (!stuntRamp(ctx, pi, r, () => { if (ok) ramp(ctx, pi, r); }, ok) && ok && !moduleRamp(ctx, pi, r, () => ramp(ctx, pi, r))) ramp(ctx, pi, r); }

  for (const p of t.pads ?? []) {
    const pi = ctx.path(p.path);
    if (!allowed(ctx, pi, p.s)) continue;
    if (ramps.some((r) => r.path === p.path && Math.abs(ctx.delta(pi, r.s - r.length / 2, p.s)) < r.length / 2 && r.height > 0)) continue;
    const drawPad = () => {
    const hw = Math.min(p.width / 2, ctx.sample(pi, p.s).halfWidth);
    const g = ctx.at(pi, p.s, 'feature');
    const glide = p.kind === 'glidePad';
    const a = p.s - p.length / 2, b = p.s + p.length / 2;
    panel(ctx, g, pi, a, b, p.offset, hw, glide ? P.glide : P.boost, p.mult > 1.4 ? 1.3 : 1, 0.01);
    // Bevelled housing.
    const house = ctx.theme.id === 'night-circuit' ? mat(0x3a3d41, { pat: P.metal, metal: 0.3, rough: 0.7 }) : mat(0x6a6e74, { pat: P.metal, metal: 0.7, rough: 0.45 });
    drape(ctx, g, pi, a - 0.5, a, p.offset, hw, house, (u) => u * 0.03 - 0.022);
    drape(ctx, g, pi, b, b + 0.5, p.offset, hw, house, (u) => 0.008 - u * 0.03);
    const ht = p.length < 30 ? ctx.heroOn(pi, p.s) : -1;
    if (ht >= 0) ctx.lod(ht).add((n) => heroPadFrame(n, (s, x, y) => ctx.pt(pi, s, p.offset + x, ctx.lift + 0.035 + y), a, b, hw));
    if (p.length < 20) pool(ctx.at(pi, p.s, 'fx'), ctx.pt(pi, p.s, p.offset), Math.max(hw, p.length / 2) * 1.4, lin(glide ? SIGNALS.glide : SIGNALS.boost), ctx.theme.id === 'night-circuit' || ctx.hero ? 0.05 : 0.12, 4);
    ctx.count(glide ? 'glidePads' : 'boostPads');
    };
    if (!builtPad(ctx, pi, p, drawPad) && !morePad(ctx, pi, p, drawPad)) drawPad();
  }

  for (const b of t.boostStrips ?? []) {
    const pi = ctx.path(b.path);
    if (!anyAllowed(ctx, pi, b.s0, b.s1)) continue;
    const g = ctx.at(pi, b.s0, 'feature');
    const wet = (s: number) => ctx.sample(pi, s).kind === 'water';
    // Long zones: thin edge lanes and periodic chevrons keep the surface readable.
    if (b.full || b.s1 - b.s0 > 40) {
      const L = b.s1 - b.s0, c = b.full ? 0 : b.offset, calm = ctx.theme.id === 'night-circuit', hero = calm && !!ctx.hero, lm = calm || ctx.hero ? calmLaneM : laneM, lw = calm ? 0.06 : 0.1;
      const half = (s: number) => (b.full ? ctx.sample(pi, s).halfWidth - 1.1 : Math.min(b.width / 2, ctx.sample(pi, s).halfWidth) - 0.15);
      for (const sg of [-1, 1]) for (let s = b.s0; s < b.s1 - 0.01; s += 6) {
        if (!allowed(ctx, pi, s + 3, b.full ? sg : 0)) continue;
        const e = Math.min(b.s1, s + 6), q0 = ctx.frameAt(pi, s), q1 = ctx.frameAt(pi, e), n = normalOf(q0);
        if (wet(s)) { if (!calm && (s - b.s0) % 12 < 4) g.tube(Ctx.pt(q0, c + sg * half(s), -0.05), Ctx.pt(q0, c + sg * half(s), 0.25), 0.3, 0.2, boostGlow, 6, true); continue; }
        const k = g.count, h0 = half(s), h1 = half(e), quiet = hero && ctx.heroOn(pi, s) >= 0, w0 = quiet ? 0.05 : lw;
        if (quiet) g.ext = [w0, 0, 0, 0];
        for (const [q, hh] of [[q0, h0], [q1, h1]] as const) for (const x of [w0, -w0]) g.vert(Ctx.pt(q, c + sg * hh + x, ctx.lift + 0.02), n, x, q.s, quiet ? heroLaneM : lm);
        g.ext = [0, 0, 0, 0];
        g.idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
      for (let s = b.s0 + 6; s < b.s1 - 3; s += (L > 150 ? 30 : 16) * (calm ? 1.6 : 1)) {
        if (!allowed(ctx, pi, s)) continue;
        const w = Math.min(calm ? 2.2 : 3.5, half(s) * 0.7), fl = wet(s);
        if (calm && fl) continue;
        const P3 = (x: number, ds: number): V3 => ctx.pt(pi, s + ds, c - x, fl ? 0.12 : ctx.lift + 0.03);
        for (const sg of [-1, 1]) {
          const quiet = hero && ctx.heroOn(pi, s) >= 0, m = quiet ? heroLaneM : lm;
          if (quiet) g.ext = [0, 0.14, 0, 0];
          const base = g.count, n = normalOf(ctx.frameAt(pi, s));
          for (let i = 0; i <= 4; i++) {
            const x = (sg * w * i) / 4, back = -Math.abs(x) * 0.7;
            const th = quiet ? 0.14 : calm ? 0.16 : fl ? 0.22 : 0.25, [f0, fB] = sg > 0 ? [back - th, back + th] : [back + th, back - th];
            g.vert(P3(x, f0), n, x, quiet ? f0 - back : s + f0, m); g.vert(P3(x, fB), n, x, quiet ? fB - back : s + fB, m);
          }
          g.ext = [0, 0, 0, 0];
          for (let i = 0; i < 4; i++) { const k = base + i * 2; g.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
        }
      }
    } else for (const [a, e] of spans(ctx, pi, b.s0, b.s1)) panel(ctx, g, pi, a, e, b.offset, b.width / 2, P.boost, 0.85);
    ctx.count('boostStrips');
  }

  if (ctx.hero && ctx.auto('cutMarks')) for (const pi of ctx.paths) if (pi?.p.branch) cutEntrance(ctx, pi);

  for (const r of t.rails ?? []) {
    const pi = ctx.path(r.path);
    if (r.points.length < 2) continue;
    const parts = pieces(ctx, pi, r.s0, r.s1, r.points.length);
    if (!parts.length) continue;
    const drawRail = () => {
    const g = ctx.at(pi, r.s0, 'feature');
    const all = r.points.map((p) => add(v3(p), UP, -0.08));
    const railM = mat(0xffffff, { pat: P.traverse });
    const sOf = (i: number) => lerp(r.s0, r.s1, i / (all.length - 1));
    const cellOf = (i: number) => { const ht = ctx.theme.id === 'night-circuit' ? ctx.heroOn(pi, sOf(i)) : -1; return ht >= 0 ? ctx.lod(ht) : null; };
    // Long rails are cut where they cross into the next LOD cell.
    const cuts: [number, number, boolean][] = [];
    for (const [i0, i1] of parts) {
      let a = i0;
      if (ctx.hero?.whole) for (let i = i0 + 2; i < i1 - 1; i++) if (cellOf(i) !== cellOf(a) && i - a > 1) { cuts.push([a, i, a === i0]); a = i; }
      cuts.push([a, i1, a === i0]);
    }
    let acc = 3;
    for (const [i0, i1, first] of cuts) {
      const pts = all.slice(i0, i1 + 1);
      const cell = ctx.hero?.whole ? cellOf(i0) : (() => { const ht = pi.p.index === 0 && ctx.theme.id === 'night-circuit' ? ctx.heroAt(pts[pts.length >> 1]!) : -1; return ht >= 0 ? ctx.lod(ht) : null; })();
      const gr = cell?.far ?? g;
      const rec = mineRail(r) ? recordOf(ctx) : null;
      rec?.rails.push({ pts, s0: sOf(i0), s1: sOf(i1), first });
      const emit = () => {
      gr.sweepTube(pts, 0.13, railM, 6);
      cell?.add((n) => n.sweepTube(pts, 0.12, railM, 14));
      if (first) acc = 3;
      pts.forEach((p, i) => {
        if (i) acc += len(sub(p, pts[i - 1]!));
        else if (!first) return;
        if (acc < 6) return;
        acc = 0;
        const s = sOf(i0 + i), q = ctx.frameAt(pi, s);
        const foot = q.solid ? q.pos.y - 0.2 : ctx.opts.groundHeight ? ctx.base(p[0], p[2], p[1], 'deck') : Math.max(p[1] - 4, ctx.base(p[0], p[2], p[1], 'deck'));
        if (p[1] - foot > 0.15 && (q.solid || !ctx.style(pi, s).off.has('structure'))) {
          gr.tube([p[0], foot, p[2]], add(p, UP, -0.1), 0.06, 0.06, dark, 4);
          if (q.solid) gr.tube([p[0], foot, p[2]], [p[0], foot + 0.3, p[2]], 0.2, 0.14, dark, 6, true);
          cell?.add((n) => heroRailPost(n, p, q.solid ? q.pos.y + ctx.lift : foot, q.heading));
        }
      });
      };
      if (rec) rec.during(emit); else emit();
      // Entry beacon.
      if (i0 === 0) {
        const calm = !!ctx.hero && !ctx.local && chaseOn();
        gr.blob(add(pts[0]!, UP, 0.02), 0.24, 0.24, 0.24, calm ? railBeacon : ctx.hero ? mat(0x9a90b8, { glow: 0.7, mode: E.boostGlow }) : travGlow, 8, 5);
        cell?.add((n) => { n.blob(pts[0]!, 0.16, 0.16, 0.16, dark, 12, 8); n.tube(add(pts[0]!, UP, 0.1), add(pts[0]!, UP, 0.2), 0.09, 0.07, calm ? railBeacon : travGlow, 10, true); });
        pool(ctx.at(pi, r.s0, 'fx'), pts[0]!, 3, lin(calm ? RAIL_MARK : SIGNALS.traverse), calm ? 0.1 : ctx.hero ? 0.15 : 0.5, 4);
    }
    }
    ctx.count('rails');
    };
    if (!stuntRail(ctx, pi, r, parts, drawRail) && !builtRail(ctx, pi, r, parts, drawRail)) drawRail();
  }

  for (const w of t.wallRides ?? []) {
    const pi = ctx.path(w.path);
    if (w.points.length < 2) continue;
    const parts = pieces(ctx, pi, w.s0, w.s1, w.points.length, w.side);
    if (!parts.length) continue;
    const drawWall = () => {
    const g = ctx.at(pi, w.s0, 'feature');
    const all = w.points.map((_, i) => { const q = ctx.frameAt(pi, lerp(w.s0, w.s1, i / (w.points.length - 1))); return { o: v3(w.points[i]!), out: Ctx.outDir(q, w.side), v: (i / (w.points.length - 1)) * (w.s1 - w.s0) }; });
    for (const [i0, i1] of parts) {
      const st = all.slice(i0, i1 + 1);
      const sparse = st.filter((_, i) => i % 2 === 0 || i === st.length - 1);
      g.ext = [0, 0, 0, w.height];
      extrude(g, sparse, [[0, 0], [0, w.height]], mat(0xffffff, { pat: P.rideWall }));
      g.ext = [0, 0, 0, 0];
      extrude(g, sparse, [[0, -1.5], [0, 0.01]], dark);
      extrude(g, sparse, [[-0.06, w.height - 0.3], [-0.06, w.height + 0.08], [0.5, w.height + 0.08]], dark);
      extrude(g, sparse, [[-0.08, w.height - 0.2], [-0.08, w.height - 0.1]], rideGlow);
      extrude(g, sparse, [[0.2, -1], [0.2, w.height], [0.5, w.height], [0.5, -1]], dark, { caps: true });
      // Buttresses behind.
      for (let i = 0; i < st.length; i += 4) {
        const { o, out } = st[i]!;
        g.tube(add(add(o, out, 0.5), UP, w.height * 0.8), add(o, out, 3), 0.15, 0.15, alu, 4);
        g.tube(add(o, out, 0.5), add(o, out, 3.2), 0.15, 0.15, alu, 4);
    }
    const e = st[0]!;
    if (i0 === 0) {
      // Entry pylon: a dark post carrying one slim light strip.
      const c = add(e.o, e.out, 0.25);
      g.tube(c, add(c, UP, w.height + 0.6), 0.22, 0.16, dark, 6, true);
      const l = add(c, e.out, -0.2);
      g.tube(add(l, UP, 0.3), add(l, UP, w.height + 0.4), 0.06, 0.06, rideGlow, 4);
    }
    }
    ctx.claim(pi, w.side, w.s0, w.s1);
    ctx.count('wallRides');
    };
    if (!stuntWall(ctx, pi, w, parts, drawWall)) { moduleWall(ctx, pi, w, parts); drawWall(); }
  }

  for (const gl of t.glides ?? []) {
    const pi = ctx.path(gl.path);
    const ms = ctx.sample(pi, gl.s0).mainS, g = ctx.geo(ms, 'feature'), fx = ctx.geo(ms, 'fx');
    for (const r of gl.rings) { if (!allowed(ctx, ctx.path(r.path), r.s)) continue; ring(g, fx, v3(r.pos), norm(v3(r.dir)), r.radius, SIGNALS.glide, glideGlow); ctx.count('glideRings'); }
    for (const u of gl.updrafts) {
      if (!allowed(ctx, ctx.path(u.path), u.s)) continue;
      const H = u.top - u.bottom, N = 20, c = lin(SIGNALS.glide), m = [1, 0.8, H, 0];
      for (const k of [1, 0.55]) {
        const base = fx.count;
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI * 2, n: V3 = [Math.cos(a), 0, Math.sin(a)];
          fx.raw([u.x + n[0] * u.radius * k, u.bottom, u.z + n[2] * u.radius * k], n, i / N, 0, c, m, Z4);
          fx.raw([u.x + n[0] * u.radius * k * 1.1, u.top, u.z + n[2] * u.radius * k * 1.1], n, i / N, 1, c, m, Z4);
        }
        for (let i = 0; i < N; i++) { const b = base + i * 2; fx.idx.push(b, b + 2, b + 3, b, b + 3, b + 1); }
      }
      ring(g, fx, [u.x, u.bottom, u.z], UP, u.radius, SIGNALS.glide, glideGlow, 0.35, false);
      ctx.count('updrafts');
    }
    // Guide lights down both sides of the corridor.
    for (let s = gl.s0 + 25; s < gl.s1 - 10; s += 30) {
      if (!allowed(ctx, pi, s)) continue;
      const q = ctx.frameAt(pi, s);
      for (const sg of [-1, 1]) {
        const p = Ctx.pt(q, sg * Math.min(gl.halfWidth, 22));
        p[1] = gl.flightY + gl.flightSlope * (s - gl.s0);
        g.blob(p, 0.45, 0.45, 0.45, glideGlow, 6, 4);
        glow(fx, p, lin(SIGNALS.glide), 3, 0.8);
      }
    }
    // Landing beacons.
    const q = ctx.frameAt(pi, gl.landing0 + 3);
    for (const sg of allowed(ctx, pi, gl.landing0 + 3) ? [-1, 1] : []) {
      const p = Ctx.pt(q, sg * (Ctx.edge(q, sg) + 1));
      g.truss(add(p, UP, -1), add(p, UP, 5), 0.6, alu, 0.05, [1, 0, 0], false);
      g.blob(add(p, UP, 5.4), 0.4, 0.4, 0.4, glideGlow, 8, 4);
      const cc = lin(SIGNALS.glide), m = [3, 0.6, 0, 0];
      for (const ax of [[1.2, 0, 0], [0, 0, 1.2]] as V3[]) {
        const i = fx.raw(add(p, ax, -1), UP, -1, 1, cc, m, Z4);
        fx.raw(add(p, ax, 1), UP, 1, 1, cc, m, Z4); fx.raw(add(add(p, ax, 1), UP, 30), UP, 1, 0, cc, m, Z4); fx.raw(add(add(p, ax, -1), UP, 30), UP, -1, 0, cc, m, Z4);
        fx.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
    }
  }

  for (const tr of t.transfers ?? []) {
    const pi = ctx.path(tr.path);
    if (!allowed(ctx, pi, tr.s0) || tr.points.length < 3) continue;
    const ms = ctx.sample(pi, tr.s0).mainS, g = ctx.geo(ms, 'feature'), fx = ctx.geo(ms, 'fx');
    const R = Math.max(5.5, Math.min(8, tr.halfWidth));
    // Approach lane.
    panel(ctx, g, pi, tr.s0 - 14, tr.s0 - 0.1, 0, Math.min(R, 5, ctx.sample(pi, tr.s0 - 5).halfWidth - 0.8), P.boost, 1.0);
    const pts = tr.points.map(v3);
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
    const at = (d: number) => { let i = 1; while (i < pts.length - 1 && cum[i]! < d) i++; const dir = norm(sub(pts[i]!, pts[i - 1]!)); const up = norm(cross(cross(dir, UP), dir)); return { dir, c: add(pts[i - 1]!, up, R * 0.75) }; };
    const total = cum[cum.length - 1]!;
    // Launch barrel: heavy hoops on a braced cradle.
    const hoops = [2, 8, 14, 20].filter((d) => d < total * 0.5).map(at);
    const shell = mat(0x8a9098, { pat: P.metal, metal: 0.6, rough: 0.4 });
    hoops.forEach((h, i) => {
      ring(g, fx, h.c, h.dir, R, SIGNALS.boost, boostGlow, 0.45, false, shell);
      const f = Frame.along(h.c, h.dir);
      if (i > 0) {
        const pf = Frame.along(hoops[i - 1]!.c, hoops[i - 1]!.dir);
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, r = R + 0.9; g.tube(pf.p(Math.cos(a) * r, Math.sin(a) * r, 0), f.p(Math.cos(a) * r, Math.sin(a) * r, 0), 0.16, 0.16, shell, 4); }
      }
      for (const sg of [-1, 1]) {
        const top = f.p(sg * (R + 0.6), 0, 0), foot: V3 = add([top[0], pts[0]![1], top[2]], [f.x[0], 0, f.x[2]], sg * 3);
        g.truss(foot, top, 1.2, alu, 0.14, UP, i % 2 === 0);
        g.box(Frame.at(foot, Math.atan2(f.z[0], f.z[2])), 0, 0.2, 0, 2.4, 1.2, 2.4, hazardM);
      }
    });
    for (let d = 50; d < total - 20; d += 40) { const h = at(d); ring(g, fx, h.c, h.dir, R * 0.8, SIGNALS.boost, boostGlow, 0.25, false); }
    ctx.lamp(add(pts[0]!, UP, 8), 30, 1);
    ctx.claim(pi, 1, tr.s0 - 15, tr.s0); ctx.claim(pi, -1, tr.s0 - 15, tr.s0);
    ctx.count('launchers');
  }

  buildWater(ctx);

  const movers: Mover[] = [];
  for (const h of t.hazards ?? []) {
    const pi = ctx.path(h.path);
    if (!allowed(ctx, pi, h.s)) continue;
    const q = ctx.frameAt(pi, h.s);
    const wet = q.kind === 'water' && isBoat(h) && waterOn();
    if (wet && h.motion) {
      const g = new Geo(), boat = crossingBoat(ctx, g, h, lookOf(ctx), levelOf(ctx));
      movers.push({ h, geo: g, heading: boat.heading, boat });
    } else if (wet) mooredHazard(ctx, ctx.at(pi, h.s, 'feature'), Frame.at(v3(h.pos), q.heading), h, lookOf(ctx), levelOf(ctx));
    else if (h.motion) {
      const g = new Geo(); hazardShape(g, Frame.at([0, 0, 0], 0), h, q.kind === 'water');
      movers.push({ h, geo: g, heading: q.heading });
      const L = h.motion.travel + 1, W = h.motion.sweep + h.radius;
      if (q.solid && q.kind !== 'water') drape(ctx, ctx.at(pi, h.s, 'feature'), pi, h.s - Math.min(L, h.radius), h.s + Math.min(L, h.radius), h.offset, W, hazardM, -0.005);
    } else hazardShape(ctx.at(pi, h.s, 'feature'), Frame.at(v3(h.pos), q.heading), h, q.kind === 'water');
    ctx.count('hazards');
  }
  return movers;
}

function hazardShape(g: Geo, f: Frame, h: Hazard, water: boolean) {
  const r = Math.max(0.4, h.radius), k = h.kind.toLowerCase();
  const beacon = (y: number) => g.tube(f.p(0, y, 0), f.p(0, y + 0.3, 0), 0.2, 0.16, warnGlow, 8, true);
  if (/boat|ship|ferry|tug/.test(k)) {
    // A short bumboat sized to the collision circle.
    const W = Math.min(1.8, Math.max(0.8, r * 0.55)), L = Math.max(2.2, r * 1.15), k = Math.min(1.15, Math.max(0.7, W / 1.4));
    boat(g, g, f.child(0, 0, 0, Math.PI / 2), 0x26302c, true, L, W);
    beacon(2.35 * k + 0.2);
  } else if (/buoy|float/.test(k) || water) {
    buoy(g, f.o, 0xc0743c, r / 0.62, false);
    g.tube(f.p(0, r * 2.6, 0), f.p(0, r * 2.6 + 0.4, 0), 0.25, 0.25, warnGlow, 8, true);
  } else if (/bus|truck|car|van|vehicle/.test(k)) {
    const L = /bus/.test(k) ? 10 : 4.4;
    g.box(f, 0, 1.4, 0, 2.4, 2.2, L, white, true);
    g.box(f, 0, 0.8, 0, 2.45, 0.6, L + 0.05, hazardM);
    g.box(f, 0, 1.9, 0, 2.44, 0.8, L * 0.9, dark);
    for (const z of [-L / 3, L / 3]) g.tube(f.p(-1.25, 0.45, z), f.p(1.25, 0.45, z), 0.45, 0.45, rubber, 10, true);
    beacon(2.5);
  } else if (/tyre|tire/.test(k)) {
    const n = Math.max(1, Math.round((Math.PI * 2 * r) / 0.8));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; tyreStack(g, f.p(Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8), 4, orange, 6); }
    g.tube(f.p(0, 0, 0), f.p(0, 1.2, 0), 0.08, 0.08, dark, 4); beacon(1.2);
  } else if (/barrier|block|gate/.test(k) || h.motion) {
    const w = Math.max(1.5, r * 2);
    g.box(f, 0, 0.55, 0, w, 1.0, Math.min(1.2, r), hazardM, true);
    g.box(f, 0, 0.1, 0, w + 0.1, 0.2, Math.min(1.4, r + 0.2), dark);
    if (h.motion) for (const x of [-w / 3, w / 3]) g.tube(f.p(x, 0.25, -0.7), f.p(x, 0.25, 0.7), 0.25, 0.25, rubber, 8, true);
    beacon(1.05);
  } else {
    // Impact attenuator drum.
    g.lathe(f, 0, 0, 0, [[r, 0], [r, 1.3], [r * 0.9, 1.5], [0.01, 1.55]], hazardM, 14);
    g.lathe(f, 0, 0, 0, [[r * 1.02, 0], [r * 1.02, 0.2]], rubber, 14);
    beacon(1.55);
  }
}

function buildWater(ctx: Ctx) {
  for (const pi of ctx.paths) {
    if (!pi) continue;
    runs<string>(ctx, pi, (q, _i, st) => {
      if (q.kind !== 'water' || !on(st, 'markers')) return null;
      const w = ctx.track.water?.find((w) => w.path === pi.p.index && q.s >= w.s0 && q.s <= w.s1);
      const mk = w?.marker?.replace(/s$/, '');
      const k = (mk && ['buoy', 'lane', 'lantern', 'none'].includes(mk) ? mk : st.water) as WaterMarkerStyle;
      return k === 'none' ? null : k;
    }, (kk, run) => {
      const kind = kk as 'buoy' | 'lane' | 'lantern';
      const q0 = pi.p.samples[run[0]!]!, L = (run.length - 1) * pi.p.spacing;
      const g = ctx.geo(q0.mainS, 'feature'), fx = ctx.geo(q0.mainS, 'fx');
      const fresh = waterOn();
      if (fresh && !stuntLane(ctx, pi, kind, run, () => waterLane(ctx, pi, kind, run))) waterLane(ctx, pi, kind, run);
      for (const side of fresh ? [] : [1, -1]) {
        if (kind === 'buoy' && ctx.theme.id === 'night-circuit') {
          // Low floating markers, spaced widely enough to keep the bay open.
          const tint = side > 0 ? 0xb0453a : 0xc9a040;
          for (let s = 4; s < L; s += 16) {
            const q = ctx.frameAt(pi, q0.s + s), p = Ctx.pt(q, side * q.halfWidth);
            if (ctx.onTrack(p[0], p[1], p[2], -0.5, q)) continue;
            if (ctx.hero) seatedBuoy(ctx, q0.mainS, g, p, tint, 1, 'drum'); else buoy(g, p, tint, 1, true, 'drum'); glow(fx, add(p, UP, 0.6), lin(tint), 1.1, 0.6);
          }
          continue;
        }
        const col = side > 0 ? 0xa85048 : 0xc4a65a;
        const lane = ctx.geo(q0.mainS, 'detail'), step = kind === 'lane' ? 1.6 : 10;
        // Half-sunk floats strung along each span, sagging between the marker buoys.
        if (kind !== 'lane') {
          const rope: V3[] = [], fw = mat(0xd9d5c8, { rough: 0.5 }), fc = mat(col, { rough: 0.5 });
          for (let s = 0; s <= L; s += 2) {
            const ph = (((s - 2) % 10) + 10) % 10 / 10, sag = Math.sin(ph * Math.PI);
            const q = ctx.frameAt(pi, q0.s + s);
            const p = Ctx.pt(q, side * (q.halfWidth + sag * 0.7 + 0.25 * Math.sin(s * 0.37)), 0.02);
            if (ctx.onTrack(p[0], p[1], p[2], -0.5, q)) { lane.sweepTube(rope, 0.03, white, 3); rope.length = 0; continue; }
            rope.push(p);
            const i = Math.round(s / 2);
            if (sag > 0.2) {
              const t: V3 = [-Math.sin(q.heading) * 0.35, 0, -Math.cos(q.heading) * 0.35];
              lane.tube(add(p, t, -1.2), add(p, t, 1.2), 0.13, 0.13, i % 3 ? fw : fc, 4);
            }
          }
          lane.sweepTube(rope, 0.03, white, 3);
        } else g.sweepTube(wallStations(run.map((i) => Ctx.pt(pi.p.samples[i]!, side * pi.p.samples[i]!.halfWidth))).filter((_, i) => i % 2 === 0 || i === run.length - 1).map((s) => add(s.o, UP, 0.03)), 0.04, mat(0xd8d0b8), 3);
        let i = 0;
        for (let s = 2; s < L; s += step, i++) {
          const q = ctx.frameAt(pi, q0.s + s);
          if (ctx.onTrack(...Ctx.pt(q, side * q.halfWidth), -0.5, q)) continue;
          const p = Ctx.pt(q, side * q.halfWidth);
          if (kind === 'lane') {
            if (i % 10 === 0) { if (ctx.hero) seatedBuoy(ctx, q0.mainS, g, p, col, 0.7, 'buoy'); else buoy(g, p, col, 0.7); glow(fx, add(p, UP, 1.35), lin(col), 1.2, 0.6); }
            else if (ctx.hero) seatedBuoy(ctx, q0.mainS, lane, p, Math.floor(i / 3) % 2 ? 0xd6d3cc : col, 1, 'lane', i % 3 === 1);
            else buoy(lane, p, Math.floor(i / 3) % 2 ? 0xd6d3cc : col, 1, i % 3 === 1, 'lane');
          } else { if (ctx.hero) seatedBuoy(ctx, q0.mainS, g, p, col, 0.75, kind); else buoy(g, p, col, 0.75, true, kind); glow(fx, add(p, UP, 1.5), lin(kind === 'lantern' ? 0xe0a068 : col), 1.3, 0.6); pool(fx, p, 2.5, lin(col), 0.06); }
        }
      }
      for (let s = 10; s < L; s += 25) ctx.lamp(ctx.pt(pi, q0.s + s, 0, 8), 30, 0.7);
      ctx.count('waterLanes');
    }, 200);
  }
}
