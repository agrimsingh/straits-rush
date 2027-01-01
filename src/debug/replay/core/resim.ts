/** Exact re-simulation of a replay from its config and recorded inputs. */
import { distV } from '../../../core/math';
import type { RaceConfig, RaceSim } from '../../../sim/sim';
import { hashSim, hex } from './hash';
import { emptyPose, samplePose } from './pose';
import type { Replay } from './replay';

export type RaceFactory = (track: string, config: RaceConfig) => RaceSim;

export interface Desync {
  /** First tick whose state hash differs from the recording. */
  tick: number;
  /** Seconds at that tick. */
  time: number;
  /** Last tick known to match (-1 when tick 0 already differs). */
  lastGoodTick: number;
  /** Hash resolution in ticks: 1 with per-tick check bytes. */
  resolution: number;
  expected: string;
  actual: string;
  /** In tolerance mode: the kart that left the recorded path. */
  kart?: number;
  hints: string[];
}

export interface VerifyResult {
  ok: boolean;
  ticks: number;
  hashesChecked: number;
  desync: Desync | null;
  /** Metres between re-simulated and recorded kart positions at the end of the run. */
  drift: number[];
}

/** Re-apply setup the host did between construction and tick 0. */
export function prepareResim(r: Replay, sim: RaceSim): RaceSim {
  r.karts.forEach((rk, i) => {
    const k = sim.karts[i]; if (!k) return;
    k.kind = rk.kind; k.assist = !!rk.assist;
    if (rk.autoplay) k.ext.autoplay = true;
  });
  return sim;
}

export function setupHints(r: Replay, sim: RaceSim): string[] {
  const out: string[] = [];
  if (sim.track.def.id !== r.track) out.push(`track '${r.track}' not found, got '${sim.track.def.id}'`);
  if ((sim.track.def.version ?? '') !== (r.trackVersion ?? '')) out.push(`track version changed from '${r.trackVersion ?? ''}' to '${sim.track.def.version ?? ''}'`);
  const now = sim.hooks.map((h) => h.id).join(','), was = r.hooks.join(',');
  if (now !== was) out.push(`sim hooks changed from [${was}] to [${now}]`);
  if (sim.karts.length !== r.karts.length) out.push(`kart count changed from ${r.karts.length} to ${sim.karts.length}`);
  return out;
}

/** Steps a freshly built sim along a replay, checking hashes as it goes. */
export class Resim {
  tick = 0;
  checked = 0;
  desync: Desync | null = null;
  private lastGood = -1;
  private cur: number[];
  private act = 0;

  /** `tolerance` (metres) compares sampled positions instead of hashes. */
  constructor(readonly replay: Replay, readonly sim: RaceSim, readonly tolerance = 0) {
    prepareResim(replay, sim);
    this.cur = replay.inputs.map(() => 0);
    this.verifyNow();
  }
  get done() { return this.tick >= this.replay.ticks; }

  step() {
    if (this.done) return;
    const r = this.replay, sim = this.sim, t = this.tick;
    while (this.act < r.actions.length && r.actions[this.act].tick <= t) {
      const a = r.actions[this.act++], k = sim.karts[a.kart];
      if (!k) continue;
      if (a.type === 'teleport') sim.teleport(a.kart, a.pose); else k.assist = !!a.on;
    }
    r.inputs.forEach((s, i) => {
      let c = s.changes[this.cur[i]];
      if (c && c.tick <= t) {
        while (s.changes[this.cur[i] + 1]?.tick <= t) c = s.changes[++this.cur[i]];
        this.cur[i]++;
        if (c.input && c.forced) sim.forced.set(s.kart, { ...c.input }); else sim.forced.delete(s.kart);
      }
      const now = s.changes[this.cur[i] - 1];
      if (now?.input && !now.forced) sim.setInput(s.kart, now.input);
    });
    sim.step();
    this.tick++;
    this.verifyNow();
  }

  private verifyNow() {
    if (this.tolerance > 0) {
      const r = this.replay, t = this.tick;
      if (this.desync || (t % r.poseEvery && t !== r.ticks)) return;
      this.checked++;
      const d = this.drift(), worst = Math.max(0, ...d);
      if (worst <= this.tolerance) { this.lastGood = t; return; }
      this.desync = { tick: t, time: t / r.hz, lastGoodTick: this.lastGood, resolution: r.poseEvery, expected: `<= ${this.tolerance} m`, actual: `${worst} m`, kart: d.indexOf(worst), hints: setupHints(r, this.sim) };
      return;
    }
    const r = this.replay, t = this.tick, full = t % r.hashEvery === 0 || t === r.ticks;
    if (this.desync || (!full && !r.fine)) return;
    const h = hashSim(this.sim, r.hashVersion ?? 1);
    this.checked++;
    const want = full ? r.hashes[Math.ceil(t / r.hashEvery)] : r.fine![t];
    const got = full ? h : h & 255;
    if (want === got) { this.lastGood = t; return; }
    const fmt = (v: number) => (full ? hex(v) : v.toString(16).padStart(2, '0'));
    this.desync = { tick: t, time: t / r.hz, lastGoodTick: this.lastGood, resolution: r.fine ? 1 : r.hashEvery, expected: fmt(want), actual: fmt(got), hints: setupHints(r, this.sim) };
  }

  drift(): number[] {
    const p = emptyPose();
    return this.replay.poses.map((tr, i) => {
      const k = this.sim.karts[i];
      return k ? +distV(k.pos, samplePose(tr, this.tick / this.replay.hz, p).pos).toFixed(3) : Infinity;
    });
  }

  result(): VerifyResult { return { ok: !this.desync, ticks: this.tick, hashesChecked: this.checked, desync: this.desync, drift: this.drift() }; }
}

export interface VerifyOptions {
  /** Stop at this sim tick. */
  until?: number;
  /** Accept positions within this many metres of the recorded samples. For checks across JS engines. */
  tolerance?: number;
  /** Keep simulating after a desync to measure final drift. */
  keepGoing?: boolean;
  /** Called before each tick (used to inject faults in tests). */
  onTick?: (sim: RaceSim, tick: number) => void;
}

export function verifyReplay(r: Replay, factory: RaceFactory, o: VerifyOptions = {}): VerifyResult {
  const run = new Resim(r, factory(r.track, JSON.parse(JSON.stringify(r.config))), o.tolerance);
  const end = Math.min(r.ticks, o.until ?? r.ticks);
  while (run.tick < end && (!run.desync || o.keepGoing)) {
    o.onTick?.(run.sim, run.tick);
    run.step();
    run.sim.drainEvents();
  }
  return run.result();
}

export const CROSS_ENGINE_TOLERANCE = 0.5;
/** Default tolerance when checking a replay on another JS engine; 0 means exact. */
export function crossEngine(r: Replay, engine: string): number {
  const was = typeof r.meta.engine === 'string' ? r.meta.engine : null;
  // v1 files carry no engine id; their origin is the best guess.
  const differs = was ? was !== engine : r.meta.source === 'browser' && engine.startsWith('node');
  return differs ? CROSS_ENGINE_TOLERANCE : 0;
}
