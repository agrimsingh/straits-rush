// Reference drivers for measuring errand times.
import { headingFrom, wrapAngle } from '../../../../core/math';
import type { KartState as Driven } from '../../../kart/types';
import type { RaceSim } from '../../../sim';
import type { TrackRuntime } from '../../../trackTypes';
import type { FreeRoam } from '../roam/runtime';
import type { ErrandDef, ErrandResult, ObjectiveDef, Spot } from '../roam/types';
import { MODES_TUNING } from '../tuning';
import { cornerDriver, driftingDriver } from './slideline';

export interface P { x: number; y?: number; z: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function targets(o: ObjectiveDef): Spot[] {
  switch (o.type) {
    case 'reach': return [o.goal];
    case 'gates': return o.gates;
    case 'collect': return o.points;
    case 'chase': case 'shadow': return o.path.slice(1);
    case 'claim': return o.zones;
    case 'stunts': return o.line ? o.line : o.area ? [o.area] : [];
    default: { const x: never = o; return x; }
  }
}

export function dense(pts: P[], step = 4): P[] {
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y !== undefined && b.y !== undefined ? a.y + ((b.y - a.y) * k) / n : undefined, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

export interface Drive { res: ErrandResult; knocks: number; done: boolean; boosts: number; trace: number[]; opts: DriveOpts; peak: number }
export interface DriveOpts {
  /** Drift for boosts. Falls back to gripping on other controllers. */
  drift?: boolean;
  /** Same line and steering as the drifting driver, without drifting. */
  hold?: boolean;
  /** Room either side of the path for drifting. */
  half?: number;
  /** Use the junction-corner driver, entering corners at this speed. */
  corner?: number;
  /** Hold this share of another run's speed at each point of the path. */
  pace?: { of: Drive; share: number };
  /** Match a shadowed target's speed while close to it. */
  tail?: boolean;
  /** Called after every tick. */
  watch?: () => void;
}
/** Spacing of the distance samples in `Drive.trace`. */
export const TRACE = 0.5;

/** Drive one running errand along `path`. `limit` extra seconds are allowed for measuring. */
export function follow(sim: RaceSim, path: P[], limit = 120, top = 60, o: DriveOpts = {}): Drive {
  const r = sim.services.freeroam as FreeRoam, k = sim.karts[0], st = r.active!;
  st.remaining = Math.max(st.remaining, 0) + limit;
  const pts = dense(path);
  const inner = k.ext.handling as Driven | undefined;
  const slider = (o.drift || o.hold) && inner && 'charge' in inner ? (o.corner ? cornerDriver(pts, o.corner, !!o.drift) : driftingDriver(pts, o.half ?? 5, !!o.drift)) : null;
  let i = 0, still = 0, boosts = 0, lvl = 0, peak = 0;
  const ent = st.kind === 'chase' || st.kind === 'shadow' ? sim.entities.find((q) => q.type === 'errandTarget') : undefined;
  const ref = o.pace?.of.trace;
  const paced = (d: number) => {
    if (!ref || sim.time - t0 < 3) return Infinity;
    let j = 4; while (j < ref.length - 3 && ref[j] < d) j++;
    j = Math.min(j, ref.length - 3);
    return Math.max(8, ((ref[j + 2] - ref[j - 2]) / (4 * TRACE)) * o.pace!.share);
  };
  const trace = [0], cum = [0];
  for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.hypot(pts[j].x - pts[j - 1].x, pts[j].z - pts[j - 1].z));
  const t0 = sim.time;
  const h = (a: P, b: P) => headingFrom(b.x - a.x, b.z - a.z);
  while (r.active && sim.time - t0 < Math.max(limit, st.limit) + 10 && still < 600) {
    let bd = Infinity, bi = i;
    for (let j = i; j < Math.min(pts.length, i + 12); j++) { const d = Math.hypot(pts[j].x - k.pos.x, pts[j].z - k.pos.z); if (d < bd) { bd = d; bi = j; } }
    i = bi;
    const a = pts[Math.min(i, pts.length - 2)], c = pts[Math.min(i, pts.length - 2) + 1], seg = Math.max(1e-6, Math.hypot(c.x - a.x, c.z - a.z));
    const along = cum[Math.min(i, pts.length - 2)] + Math.max(0, ((k.pos.x - a.x) * (c.x - a.x) + (k.pos.z - a.z) * (c.z - a.z)) / seg);
    still = k.speed < 1 ? still + 1 : 0;
    if (slider) {
      const inp = slider(inner!);
      if (ref && k.speed > paced(along)) { inp.throttle = 0; }
      sim.setInput(0, inp);
    }
    else {
      const at = (d: number) => pts[Math.min(pts.length - 1, i + Math.max(1, Math.round(d / 4)))];
      const now = h(pts[Math.max(0, i - 1)], at(4));
      const err = wrapAngle(h(k.pos, at(clamp(6 + k.speed * 0.4, 7, 16))) - k.heading);
      let cap = ref ? paced(along) : top;
      if (o.tail && ent && !ent.data.done) cap = Math.min(cap, Math.max(6, (ent.data.speed as number) + (st.targetDistance - 10) * 0.8));
      for (const d of [8, 16, 28, 40]) {
        const turn = Math.abs(wrapAngle(h(at(d), at(d + 8)) - now));
        if (turn > 0.6) cap = Math.min(cap, Math.sqrt((Math.max(11, 28 - turn * 11)) ** 2 + 2 * 8 * Math.max(0, d - 8)));
      }
      sim.setInput(0, { throttle: k.speed < cap ? 1 : 0, brake: k.speed > cap + 3 ? 1 : 0, steer: clamp(err * 3, -1, 1) });
    }
    sim.step();
    o.watch?.();
    if (ent) peak = Math.max(peak, ent.data.speed as number);
    if (!k.drift.active && lvl > 0) boosts++;
    lvl = k.drift.active ? k.drift.level : 0;
    while (trace.length * TRACE <= sim.time - t0) trace.push(Math.max(trace[trace.length - 1], along));
  }
  if (r.active) r.quit();
  return { res: r.last!, knocks: st.knocks, done: r.last!.status === 'passed', boosts, trace, opts: o, peak };
}

/** Path along a course's main route through the errand's targets. */
export function coursePath(t: TrackRuntime, e: ErrandDef): P[] {
  const pr = (s: Spot) => t.project({ x: s.x, y: s.y ?? 0, z: s.z });
  let s = pr(e.start).s, lat = 0;
  const out: P[] = [e.start];
  const fwd = (a: number, b: number) => { const d = b - a; return t.loop && d < -t.length / 2 ? d + t.length : d; };
  for (const q of targets(e.objective)) {
    const m = pr(q), d = fwd(s, m.s), n = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i <= n; i++) { const u = i / n; out.push(t.pointAt(s + d * u, lat + (m.lateral - lat) * u)); }
    s = m.s; lat = m.lateral;
  }
  for (let i = 1; i < 8; i++) out.push(t.pointAt(s + i * 6, lat));
  return out;
}

/** Chain drifts in loops around a centre and report the points scored over the whole limit. */
export function drifter(sim: RaceSim, e: ErrandDef, path?: P[]): number {
  const r = sim.services.freeroam as FreeRoam, k = sim.karts[0], st = r.active!, o = e.objective;
  if (o.type !== 'stunts') return 0;
  st.goal = st.gold = 1e9;
  const c = o.area ?? e.start, pts = path ? dense(path) : null;
  let i = 0, rest = 0, held = 0;
  const dir = 1;
  while (r.active) {
    let steer: number;
    if (pts) {
      let bd = Infinity, bi = i;
      for (let j = i; j < Math.min(pts.length, i + 12); j++) { const d = Math.hypot(pts[j].x - k.pos.x, pts[j].z - k.pos.z); if (d < bd) { bd = d; bi = j; } }
      i = bi;
      const q = pts[Math.min(pts.length - 1, i + 3)];
      steer = clamp(wrapAngle(headingFrom(q.x - k.pos.x, q.z - k.pos.z) - k.heading) * 3, -1, 1);
    } else {
      const d = Math.hypot(c.x - k.pos.x, c.z - k.pos.z), err = wrapAngle(headingFrom(c.x - k.pos.x, c.z - k.pos.z) - k.heading);
      steer = clamp((err - dir * (d > 45 ? 0.3 : 1.5)) * 3, -1, 1);
    }
    const going = k.drift.active || k.drift.hopping;
    let drift = rest <= 0 && k.speed > 10;
    rest--;
    if (drift && going && held > 20) {
      if (k.drift.level >= 2 || (pts && steer * k.drift.dir < -0.9 && k.drift.level >= 1)) { drift = false; rest = 12; }
      else if (!pts) steer = clamp(steer * dir, -1, 1) * dir;
    } else if (drift && !going) {
      if (held > 40) { drift = false; rest = 6; }
      steer = (pts ? (steer < 0 ? -1 : 1) : dir) * Math.max(0.8, Math.abs(steer));
    }
    held = drift ? held + 1 : 0;
    if (pts && i >= pts.length - 2) break;
    sim.setInput(0, { throttle: 1, brake: 0, steer, drift });
    sim.step();
  }
  if (r.active) r.quit();
  return st.progress;
}

/** Reference runs of one layout with and without drifts. `open` starts a fresh attempt. */
export function baseline(open: () => RaceSim, path: P[], half = 5, limit = 60, corners = false) {
  const score = (d: Drive) => (d.done ? d.res.time : Infinity);
  let grip = follow(open(), path, limit);
  const held = follow(open(), path, limit, 60, { hold: true, half });
  if (score(held) < score(grip)) grip = held;
  let best = follow(open(), path, limit, 60, { drift: true, half });
  if (!best.done || best.knocks > 0) {
    const other = follow(open(), path, limit, 60, { drift: true, half: half * 0.6 });
    if (score(other) < score(best)) best = other;
  }
  for (const corner of corners ? [16, 20, 24] : [24]) { const g = follow(open(), path, limit, 60, { hold: true, corner }); if (score(g) < score(grip)) grip = g; }
  if (corners) {
    const d = follow(open(), path, limit, 60, { drift: true, corner: 27 });
    if (score(d) < score(best)) best = d;
  }
  // Prefer a run without knocks when it costs little.
  const fast = score(best) <= score(grip) ? (best.knocks > grip.knocks && score(grip) < score(best) * 1.04 ? grip : best) : grip, slow = grip.done ? grip : fast;
  return { fast, grip: slow, drift: best, done: fast.done };
}

/** A chase layout turned into a plain run down its path, for recording reference progress. */
export function rehearsal(e: ErrandDef, seconds = 45): ErrandDef {
  const p = (e.objective as { path: Spot[] }).path;
  return { ...e, time: seconds, gold: null, par: undefined, grip: undefined, objective: { type: 'reach', goal: { ...p[p.length - 1], radius: 8 } } };
}

/** Reference progress for a chase: the quicker of the two drivers over the rehearsal. */
export function chaseTrace(open: (e: ErrandDef) => RaceSim, e: ErrandDef, path: P[], half = 5, corners = false) {
  const r = rehearsal(e), reach = (d: Drive) => (d.done ? d.trace[d.trace.length - 1] / d.res.time : d.trace[d.trace.length - 1] / r.time);
  const top = (os: DriveOpts[]) => os.map((o) => follow(open(r), path, 0, 60, o)).reduce((x, y) => (reach(y) > reach(x) ? y : x));
  const g = top([{}, { hold: true, half }, { hold: true, corner: 24 }, ...(corners ? [{ hold: true, corner: 20 }] : [])]);
  const b = top([{ drift: true, half }, ...(corners ? [{ drift: true, corner: 27 }] : [])]);
  return { main: (reach(b) > reach(g) ? b : g).trace, grip: g.trace };
}

/** The same driver held to a share of its own speed along the path. */
export const offPace = (sim: RaceSim, path: P[], of: Drive, share = 0.97) => follow(sim, path, 40, 60, { ...of.opts, pace: { of, share } });

/** Move a planned chase's par onto the time driven, and keep gold above a clean run 3% off pace. */
export function settle(e: ErrandDef, b: { fast: Drive; grip: Drive; done: boolean }, open: () => RaceSim, path: P[]): ErrandDef {
  if (!b.done || !e.par || !e.gold) return e;
  const r = (v: number) => Math.round(v * 10) / 10;
  const par = r(b.fast.res.time), off = offPace(open(), path, b.grip);
  const want = Math.max(e.gold * (par / e.par), off.done ? off.res.time + 1 : 0), cap = par * MODES_TUNING.roam.chaseGoldCap;
  return { ...e, par, gold: r(Math.min(cap, want)), time: Math.max(e.time, Math.ceil(Math.min(cap, want) + 6)) };
}

/** Keep pace beside a shadowed target, then race it to the end. */
export function tail(sim: RaceSim, path: P[], top = 60, limit = 40): Drive {
  return follow(sim, path, limit, top, { tail: true });
}

export interface ClaimStyle { top?: number; park?: boolean; route?: (a: P, b: P) => P[] | null; reverse?: boolean; brake?: number; lane?: boolean }

/** Visit the nearest free zone and wait inside it until claimed. */
export function claimer(sim: RaceSim, top = 30, limit = 40, style: ClaimStyle = {}): Drive {
  const r = sim.services.freeroam as FreeRoam, k = sim.karts[0], st = r.active!, o = r.def!.objective;
  st.remaining += limit;
  const t0 = sim.time;
  let goal = -1, pts: P[] = [], i = 0;
  const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
  while (r.active && o.type === 'claim' && sim.time - t0 < st.limit + limit) {
    if (goal < 0 || st.taken[goal]) {
      const rival = sim.entities.find((e) => e.data.rival && e.type === 'errandTarget');
      let bc = Infinity;
      goal = -1;
      o.zones.forEach((z, j) => {
        if (st.taken[j]) return;
        const via = style.route?.({ ...k.pos }, z) ?? [];
        const line = dense([{ ...k.pos }, ...via, z]);
        let c = line.length * 4 + (rival && rival.data.zone === j && rival.data.claiming > 0.3 ? 150 : 0);
        if (style.reverse) c = 1000 - c;
        if (c < bc) { bc = c; goal = j; pts = line; i = 0; }
      });
    }
    const z = o.zones[goal], R0 = z.radius ?? 14, d = gap(k.pos, z);
    let bd = Infinity;
    for (let j = i; j < Math.min(pts.length, i + 10); j++) { const q = gap(pts[j], k.pos); if (q < bd) { bd = q; i = j; } }
    const left = Math.max(d, (pts.length - 1 - i) * 4);
    const aim = left < 14 ? z : pts[Math.min(pts.length - 1, i + Math.round(clamp(5 + k.speed * 0.35, 6, 12) / 4))];
    const err = wrapAngle(headingFrom(aim.x - k.pos.x, aim.z - k.pos.z) - k.heading);
    const inside = d < R0 * 0.7;
    let cap = Math.min(style.top ?? top, 6 + Math.max(0, left - R0 * 0.6) * (style.brake ?? 0.6)) * (Math.abs(err) > 1.2 ? 0.45 : 1);
    const far = pts[Math.min(pts.length - 1, i + 8)];
    if (Math.abs(wrapAngle(headingFrom(far.x - k.pos.x, far.z - k.pos.z) - k.heading)) > 0.8) cap = Math.min(cap, 12);
    if (style.lane) {
      // Roll through the zone slowly and stay in lane.
      cap = Math.min(cap, Math.sqrt(16 + 2 * 7 * Math.max(0, d - R0 * 0.8)));
      sim.setInput(0, { throttle: k.speed < cap ? 1 : 0, brake: k.speed > cap + 1.5 ? 1 : 0, steer: d < 4 ? 0 : clamp(err * 3, -1, 1) });
      sim.step(); continue;
    }
    if (inside) cap = style.park ? 0 : 4;
    const steer = inside ? (style.park ? 0 : clamp((err - 1.2) * 2, -1, 1)) : clamp(err * 3, -1, 1);
    sim.setInput(0, { throttle: k.speed < cap ? 1 : 0, brake: k.speed > cap + (inside ? 0.5 : 2) ? 1 : 0, steer });
    sim.step();
  }
  if (r.active) r.quit();
  return { res: r.last!, knocks: st.knocks, done: r.last!.status === 'passed', boosts: 0, trace: [0], opts: {}, peak: 0 };
}

/** Points scored driving a suggested stunt line. */
export function lineScore(sim: RaceSim, path: P[], o: DriveOpts): number {
  const st = (sim.services.freeroam as FreeRoam).active!;
  st.goal = st.gold = 1e9;
  follow(sim, path, 0, 60, o);
  return st.progress;
}
