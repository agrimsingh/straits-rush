import type { RespawnDef, CoinLineDef, CornerDef, EdgeType, GapDef, GlideDef, GlideRingDef, UpdraftDef, ItemRowDef, Loc, BoostPadDef, MarkerDef, RampDef, TrackSpec, TrackKind, TraversalMode, TransferDef, WaterDef, XZ } from './def';
import { checkSpec } from './check';
import { buildFork, glideRouteAt } from './glidefork';
import { buildLayout, getStrip, isAir, resolve, resolveSpan, resolveSpans, side, surfaceFactor, VERGE_RUNOFF, warn, type CompileOptions, type Junction, type Layout } from './layout';
import { buildLines, detectCorners, makeCorner, type LineConstraint } from './lines';
import { CLASS_SCALE, DEFAULT_GLIDE_RATIO, segDist2, wrapAngle, clamp, DEG, fromXYZ, GRAVITY, hashString, headingOf, lerp, mod, pointInPoly, REF_SPEED, rng, smoothstep, v3 } from './math';
import { frameX, frameZ, makeFrame, type Strip } from './surface';
import type * as T from './types';
import { buildWalls, edgePoint } from './walls';

export type { CompileOptions };

const F = makeFrame();
export function stripPoint(st: Strip, s: number, d = 0, up = 0): T.Vec3 {
  const f = st.frame(s, F);
  return { x: frameX(f, d), y: f.y + f.g * d + up, z: frameZ(f, d) };
}
export function stripPose(st: Strip, s: number, d = 0): T.Pose {
  const f = st.frame(s, F);
  return { x: frameX(f, d), y: f.y + f.g * d, z: frameZ(f, d), heading: headingOf(f.fx, f.fz) };
}
export function polylen(pts: T.Vec3[]): number[] {
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
  return d;
}

/** Flight time for launch v0, landing dy above take-off. */
export function flightTime(v0: number, dy: number): number {
  return (v0 + Math.sqrt(Math.max(0, v0 * v0 - 2 * GRAVITY * dy))) / GRAVITY;
}

const INTENTS: Record<TrackKind, Omit<T.ClearanceIntents, 'replaceIds'>> = {
  road: { clearProps: true, flattenEdges: true, cutGround: false, suppressBuildings: false, raceOnly: true },
  deck: { clearProps: true, flattenEdges: true, cutGround: false, suppressBuildings: false, raceOnly: true },
  bridge: { clearProps: true, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
  water: { clearProps: true, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
  glide: { clearProps: true, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
  interior: { clearProps: false, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
  gap: { clearProps: true, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
  rail: { clearProps: true, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
  scripted: { clearProps: true, flattenEdges: false, cutGround: false, suppressBuildings: false, raceOnly: true },
};
export { INTENTS as KIND_INTENTS };

export interface Compiled {
  data: T.TrackData;
  strips: Strip[];
  layout: Layout;
}

interface Run { st: Strip; i0: number; i1: number; kind: TrackKind }

function runsOf(st: Strip): Run[] {
  const out: Run[] = [];
  for (let i = 0; i < st.segs; ) {
    let j = i;
    while (j < st.segs && st.kind[j] === st.kind[i]) j++;
    out.push({ st, i0: i, i1: j, kind: st.kind[i] });
    i = j;
  }
  return out;
}

export function compileData(def: TrackSpec, opts: CompileOptions = {}): Compiled {
  const L = buildLayout(def, opts);
  if (!opts.geometryOnly) L.issues.unshift(...checkSpec(def));
  const S = L.strips;
  const main = S[0];
  const mainS = (st: Strip, s: number) => (st.index === 0 ? st.wrap(s) : main.wrap(st.mainAt(s)));

  // ---- start / finish
  let startS = 0, finishS = main.length;
  if (!main.closed) {
    startS = def.start !== undefined ? resolve(L, main, def.start) : Math.min(50, main.length * 0.1);
    finishS = def.finish !== undefined ? resolve(L, main, def.finish) : main.length - Math.min(60, main.length * 0.1);
  }

  // ---- explicit-or-derived spans
  const allRuns = S.flatMap(runsOf);
  type WithSpan<D> = { d: D; st: Strip; s0: number; s1: number; auto: boolean };
  const spansFor = <D extends { id?: string; path?: string; from: Loc; to: Loc }>(kind: TrackKind, list: D[] | undefined): WithSpan<D>[] => {
    const out: WithSpan<D>[] = (list ?? []).flatMap((d) => {
      const st = getStrip(L, d.path);
      const parts = isAir(kind) ? [resolveSpan(L, st, d.from, d.to)] : resolveSpans(L, st, d.from, d.to);
      return parts.map(([a, b], q) => ({ d: q && d.id ? { ...d, id: `${d.id}b` } : d, st, s0: st.snap(a), s1: st.snap(b), auto: false }));
    });
    for (const r of allRuns) {
      if (r.kind !== kind) continue;
      const a = r.i0 * r.st.sp, b = r.i1 * r.st.sp;
      if (out.some((o) => o.st === r.st && o.s0 < b - 1e-6 && o.s1 > a + 1e-6)) continue;
      out.push({ d: { from: a, to: b, path: r.st.id } as D, st: r.st, s0: a, s1: b, auto: true });
    }
    return out.filter((o) => o.s1 > o.s0);
  };

  // ---- ramps, gaps
  const ramps: T.Ramp[] = [];
  const pads: T.Pad[] = [];
  const pad = (st: Strip, s: number, kind: T.Pad['kind'], id: string, d: Partial<BoostPadDef>, auto: boolean): T.Pad => {
    const hw = st.lin(st.hw, s);
    const width = Math.min(d.width ?? 4.5, hw * 2);
    const off = clamp(d.offset ?? 0, -hw + width / 2, hw - width / 2);
    const p = stripPose(st, s, off);
    const out: T.Pad = { id, path: st.index, s: st.wrap(s), offset: off, kind, ...p, width, length: d.length ?? 6, duration: d.duration ?? 1, mult: d.mult ?? 0, auto };
    pads.push(out);
    return out;
  };
  const ramp = (st: Strip, s: number, id: string, d: Partial<RampDef>, auto: boolean, landDy = 0): T.Ramp => {
    const len0 = d.length ?? 9;
    const hw = Math.min(st.lin(st.hw, s), st.lin(st.hw, s - len0));
    const width = Math.min(d.width ?? hw * 2, hw * 2);
    const offset = clamp(d.offset ?? 0, -hw + width / 2, hw - width / 2);
    const length = d.length ?? 9, height = d.height ?? 1.2, launch = d.launch ?? 8;
    const foot = stripPose(st, s - length, offset);
    const lip = stripPoint(st, s, offset, height);
    const t = flightTime(launch, landDy - height);
    const i = st.near(s - length / 2);
    const bevel = (room: number, open: boolean) => {
      if (height <= 0 || width >= hw * 2 - 0.5 || (room < 0.5 && !open)) return 0;
      const want = Math.max(0, d.bevel ?? Math.max(1.5, height * 2.5));
      return open ? want : Math.min(want, room);
    };
    const bevelL = bevel(hw - offset - width / 2 + st.shL[i], st.edgeL[i] !== 'wall');
    const bevelR = bevel(hw + offset - width / 2 + st.shR[i], st.edgeR[i] !== 'wall');
    const r: T.Ramp = { id, path: st.index, s: st.wrap(s), offset, ...foot, width, length, height, launch, glide: !!d.glide, boost: !!d.boost, lip, landing: stripPoint(st, s + t * REF_SPEED, offset), auto, bevelL, bevelR };
    ramps.push(r);
    if (r.boost) pad(st, s - length - 12, 'boostPad', `${id}-boost`, { offset, width: Math.min(width, 8) }, true);
    return r;
  };
  for (const [k, d] of (def.ramps ?? []).entries()) {
    const st = getStrip(L, d.path);
    ramp(st, resolve(L, st, d.at), d.id ?? `ramp${k + 1}`, d, false);
  }
  const yAt = (st: Strip, s: number) => st.y[st.near(s)];
  const gaps: T.Gap[] = spansFor<GapDef>('gap', def.gaps).map((g, k) => {
    const id = g.d.id ?? `gap${k + 1}`;
    const drop = yAt(g.st, g.s0) - yAt(g.st, g.s1);
    let r = ramps.find((q) => q.path === g.st.index && Math.abs(g.st.delta(q.s, g.s0)) < 8) ?? null;
    if (!r && g.d.ramp !== false) {
      const o = g.d.ramp || {};
      const h = o.height ?? 1.0;
      // Clear the gap at 22 m/s (slow classes compensate through vy).
      const need = (g.s1 - g.s0 + 10) / 20;
      const v = clamp((0.5 * GRAVITY * need * need - drop - h) / need, 4, 30);
      r = ramp(g.st, g.s0, `${id}-ramp`, { width: 999, height: h, launch: Math.round(v * 10) / 10, boost: true, ...o }, true, -drop);
    }
    airVolume(g.st, g.s0, g.s1, 6, 7);
    return { id, path: g.st.index, s0: g.s0, s1: g.s1, ramp: r?.id ?? null, drop };
  });

  // ---- glides
  const glides: T.Glide[] = spansFor<GlideDef>('glide', def.glides).map((g, k) => {
    const { d, st, s0, s1 } = g;
    const id = d.id ?? `glide${k + 1}`;
    const halfWidth = d.halfWidth ?? Math.max(st.lin(st.hw, (s0 + s1) / 2), 14);
    const above = d.above ?? 25, below = d.below ?? 12;
    const landing1 = st.closed ? s1 + (d.landing ?? 60) : Math.min(s1 + (d.landing ?? 60), st.length);
    let r: T.Ramp | null = ramps.find((q) => q.path === st.index && q.glide && Math.abs(st.delta(q.s, s0)) < 8) ?? null;
    const prevAir = !st.solid[st.seg(s0 - st.sp)] && (st.closed || s0 > 0);
    if (!r && d.pad !== false && !prevAir) r = ramp(st, s0, `${id}-pad`, { width: 999, launch: 9, ...(d.pad || {}), glide: true }, true);
    if (r) pad(st, r.s - r.length / 2, 'glidePad', r.id, { offset: r.offset, width: r.width, length: r.length }, true);
    for (let i = Math.round(s0 / st.sp); i < Math.round(s1 / st.sp); i++) {
      st.airHalf[i] = halfWidth + 10;
      st.airFloor[i] = Math.min(st.y[i], st.y[st.ix(i + 1)]) - below;
      st.hw[i] = halfWidth;
    }
    const gi0 = Math.round(s0 / st.sp), gi1 = Math.round(s1 / st.sp), glen = s1 - s0;
    // Nominal flight line from just above the lip down to the landing target.
    const ts = lerp(s1, landing1, 0.4), target = stripPoint(st, ts);
    const flightY = yAt(st, s0) + 3.5;
    const natural = d.ratio ?? opts.glideRatio ?? DEFAULT_GLIDE_RATIO;
    const need = (ts - s0) / Math.max(1, flightY - target.y);
    if (need > natural * 1.25 && !d.updrafts?.length && !d.fork?.routes?.some((q) => q.updrafts?.length)) warn(L, 'glide-flat', `${id} needs ${need.toFixed(1)}:1 against a natural ${natural}:1; the game will assist. Add updrafts or shorten it.`, st, s0);
    const flightSlope = Math.max(-Math.min(0.35, 8 / 3 / natural), (target.y - flightY) / (ts - s0));
    const fy = (s: number) => flightY + flightSlope * (s - s0);
    const depth = Math.min(d.below !== undefined ? Math.max(1, d.below - 4) : 6, glen / 8);
    for (let i = gi0; i < gi1; i++) {
      const u = (i - gi0) * st.sp;
      const net = Math.min(st.y[i], fy(s0 + u)) - depth * Math.min(1, 0.25 + u / 15) * smoothstep((glen - u) / Math.max(20, depth * 6));
      st.sag[i] = st.y[i] - net;
      st.airFloor[i] = Math.min(st.airFloor[i], net - 4);
    }
    const fork = d.fork && buildFork(d.fork, id, s0, s1, { halfWidth, above, below, depth }, (s, o, dy) => { const p = stripPoint(st, s, o); p.y = fy(s) + dy; return p; }, (c, m, s) => warn(L, c, m, st, s));
    const owned = fork ? d.fork!.routes.filter((r) => r.line?.length).map((r, q) => ({ r, route: fork.routes[q] })) : [];
    const onRoute = (route: T.GlideRoute | undefined, s: number) => (route ? glideRouteAt(fork!, route, s) : { offset: 0, dy: 0 });
    const updraft = (u: UpdraftDef, uid: string, route?: T.GlideRoute): T.Updraft => {
      const s = resolve(L, st, u.at), offset = (u.offset ?? 0) + onRoute(route, s).offset, p = stripPoint(st, s, offset);
      return { ...(route ? { route: route.id } : {}), id: u.id ?? uid, path: st.index, s, offset, x: p.x, z: p.z, radius: u.radius ?? 10, lift: u.lift ?? 8, bottom: p.y - below - 10, top: u.top !== undefined ? u.top + L.rebaseDy(p.x, p.z) : fy(s) + 10 };
    };
    const updrafts = [...(d.updrafts ?? []).map((u, q) => updraft(u, `${id}-up${q + 1}`)), ...owned.flatMap(({ r, route }) => (r.updrafts ?? []).map((u, q) => updraft(u, `${id}-${r.id}-up${q + 1}`, route)))];
    const ring = (u: GlideRingDef, rid: string, route?: T.GlideRoute): T.GlideRing => {
      const s = resolve(L, st, u.at), b = onRoute(route, s), c = onRoute(route, s + 2), offset = (u.offset ?? 0) + b.offset, p = stripPoint(st, s, offset), a = stripPoint(st, s + 2, (u.offset ?? 0) + c.offset);
      p.y = fy(s) + (u.dy ?? 0) + b.dy;
      a.y = p.y + 2 * flightSlope + (c.dy - b.dy);
      const l = Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) || 1;
      return { ...(route ? { route: route.id } : {}), id: u.id ?? rid, path: st.index, s, offset, pos: p, dir: v3((a.x - p.x) / l, (a.y - p.y) / l, (a.z - p.z) / l), radius: u.radius ?? 6, duration: u.duration ?? 1 };
    };
    const rings = [...(d.rings ?? []).map((u, q) => ring(u, `${id}-ring${q + 1}`)), ...owned.flatMap(({ r, route }) => (r.rings ?? []).map((u, q) => ring(u, `${id}-${r.id}-ring${q + 1}`, route)))];
    const drop = yAt(st, s0) - yAt(st, s1);
    return { id, path: st.index, s0, s1, pad: r?.id ?? null, halfWidth, above, below, landing0: s1, landing1, target, ratio: drop > 0.5 ? (s1 - s0) / drop : 999, natural, flightY, flightSlope, updrafts, rings, ...(fork ? { fork } : {}) };
  });
  for (const r of ramps) if (r.glide && !pads.some((p) => p.id === r.id)) pad(S[r.path], r.s - r.length / 2, 'glidePad', r.id, { offset: r.offset, width: r.width, length: r.length }, true);

  // ---- transfers
  const transfers: T.Transfer[] = spansFor<TransferDef>('scripted', def.transfers).map((g, k) => {
    const { d, st, s0, s1 } = g;
    airVolume(st, s0, s1, 10, 15);
    const ctrl: T.Vec3[] = [];
    if (d.via?.length) ctrl.push(stripPoint(st, s0), ...d.via.map((v) => { const p = fromXYZ(v); p.y += L.rebaseDy(p.x, p.z); return p; }), stripPoint(st, s1));
    else {
      const m = Math.max(4, Math.round((s1 - s0) / 20));
      const arc = d.arc ?? clamp((s1 - s0) * 0.12, 4, 25);
      for (let q = 0; q <= m; q++) {
        const u = q / m;
        const p = stripPoint(st, lerp(s0, s1, u));
        p.y = lerp(yAt(st, s0), yAt(st, s1), smoothstep(u)) + arc * Math.sin(Math.PI * u);
        ctrl.push(p);
      }
    }
    const dense = catmull(ctrl, 6);
    const dist = polylen(dense);
    const length = dist[dist.length - 1];
    const m = Math.max(8, Math.ceil(length / 2));
    const points: T.Vec3[] = [];
    let j = 0;
    for (let q = 0; q <= m; q++) {
      const at = (length * q) / m;
      while (j < dense.length - 2 && dist[j + 1] < at) j++;
      const t = clamp((at - dist[j]) / (dist[j + 1] - dist[j] || 1), 0, 1), A = dense[j], B = dense[j + 1];
      points.push(v3(lerp(A.x, B.x, t), lerp(A.y, B.y, t), lerp(A.z, B.z, t)));
    }
    const next = st.kind[st.seg(s1 + st.sp * 0.5)];
    return { id: d.id ?? `transfer${k + 1}`, path: st.index, s0, s1, kind: d.kind ?? 'launcher', duration: d.duration ?? clamp(length / 45, 1.5, 4), points, length, halfWidth: st.lin(st.hw, s0), exitSpeed: d.exitSpeed ?? REF_SPEED, exitBoost: d.exitBoost ?? 0.6, exit: d.exit ?? (isAir(next) ? 'air' : 'ground') };
  });

  // ---- rails
  const rails: T.Rail[] = [];
  const addRail = (st: Strip, s0: number, s1: number, name: string, o0: number, o1: number, h0: number, h1: number, explicit?: T.Vec3[]) => {
    const pts: T.Vec3[] = explicit ?? [];
    if (!explicit) {
      const m = Math.max(1, Math.ceil((s1 - s0) / st.sp));
      for (let q = 0; q <= m; q++) {
        const u = q / m, len = s1 - s0;
        // Ease the entry down to the surface over the first 8 m.
        const ease = h0 > 0 ? lerp(0.5, 1, smoothstep((u * len) / 8)) : 1;
        pts.push(stripPoint(st, s0 + u * len, lerp(o0, o1, u), lerp(h0, h1, u) * ease));
      }
    }
    const dist = polylen(pts);
    const pose = (a: T.Vec3, b: T.Vec3, p: T.Vec3): T.Pose => ({ ...p, heading: headingOf(b.x - a.x, b.z - a.z) });
    rails.push({ id: rails.length, name, path: st.index, s0, s1, offset: o0, points: pts, dist, length: dist[dist.length - 1], closed: false, entry: pose(pts[0], pts[1], pts[0]), exit: pose(pts[pts.length - 2], pts[pts.length - 1], pts[pts.length - 1]) });
  };
  (def.rails ?? []).forEach((r, k) => {
    const st = getStrip(L, r.path);
    const parts = resolveSpans(L, st, r.from, r.to);
    if (!parts.length) return;
    // A rail crossing the line stays one piece, with s1 beyond the path length.
    const a = parts[0][0], b = parts.length > 1 ? parts[1][1] + st.length : parts[0][1];
    const o = r.offset ?? 0, h = r.height ?? 0.4;
    addRail(st, a, b, r.id ?? `rail${k + 1}`, o, r.offsetEnd ?? o, h, r.heightEnd ?? h, r.points?.map((v) => { const p = fromXYZ(v); p.y += L.rebaseDy(p.x, p.z); return p; }));
  });
  for (const r of spansFor('rail', undefined)) {
    if (rails.some((q) => q.path === r.st.index && q.s0 < r.s1 && q.s1 > r.s0)) { airVolume(r.st, r.s0, r.s1, 3, 6); continue; }
    airVolume(r.st, r.s0, r.s1, 3, 6);
    // Start a little early on solid ground so karts can mount.
    addRail(r.st, Math.max(0, r.s0 - 6), r.s1, `rail${rails.length + 1}`, 0, 0, 0.15, 0.15);
  }

  // ---- wall rides
  const wallRides: T.WallRide[] = (def.wallRides ?? []).flatMap((w, k) => {
    const st = getStrip(L, w.path);
    return resolveSpans(L, st, w.from, w.to).map(([a, b], part) => {
    const left = w.side === 'left', sg = left ? 1 : -1;
    const pts: T.Vec3[] = [];
    const i0 = Math.round(a / st.sp), i1 = Math.min(Math.round(b / st.sp), st.segs);
    for (let i = i0; i <= i1; i++) {
      const j = st.ix(i);
      if (i < i1) { st.ride[j] |= left ? 1 : 2; (left ? st.edgeL : st.edgeR)[j] = 'wall'; }
      pts.push(edgePoint(st, j, left));
    }
    const id = (w.id ?? `wallride${k + 1}`) + (part ? 'b' : '');
    if (w.starter !== false && !part) ramp(st, i0 * st.sp, `${id}-starter`, { offset: sg * 999, width: 5, length: 7, height: 0.8, launch: 9 }, true);
    return { id, path: st.index, s0: i0 * st.sp, s1: i1 * st.sp, side: sg as 1 | -1, height: w.height ?? 6, minSpeed: w.minSpeed ?? 14, entryAngle: 20 * DEG, points: pts };
    });
  });

  // ---- water
  const water: T.WaterSection[] = spansFor<WaterDef>('water', def.water).map((g, k) => {
    const { st } = g;
    const le: T.Vec3[] = [], re: T.Vec3[] = [];
    const i0 = Math.round(g.s0 / st.sp), i1 = Math.round(g.s1 / st.sp);
    for (let i = i0; i <= i1; i++) { le.push(edgePoint(st, st.ix(i), true)); re.push(edgePoint(st, st.ix(i), false)); }
    return { id: g.d.id ?? `water${k + 1}`, path: st.index, s0: g.s0, s1: g.s1, y: st.y[Math.min(st.n - 1, (i0 + i1) >> 1)], leftEdge: le, rightEdge: re, outline: ribbonOutline(st, i0, i1, 0), marker: g.d.marker ?? 'buoys' };
  });

  // ---- boost strips, hazards, sections
  const boostStrips: T.BoostStrip[] = (def.boostStrips ?? []).flatMap((b, k) => {
    const st = getStrip(L, b.path);
    return resolveSpans(L, st, b.from, b.to).map(([s0, s1], q) => ({ id: (b.id ?? `strip${k + 1}`) + (q ? 'b' : ''), path: st.index, s0, s1, offset: b.offset ?? 0, width: b.width ?? st.lin(st.hw, (s0 + s1) / 2) * 2, full: b.width === undefined, mult: b.mult ?? 1.7, duration: b.duration ?? 0.8, guide: b.guide ?? 0.3 }));
  });
  const hazards: T.Hazard[] = (def.hazards ?? []).map((h, k) => {
    const st = getStrip(L, h.path);
    const s = resolve(L, st, h.at), offset = h.offset ?? 0;
    const m = h.motion;
    return { id: h.id ?? `hazard${k + 1}`, path: st.index, s, offset, kind: h.kind ?? 'blocker', radius: h.radius ?? 1.5, pos: stripPoint(st, s, offset), motion: m ? { sweep: m.sweep ?? 0, travel: m.travel ?? 0, period: m.period ?? 4, phase: m.phase ?? 0 } : null, stun: h.stun ?? 1.1 };
  });

  // ---- walls
  const related = S.map((st) => S.filter((o) => o !== st && (st.parents.includes(o.index) || o.parents.includes(st.index) || st.parents.some((p) => o.parents.includes(p)))).map((o) => o.index));
  const walls = buildWalls(S, related);
  for (const w of walls) if (w.rideable) { const z = wallRides.find((r) => r.path === w.path && r.side === w.side && Math.abs(r.s0 - w.s0) < 6); if (z) w.height = z.height; }
  // ---- safe corridor
  const cons: LineConstraint[] = S.map((st) => {
    const n = st.n, lo = new Float64Array(n), hi = new Float64Array(n), speedScale = new Float64Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      const j = Math.min(i, st.segs - 1);
      const k = st.kind[j];
      const inset = (e: EdgeType, sh: number) => (e === 'wall' ? (sh > 1 ? 0.9 : 1.8) : e === 'drop' ? 2.6 : 1.0) * (k === 'water' ? 1.5 : 1);
      let width = st.hw[i];
      if (k === 'rail' || k === 'scripted') { lo[i] = -0.2; hi[i] = 0.2; continue; }
      if (k === 'glide') width = Math.min(width, 12);
      hi[i] = width - inset(st.edgeL[j], st.shL[j]);
      lo[i] = -(width - inset(st.edgeR[j], st.shR[j]));
      if (hi[i] - lo[i] < 0.6) { hi[i] = 0.3; lo[i] = -0.3; }
    }
    const pins: LineConstraint['pins'] = [];
    for (const o of def.lineOverrides ?? []) {
      if (getStrip(L, o.path) !== st) continue;
      for (const [s0, s1] of resolveSpans(L, st, o.from, o.to)) {
        if (o.pin !== undefined || o.shift !== undefined) pins.push({ s0, s1, pin: o.pin, shift: o.shift, line: o.line });
        for (let i = Math.round(s0 / st.sp); i <= Math.min(n - 1, Math.round(s1 / st.sp)); i++) {
          hi[i] -= side(o.squeeze, true) ?? 0;
          lo[i] += side(o.squeeze, false) ?? 0;
          if (hi[i] < lo[i]) hi[i] = lo[i] = (hi[i] + lo[i]) / 2;
          if (o.speedScale !== undefined) speedScale[i] = o.speedScale;
        }
      }
    }
    for (const h of hazards) {
      if (h.path !== st.index || h.motion) continue;
      for (let i = 0; i < n; i++) {
        const ds = Math.abs(st.delta(h.s, i * st.sp));
        if (ds > 30) continue;
        const slack = Math.max(0, ds - h.radius) * 0.3;
        const roomL = hi[i] - h.offset, roomR = h.offset - lo[i];
        if (Math.abs(h.offset) > st.hw[i] + h.radius) continue;
        if (roomL >= roomR) lo[i] = Math.min(hi[i], Math.max(lo[i], h.offset + h.radius + 1.8 - slack));
        else hi[i] = Math.max(lo[i], Math.min(hi[i], h.offset - h.radius - 1.8 + slack));
      }
    }
    for (const i of boostStrips) if (i.path === st.index) for (let q = Math.round(i.s0 / st.sp); q < Math.min(n, Math.round(i.s1 / st.sp)); q++) speedScale[q] *= i.mult;
    // Narrow the corridor across gaps and ahead of them.
    for (const g of gaps) if (g.path === st.index) {
      for (let i = 0; i < n; i++) {
        const s = i * st.sp;
        const w = smoothstep(1 - Math.max(g.s0 - 25 - s, s - g.s1, 0) / 20);
        const lim = Math.max(0.5, st.hw[i] * 0.3);
        if (w > 0) { hi[i] = lerp(hi[i], Math.min(hi[i], lim), w); lo[i] = lerp(lo[i], Math.max(lo[i], -lim), w); }
      }
    }
    return { lo, hi, speedScale, pins };
  });

  // ---- corners
  const cornerFrom = (c: CornerDef, k: number): T.Corner => {
    const st = getStrip(L, c.path);
    const parts = resolveSpans(L, st, c.from, c.to);
    const a = parts[0]?.[0] ?? 0, b = parts.length > 1 ? parts[1][1] + st.length : (parts[0]?.[1] ?? 0);
    let turn = 0, km = 0;
    for (let q = Math.round(a / st.sp); q < Math.round(b / st.sp); q++) { const i = st.ix(q); turn += st.kappa[i] * st.sp; km = Math.max(km, Math.abs(st.kappa[i])); }
    const dir = c.dir ? (c.dir === 'left' ? 1 : -1) : turn >= 0 ? 1 : -1;
    return { ...makeCorner(st, c.id ?? `${st.id}-corner${k + 1}`, a, b, c.apex !== undefined ? resolve(L, st, c.apex) : b > st.length ? st.wrap((a + b) / 2) : (a + b) / 2, dir, Math.abs(turn) / DEG, 1 / Math.max(km, 1e-3)), ...pickCorner(c) };
  };
  let corners: T.Corner[] = def.corners ? def.corners.map(cornerFrom) : opts.geometryOnly ? [] : S.flatMap(detectCorners);
  (def.extra?.corners ?? []).forEach((c, k) => {
    const nc = cornerFrom(c, corners.length + k);
    corners = corners.filter((o) => !(o.path === nc.path && (o.apex >= nc.s0 ? o.apex <= nc.s1 : o.apex + S[o.path].length <= nc.s1)));
    corners.push(nc);
  });
  corners.sort((a, b) => a.path - b.path || a.s0 - b.s0);

  const lines = opts.geometryOnly || opts.lines === false ? [] : S.flatMap((st) => buildLines(st, cons[st.index], st.index ? [0, 0] : undefined));
  const lineOff = (st: Strip, s: number, style = 'fast') => {
    const l = lines.find((q) => (q.path === st.index && q.style === style) || (q.id === style && q.path === st.index)) ?? lines.find((q) => q.path === st.index);
    return l ? l.offsets[st.near(s)] : 0;
  };

  // ---- placement helpers
  const busy: { path: number; s0: number; s1: number }[] = [];
  for (const r of allRuns) if (!r.st.solid[r.i0]) busy.push({ path: r.st.index, s0: r.i0 * r.st.sp - 30, s1: r.i1 * r.st.sp + 30 });
  for (const r of ramps) busy.push({ path: r.path, s0: r.s - r.length - 20, s1: r.s + Math.min(90, Math.max(35, flightTime(r.launch, -r.height) * REF_SPEED * 1.4 + 10)) });
  for (const h of hazards) busy.push({ path: h.path, s0: h.s - 15 - (h.motion?.travel ?? 0), s1: h.s + 15 + (h.motion?.travel ?? 0) });
  const isBusy = (st: Strip, s: number, margin = 0) => !st.solid[st.seg(s)] || busy.some((b) => b.path === st.index && ((s > b.s0 - margin && s < b.s1 + margin) || (st.closed && s + st.length > b.s0 - margin && s + st.length < b.s1 + margin) || (st.closed && s - st.length > b.s0 - margin && s - st.length < b.s1 + margin)));
  const junctions = L.branches.filter((j): j is Junction => !!j);
  const nearJunction = (st: Strip, s: number) => junctions.some((j) => (j.parent === st && Math.abs(st.delta(j.splitS + 20, s)) < 35) || (j.toParent === st && Math.abs(st.delta(j.mergeS - 20, s)) < 35));
  const findSpot = (st: Strip, target: number, range: number, ok: (s: number) => boolean, maxK = 1 / 90) => {
    for (const lim of [maxK, 1]) for (let q = 0; q <= range; q += 5) for (const sg of [1, -1]) {
      const s = target + q * sg;
      if (s < 5 || s > st.length - 5) continue;
      if (Math.abs(st.kappa[st.near(s)]) <= lim && ok(s)) return s;
    }
    return null;
  };
  const rand = rng(hashString(def.id));
  const auto = def.auto ?? {};
  const gen = !opts.geometryOnly;
  const lapLen = finishS - startS;
  const laps = main.closed ? (def.laps ?? 3) : 1;

  // ---- item rows
  const itemRows: T.ItemRow[] = [];
  const addRow = (st: Strip, s: number, d: Partial<ItemRowDef>, group: string, isAuto: boolean, dbl: boolean) => {
    const c = d.offset ?? 0;
    const air = !st.solid[st.seg(s)];
    const half = Math.max(0, Math.min(st.lin(st.hw, s), air ? 8 : 99) - Math.abs(c) - 1.5);
    const spc = d.spacing ?? 3;
    const count = d.count ?? clamp(Math.floor((half * 2) / spc) + 1, 1, 7);
    const boxes: T.ItemBox[] = [];
    for (let q = 0; q < count; q++) {
      const o = c + (q - (count - 1) / 2) * spc;
      const p = stripPoint(st, s, o, d.height ?? 1.1);
      boxes.push({ ...p, offset: o, double: false });
    }
    const want = d.double ?? dbl;
    if (typeof want === 'number' && boxes[want]) boxes[want].double = true;
    else if (want === true) {
      const fast = lineOff(st, s);
      let bi = 0;
      boxes.forEach((b, q) => { if (Math.abs(Math.abs(b.offset - fast) - 6) < Math.abs(Math.abs(boxes[bi].offset - fast) - 6)) bi = q; });
      boxes[bi].double = true;
    }
    const id = d.id ?? (st.index ? `${group}-${st.id}` : group);
    itemRows.push({ id, group, path: st.index, s, boxes, auto: isAuto });
  };
  if (def.itemRows) def.itemRows.forEach((d, k) => { const st = getStrip(L, d.path); addRow(st, resolve(L, st, d.at), d, d.group ?? d.id ?? `row${k + 1}`, false, false); });
  else if (gen && auto.itemRows !== false) {
    const interval = (auto.itemInterval ?? 17) * REF_SPEED;
    const count = Math.max(1, Math.round(lapLen / interval));
    const step = lapLen / count;
    for (let k = 0; k < count; k++) {
      const target = startS + Math.min(7.5 * REF_SPEED, step * 0.5) + k * step;
      const taken = (s: number) => itemRows.some((r) => r.path === 0 && Math.abs(r.s - s) < step * 0.4) || s > finishS - 40;
      const s = findSpot(main, target, step * 0.4, (q) => !isBusy(main, q, 10) && !nearJunction(main, q) && !taken(q));
      if (s === null) continue;
      const dbl = count > 1 && k > 0 && (count * laps <= 9 || k % 2 === 0 || laps === 1);
      const group = `row${k + 1}`;
      addRow(main, s, {}, group, true, dbl);
      junctions.forEach((j, bi) => {
        const st = S[bi + 1];
        const a = st.mainS[0], b = st.mainS[st.n - 1];
        const ms = s < a && main.closed ? s + main.length : s;
        if (ms <= a || ms >= b) return;
        const bs = findSpot(st, clamp(((ms - a) / (b - a)) * st.length, j.clearS, Math.max(j.clearS, j.rejoinS)), 40, (q) => !isBusy(st, q) && q >= Math.min(j.clearS, st.length / 2) - 5);
        if (bs !== null) addRow(st, bs, {}, group, true, dbl);
      });
    }
  }
  (def.extra?.itemRows ?? []).forEach((d, k) => { const st = getStrip(L, d.path); addRow(st, resolve(L, st, d.at), d, d.group ?? d.id ?? `xrow${k + 1}`, false, false); });
  const nearRow = (st: Strip, s: number, m = 25) => itemRows.some((r) => r.path === st.index && Math.abs(st.delta(r.s, s)) < m);

  // ---- boost pads
  if (def.boostPads) def.boostPads.forEach((d, k) => { const st = getStrip(L, d.path); pad(st, resolve(L, st, d.at), 'boostPad', d.id ?? `pad${k + 1}`, d, false); });
  else if (gen && auto.boostPads !== false) {
    let last = -999, k = 0;
    const ok = (s: number) => !isBusy(main, s, 15) && !nearRow(main, s, 35) && !nearJunction(main, s) && s > startS + 80 && s < finishS - 80 && Math.abs(main.kappa[main.near(s + 40)]) < 1 / 70 && !boostStrips.some((b) => b.path === 0 && s > b.s0 - 40 && s < b.s1 + 40);
    for (const c of corners) {
      if (c.path !== 0 || !c.driftAllowed || c.s1 - last < 350) continue;
      const s = findSpot(main, mod(c.s1 + 30, main.length), 30, ok, 1 / 70);
      if (s === null) continue;
      last = s;
      const lim = main.lin(main.hw, s) - 3;
      pad(main, s, 'boostPad', `pad${++k}`, { offset: clamp(lineOff(main, s, k % 2 ? 'outside' : 'fast'), -lim, lim) }, true);
    }
  }
  (def.extra?.boostPads ?? []).forEach((d, k) => { const st = getStrip(L, d.path); pad(st, resolve(L, st, d.at), 'boostPad', d.id ?? `xpad${k + 1}`, d, false); });

  // ---- coins
  const coins: T.Coin[] = [];
  const addCoins = (st: Strip, s: number, d: Partial<CoinLineDef>, id: string) => {
    const count = d.count ?? d.offsets?.length ?? 5, spc = d.spacing ?? 4;
    for (let q = 0; q < count; q++) {
      const cs = st.wrap(s + q * spc);
      const off = d.offsets ? d.offsets[q % d.offsets.length] : d.line ? lineOff(st, cs, d.line) + (d.offset ?? 0) : (d.offset ?? 0);
      coins.push({ id: coins.length, ...stripPoint(st, cs, off, d.height ?? 1), path: st.index, s: cs, offset: off, line: id });
    }
  };
  if (def.coins) def.coins.forEach((d, k) => { const st = getStrip(L, d.path); addCoins(st, resolve(L, st, d.at), d, d.id ?? `coins${k + 1}`); });
  else if (gen && auto.coins !== false) {
    const count = clamp(Math.round(lapLen / 220), 3, 20);
    const step = (lapLen - 150) / count;
    const styles = ['fast', 'inside', 'outside', 'fast', 'safe'];
    for (let k = 0; k < count; k++) {
      const s = findSpot(main, startS + 100 + (k + rand() * 0.4) * step, step * 0.4, (q) => !isBusy(main, q) && !isBusy(main, q + 18) && !nearRow(main, q) && !nearRow(main, q + 16) && !pads.some((p) => p.path === 0 && Math.abs(p.s - q - 8) < 25), 1 / 40);
      if (s !== null) addCoins(main, s, { line: styles[k % styles.length] }, `coins${k + 1}`);
    }
    junctions.forEach((j, bi) => {
      const st = S[bi + 1];
      const free = j.rejoinS - j.clearS;
      if (free < 40 || j.def.kind === 'boost') return;
      const s = findSpot(st, j.clearS + free / 2 - 8, 20, (q) => !isBusy(st, q) && !isBusy(st, q + 12) && !nearRow(st, q, 20), 1);
      if (s !== null) addCoins(st, s, { line: 'fast', count: 4 }, `${st.id}-coins`);
    });
  }
  (def.extra?.coins ?? []).forEach((d, k) => { const st = getStrip(L, d.path); addCoins(st, resolve(L, st, d.at), d, d.id ?? `xcoins${k + 1}`); });

  // ---- samples & paths
  const modeOf = (k: TrackKind): TraversalMode => (k === 'water' ? 'water' : k === 'glide' ? 'glide' : k === 'gap' ? 'air' : k === 'rail' ? 'rail' : k === 'scripted' ? 'scripted' : 'road');
  const wallMask = S.map((st) => new Uint8Array(st.n));
  for (const w of walls) {
    if (!w.side || w.invisible) continue;
    const st = S[w.path];
    const len = w.s1 >= w.s0 ? w.s1 - w.s0 : w.s1 + st.length - w.s0;
    for (let q = Math.round(w.s0 / st.sp); q < Math.round((w.s0 + len) / st.sp); q++) wallMask[st.index][st.ix(q)] |= w.side > 0 ? 1 : 2;
  }
  const timeOn = (st: Strip, a: number, b: number, boosts: number) => {
    let t = 0;
    for (let s = a; s < b; s += st.sp) {
      const i = st.seg(s);
      const f = t < boosts * 1.5 - 0.3 ? 1 : surfaceFactor(st.surf[i]);
      t += st.sp / (Math.min(REF_SPEED * f, 1.05 / Math.max(Math.abs(st.kappa[i]), 1e-3) + 4) * cons[st.index].speedScale[i]);
    }
    return t;
  };
  const paths: T.TrackPath[] = S.map((st) => {
    const c = cons[st.index];
    const samples: T.TrackSample[] = [];
    for (let i = 0; i < st.n; i++) {
      const j = Math.min(i, st.segs - 1);
      const fx = st.fx[i], fz = st.fz[i], g = st.g[i], grade = st.my[i] / st.sp;
      const tl = Math.hypot(1, grade), ll = Math.hypot(1, g);
      // normal = forward x left
      const lx = fz, lz = -fx;
      let nx = lz * grade - g * fz, ny = lx * fz - lz * fx, nz = g * fx - lx * grade;
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl; ny /= nl; nz /= nl;
      const k = st.kind[j];
      // Open runoff only where city ground is there to stand on.
      const run = (left: boolean) => {
        if ((left ? st.edgeL : st.edgeR)[j] !== 'verge' || k !== 'road' || def.inCity === false) return 0;
        const e = edgePoint(st, i, left), o = edgePoint(st, i, left, VERGE_RUNOFF);
        return !opts.overWater?.(o.x, o.z) && Math.abs(e.y - L.ground(e.x, e.z)) < 0.8 && Math.abs(e.y - L.ground(o.x, o.z)) < 1.2 ? VERGE_RUNOFF : 0;
      };
      samples.push({
        s: i * st.sp, pos: v3(st.x[i], st.y[i], st.z[i]),
        tangent: v3(fx / tl, grade / tl, fz / tl), left: v3(lx / ll, g / ll, lz / ll), normal: v3(nx, ny, nz),
        halfWidth: st.hw[i], surface: st.surf[j], shoulderL: st.shL[i], shoulderR: st.shR[i], shoulderSurface: st.shSurf[j],
        wallL: (wallMask[st.index][j] & 1) !== 0, wallR: (wallMask[st.index][j] & 2) !== 0, solid: st.solid[j] === 1,
        index: i, path: st.index, mainS: st.index === 0 ? i * st.sp : st.mainS[i] >= main.length && main.closed ? st.mainS[i] - main.length : st.mainS[i],
        heading: headingOf(fx, fz), kind: k, mode: modeOf(k), edgeL: st.edgeL[j], edgeR: st.edgeR[j],
        bank: -Math.atan(g), crossSlope: g, curvature: st.kappa[i], grade, headroom: st.headroom[i],
        speedFactor: surfaceFactor(st.surf[j]), safeL: c.hi[i], safeR: c.lo[i], runoffL: run(true), runoffR: run(false), overlap: st.overlap[i] === 1, style: st.style[j],
        rideL: (st.ride[j] & 1) !== 0, rideR: (st.ride[j] & 2) !== 0,
      });
    }
    let branch: T.BranchInfo | null = null;
    const J = L.branches[st.index];
    if (J) {
      const b = J.def, ai = b.ai ?? {};
      const nb = ai.needsBoost === undefined ? (b.kind === 'boost' ? 1 : 0) : Number(ai.needsBoost);
      const span = J.toParent === J.parent ? (J.parent.closed ? mod(J.mergeS - J.splitS, J.parent.length) : J.mergeS - J.splitS) : st.mainS[st.n - 1] - st.mainS[0];
      const gain = timeOn(J.parent, J.splitS, J.splitS + span, 0) - timeOn(st, 0, st.length, nb);
      const kinds = new Set(samples.filter((q) => !q.overlap).map((q) => q.mode));
      const trav: TraversalMode = ai.traversal ?? (['glide', 'rail', 'scripted', 'water'] as TraversalMode[]).find((m) => kinds.has(m)) ?? (wallRides.some((w) => w.path === st.index) ? 'wall' : 'road');
      const open = samples.some((q) => q.edgeL === 'drop' || q.edgeR === 'drop');
      const risk = ai.risk ?? clamp({ split: 0.05, boost: 0.15, skill: 0.35, secret: 0.4 }[b.kind] + (open ? 0.2 : 0), 0, 1);
      branch = {
        kind: b.kind, name: b.name ?? b.id, traversal: trav, parent: J.parent.index, toParent: J.toParent.index, splitS: J.splitS, mergeS: J.mergeS,
        mainSplitS: st.mainS[0] >= main.length ? st.mainS[0] - main.length : st.mainS[0], mainMergeS: st.mainS[st.n - 1] - (st.mainS[0] >= main.length ? main.length : 0),
        side: J.side, decideS: J.parent.wrap(J.splitS - 60), commitS: J.clearS, fromOffset: J.fromOffset, toOffset: J.toOffset,
        timeGain: ai.timeGain ?? Math.round(gain * 100) / 100, risk, needsBoost: nb,
        classBalance: J.def.classBalance ?? (nb > 0 || J.def.kind === 'boost'),
        boostAt: nb > 0 ? { path: J.parent.index, s: ai.boostAt !== undefined ? resolve(L, J.parent, ai.boostAt) : J.parent.wrap(J.splitS - 8) } : null,
        failCost: ai.failCost ?? (open ? 3 : b.kind === 'boost' ? 1.5 : 0.5), minSpeed: ai.minSpeed ?? 0,
        capacity: ai.capacity ?? (b.kind === 'split' ? 12 : 2), aiExclude: ai.aiExclude ?? b.kind === 'secret', classes: ai.classes ?? [],
        hidden: b.hidden ?? b.kind === 'secret', dropMerge: !!b.dropMerge, openFromLap: b.openFromLap ?? 1,
      };
    }
    return { index: st.index, id: st.id, closed: st.closed, length: st.length, spacing: st.sp, samples, anchors: { ...st.anchors }, branch };
  });

  // ---- grid
  const G = def.grid ?? {};
  const grid: T.Pose[] = [];
  if (G.poses?.length) for (const p of G.poses) {
    const x = p[0], z = p[p.length - 1];
    let best = 0, bd = Infinity;
    for (let i = 0; i < main.n; i++) { const d = Math.hypot(main.x[i] - x, main.z[i] - z); if (d < bd) { bd = d; best = i; } }
    const f = main.frame(best * main.sp, makeFrame());
    const d = (x - f.x) * f.fz - (z - f.z) * f.fx;
    grid.push({ x, z, y: p.length === 3 ? (p[1] as number) + L.rebaseDy(x, z) : f.y + f.g * d, heading: headingOf(f.fx, f.fz) });
  } else {
    const n = G.slots ?? 12, cols = G.columns ?? 2, gap = G.rowGap ?? 6, cg = G.colGap ?? Math.min(7, main.hw[0] * 0.6);
    let tight = false;
    for (let k = 0; k < n; k++) {
      const r = Math.floor(k / cols), c = k % cols;
      const gs = startS - (G.setback ?? 6) - r * gap - c * (gap / cols);
      const want = ((cols - 1) / 2 - c) * cg;
      // Keep generated slots clear of the barriers.
      const gi = main.near(gs), outer = ((cols - 1) / 2) * cg;
      const free = Math.min(main.lin(main.hw, gs) + Math.min(main.shL[gi], main.shR[gi]) - 1.8, Math.max(outer, 0));
      const room = outer > 0 ? Math.max(0.8, free) / outer : 1;
      if (room < 1) tight = true;
      grid.push(stripPose(main, gs, want * Math.min(1, room)));
      if (!main.closed && gs < 2 && k === n - 1) warn(L, 'grid-cramped', 'grid does not fit behind the start line; move `start` forward', main, startS);
    }
    if (tight) warn(L, 'grid-narrow', 'grid columns were squeezed to stay clear of the walls', main, startS);
  }
  if (isBusy(main, main.wrap(startS - 5), 0)) warn(L, 'grid-unsafe', 'a ramp, gap or hazard sits too close to the start grid', main, startS);
  if (!opts.geometryOnly) for (const [k, p] of grid.entries()) {
    const near = walls.some((w) => w.points.some((q, i) => i > 0 && Math.abs(q.y - p.y) < 3 && segDist2(p.x, p.z, w.points[i - 1].x, w.points[i - 1].z, q.x, q.z) < 1.5 * 1.5));
    if (near) { warn(L, 'grid-wall', `grid slot ${k + 1} is within 1.5 m of a wall`, main, startS); break; }
  }
  for (const b of boostStrips) {
    let kmax = 0;
    const st = S[b.path];
    for (let s = b.s0; s < b.s1 + 60; s += 5) kmax = Math.max(kmax, Math.abs(st.kappa[st.near(s)]));
    if (1 / Math.max(kmax, 1e-4) < 30 * b.mult) warn(L, 'boost-into-bend', `${b.id}: bend of radius ${Math.round(1 / kmax)} m in or just after a ${b.mult}x boost zone`, st, b.s0);
  }
  for (const r of ramps) {
    // Expert-class, boosted run-out without class compensation.
    const reach = Math.hypot(r.landing.x - r.lip.x, r.landing.z - r.lip.z) * CLASS_SCALE.expert;
    const st = S[r.path], bend = Math.abs(wrapAngle(stripPose(st, r.s + reach).heading - stripPose(st, r.s).heading));
    if (!r.glide && reach > 25 && bend > 0.6) warn(L, 'ramp-into-bend', `${r.id}: expert-class landing (${Math.round(reach)} m) is in a bend`, st, r.s);
  }

  // ---- sectors, checkpoints, respawns
  const sectors = Array.isArray(def.sectors) ? def.sectors.map((l) => resolve(L, main, l)).sort((a, b) => a - b) : Array.from({ length: Math.max(0, (def.sectors ?? 3) - 1) }, (_, k) => startS + (lapLen * (k + 1)) / ((def.sectors as number | undefined) ?? 3));
  let cps: number[];
  if (def.checkpoints) cps = def.checkpoints.map((l) => resolve(L, main, l)).filter((s) => s > startS + 1 && s < finishS - 1).sort((a, b) => a - b);
  else {
    const n = Math.max(3, Math.round(lapLen / (auto.checkpointSpacing ?? 120)));
    cps = Array.from({ length: n - 1 }, (_, k) => startS + (lapLen * (k + 1)) / n);
  }
  if (main.closed) cps.unshift(0); else cps.push(finishS);
  const gate = (st: Strip, s: number) => { const p = stripPose(st, s); const f = st.frame(s, F); return { path: st.index, s, pos: v3(p.x, p.y, p.z), heading: p.heading, halfWidth: Math.max(f.L, f.R, st.airHalf[f.i]) }; };
  const checkpoints: T.Checkpoint[] = cps.map((s, index) => {
    const gates = [gate(main, s)];
    for (const st of S.slice(1)) {
      const a = st.mainS[0], b = st.mainS[st.n - 1];
      for (const q of main.closed ? [s, s + main.length, s - main.length] : [s]) if (q > a && q < b) { gates.push(gate(st, ((q - a) / (b - a)) * st.length)); break; }
    }
    return { index, s, gates };
  });

  const respawns: T.RespawnPoint[] = [];
  const safeAt = (st: Strip, s: number) => !isBusy(st, s, 5) && !isBusy(st, s - 10) && !isBusy(st, s + 15) && surfaceFactor(st.surf[st.seg(s)]) >= 0.9 && (st.index === 0 || !st.overlap[st.near(s)]);
  const addRespawn = (st: Strip, s: number, d = 0) => {
    const i = st.near(s);
    respawns.push({ ...stripPose(st, s, clamp(d, cons[st.index].lo[i], cons[st.index].hi[i])), path: st.index, s: st.wrap(s), mainS: mainS(st, s) });
  };
  if (def.respawns) for (const r of def.respawns) {
    const o: { at: Loc; path?: string; offset?: number } = typeof r === 'object' && !Array.isArray(r) && 'at' in r && r.at !== undefined ? (r as RespawnDef) : { at: r as Loc };
    const st = getStrip(L, o.path);
    let s = resolve(L, st, o.at);
    if (isBusy(st, s)) {
      const f = findSpot(st, s, 200, (q) => safeAt(st, q), 1);
      warn(L, 'respawn-moved', `respawn at ${Math.round(s)} was unsafe and moved`, st, s);
      if (f === null) continue;
      s = f;
    }
    addRespawn(st, s, o.offset ?? 0);
  } else {
    // Chained exclusion zones around ramps: add points on plain ground with shorter margins.
    const fillRespawnGaps = (spc: number) => {
      const calm = (st: Strip, s: number): boolean => {
        for (let q = -8; q <= 20; q += 4) if (!st.solid[st.seg(s + q)] || (st.index && st.overlap[st.near(s + q)])) return false;
        for (let q = 20; q <= 45; q += 8) if (!st.solid[st.seg(s + q)]) return false;
        const i = st.near(s);
        if (surfaceFactor(st.surf[st.seg(s)]) < 0.9 || cons[st.index].hi[i] - cons[st.index].lo[i] < 1.5) return false;
        for (const r of ramps) if (r.path === st.index) { const u = st.delta(r.s, s); if (u > -r.length - 15 && u < 12) return false; }
        for (const h of hazards) if (h.path === st.index && Math.abs(st.delta(h.s, s)) < 30 + (h.motion?.travel ?? 0) && (h.motion || Math.abs(h.offset) < h.radius + 4)) return false;
        for (const w of wallRides) if (w.path === st.index && s > w.s0 - 15 && s < w.s1 && cons[st.index].hi[i] - cons[st.index].lo[i] < 6) return false;
        return true;
      };
      for (const st of S) {
        const have = respawns.filter((r) => r.path === st.index).map((r) => r.s).sort((a, b) => a - b);
        const ends: number[] = st.closed ? [...have, (have[0] ?? 0) + st.length] : [(st.index ? 20 : startS + 5) - spc, ...have, (st.index ? st.length - 20 : finishS - 10) + spc];
        if (st.closed && !have.length) continue;
        const limit = Math.max(spc * 1.6, 90);
        for (let k = 0; k + 1 < ends.length; k++) {
          let a = ends[k];
          const b = ends[k + 1];
          if (b - a <= limit) continue;
          for (let s = a + Math.min(spc, (b - a) / 2); b - s > spc * 0.6; s += 5) {
            if (!st.closed && (s < (st.index ? 20 : startS + 5) || s > (st.index ? st.length - 20 : finishS - 10))) continue;
            const w = st.wrap(s);
            if (!calm(st, w)) continue;
            addRespawn(st, w);
            a = s;
            s += spc - 5;
          }
        }
      }
    };
    const spc = auto.respawnSpacing ?? 60;
    for (const st of S) for (let t = st.index ? 20 : startS + 5; t < (st.index ? st.length - 20 : finishS - 10); t += spc) {
      const s = findSpot(st, t, spc * 0.45, (q) => safeAt(st, q) && !respawns.some((r) => r.path === st.index && Math.abs(r.s - q) < spc * 0.4));
      if (s !== null) addRespawn(st, s);
    }
    // Extra run-up points before gaps, glides and transfers.
    for (const r of allRuns) if (!r.st.solid[r.i0]) {
      for (let back = 55; back < 140; back += 5) {
        const s = r.i0 * r.st.sp - back;
        if (!r.st.closed && s < 2) break;
        const w = r.st.wrap(s);
        if (safeAt(r.st, w)) { if (!respawns.some((q) => q.path === r.st.index && Math.abs(q.s - w) < 15)) addRespawn(r.st, w); break; }
      }
    }
    fillRespawnGaps(spc);
  }
  if (!respawns.length) addRespawn(main, startS);
  respawns.sort((a, b) => a.path - b.path || a.s - b.s);

  // ---- sections, shots, markers
  const sections: T.Section[] = (def.sections ?? []).flatMap((d, k) => { const st = getStrip(L, d.path); return resolveSpans(L, st, d.from, d.to).map(([s0, s1], q) => ({ id: (d.id ?? `section${k + 1}`) + (q ? 'b' : ''), path: st.index, s0, s1, name: d.name, tag: d.tag ?? '' })); });
  if (!def.sections) for (const r of allRuns) if (r.st.index === 0 && (r.kind !== 'road' || r.i1 - r.i0 > 0 && allRuns.length > 1)) sections.push({ id: `auto-${r.kind}-${sections.length + 1}`, path: 0, s0: r.i0 * main.sp, s1: r.i1 * main.sp, name: r.kind, tag: 'auto' });
  const world = (p: [number, number, number]) => { const v = fromXYZ(p); v.y += L.rebaseDy(v.x, v.z); return v; };
  const shots: T.Shot[] = (def.shots ?? []).map((d, k) => {
    const st = getStrip(L, d.path);
    const s = d.at !== undefined ? resolve(L, st, d.at) : startS;
    return { id: d.id ?? `shot${k + 1}`, label: d.label ?? '', pos: d.pos ? world(d.pos) : stripPoint(st, s, d.offset ?? 0, d.height ?? 12), target: d.target ? world(d.target) : stripPoint(st, d.lookAt !== undefined ? resolve(L, st, d.lookAt) : s + 80), fov: d.fov ?? 55, duration: d.duration ?? 3 };
  });
  if (!shots.length) {
    const key = Math.max(startS + 30, glides[0]?.s0 ?? transfers[0]?.s0 ?? gaps[0]?.s0 ?? startS + lapLen / 2);
    shots.push({ id: 'start', label: 'Start', pos: stripPoint(main, main.closed ? -30 : startS - 20, 6, 8), target: stripPoint(main, startS + 60), fov: 55, duration: 3 });
    shots.push({ id: 'feature', label: 'Feature', pos: stripPoint(main, key - 50, 10, 18), target: stripPoint(main, key + 40), fov: 55, duration: 3 });
  }
  const marker = (d: MarkerDef): T.Marker => {
    const st = getStrip(L, d.path);
    const p = stripPose(st, d.at !== undefined ? resolve(L, st, d.at) : startS, d.offset ?? 0);
    return { id: d.id, kind: d.kind ?? 'marker', label: d.label ?? '', pos: d.pos ? world(d.pos) : v3(p.x, p.y, p.z), heading: p.heading, radius: d.radius ?? 10, data: d.data ?? {} };
  };

  const spectators: T.Spectators[] = [];
  const addSpec = (st: Strip, id: string, s0: number, s1: number, sd: 'left' | 'right' | 'both', gap = 2.5, rows = 1, pose = 'cheer') => {
    for (const left of sd === 'both' ? [true, false] : [sd === 'left']) for (let r = 0; r < rows; r++) {
      const points: T.Vec3[] = [], headings: number[] = [];
      for (let s = s0; s <= s1; s += 4) {
        const i = st.seg(s);
        if (!st.solid[i] || st.kind[i] === 'water' || st.kind[i] === 'interior' || (left ? st.edgeL[i] : st.edgeR[i]) === 'drop') continue;
        const f = st.frame(s, makeFrame());
        const e = (left ? f.L : f.R) + gap + r * 1.2, o = left ? e : -e;
        points.push(v3(frameX(f, o), f.y + f.g * (left ? f.L : -f.R) + r * 0.6, frameZ(f, o)));
        headings.push(headingOf(left ? -f.fz : f.fz, left ? f.fx : -f.fx));
      }
      if (points.length > 1) spectators.push({ id: `${id}-${left ? 'L' : 'R'}${r}`, path: st.index, points, headings, pose });
    }
  };
  if (def.spectators) def.spectators.forEach((q, k) => { const st = getStrip(L, q.path); resolveSpans(L, st, q.from, q.to).forEach(([a, b], p) => addSpec(st, (q.id ?? `crowd${k + 1}`) + (p ? 'b' : ''), a, b, q.side, q.gap, q.rows, q.pose)); });
  else if (gen) {
    addSpec(main, 'crowd-start', startS, startS + Math.min(80, lapLen / 5), 'both');
    for (const c of corners) if (c.path === 0 && c.driftLevel >= 1) addSpec(main, `crowd-${c.id}`, c.apex - 25, c.apex + 25, c.dir > 0 ? 'right' : 'left');
  }

  // ---- bounds, issues
  const b: T.Bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  let low = Infinity;
  for (const st of S) {
    let flag = -999;
    for (let i = 0; i < st.n; i++) {
      const e = Math.max(st.hw[i] + Math.max(st.shL[i], st.shR[i]), st.airHalf[i]);
      b.minX = Math.min(b.minX, st.x[i] - e); b.maxX = Math.max(b.maxX, st.x[i] + e);
      b.minZ = Math.min(b.minZ, st.z[i] - e); b.maxZ = Math.max(b.maxZ, st.z[i] + e);
      b.minY = Math.min(b.minY, st.y[i]); b.maxY = Math.max(b.maxY, st.y[i]);
      if (st.airHalf[i] > 0) low = Math.min(low, st.airFloor[i]);
      const s = i * st.sp;
      if (st.solid[i] && i - flag > 40) {
        if (1 / Math.max(Math.abs(st.kappa[i]), 1e-4) < 18) { warn(L, 'tight-corner', `radius ${Math.round(1 / Math.abs(st.kappa[i]))} m on ${st.id}`, st, s); flag = i; }
        else if (Math.abs(st.my[i] / st.sp) > 0.35) { warn(L, 'steep', `grade ${Math.round((st.my[i] / st.sp) * 100)}% on ${st.id}`, st, s); flag = i; }
      }
    }
  }
  for (const g of gaps) {
    const r = ramps.find((q) => q.id === g.ramp);
    if (r && r.launch > 0) {
      const reach = flightTime(r.launch, -g.drop - r.height) * 20;
      if (reach < g.s1 - g.s0) warn(L, 'gap-too-long', `${g.id}: reach ${Math.round(reach)} m at 20 m/s, needs ${Math.round(g.s1 - g.s0)} m`, S[g.path], g.s0);
    }
  }
  for (let i = 0; i < main.n; i += 4) for (let j = i + 40; j < main.n; j += 4) {
    if (!main.solid[i] || !main.solid[j] || (main.closed && main.n - (j - i) < 40)) continue;
    const d = Math.hypot(main.x[i] - main.x[j], main.z[i] - main.z[j]);
    if (d < (main.hw[i] + main.hw[j]) * 0.8 && Math.abs(main.y[i] - main.y[j]) < 4.5) { warn(L, 'low-clearance', `main path overlaps itself near s=${Math.round(j * main.sp)} with ${(Math.abs(main.y[i] - main.y[j])).toFixed(1)} m clearance`, main, i * main.sp); i = j; break; }
  }

  const intents: T.Clearance['intents'] = {};
  for (const k of Object.keys(INTENTS) as TrackKind[]) intents[k] = { ...INTENTS[k], replaceIds: [], ...def.clearance?.intents?.[k] };
  const overrides = def.clearance?.overrides ?? [];
  if (opts.buildingAt && !opts.geometryOnly) {
    const known = new Set([...overrides, ...Object.values(intents).map((i) => ({ ids: i.replaceIds }))].flatMap((o) => o.ids ?? []));
    const every = Math.max(1, Math.round(5 / main.sp));
    let found = 0;
    for (const st of S) for (let i = 0; i < st.n && found < 20; i += every) {
      const kind = st.kind[i];
      if (!st.solid[i] || kind === 'interior' || kind === 'water' || intents[kind]!.suppressBuildings) continue;
      for (const f of [0, -0.9, 0.9]) {
        const p = stripPoint(st, i * st.sp, f * st.hw[i], 1.5);
        const id = opts.buildingAt(p.x, p.y, p.z);
        if (!id || known.has(id) || known.has(id.split('.')[0])) continue;
        known.add(id); found++;
        warn(L, 'building-intrusion', `building ${id} stands in the road; reroute or add a suppress override`, st, i * st.sp);
      }
    }
  }
  if (opts.colliderAt && !opts.geometryOnly) {
    const R = 1.5;
    let found = 0;
    const last = new Map<string, number>();
    const ignored = (id: string, part: string | undefined, p: T.Vec3) => overrides.some((o) =>
      (!o.yMin || p.y >= o.yMin) && (o.yMax === undefined || p.y <= o.yMax) &&
      (o.ids ? o.ids.includes(id) || (!!part && o.ids.includes(`${id}/${part}`))
        : o.circle ? Math.hypot(p.x - o.circle.x, p.z - o.circle.z) <= o.circle.r
        : !!o.polygon && pointInPoly(p.x, p.z, o.polygon) && (!o.layers?.length || o.layers.includes('landmarks'))));
    const probe = (st: Strip, s: number, p: T.Vec3, where: string) => {
      if (found >= 20) return;
      const h = opts.colliderAt!(p.x, p.y, p.z, R);
      if (!h || ignored(h.id, h.part, p)) return;
      const key = `${st.index}:${h.id}`, prev = last.get(key);
      last.set(key, s);
      if (prev !== undefined && Math.abs(s - prev) < 40) return;
      found++;
      warn(L, 'collider-intrusion', `${h.id}${h.part ? ` (${h.part})` : ''} collider stands in ${where} on ${st.id} at s=${Math.round(s)}; reroute or add a keep override for "${h.id}"`, st, s);
    };
    const every = Math.max(1, Math.round(2.5 / main.sp));
    for (const st of S) for (let i = 0; i < st.n && found < 20; i += every) {
      if (!st.solid[i] || st.kind[i] === 'interior') continue;
      const reach = Math.max(0, st.hw[i] - R - 0.5), n = Math.ceil((reach * 2) / (R * 1.8));
      for (let q = 0; q <= n; q++) probe(st, i * st.sp, stripPoint(st, i * st.sp, n ? -reach + (2 * reach * q) / n : 0, 0.3), 'the road');
    }
    for (const g of glides) {
      const st = S[g.path];
      for (let s = g.s0 + 15; s < g.s1 - 10; s += 3) {
        const y = g.flightY + g.flightSlope * (s - g.s0) - 0.5;
        const offs = g.fork && s > g.fork.s0 && s < g.fork.s1 ? g.fork.routes.map((r) => glideRouteAt(g.fork!, r, s)) : [{ offset: 0, dy: 0 }];
        for (const o of offs) { const p = stripPoint(st, s, o.offset); p.y = y + o.dy; probe(st, s, p, `glide ${g.id}`); }
      }
    }
    for (const tr of transfers) tr.points.forEach((p, q) => {
      const u = q / Math.max(1, tr.points.length - 1), s = lerp(tr.s0, tr.s1, u);
      if (s > tr.s0 + 10 && s < tr.s1 - 10) probe(S[tr.path], s, { x: p.x, y: p.y + 0.3, z: p.z }, `transfer ${tr.id}`);
    });
  }

  const data: T.TrackData = {
    id: def.id, identityId: def.identityId ?? def.id, name: def.name, area: def.area ?? '', tagline: def.tagline ?? '',
    version: `${def.version ?? 1}-${hashString(JSON.stringify(def)).toString(16)}`,
    closed: main.closed, laps, timeOfDay: def.timeOfDay ?? 15, weather: def.weather ?? 'clear', accent: def.accent ?? '#ff7a1a', difficulty: def.difficulty ?? 2,
    length: main.length, startS, finishS, lapLength: lapLen, sectors, paths, grid, checkpoints, respawns,
    ramps, gaps, pads, boostStrips, coins, itemRows, rails, wallRides, glides, water, transfers, hazards, walls, sections, corners, lines, shots,
    entry: marker(def.entry ?? { id: `${def.id}-entry`, kind: 'entry', label: def.name, radius: 15 }), markers: (def.markers ?? []).map(marker), spectators,
    clearance: { barrierMargin: def.clearance?.barrierMargin ?? 2, dressingMargin: def.clearance?.dressingMargin ?? 8, headroom: def.clearance?.headroom ?? 6, intents, overrides },
    bounds: b, killY: Math.min(b.minY, low) - 40, issues: L.issues, meta: def.meta ?? {},
  };
  return { data, strips: S, layout: L };
}

function pickCorner(c: CornerDef): Partial<T.Corner> {
  const o: Partial<T.Corner> = {};
  if (c.name !== undefined) o.name = c.name;
  if (c.driftAllowed !== undefined) o.driftAllowed = c.driftAllowed;
  if (c.driftLevel !== undefined) o.driftLevel = c.driftLevel;
  if (c.noOvertake !== undefined) o.noOvertake = c.noOvertake;
  if (c.trapZone !== undefined) o.trapZone = c.trapZone;
  return o;
}

function airVolume(st: Strip, s0: number, s1: number, margin: number, depth: number) {
  const i0 = Math.round(s0 / st.sp), i1 = Math.round(s1 / st.sp);
  const floor = Math.min(st.y[st.ix(i0)], st.y[st.ix(i1)]) - depth;
  for (let i = i0; i < Math.min(i1, st.n); i++) {
    st.airHalf[i] = st.hw[i] + margin;
    st.airFloor[i] = Math.min(floor, st.y[i] - depth);
  }
}

/** Outline of a ribbon between sample indices, counter-clockwise seen from above. */
export function ribbonOutline(st: Strip, i0: number, i1: number, extra: number, step = 1): XZ[] {
  const l: XZ[] = [], r: XZ[] = [];
  for (let i = i0; ; i = Math.min(i + step, i1)) {
    const a = edgePoint(st, st.ix(i), true, extra), b = edgePoint(st, st.ix(i), false, extra);
    l.push([a.x, a.z]);
    r.push([b.x, b.z]);
    if (i >= i1) break;
  }
  // Forward along the right edge, back along the left edge.
  return [...r, ...l.reverse()];
}

function catmull(p: T.Vec3[], k: number): T.Vec3[] {
  const out: T.Vec3[] = [];
  const g = (i: number) => p[clamp(i, 0, p.length - 1)];
  for (let i = 0; i < p.length - 1; i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    for (let q = 0; q < k; q++) {
      const t = q / k;
      const f = (w: number, x: number, y: number, z: number) => 0.5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t * t + (3 * x - w - 3 * y + z) * t * t * t);
      out.push(v3(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z)));
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
