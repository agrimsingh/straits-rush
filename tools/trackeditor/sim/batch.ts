// Headless lap batch for one track.
import { createRace, discoverHooks } from '../../../src/sim/registry';
import type { RaceSim } from '../../../src/sim/sim';
import type { TrackDef } from '../../../src/sim/trackTypes';
import { corePose, createRuntime, trackOf, type SpecRuntime } from '../../../src/sim/track/adapter';
import { driverHook, probeNoses } from '../../../src/sim/track/driver';
import { rng } from '../../../src/sim/track/math';
import { ProgressTracker } from '../../../src/sim/track/progress';
import { findSeamLeaks } from '../../../src/sim/track/seams';
import type { Track } from '../../../src/sim/track/track';

export interface BatchOpts {
  laps?: number;
  seed?: number;
  speedClass?: string;
  /** Karts per heat (they race together). */
  heat?: number;
  /** Use the discovered AI hook instead of the internal driver. */
  ai?: boolean;
  shortcutTrials?: number;
  bin?: number;
}

export interface HeatBin { s0: number; s1: number; stuck: number; fall: number; wall: number; respawn: number; x: number; z: number }
const r2 = (v: number) => Math.round(v * 100) / 100;
export function stats(a: number[]) {
  if (!a.length) return null;
  const s = a.slice().sort((p, q) => p - q), mean = s.reduce((p, q) => p + q, 0) / s.length;
  return { n: s.length, min: r2(s[0]), median: r2(s[s.length >> 1]), mean: r2(mean), max: r2(s[s.length - 1]), sd: r2(Math.sqrt(s.reduce((p, q) => p + (q - mean) ** 2, 0) / s.length)) };
}

/** Longest stretch of the main path without a corner, feature or pickup. */
export function idleStretch(t: Track): { length: number; seconds: number; s0: number; s1: number } {
  const d = t.data, marks: [number, number][] = [];
  const add = (l: { path: number; s0: number; s1: number }[]) => l.forEach((q) => q.path === 0 && marks.push([q.s0, q.s1]));
  add(d.corners.filter((c) => c.turnDeg >= 30)); add(d.gaps); add(d.glides); add(d.transfers); add(d.rails); add(d.wallRides); add(d.boostStrips);
  const pt = (path: number, s: number) => path === 0 && marks.push([s - 5, s + 5]);
  d.ramps.forEach((q) => pt(q.path, q.s)); d.pads.forEach((q) => pt(q.path, q.s)); d.itemRows.forEach((q) => pt(q.path, q.s));
  d.coins.forEach((q) => pt(q.path, q.s)); d.hazards.forEach((q) => pt(q.path, q.s));
  for (const p of d.paths) if (p.branch) { pt(0, p.branch.mainSplitS); pt(0, p.branch.mainMergeS); }
  marks.push([d.startS, d.startS], [d.finishS, d.finishS]);
  marks.sort((a, b) => a[0] - b[0]);
  let end = marks[0][1], best = { length: 0, seconds: 0, s0: 0, s1: 0 };
  for (const [a, b] of marks) {
    if (a - end > best.length && a > d.startS && end < d.finishS) best = { length: r2(a - end), seconds: r2((a - end) / 28), s0: r2(end), s1: r2(a) };
    end = Math.max(end, b);
  }
  return best;
}

function watch(sim: RaceSim, fn: (kind: 'stuck' | 'fall' | 'wall' | 'respawn', id: number) => void) {
  sim.on((e) => {
    if (e.type === 'stuck') fn('stuck', e.kart);
    else if (e.type === 'fall') fn('fall', e.kart);
    else if (e.type === 'wallHit') fn('wall', e.kart);
    else if (e.type === 'respawn') fn('respawn', e.kart);
  });
}

/** True when the controller drives this class exactly like the standard one. */
export function classIgnored(def: TrackDef, cls: string | undefined): boolean {
  if (!cls || cls === 'standard') return false;
  const top = (speedClass: string) => {
    const rt = createRuntime(def);
    const sim = createRace({ track: rt, config: { kartCount: 1, items: false, skipCountdown: true, speedClass, racers: [{ kind: 'ai' }] } });
    sim.step(1);
    return sim.controller.topSpeed?.(sim.karts[0], sim) ?? 0;
  };
  return Math.abs(top(cls) - top('standard')) < 0.01;
}

export function runBatch(def: TrackDef, o: BatchOpts = {}) {
  const rt = createRuntime(def) as SpecRuntime;
  const t = trackOf(rt);
  if (!t) throw new Error(`${def.id} was not built with defineTrack`);
  const d = t.data;
  const laps = o.laps ?? 12, seed = o.seed ?? 1, heat = Math.max(1, Math.min(12, o.heat ?? 4)), bin = o.bin ?? 30;
  const R = rng(seed * 7919 + 13);
  const hooks = discoverHooks(def.id);
  const hasAi = hooks.some((h) => h.slot === 'ai' && !h.stub);
  const useAi = o.ai ?? hasAi;
  const bins: HeatBin[] = [];
  for (let s = 0; s < d.length; s += bin) { const p = t.pointAt(0, s + bin / 2); bins.push({ s0: s, s1: Math.min(d.length, s + bin), stuck: 0, fall: 0, wall: 0, respawn: 0, x: r2(p.x), z: r2(p.z) }); }
  const lines = d.lines.filter((l) => l.path === 0).map((l) => l.id);
  const runs: { seed: number; line: string; throttle: number; time: number | null; respawns: number; walls: number; branches: string[] }[] = [];
  const limit = (d.lapLength / 28) * 2.5 + 30;
  let done = 0, h = 0;
  while (done < laps) {
    const n = Math.min(heat, laps - done);
    const cfgs = Array.from({ length: n }, (_, i) => {
      const k = done + i;
      const take = new Set(d.paths.slice(1).filter(() => R() < 0.5).map((p) => p.id));
      return { line: lines[k % lines.length] ?? 'fast', bias: k === 0 ? 0 : (R() - 0.5) * 4, throttle: k === 0 ? 1 : 0.92 + R() * 0.08, take };
    });
    const hs = seed * 1000 + h++;
    const sim = createRace({ track: rt, config: { kartCount: n, laps: 1, seed: hs, speedClass: o.speedClass ?? 'standard', items: false, skipCountdown: true, options: { autoplay: true }, racers: cfgs.map(() => ({ kind: 'ai' as const })) }, extraHooks: useAi ? [] : [driverHook((k) => ({ ...cfgs[k.id], take: (id) => cfgs[k.id].take.has(id) }))] });
    const tr = sim.karts.map((k) => new ProgressTracker(t, k.pos, 1));
    const rec = cfgs.map((c) => ({ seed: hs, line: useAi ? 'ai' : c.line, throttle: r2(c.throttle), time: null as number | null, respawns: 0, walls: 0, branches: [] as string[] }));
    watch(sim, (kind, id) => {
      bins[Math.min(bins.length - 1, Math.floor(sim.karts[id].s / bin))][kind]++;
      if (kind === 'respawn') rec[id].respawns++;
      if (kind === 'wall') rec[id].walls++;
    });
    sim.on((e) => { if (e.type === 'shortcut' && !rec[e.kart].branches.includes(e.shortcut)) rec[e.kart].branches.push(e.shortcut); });
    const steps = Math.ceil(limit * 20);
    for (let i = 0; i < steps && rec.some((r) => r.time === null); i++) {
      sim.step(6);
      for (const k of sim.karts) {
        if (k.mode === 'respawn') continue;
        const p = tr[k.id];
        p.update(k.pos.x, k.pos.y, k.pos.z, k.heading, k.speed, 0.05);
        if (p.finished && rec[k.id].time === null) rec[k.id].time = r2(sim.time);
      }
    }
    runs.push(...rec);
    done += n;
  }

  // Paired solo trials through each branch.
  const trials = o.shortcutTrials ?? 4;
  const shortcuts = d.paths.slice(1).map((p) => {
    const b = p.branch!;
    const from = b.mainSplitS - 110, to = b.mainMergeS + 30;
    const trial = (take: boolean, q: number) => {
      const bias = ((q * 0.618) % 1 - 0.5) * 4;
      const sim = createRace({ track: rt, hooks: [...hooks.filter((x) => x.slot === 'track'), driverHook(() => ({ bias, take: (id) => take && id === p.id }))], config: { kartCount: 1, items: false, skipCountdown: true, speedClass: o.speedClass ?? 'standard', seed: q } });
      sim.teleport(0, corePose(t.poseAt(0, from, bias)));
      const k = sim.karts[0];
      k.speed = (sim.controller.topSpeed?.(k, sim) ?? 28) * 0.9;
      let acc = 0, last = k.s, fails = 0, entered = false;
      watch(sim, (kind) => { if (kind === 'respawn' || kind === 'fall' || kind === 'stuck') fails++; });
      sim.on((e) => { if (e.type === 'shortcut' && e.shortcut === p.id) entered = true; });
      const need = t.deltaS(k.s, from) + (to - from);
      const cap = ((to - from) / 10 + 10) * 120;
      let boosted = false;
      while (acc < need && sim.tick < cap && !fails) {
        // Fair comparison: the main line spends the same boost.
        if (!take && b.needsBoost && !boosted && acc > 100) { boosted = true; sim.controller.applyBoost(k, { duration: 1.5 * b.needsBoost, source: 'item' }, sim); }
        sim.step(4);
        acc += t.deltaS(last, k.s);
        last = k.s;
      }
      return { time: sim.time, ok: !fails && acc >= need, entered };
    };
    const gains: number[] = [];
    let ok = 0, entered = 0;
    for (let q = 0; q < trials; q++) {
      const a = trial(false, q), c = trial(true, q);
      if (c.entered) entered++;
      if (c.ok) ok++;
      if (a.ok && c.ok && c.entered) gains.push(a.time - c.time);
    }
    return { id: p.id, kind: b.kind, estimatedGain: b.timeGain, measuredGain: stats(gains)?.median ?? null, needsBoost: b.needsBoost, trials, entered, success: trials ? r2(ok / trials) : 0, batchShare: r2(runs.filter((r) => r.branches.includes(p.id)).length / Math.max(1, runs.length)) };
  });

  const noses = probeNoses(t, (h) => createRace({ track: rt, hooks: [...hooks.filter((x) => x.slot === 'track'), h], config: { kartCount: 1, items: false, skipCountdown: true, speedClass: o.speedClass ?? 'standard' } }));

  const sum = (k: 'stuck' | 'fall' | 'wall' | 'respawn') => bins.reduce((a, b) => a + b[k], 0);
  const times = runs.flatMap((r) => (r.time === null ? [] : [r.time]));
  return {
    track: d.id, version: d.version, length: r2(d.length), laps, seed, driver: useAi ? 'ai' : 'internal', speedClass: o.speedClass ?? 'standard',
    completed: times.length, lapTime: stats(times),
    totals: { respawns: sum('respawn'), stuck: sum('stuck'), falls: sum('fall'), walls: sum('wall'), respawnsPerLap: r2(sum('respawn') / laps) },
    maxIdle: idleStretch(t), shortcuts, noses, seamLeaks: findSeamLeaks(t, 0.95),
    hazardPockets: t.pockets.map((k) => ({ id: k.hazard.id, path: d.paths[k.hazard.path].id, s: Math.round(k.hazard.s), side: k.side > 0 ? 'left' : 'right', gap: k.gap })), classIgnored: classIgnored(def, o.speedClass), issues: d.issues,
    hotspots: bins.filter((b) => b.stuck + b.fall + b.respawn + b.wall > 0).sort((a, b) => (b.respawn + b.fall + b.stuck) * 5 + b.wall - ((a.respawn + a.fall + a.stuck) * 5 + a.wall)).slice(0, 10),
    heatmap: bins, runs,
  };
}
export type BatchReport = ReturnType<typeof runBatch>;
