// Minimal validation driver for tests and batch runs. Real racers come from src/sim/ai.
import type { RaceSim, SimApi, StepHooks } from '../sim';
import type { InputFrame, KartState } from '../types';
import { corePose, trackOf } from './adapter';
import { clamp, headingOf, REF_SPEED, wrapAngle } from './math';
import type { Track } from './track';
import type { BranchInfo, TrackPath } from './types';

export interface DriverOpts {
  line?: string;
  /** Lateral bias in metres. */
  bias?: number;
  throttle?: number;
  /** Choose whether to take a branch. Default: never. */
  take?: (id: string, b: BranchInfo) => boolean;
  /** Respawn after this many seconds without progress. 0 disables. */
  patience?: number;
}

/**
 * Where a boost for a branch should fire, in branch metres (negative before the split).
 * Mirrors the gameplay AI: centred over the slow ground, never before the authored trigger.
 */
export function boostTrigger(t: Track, p: TrackPath, top: number): number {
  const b = p.branch!;
  const at = !b.boostAt ? -8 : b.boostAt.path === p.index ? b.boostAt.s : t.strips[b.parent].delta(b.splitS, b.boostAt.s);
  let a = -1, z = -1;
  for (const m of p.samples) if (m.surface === 'grass' || m.surface === 'dirt' || m.surface === 'sand') { if (a < 0) a = m.s; z = m.s; }
  if (a < 0) return at;
  const cover = top * 1.2 * 1.5 * b.needsBoost;
  return Math.max(at, Math.min(a + Math.max(0, (z - a - cover) / 2), p.length - cover));
}

/** Steers one kart along racing lines and chosen branches, honouring the host's input only. */
export class Driver {
  private choice = 0;
  private decided = new Map<number, boolean>();
  private boosted = false;
  private trigger = 0;
  private best = -Infinity;
  private idle = 0;
  private acc = 0;
  private lastS = NaN;
  private skip = false;
  stuckCount = 0;
  constructor(readonly t: Track, readonly o: DriverOpts = {}) {}

  reset() { this.skip = true; this.choice = 0; this.decided.clear(); this.idle = 0; this.best = this.acc; }

  drive(k: KartState, sim: SimApi, dt: number): Partial<InputFrame> {
    const t = this.t, d = t.data;
    if (!Number.isNaN(this.lastS) && !this.skip) this.acc += t.deltaS(this.lastS, k.s);
    this.skip = false;
    this.lastS = k.s;
    const patience = this.o.patience ?? 5;
    if (this.acc < this.best - 20) this.best = this.acc;
    if (this.acc > this.best + 8) { this.best = this.acc; this.idle = 0; }
    else if (k.mode !== 'respawn' && k.mods.canDrive && patience > 0) this.idle += dt;
    if (patience > 0 && this.idle > patience) {
      this.stuckCount++;
      sim.emit('stuck', { kart: k.id, pos: { ...k.pos } });
      sim.controller.respawn(k, sim, corePose(t.respawnAt(k.s)));
      this.reset();
    }
    const cur = t.pathIndex(k.route);
    for (const p of d.paths) {
      const b = p.branch;
      if (!b) continue;
      if (b.parent !== cur || this.choice) {
        if (!t.covers(p.index, k.s, 120)) this.decided.delete(p.index);
        continue;
      }
      const ahead = t.strips[cur].delta(t.toPath(cur, k.s), b.splitS);
      if (ahead > -15 && ahead < 70) {
        if (!this.decided.has(p.index)) {
          const yes = !!this.o.take?.(p.id, b);
          this.decided.set(p.index, yes);
          if (yes) { this.choice = p.index; this.boosted = false; if (b.needsBoost) this.trigger = boostTrigger(t, p, sim.controller.topSpeed?.(k, sim) ?? REF_SPEED); }
        }
      } else if (ahead < -30 || ahead > 150) this.decided.delete(p.index);
    }
    const look = clamp(6 + Math.max(0, k.speed) * 0.45, 7, 24);
    let path = cur, s = t.toPath(cur, k.s), off: number | null = null;
    let line = this.o.line ?? 'fast';
    if (this.choice) {
      const ch = d.paths[this.choice], b = ch.branch!;
      const par = t.strips[b.parent];
      const ps = t.toPath(b.parent, k.s);
      const ahead = par.delta(ps, b.splitS);
      if (b.needsBoost && !this.boosted && (cur === this.choice ? t.toPath(cur, k.s) : -ahead) >= this.trigger) {
        this.boosted = true;
        sim.controller.applyBoost(k, { duration: 1.5 * b.needsBoost, source: 'item' }, sim);
      }
      if (cur === b.parent && ahead > -2) {
        const aim = t.pointAt(b.parent, ps + look, b.fromOffset);
        const far = look - ahead;
        const tgt = far > 0 ? t.pointAt(this.choice, far, 0) : aim;
        return this.steer(k, tgt);
      }
      if (cur === this.choice || t.covers(this.choice, k.s)) {
        path = this.choice;
        s = t.locateOn(path, k.pos.x, k.pos.y, k.pos.z, cur === path ? t.toPath(path, k.s) : undefined).s;
        if (s > ch.length - look) { path = b.toParent; s = b.mergeS + (s - ch.length); off = b.toOffset; }
      } else {
        this.choice = 0;
      }
    } else if (cur > 0) {
      const ch = d.paths[cur], b = ch.branch!;
      if (s > ch.length - look) { path = b.toParent; s = b.mergeS + (s - ch.length); off = b.toOffset; }
    }
    if (path > 0) line = 'fast';
    const m = t.sampleAt(path, s + look);
    const base = off ?? t.lineOffset(path, s + look, line);
    const o = clamp(base + (path === 0 ? (this.o.bias ?? 0) : 0), Math.min(m.safeR, base), Math.max(m.safeL, base));
    const inp = this.steer(k, t.pointAt(path, s + look, o));
    // Slow down for bends tighter than grip steering can hold.
    const st = t.strips[path];
    let kmax = 0;
    for (let q = 0; q <= 35; q += 5) {
      const qp = path > 0 && s + q > st.length ? -1 : s + q;
      if (qp >= 0 || st.closed) kmax = Math.max(kmax, Math.abs(st.kappa[st.near(qp)]));
    }
    const vmax = 0.72 / Math.max(kmax, 1e-3) + 5;
    if (k.speed > vmax + 1) { inp.throttle = 0; inp.brake = 0.5; }
    return inp;
  }

  private steer(k: KartState, tgt: { x: number; z: number }): Partial<InputFrame> {
    const err = wrapAngle(headingOf(tgt.x - k.pos.x, tgt.z - k.pos.z) - k.heading);
    return { throttle: this.o.throttle ?? 1, brake: Math.abs(err) > 1.2 && k.speed > 14 ? 0.6 : 0, steer: clamp(err * 3.5, -1, 1) };
  }
}

export function driverHook(make: (k: KartState) => DriverOpts): StepHooks {
  return {
    id: 'trackDriver', slot: 'ai', order: 10,
    init(sim) {
      const t = trackOf(sim.track)!;
      sim.services.trackDrivers = sim.karts.map((k) => new Driver(t, make(k)));
    },
    input(sim, dt) {
      if (sim.status.phase !== 'racing' && sim.status.phase !== 'finished') return;
      for (const k of sim.karts) sim.setInput(k.id, (sim.services.trackDrivers[k.id] as Driver).drive(k, sim, dt));
    },
  };
}

export interface NoseProbe { path: string; x: number; z: number; trials: number; cleared: number; worst: number }

/**
 * Drive a kart straight into every branch nose from several offsets, holding the throttle,
 * and count how many attempts get 12 m past the tip (or 12 m clear of it, under full lock) within four seconds.
 */
export function probeNoses(t: Track, make: (hook: StepHooks) => RaceSim): NoseProbe[] {
  return t.noses.map((N) => {
    let steer = 0;
    const hook: StepHooks = { id: 'noseProbe', slot: 'ai', order: 10, input(sim) { sim.setInput(0, { throttle: 1, brake: 0, steer, drift: false }); } };
    let trials = 0, cleared = 0, worst = 0;
    for (const [lead, off, lock] of [[14, 0.05, 0], [14, 1, 0], [10, -0.3, 0], [4, 0.1, 1], [4, 0.1, -1]]) {
      const from = { x: N.tip.x - N.dx * lead, y: N.tip.y, z: N.tip.z - N.dz * lead };
      from.y = t.locate(from.x, from.y, from.z, { path: N.paths[0], s: N.s[0] - lead }).y;
      // Aim through a point beside the tip.
      const st = N.stations[0];
      const ax = N.tip.x + st.sx * off, az = N.tip.z + st.sz * off;
      const l = Math.hypot(ax - from.x, az - from.z) || 1;
      const sim = make(hook), k = sim.karts[0];
      steer = lock;
      sim.teleport(0, { pos: from, heading: headingOf((ax - from.x) / l, (az - from.z) / l) });
      k.speed = (sim.controller.topSpeed?.(k, sim) ?? 28) * 0.8;
      trials++;
      let time = 4, pass = false;
      for (let i = 1; i <= 40; i++) {
        sim.step(12);
        if ((lock ? Math.hypot(k.pos.x - N.tip.x, k.pos.z - N.tip.z) : (k.pos.x - N.tip.x) * N.dx + (k.pos.z - N.tip.z) * N.dz) > 12) { pass = true; time = i / 10; break; }
      }
      if (pass) cleared++;
      worst = Math.max(worst, time);
    }
    return { path: t.data.paths[N.paths[1]].id, x: Math.round(N.tip.x), z: Math.round(N.tip.z), trials, cleared, worst: Math.round(worst * 10) / 10 };
  });
}
